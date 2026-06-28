import crypto from 'crypto';
import type { ZodType } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import { verifyRetellSignature, withIdempotency } from '@repo/retell';
import { writeAudit, buildFail, type ToolResponse } from '@repo/core';
import { createServiceClient } from '@repo/db';

export interface VoiceToolContext {
  tenantId: string;
  callId: string;
  traceId: string;
  fromNumber: string;
}

/**
 * Higher-order function that wraps a voice tool route handler with:
 *   1. HMAC-SHA256 signature verification (401 on failure)
 *   2. JSON parse + Zod schema validation (200 + fail on error)
 *   3. Server-side idempotency key derivation:
 *        const retellCallId = body.call?.call_id ?? body.call_id
 *        const idempotencyKey = `${retellCallId}:${toolName}`
 *      IMPORTANT: the AI agent does NOT pass an idempotency_key field —
 *      the key is entirely server-derived from Retell's guaranteed-unique
 *      call identifier. Verify the exact field name against current Retell
 *      webhook docs at integration time:
 *      https://docs.retellai.com/api-references/webhook
 *   4. Optional idempotency (skipped for read-only tools)
 *   5. Audit event write on every invocation
 *   6. Uncaught errors → 200 + fail + escalate + full stack in audit
 *
 * Voice endpoints return HTTP 200 for almost all errors because Retell
 * retries aggressively on non-200 responses (spec §13.1).
 *
 * @param toolName  - Snake-case tool name, used in audit logs and idempotency key
 * @param schema    - Zod schema that validates the tool arguments from the webhook body
 * @param handler   - Business logic; receives validated args and request context
 * @param options   - { idempotent: true } for mutating tools (spec §7)
 */
export function withVoiceTool<T>(
  toolName: string,
  schema: ZodType<T>,
  handler: (args: T, ctx: VoiceToolContext) => Promise<ToolResponse>,
  options: { idempotent?: boolean; idempotencyKeySuffix?: (args: T) => string } = {},
): (req: NextRequest) => Promise<NextResponse> {
  return async (req: NextRequest): Promise<NextResponse> => {
    const rawBody = await req.text();
    const traceId = crypto.randomUUID();

    // ── 1. HMAC signature verification ────────────────────────────────────────
    const sig = req.headers.get('x-retell-signature');
    const skipVerification = process.env['SKIP_WEBHOOK_SIGNATURE'] === 'true';
    if (
      !skipVerification &&
      !verifyRetellSignature(rawBody, sig, process.env['RETELL_WEBHOOK_SECRET'] ?? '')
    ) {
      // Service client not yet in scope — use a one-off instance for the audit.
      await writeAudit(createServiceClient(), {
        tenant_id: null,
        actor: 'security',
        action: 'webhook.signature_failed',
        metadata: { tool: toolName },
        trace_id: traceId,
      });
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    // ── 2. JSON parse ──────────────────────────────────────────────────────────
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return NextResponse.json(buildFail('Request body is not valid JSON.', 'escalate'), {
        status: 200,
      });
    }

    // ── 3. Extract Retell call identifier and resolve tenant ──────────────────
    const callObj = payload['call'] as Record<string, unknown> | undefined;
    const retellCallId = (callObj?.['call_id'] ?? payload['call_id']) as string | undefined;
    const agentId = callObj?.['agent_id'] as string | undefined;
    const fromNumber = (callObj?.['from_number'] ?? '') as string;

    // Try metadata first (API-created calls with explicit tenant_id)
    const metadata = callObj?.['metadata'] as Record<string, unknown> | undefined;
    let tenantId = (metadata?.['tenant_id'] ?? payload['tenant_id']) as string | undefined;

    const db = createServiceClient(); // bypasses RLS — all queries below filter by tenantId

    // Fall back to agent_id lookup — Retell does not inject dynamic variables into
    // call.metadata for simulation or inbound calls; derive tenant from agent instead.
    if (!tenantId && agentId) {
      const { data: settings } = await db
        .from('tenant_settings')
        .select('tenant_id')
        .eq('retell_agent_id', agentId)
        .maybeSingle();
      tenantId = (settings as { tenant_id: string } | null)?.tenant_id ?? undefined;
    }

    if (!tenantId) {
      console.log(JSON.stringify({ tool: toolName, error: 'missing_tenant_id', agentId }));
      return NextResponse.json(buildFail('Missing tenant_id in webhook payload.', 'escalate'), {
        status: 200,
      });
    }

    // ── 4. Zod validation on tool arguments ───────────────────────────────────
    // Retell places tool arguments in an "args" field; fallback to full payload
    // for compatibility. Verify field name against Retell docs at integration time.
    const toolArgs: unknown = payload['args'] ?? payload;
    const parsed = schema.safeParse(toolArgs);
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      await writeAudit(db, {
        tenant_id: tenantId,
        actor: 'ai_agent',
        action: `${toolName}.validation_failed`,
        metadata: { errors: parsed.error.flatten() },
        trace_id: traceId,
        call_id: retellCallId,
      });
      // Surface the actual per-field problems so a retry can be informed. The old
      // generic "correct field names" message misled the agent — the field names
      // were fine; specific values were rejected — so it retried blindly and gave up.
      return NextResponse.json(
        buildFail(
          `Invalid tool arguments for these fields: ${JSON.stringify(fieldErrors)}. ` +
            'Keep the same field names; fix the listed values and retry.',
          'continue_intake',
        ),
        { status: 200 },
      );
    }

    const ctx: VoiceToolContext = { tenantId, callId: retellCallId ?? '', traceId, fromNumber };

    // ── 5. Execute (with optional idempotency) ─────────────────────────────────
    let response: ToolResponse;
    try {
      if (options.idempotent && retellCallId) {
        const suffix = options.idempotencyKeySuffix
          ? `:${options.idempotencyKeySuffix(parsed.data)}`
          : '';
        const idempotencyKey = `${retellCallId}:${toolName}${suffix}`;
        const { result, cached } = await withIdempotency(db, idempotencyKey, tenantId, () =>
          handler(parsed.data, ctx),
        );
        if (cached) {
          // Cached response already had its audit written on first execution.
          return NextResponse.json(result, { status: 200 });
        }
        response = result;
      } else {
        response = await handler(parsed.data, ctx);
      }
    } catch (err) {
      const stack = err instanceof Error ? err.stack : String(err);
      console.log(JSON.stringify({ level: 'error', tool: toolName, traceId, stack }));
      await writeAudit(db, {
        tenant_id: tenantId,
        actor: 'system',
        action: `${toolName}.error`,
        metadata: { stack },
        trace_id: traceId,
        call_id: retellCallId,
      });
      return NextResponse.json(
        buildFail('An unexpected error occurred. Transferring you now.', 'escalate'),
        { status: 200 },
      );
    }

    // ── 6. Audit the invocation result ────────────────────────────────────────
    await writeAudit(db, {
      tenant_id: tenantId,
      actor: 'ai_agent',
      action: `${toolName}.invoked`,
      metadata: { status: response.status },
      trace_id: traceId,
      call_id: retellCallId,
    });

    console.log(JSON.stringify({ tool: toolName, tenantId, response }));
    return NextResponse.json(response, { status: 200 });
  };
}
