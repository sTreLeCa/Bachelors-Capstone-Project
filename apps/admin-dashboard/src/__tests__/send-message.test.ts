import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Module mocks ──────────────────────────────────────────────────────────────

vi.mock('@repo/retell', () => ({
  verifyRetellSignature: vi.fn(() => true),
  withIdempotency: vi.fn(),
}));

vi.mock('@repo/twilio', () => ({
  sendSms: vi.fn().mockResolvedValue(undefined),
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

import { POST } from '../app/api/voice/tool/send-message/route';
import { verifyRetellSignature, withIdempotency } from '@repo/retell';
import { writeAudit } from '@repo/core';
import { createServiceClient } from '@repo/db';
import type { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

const TENANT_ID = 'tenant-uuid-001';
const CALL_ID = 'call_abc123';
const CONTACT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000011';
const TPL_DB_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-000000000022';
const MESSAGE_ID = 'cccccccc-cccc-cccc-cccc-000000000033';

type FakeResponse = { _body: Record<string, unknown>; _status: number };

const FULL_ARGS = {
  contact_id: CONTACT_ID,
  template_id: 'appt-reminder',
  channel: 'sms',
  payload: { name: 'Jane', date: 'Monday at 10am' },
};

function makePayload(args: Record<string, unknown> = FULL_ARGS) {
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

function makeDb(
  template: { id: string; body: string } | null,
  messageId = MESSAGE_ID,
  contactPhone = '+15120001234',
) {
  // Template query chain: .select().eq().eq().eq().maybeSingle()
  const tplMaybeSingle = vi.fn().mockResolvedValue({ data: template, error: null });
  const tplEq3 = vi.fn().mockReturnValue({ maybeSingle: tplMaybeSingle });
  const tplEq2 = vi.fn().mockReturnValue({ eq: tplEq3 });
  const tplEq1 = vi.fn().mockReturnValue({ eq: tplEq2 });
  const tplSelect = vi.fn().mockReturnValue({ eq: tplEq1 });

  // Message insert chain: .insert().select().single()
  const msgSingle = vi.fn().mockResolvedValue({ data: { id: messageId }, error: null });
  const msgSelect = vi.fn().mockReturnValue({ single: msgSingle });
  const msgInsert = vi.fn().mockReturnValue({ select: msgSelect });

  // Message update chain (status reconciliation on Twilio error): .update().eq()
  const msgUpdateEq = vi.fn().mockResolvedValue({ error: null });
  const msgUpdate = vi.fn().mockReturnValue({ eq: msgUpdateEq });

  // Contacts query chain: .select().eq().eq().maybeSingle()
  const contactMaybe = vi.fn().mockResolvedValue({
    data: { phone_number: contactPhone },
    error: null,
  });
  const contactEq2 = vi.fn().mockReturnValue({ maybeSingle: contactMaybe });
  const contactEq1 = vi.fn().mockReturnValue({ eq: contactEq2 });
  const contactSelect = vi.fn().mockReturnValue({ eq: contactEq1 });

  // Tenants query chain: .select().eq().maybeSingle()
  const tenantMaybe = vi.fn().mockResolvedValue({
    data: { phone: '+15125550100' },
    error: null,
  });
  const tenantEq = vi.fn().mockReturnValue({ maybeSingle: tenantMaybe });
  const tenantSelect = vi.fn().mockReturnValue({ eq: tenantEq });

  const from = vi.fn().mockImplementation((table: string) => {
    if (table === 'message_templates') return { select: tplSelect };
    if (table === 'messages') return { insert: msgInsert, update: msgUpdate };
    if (table === 'contacts') return { select: contactSelect };
    if (table === 'tenants') return { select: tenantSelect };
    return {};
  });

  return { from, _mocks: { tplMaybeSingle, msgInsert } };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/voice/tool/send-message', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    vi.mocked(writeAudit).mockResolvedValue(undefined);
    vi.mocked(withIdempotency).mockImplementation(async (_db, _key, _tid, fn) => ({
      result: await fn(),
      cached: false,
    }));
  });

  // 1. Happy path — template found, {{variables}} substituted, message row inserted
  it('substitutes template variables and returns message_id on success', async () => {
    const templateBody = 'Hi {{name}}, your appointment is on {{date}}.';
    const db = makeDb({ id: TPL_DB_ID, body: templateBody });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    const data = res._body.data as Record<string, unknown>;
    expect(data.message_id).toBe(MESSAGE_ID);

    // Verify the substituted body was passed to the messages insert
    const [insertPayload] = db._mocks.msgInsert.mock.calls[0] as [Record<string, unknown>];
    expect(insertPayload.body).toBe('Hi Jane, your appointment is on Monday at 10am.');
    expect(insertPayload.status).toBe('pending');
    expect(insertPayload.contact_id).toBe(CONTACT_ID);
    expect(insertPayload.template_id).toBe(TPL_DB_ID);
  });

  // 2. Template not found → buildFail returned, no message row inserted
  it('returns a fail response when the template slug is not found', async () => {
    const db = makeDb(null);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('fail');
    expect(db._mocks.msgInsert).not.toHaveBeenCalled();
  });

  // 3. Idempotent retry — cached result returned, no DB queries executed
  it('returns the cached result on a duplicate call without re-querying the DB', async () => {
    const cached = {
      status: 'success' as const,
      next_action: 'confirm' as const,
      instructions: 'Message queued for delivery.',
      data: { message_id: 'cached-msg-uuid' },
    };
    vi.mocked(withIdempotency).mockResolvedValue({ result: cached, cached: true });

    const db = makeDb({ id: TPL_DB_ID, body: 'Hi {{name}}.' });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._body as unknown).toEqual(cached);
    expect(db._mocks.tplMaybeSingle).not.toHaveBeenCalled();
    expect(db._mocks.msgInsert).not.toHaveBeenCalled();
    expect(writeAudit).not.toHaveBeenCalled();
  });
});
