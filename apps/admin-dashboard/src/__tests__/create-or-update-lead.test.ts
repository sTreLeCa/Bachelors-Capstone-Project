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

import { POST } from '../app/api/voice/tool/create-or-update-lead/route';
import { verifyRetellSignature, withIdempotency } from '@repo/retell';
import { writeAudit } from '@repo/core';
import { createServiceClient } from '@repo/db';
import type { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

const TENANT_ID = 'tenant-uuid-001';
const CALL_ID = 'call_abc123';

type FakeResponse = { _body: Record<string, unknown>; _status: number };

const VALID_ARGS = {
  phone: '5551234567',
  full_name: 'Jane Doe',
  problem: 'AC not cooling',
  urgency: 'routine',
};

function makePayload(args: Record<string, unknown> = VALID_ARGS) {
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

interface ContactRow {
  id: string;
  full_name: string | null;
  address: string | null;
}

function makeDb(cfg: {
  existingContact: ContactRow | null;
  insertedContactId?: string;
  insertedLeadId?: string;
}) {
  // contacts SELECT: .select().eq().eq().maybeSingle()
  const contactMaybe = vi.fn().mockResolvedValue({ data: cfg.existingContact });
  const contactEqPhone = vi.fn().mockReturnValue({ maybeSingle: contactMaybe });
  const contactEqTenant = vi.fn().mockReturnValue({ eq: contactEqPhone });
  const contactSelect = vi.fn().mockReturnValue({ eq: contactEqTenant });

  // contacts UPDATE: .update().eq()
  const contactUpdateEq = vi.fn().mockResolvedValue({ error: null });
  const contactUpdate = vi.fn().mockReturnValue({ eq: contactUpdateEq });

  // contacts INSERT: .insert().select().single()
  const contactInsertSingle = vi.fn().mockResolvedValue({
    data: { id: cfg.insertedContactId ?? 'inserted-contact-uuid' },
  });
  const contactInsertSelect = vi.fn().mockReturnValue({ single: contactInsertSingle });
  const contactInsert = vi.fn().mockReturnValue({ select: contactInsertSelect });

  // leads INSERT: .insert().select().single()
  const leadSingle = vi.fn().mockResolvedValue({
    data: { id: cfg.insertedLeadId ?? 'inserted-lead-uuid' },
  });
  const leadSelect = vi.fn().mockReturnValue({ single: leadSingle });
  const leadInsert = vi.fn().mockReturnValue({ select: leadSelect });

  const from = vi.fn().mockImplementation((table: string) => {
    if (table === 'contacts')
      return { select: contactSelect, update: contactUpdate, insert: contactInsert };
    if (table === 'leads') return { insert: leadInsert };
    return {};
  });

  return { from, _mocks: { contactUpdate, contactInsert, leadInsert } };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/voice/tool/create-or-update-lead', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    vi.mocked(writeAudit).mockResolvedValue(undefined);
    // Default: transparent cache miss — execute handler
    vi.mocked(withIdempotency).mockImplementation(async (_db, _key, _tid, fn) => ({
      result: await fn(),
      cached: false,
    }));
  });

  // 1. New caller → inserts contact + lead
  it('inserts a new contact and lead for a first-time caller', async () => {
    const db = makeDb({ existingContact: null });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    const data = res._body.data as Record<string, unknown>;
    expect(data.contact_id).toBe('inserted-contact-uuid');
    expect(data.lead_id).toBe('inserted-lead-uuid');
    expect(db._mocks.contactInsert).toHaveBeenCalledOnce();
    expect(db._mocks.contactUpdate).not.toHaveBeenCalled();
    expect(db._mocks.leadInsert).toHaveBeenCalledOnce();
  });

  // 2. Returning caller — null full_name → patched; non-null full_name → left alone
  it('patches only null fields on an existing contact and never overwrites populated fields', async () => {
    const db = makeDb({
      existingContact: { id: 'existing-contact-uuid', full_name: null, address: null },
    });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    const data = res._body.data as Record<string, unknown>;
    expect(data.contact_id).toBe('existing-contact-uuid');
    expect(db._mocks.contactInsert).not.toHaveBeenCalled();
    expect(db._mocks.contactUpdate).toHaveBeenCalledOnce();
    const [updatePayload] = db._mocks.contactUpdate.mock.calls[0] as [Record<string, unknown>];
    expect(updatePayload.full_name).toBe('Jane Doe');

    // Run again with existing full_name set → no update
    const db2 = makeDb({
      existingContact: { id: 'existing-contact-uuid', full_name: 'Already Set', address: null },
    });
    vi.mocked(createServiceClient).mockReturnValue(db2 as never);
    await POST(makeReq(makePayload()));
    expect(db2._mocks.contactUpdate).not.toHaveBeenCalled();
  });

  // 3. Idempotent retry → cached response returned, handler not executed
  it('returns the cached result on a duplicate call without re-inserting rows', async () => {
    const cached = {
      status: 'success' as const,
      next_action: 'confirm' as const,
      instructions: 'Lead recorded.',
      data: { lead_id: 'cached-lead-uuid', contact_id: 'cached-contact-uuid' },
    };
    vi.mocked(withIdempotency).mockResolvedValue({ result: cached, cached: true });

    const db = makeDb({ existingContact: null });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._body as unknown).toEqual(cached);
    expect(db._mocks.contactInsert).not.toHaveBeenCalled();
    expect(db._mocks.leadInsert).not.toHaveBeenCalled();
    expect(writeAudit).not.toHaveBeenCalled();
  });

  // 4. Invalid urgency → Zod validation fails → 200 + fail
  it('returns 200 + fail when urgency is not a recognised value', async () => {
    vi.mocked(createServiceClient).mockReturnValue(makeDb({ existingContact: null }) as never);

    const res = (await POST(
      makeReq(makePayload({ ...VALID_ARGS, urgency: 'low' })),
    )) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('fail');
  });
});
