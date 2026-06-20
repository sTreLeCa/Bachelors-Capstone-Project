import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Module mocks ──────────────────────────────────────────────────────────────

vi.mock('@repo/retell', () => ({
  verifyRetellSignature: vi.fn(() => true),
  withIdempotency: vi.fn(),
}));

vi.mock('@repo/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@repo/core')>();
  return { ...actual, writeAudit: vi.fn().mockResolvedValue(undefined) };
});

vi.mock('@repo/db', () => ({
  createServiceClient: vi.fn(),
}));

vi.mock('next/server', () => ({
  NextResponse: {
    json: vi.fn((body: unknown, init?: { status?: number }) => ({
      _body: body,
      _status: init?.status ?? 200,
    })),
  },
}));

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import { POST } from '../app/api/voice/tool/submit-answer-feedback/route';
import { verifyRetellSignature } from '@repo/retell';
import { writeAudit } from '@repo/core';
import { createServiceClient } from '@repo/db';
import type { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

const TENANT_ID = 'tenant-uuid-001';
const CALL_ID = 'call_abc123';

type FakeResponse = { _body: Record<string, unknown>; _status: number };

function makePayload(satisfied: boolean, question = 'filter question') {
  return JSON.stringify({
    call: { call_id: CALL_ID, metadata: { tenant_id: TENANT_ID } },
    args: { satisfied, question },
  });
}

function makeReq(body: string, sig = 'valid-sig') {
  return {
    text: () => Promise.resolve(body),
    headers: { get: (name: string) => (name === 'x-retell-signature' ? sig : null) },
  } as unknown as NextRequest;
}

const db = { from: vi.fn(() => ({ insert: vi.fn().mockResolvedValue({ error: null }) })) };

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/voice/tool/submit-answer-feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    vi.mocked(writeAudit).mockResolvedValue(undefined);
    vi.mocked(createServiceClient).mockReturnValue(db as never);
  });

  it('continues the call when the caller is satisfied', async () => {
    const res = (await POST(makeReq(makePayload(true)))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    expect(res._body.next_action).toBe('continue_intake');
    expect(res._body.data).toMatchObject({ satisfied: true });
  });

  it('escalates when the caller is not satisfied', async () => {
    const res = (await POST(makeReq(makePayload(false)))) as unknown as FakeResponse;

    expect(res._body.next_action).toBe('escalate');
    expect(res._body.data).toMatchObject({ satisfied: false });
  });

  it('records the satisfaction boolean in an audit event', async () => {
    await POST(makeReq(makePayload(false)));

    const feedbackCall = vi
      .mocked(writeAudit)
      .mock.calls.find(([, params]) => params.action === 'answer_feedback.recorded');
    expect(feedbackCall).toBeDefined();
    expect((feedbackCall![1].metadata as { satisfied: boolean }).satisfied).toBe(false);
  });
});
