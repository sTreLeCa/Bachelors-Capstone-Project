import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';

// ── Module mocks (hoisted above imports by Vitest) ────────────────────────────

vi.mock('@repo/retell', () => ({
  verifyRetellSignature: vi.fn(() => true),
  withIdempotency: vi.fn(),
}));

vi.mock('@repo/core', () => ({
  writeAudit: vi.fn().mockResolvedValue(undefined),
  buildFail: (msg: string, action: string) => ({
    status: 'fail' as const,
    next_action: action,
    instructions: msg,
    data: null,
  }),
}));

vi.mock('@repo/db', () => ({
  createServiceClient: vi.fn(() => ({})),
}));

vi.mock('next/server', () => ({
  NextResponse: {
    json: vi.fn((body: unknown, init?: { status?: number }) => ({
      _body: body,
      _status: init?.status ?? 200,
    })),
  },
}));

// ── Import after mocks are registered ─────────────────────────────────────────
import { withVoiceTool } from '../lib/voice-tool-handler';
import { verifyRetellSignature, withIdempotency } from '@repo/retell';
import { writeAudit } from '@repo/core';
import type { NextRequest } from 'next/server';

// ── Helpers ────────────────────────────────────────────────────────────────────

const TestSchema = z.object({ phone: z.string().min(1) });

const TENANT_ID = 'tenant-uuid-001';
const CALL_ID = 'call_abc123';

function makePayload(args: Record<string, unknown> = { phone: '+15551234567' }) {
  return JSON.stringify({
    call: { call_id: CALL_ID, metadata: { tenant_id: TENANT_ID } },
    args,
  });
}

function makeReq(body: string, sig: string | null = 'valid-sig') {
  return {
    text: () => Promise.resolve(body),
    headers: { get: (name: string) => (name === 'x-retell-signature' ? sig : null) },
  } as unknown as NextRequest;
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('withVoiceTool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Restore happy-path defaults. clearAllMocks() clears call history but NOT
    // implementations, so test-specific mockReturnValue overrides bleed into
    // subsequent tests without this reset.
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    vi.mocked(writeAudit).mockResolvedValue(undefined);
  });

  // 1. Invalid signature → 401
  it('returns 401 when signature verification fails', async () => {
    vi.mocked(verifyRetellSignature).mockReturnValue(false);

    const handler = withVoiceTool('lookup_customer', TestSchema, vi.fn());
    const res = await handler(makeReq(makePayload(), 'bad-sig'));

    expect((res as { _status: number })._status).toBe(401);
    expect((res as { _body: unknown })._body).toEqual({ error: 'unauthorized' });
  });

  // 2. Valid sig, unparseable body → 200 + fail
  it('returns 200 + fail when the body is not valid JSON', async () => {
    const handler = withVoiceTool('lookup_customer', TestSchema, vi.fn());
    const res = await handler(makeReq('not-json'));

    expect((res as { _status: number })._status).toBe(200);
    expect((res as { _body: { status: string } })._body.status).toBe('fail');
  });

  // 3. Missing tenant_id → 200 + fail
  it('returns 200 + fail when tenant_id is absent from the payload', async () => {
    const handler = withVoiceTool('lookup_customer', TestSchema, vi.fn());
    const body = JSON.stringify({ call: { call_id: CALL_ID }, args: { phone: '+15551234567' } });

    const res = await handler(makeReq(body));

    expect((res as { _body: { status: string } })._body.status).toBe('fail');
  });

  // 4. Zod validation failure → 200 + fail
  it('returns 200 + fail when Zod validation fails', async () => {
    const handler = withVoiceTool('lookup_customer', TestSchema, vi.fn());
    const res = await handler(makeReq(makePayload({ phone: '' }))); // fails min(1)

    expect((res as { _body: { status: string } })._body.status).toBe('fail');
    expect(writeAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'lookup_customer.validation_failed' }),
    );
  });

  // 5. Happy path (non-idempotent) → 200 + handler result
  it('returns 200 + handler result on success', async () => {
    const successResponse = {
      status: 'success' as const,
      next_action: 'confirm' as const,
      instructions: 'Found.',
      data: {},
    };
    const handler = withVoiceTool(
      'lookup_customer',
      TestSchema,
      vi.fn().mockResolvedValue(successResponse),
    );

    const res = await handler(makeReq(makePayload()));

    expect((res as { _status: number })._status).toBe(200);
    expect((res as { _body: unknown })._body).toEqual(successResponse);
    expect(writeAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'lookup_customer.invoked' }),
    );
  });

  // 6. Handler throws uncaught error → 200 + fail + escalate
  it('returns 200 + fail + escalate and audits stack when handler throws', async () => {
    const handler = withVoiceTool(
      'book_appointment',
      TestSchema,
      vi.fn().mockRejectedValue(new Error('unexpected!')),
    );

    const res = await handler(makeReq(makePayload()));

    expect((res as { _body: { status: string; next_action: string } })._body).toMatchObject({
      status: 'fail',
      next_action: 'escalate',
    });
    expect(writeAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'book_appointment.error' }),
    );
  });

  // 7. Idempotent tool with cache hit → 200 + cached result, no audit
  it('returns cached response immediately without calling the handler or writing audit', async () => {
    const cachedResult = {
      status: 'success' as const,
      next_action: 'confirm' as const,
      instructions: 'Already done.',
      data: {},
    };
    vi.mocked(withIdempotency).mockResolvedValue({ result: cachedResult, cached: true });

    const innerHandler = vi.fn();
    const handler = withVoiceTool('book_appointment', TestSchema, innerHandler, {
      idempotent: true,
    });

    const res = await handler(makeReq(makePayload()));

    expect((res as { _body: unknown })._body).toEqual(cachedResult);
    expect(innerHandler).not.toHaveBeenCalled();
    // No audit written for a cached replay
    expect(writeAudit).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'book_appointment.invoked' }),
    );
  });
});
