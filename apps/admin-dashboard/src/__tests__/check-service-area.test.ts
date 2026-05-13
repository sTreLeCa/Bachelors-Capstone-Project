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

import { POST } from '../app/api/voice/tool/check-service-area/route';
import { verifyRetellSignature } from '@repo/retell';
import { writeAudit } from '@repo/core';
import { createServiceClient } from '@repo/db';
import type { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

const TENANT_ID = 'tenant-uuid-001';
const CALL_ID = 'call_abc123';

type FakeResponse = { _body: Record<string, unknown>; _status: number };

function makePayload(args: Record<string, unknown> = { zip: '90210' }) {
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

function makeDb(
  areaRow: { id: string } | null,
  tenantRow: { referral_message: string | null } | null = { referral_message: null },
) {
  // service_areas: .select().eq('tenant_id').eq('zip_code').maybeSingle()
  const areaMaybeSingle = vi.fn().mockResolvedValue({ data: areaRow });
  const areaEqZip = vi.fn().mockReturnValue({ maybeSingle: areaMaybeSingle });
  const areaEqTenant = vi.fn().mockReturnValue({ eq: areaEqZip });
  const areaSelect = vi.fn().mockReturnValue({ eq: areaEqTenant });

  // tenant_settings: .select().eq('tenant_id').maybeSingle()
  const tenantMaybeSingle = vi.fn().mockResolvedValue({ data: tenantRow });
  const tenantEq = vi.fn().mockReturnValue({ maybeSingle: tenantMaybeSingle });
  const tenantSelect = vi.fn().mockReturnValue({ eq: tenantEq });

  const from = vi.fn().mockImplementation((table: string) => {
    if (table === 'service_areas') return { select: areaSelect };
    if (table === 'tenant_settings') return { select: tenantSelect };
    return {};
  });

  return { from };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/voice/tool/check-service-area', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    vi.mocked(writeAudit).mockResolvedValue(undefined);
  });

  // 1. Signature failure
  it('returns 401 when signature verification fails', async () => {
    vi.mocked(verifyRetellSignature).mockReturnValue(false);
    vi.mocked(createServiceClient).mockReturnValue(makeDb(null) as never);

    const res = (await POST(makeReq(makePayload(), 'bad-sig'))) as unknown as FakeResponse;

    expect(res._status).toBe(401);
    expect(res._body).toEqual({ error: 'unauthorized' });
  });

  // 2. In-area ZIP
  it('returns success with eligible:true and next_action:continue_intake for a covered ZIP', async () => {
    vi.mocked(createServiceClient).mockReturnValue(makeDb({ id: 'area-uuid-1' }) as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    expect(res._body.next_action).toBe('continue_intake');
    const data = res._body.data as Record<string, unknown>;
    expect(data.eligible).toBe(true);
    expect(data.zip).toBe('90210');
  });

  // 3. Out-of-area with referral message
  it('returns not_eligible with referral_message when tenant has one configured', async () => {
    vi.mocked(createServiceClient).mockReturnValue(
      makeDb(null, { referral_message: 'Call City HVAC at 555-9999' }) as never,
    );

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('not_eligible');
    expect(res._body.next_action).toBe('decline_politely');
    const data = res._body.data as Record<string, unknown>;
    expect(data.eligible).toBe(false);
    expect(data.referral_message).toBe('Call City HVAC at 555-9999');
    expect(res._body.instructions).toContain('Call City HVAC at 555-9999');
  });

  // 4. Out-of-area without referral message
  it('returns not_eligible with referral_message:null when tenant has none', async () => {
    vi.mocked(createServiceClient).mockReturnValue(
      makeDb(null, { referral_message: null }) as never,
    );

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('not_eligible');
    const data = res._body.data as Record<string, unknown>;
    expect(data.eligible).toBe(false);
    expect(data.referral_message).toBeNull();
  });

  // 5. Missing / invalid ZIP fails Zod validation → 200 + fail
  it('returns 200 + fail when zip is missing or not 5 digits', async () => {
    vi.mocked(createServiceClient).mockReturnValue(makeDb(null) as never);

    const res = (await POST(makeReq(makePayload({ zip: 'ABCDE' })))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('fail');
  });
});
