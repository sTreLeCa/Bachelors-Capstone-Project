import { NextRequest, NextResponse } from 'next/server';
import { verifyRetellSignature } from '@repo/retell';
import { checkIdempotency, saveIdempotency } from '@repo/retell';
import type { VoiceToolResponse } from '@repo/core';
import { writeAudit } from './audit';

const WEBHOOK_SECRET = process.env['RETELL_WEBHOOK_SECRET'] ?? '';

// Wraps every voice tool route: HMAC check → idempotency check → handler → idempotency save.
// Returns 200 for almost all errors (Retell retries on non-200 aggressively).
export async function handleVoiceTool<T>(
  req: NextRequest,
  toolName: string,
  idempotencyKey: string | undefined,
  handler: (body: T) => Promise<VoiceToolResponse>,
): Promise<NextResponse> {
  const rawBody = await req.text();

  // 1. HMAC verification — return 401 on failure (intentional: prevents replay of bad requests)
  const sig = req.headers.get('x-retell-signature');
  const valid = await verifyRetellSignature(rawBody, sig, WEBHOOK_SECRET);
  if (!valid) {
    await writeAudit({
      tenant_id: null,
      actor: 'security',
      action: 'webhook.signature_failed',
      metadata: { tool: toolName, sig },
    });
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  let body: T;
  try {
    body = JSON.parse(rawBody) as T;
  } catch {
    return NextResponse.json(voiceFail('Request body is not valid JSON', 'escalate'), {
      status: 200,
    });
  }

  // 2. Idempotency check for mutating tools
  if (idempotencyKey) {
    const cached = await checkIdempotency(idempotencyKey);
    if (cached) return NextResponse.json(cached, { status: 200 });
  }

  // 3. Execute
  let response: VoiceToolResponse;
  try {
    response = await handler(body);
  } catch (err) {
    const stack = err instanceof Error ? err.stack : String(err);
    console.log(JSON.stringify({ level: 'error', tool: toolName, error: stack }));
    response = voiceFail('An unexpected error occurred. Transferring you now.', 'escalate');
  }

  // 4. Cache response for mutating tools
  if (idempotencyKey) {
    await saveIdempotency(idempotencyKey, response);
  }

  return NextResponse.json(response, { status: 200 });
}

export function voiceOk(
  instructions: string,
  nextAction: VoiceToolResponse['next_action'],
  data: Record<string, unknown> = {},
): VoiceToolResponse {
  return { status: 'success', next_action: nextAction, instructions, data };
}

export function voiceFail(
  instructions: string,
  nextAction: VoiceToolResponse['next_action'],
  data: Record<string, unknown> = {},
): VoiceToolResponse {
  return { status: 'fail', next_action: nextAction, instructions, data };
}

export function voiceConflict(
  instructions: string,
  data: Record<string, unknown> = {},
): VoiceToolResponse {
  return { status: 'conflict', next_action: 'offer_slots', instructions, data };
}

export function voiceNotEligible(
  instructions: string,
  data: Record<string, unknown> = {},
): VoiceToolResponse {
  return { status: 'not_eligible', next_action: 'decline_politely', instructions, data };
}
