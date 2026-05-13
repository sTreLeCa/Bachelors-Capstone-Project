import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Module mocks (hoisted above imports by Vitest) ────────────────────────────

vi.mock('@repo/retell', () => ({
  verifyRetellSignature: vi.fn(() => true),
  withIdempotency: vi.fn(),
}));

// Partial mock: keep real buildSuccess, buildFail, normalizePhone, LookupCustomerInput.
// Only mock writeAudit to prevent real DB writes.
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

// ── Imports (after mocks) ──────────────────────────────────────────────────────

import { POST } from '../app/api/voice/tool/lookup-customer/route';
import { verifyRetellSignature } from '@repo/retell';
import { writeAudit } from '@repo/core';
import { createServiceClient } from '@repo/db';
import type { NextRequest } from 'next/server';

// ── Helpers ────────────────────────────────────────────────────────────────────

const TENANT_ID = 'tenant-uuid-001';
const CALL_ID = 'call_abc123';

type FakeResponse = { _body: Record<string, unknown>; _status: number };

function makePayload(args: Record<string, unknown> = { phone: '5551234567' }) {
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

interface ContactRow {
  id: string;
  full_name: string;
  do_not_book: boolean;
}

function makeDb(contactRow: ContactRow | null, apptRow: { start_time: string } | null = null) {
  // contacts query chain: .select().eq().eq().maybeSingle()
  const contactsMaybeSingle = vi.fn().mockResolvedValue({ data: contactRow });
  const contactsEqPhone = vi.fn().mockReturnValue({ maybeSingle: contactsMaybeSingle });
  const contactsEqTenant = vi.fn().mockReturnValue({ eq: contactsEqPhone });
  const contactsSelect = vi.fn().mockReturnValue({ eq: contactsEqTenant });

  // appointments query chain: .select().eq().eq().order().limit().maybeSingle()
  const apptsMaybeSingle = vi.fn().mockResolvedValue({ data: apptRow });
  const apptsLimit = vi.fn().mockReturnValue({ maybeSingle: apptsMaybeSingle });
  const apptsOrder = vi.fn().mockReturnValue({ limit: apptsLimit });
  const apptsEqContact = vi.fn().mockReturnValue({ order: apptsOrder });
  const apptsEqTenant = vi.fn().mockReturnValue({ eq: apptsEqContact });
  const apptsSelect = vi.fn().mockReturnValue({ eq: apptsEqTenant });

  const from = vi.fn().mockImplementation((table: string) => {
    if (table === 'contacts') return { select: contactsSelect };
    if (table === 'appointments') return { select: apptsSelect };
    return {};
  });

  return { from };
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('POST /api/voice/tool/lookup-customer', () => {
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

  // 2. Missing tenant_id
  it('returns 200 + fail when tenant_id is absent from the payload', async () => {
    vi.mocked(createServiceClient).mockReturnValue(makeDb(null) as never);
    const body = JSON.stringify({ call: { call_id: CALL_ID }, args: { phone: '5551234567' } });

    const res = (await POST(makeReq(body))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('fail');
  });

  // 3. Invalid phone (cannot be normalized)
  it('returns 200 + fail when the phone cannot be normalized to E.164', async () => {
    vi.mocked(createServiceClient).mockReturnValue(makeDb(null) as never);

    const res = (await POST(
      makeReq(makePayload({ phone: 'not-a-phone' })),
    )) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('fail');
  });

  // 4. New caller
  it('returns 200 + success with is_new: true when no contact is found', async () => {
    vi.mocked(createServiceClient).mockReturnValue(makeDb(null) as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    expect((res._body.data as Record<string, unknown>).is_new).toBe(true);
    expect((res._body.data as Record<string, unknown>).phone).toBe('+15551234567');
  });

  // 5. Returning caller (with a past appointment)
  it('returns 200 + success with contact details for a returning caller', async () => {
    const contact: ContactRow = { id: 'contact-uuid-1', full_name: 'Jane Doe', do_not_book: false };
    const appt = { start_time: '2025-03-10T09:00:00Z' };
    vi.mocked(createServiceClient).mockReturnValue(makeDb(contact, appt) as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    const data = res._body.data as Record<string, unknown>;
    expect(data.is_new).toBe(false);
    expect(data.contact_id).toBe('contact-uuid-1');
    expect(data.name).toBe('Jane Doe');
    expect(data.last_service_date).toBe('2025-03-10T09:00:00Z');
  });

  // 6. Blocked caller (do_not_book: true)
  it('returns 200 + fail with data.do_not_book: true for a blocked caller', async () => {
    const contact: ContactRow = { id: 'contact-uuid-2', full_name: 'Bad Actor', do_not_book: true };
    vi.mocked(createServiceClient).mockReturnValue(makeDb(contact) as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('fail');
    expect(res._body.next_action).toBe('escalate');
    expect((res._body.data as Record<string, unknown>).do_not_book).toBe(true);
  });

  // 7. p95 latency under 200ms (mocked — measures pure JS/async overhead)
  it('p95 response time is under 200ms', async () => {
    const contact: ContactRow = { id: 'c1', full_name: 'Speed Test', do_not_book: false };
    vi.mocked(createServiceClient).mockReturnValue(makeDb(contact) as never);

    const RUNS = 20;
    const times: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const start = performance.now();
      await POST(makeReq(makePayload()));
      times.push(performance.now() - start);
    }

    times.sort((a, b) => a - b);
    const p95 = times[Math.ceil(0.95 * RUNS) - 1]!;
    expect(p95).toBeLessThan(200);
  });
});
