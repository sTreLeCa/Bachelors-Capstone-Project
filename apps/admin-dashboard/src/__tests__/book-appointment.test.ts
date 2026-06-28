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

vi.mock('@/lib/slot-token', () => ({
  signSlotId: vi.fn((_tid: string, start: string) => `tok:${start}`),
  verifySlotId: vi.fn(),
}));

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import { POST } from '../app/api/voice/tool/book-appointment/route';
import { verifyRetellSignature, withIdempotency } from '@repo/retell';
import { writeAudit } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { verifySlotId } from '@/lib/slot-token';
import type { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

const TENANT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000001';
const CALL_ID = 'call_abc123';
const SLOT_START = '2025-03-10T08:00:00.000Z';
const SLOT_END = '2025-03-10T09:00:00.000Z';
const LEAD_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000002';
const CONTACT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000003';
const SERVICE_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000004';
const APPT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000005';

type FakeResponse = { _body: Record<string, unknown>; _status: number };

const VALID_ARGS = {
  slot_id: 'valid.tok',
  lead_id: LEAD_ID,
  job_type: 'HVAC Tune-Up',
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

interface DbConfig {
  service: {
    id: string;
    duration_minutes: number;
    buffer_minutes: number;
    is_inquiry_only: boolean;
  } | null;
  lead: { contact_id: string } | null;
  insertApptResult: { data: { id: string } | null; error: { code?: string } | null };
  reQueryHours?: {
    day_of_week: number;
    open_time: string;
    close_time: string;
    is_closed: boolean;
  }[];
  reQueryAppts?: { start_time: string; end_time: string }[];
}

function makeDb(cfg: DbConfig) {
  // services: .select().eq().ilike().maybeSingle()
  const svcMaybe = vi.fn().mockResolvedValue({ data: cfg.service });
  const svcIlikeName = vi.fn().mockReturnValue({ maybeSingle: svcMaybe });
  const svcEqTenant = vi.fn().mockReturnValue({ ilike: svcIlikeName });
  const svcSelect = vi.fn().mockReturnValue({ eq: svcEqTenant });

  // leads: .select().eq().eq().maybeSingle()
  const leadMaybe = vi.fn().mockResolvedValue({ data: cfg.lead });
  const leadEqTenant = vi.fn().mockReturnValue({ maybeSingle: leadMaybe });
  const leadEqId = vi.fn().mockReturnValue({ eq: leadEqTenant });
  const leadSelect = vi.fn().mockReturnValue({ eq: leadEqId });

  // appointments INSERT: .insert().select().single()
  const apptInsertSingle = vi.fn().mockResolvedValue(cfg.insertApptResult);
  const apptInsertSelect = vi.fn().mockReturnValue({ single: apptInsertSingle });
  const apptInsert = vi.fn().mockReturnValue({ select: apptInsertSelect });

  // appointments re-query SELECT: .select().eq().lt().gt()
  const apptReQueryGt = vi.fn().mockResolvedValue({ data: cfg.reQueryAppts ?? [] });
  const apptReQueryLt = vi.fn().mockReturnValue({ gt: apptReQueryGt });
  const apptReQueryEq = vi.fn().mockReturnValue({ lt: apptReQueryLt });
  const apptReQuerySelect = vi.fn().mockReturnValue({ eq: apptReQueryEq });

  // business_hours re-query: .select().eq()
  const bhEq = vi.fn().mockResolvedValue({ data: cfg.reQueryHours ?? [] });
  const bhSelect = vi.fn().mockReturnValue({ eq: bhEq });

  // scheduled_jobs INSERT: fire-and-forget
  const scheduledJobsInsert = vi.fn().mockResolvedValue({ error: null });

  const from = vi.fn().mockImplementation((table: string) => {
    switch (table) {
      case 'services':
        return { select: svcSelect };
      case 'leads':
        return { select: leadSelect };
      case 'appointments':
        return { insert: apptInsert, select: apptReQuerySelect };
      case 'business_hours':
        return { select: bhSelect };
      case 'scheduled_jobs':
        return { insert: scheduledJobsInsert };
      default:
        return {};
    }
  });

  return { from, _mocks: { apptInsert, scheduledJobsInsert } };
}

const DEFAULT_SERVICE = {
  id: SERVICE_ID,
  duration_minutes: 60,
  buffer_minutes: 0,
  is_inquiry_only: false,
};
const DEFAULT_LEAD = { contact_id: CONTACT_ID };

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/voice/tool/book-appointment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    vi.mocked(writeAudit).mockResolvedValue(undefined);
    vi.mocked(withIdempotency).mockImplementation(async (_db, _key, _tid, fn) => ({
      result: await fn(),
      cached: false,
    }));
    vi.mocked(verifySlotId).mockReturnValue({ valid: true, start: SLOT_START, end: SLOT_END });
  });

  // 1. Happy path → inserts appointment, fires scheduled_jobs, returns success
  it('inserts appointment and returns success for a valid slot and lead', async () => {
    const db = makeDb({
      service: DEFAULT_SERVICE,
      lead: DEFAULT_LEAD,
      insertApptResult: { data: { id: APPT_ID }, error: null },
    });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    expect(res._body.next_action).toBe('confirm');
    const data = res._body.data as Record<string, unknown>;
    expect(data.appointment_id).toBe(APPT_ID);
    expect(data.start).toBe(SLOT_START);
    expect(data.end).toBe(SLOT_END);
    expect(db._mocks.apptInsert).toHaveBeenCalledOnce();
    // 2 calls: onAppointmentBooked enqueues 4 workflow jobs (batch), book-appointment enqueues calendar sync
    expect(db._mocks.scheduledJobsInsert).toHaveBeenCalledTimes(2);
  });

  // 2. Conflict — EXCLUDE constraint fires (23P01) → re-queries slots → returns conflict
  it('returns conflict with re-queried slots when the EXCLUDE constraint fires', async () => {
    const reQueryHours = [
      { day_of_week: 1, open_time: '08:00', close_time: '18:00', is_closed: false },
    ];
    const db = makeDb({
      service: DEFAULT_SERVICE,
      lead: DEFAULT_LEAD,
      insertApptResult: { data: null, error: { code: '23P01' } },
      reQueryHours,
      reQueryAppts: [],
    });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('conflict');
    expect(res._body.next_action).toBe('offer_slots');
    const data = res._body.data as { slots: { slot_id: string; start: string; end: string }[] };
    expect(Array.isArray(data.slots)).toBe(true);
    expect(db._mocks.scheduledJobsInsert).not.toHaveBeenCalled();
  });

  // 3. Tampered slot_id → verifySlotId returns invalid → 200 + fail, no DB queries
  it('returns 200 + fail when the slot_id signature is invalid', async () => {
    vi.mocked(verifySlotId).mockReturnValue({ valid: false });

    const db = makeDb({
      service: DEFAULT_SERVICE,
      lead: DEFAULT_LEAD,
      insertApptResult: { data: { id: APPT_ID }, error: null },
    });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('fail');
    expect(res._body.next_action).toBe('offer_slots');
    expect(db._mocks.apptInsert).not.toHaveBeenCalled();
  });

  // 4. Idempotent retry → cached response returned, handler not executed
  it('returns the cached result on a duplicate call without re-inserting rows', async () => {
    const cached = {
      status: 'success' as const,
      next_action: 'confirm' as const,
      instructions: 'Appointment confirmed!',
      data: { appointment_id: 'cached-appt-uuid', start: SLOT_START, end: SLOT_END },
    };
    vi.mocked(withIdempotency).mockResolvedValue({ result: cached, cached: true });

    const db = makeDb({
      service: DEFAULT_SERVICE,
      lead: DEFAULT_LEAD,
      insertApptResult: { data: { id: APPT_ID }, error: null },
    });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._body as unknown).toEqual(cached);
    expect(db._mocks.apptInsert).not.toHaveBeenCalled();
    expect(writeAudit).not.toHaveBeenCalled();
  });
});
