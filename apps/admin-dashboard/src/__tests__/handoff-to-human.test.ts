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

import { POST } from '../app/api/voice/tool/handoff-to-human/route';
import { verifyRetellSignature } from '@repo/retell';
import { writeAudit } from '@repo/core';
import { createServiceClient } from '@repo/db';
import type { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

const TENANT_ID = 'tenant-uuid-001';
const CALL_ID = 'call_abc123';

type FakeResponse = { _body: Record<string, unknown>; _status: number };

interface EscalationRules {
  escalation_phone?: string;
  emergency_urgency_keyword?: string;
}

function makePayload(args: Record<string, unknown>) {
  return JSON.stringify({
    call: { call_id: CALL_ID, metadata: { tenant_id: TENANT_ID } },
    args,
  });
}

function makeReq(body: string, sig = 'valid-sig') {
  return {
    text: () => Promise.resolve(body),
    headers: { get: (name: string) => (name === 'x-retell-signature' ? sig : null) },
  } as unknown as NextRequest;
}

function makeDb(escalationRules: EscalationRules | null) {
  const settingsData = escalationRules !== null ? { escalation_rules: escalationRules } : null;
  // Chain: .from('tenant_settings').select().eq().maybeSingle()
  const maybeSingle = vi.fn().mockResolvedValue({ data: settingsData, error: null });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockImplementation((table: string) => {
    if (table === 'tenant_settings') return { select };
    return {};
  });
  return { from };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/voice/tool/handoff-to-human', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    vi.mocked(writeAudit).mockResolvedValue(undefined);
  });

  // 1. escalation_phone configured → transfer_number returned with correct instructions
  it('returns the configured transfer number with transfer instructions', async () => {
    const db = makeDb({ escalation_phone: '+15551234567' });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(
      makeReq(makePayload({ reason: 'Caller needs billing assistance' })),
    )) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    expect(res._body.next_action).toBe('escalate');
    const data = res._body.data as Record<string, unknown>;
    expect(data.transfer_number).toBe('+15551234567');
    expect(res._body.instructions as string).toContain('+15551234567');
    expect(res._body.instructions as string).toContain('Transferring to');
  });

  // 2. No tenant_settings row → transfer_number null, instructions say no number configured
  it('returns null transfer_number when no escalation settings exist', async () => {
    const db = makeDb(null);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(
      makeReq(makePayload({ reason: 'Caller was disconnected unexpectedly' })),
    )) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    const data = res._body.data as Record<string, unknown>;
    expect(data.transfer_number).toBeNull();
    expect(res._body.instructions as string).toContain('No transfer number configured');
  });

  // 3. Urgent keyword in reason → [URGENT] prefix prepended to instructions
  it('prepends [URGENT] when the reason matches the emergency urgency keyword', async () => {
    const db = makeDb({
      escalation_phone: '+15559876543',
      emergency_urgency_keyword: 'emergency',
    });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(
      makeReq(makePayload({ reason: 'There is an emergency with the HVAC system' })),
    )) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect((res._body.instructions as string).startsWith('[URGENT]')).toBe(true);
  });
});
