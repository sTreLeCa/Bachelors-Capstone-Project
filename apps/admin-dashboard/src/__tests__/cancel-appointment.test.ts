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

import { POST } from '../app/api/voice/tool/cancel-appointment/route';
import { verifyRetellSignature, withIdempotency } from '@repo/retell';
import { writeAudit } from '@repo/core';
import { createServiceClient } from '@repo/db';
import type { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

const TENANT_ID = 'tenant-uuid-001';
const CALL_ID = 'call_abc123';
const APPT_ID = 'eeeeeeee-eeee-eeee-eeee-000000000055';
const RUN_ID = 'dddddddd-dddd-dddd-dddd-000000000044';

type FakeResponse = { _body: Record<string, unknown>; _status: number };

interface ApptRow {
  id: string;
  status: string;
  cancelled_at: string | null;
}

const FULL_ARGS = {
  appointment_id: APPT_ID,
  reason: 'Caller requested cancellation during the call.',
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

function makeDb(apptRow: ApptRow | null, workflowRunIds: string[] = []) {
  // appointments SELECT: .select().eq('tenant_id').eq('id').maybySingle()
  const apptMaybeSingle = vi.fn().mockResolvedValue({ data: apptRow, error: null });
  const selectEq2 = vi.fn().mockReturnValue({ maybeSingle: apptMaybeSingle });
  const selectEq1 = vi.fn().mockReturnValue({ eq: selectEq2 });
  const apptSelect = vi.fn().mockReturnValue({ eq: selectEq1 });

  // appointments UPDATE: .update().eq('tenant_id').eq('id') → awaited directly
  const updateEq2 = vi.fn().mockResolvedValue({ error: null });
  const updateEq1 = vi.fn().mockReturnValue({ eq: updateEq2 });
  const apptUpdate = vi.fn().mockReturnValue({ eq: updateEq1 });

  // scheduled_jobs INSERT (calendar delete — fire-and-forget)
  const jobsInsert = vi.fn().mockResolvedValue({ error: null });

  // scheduled_jobs UPDATE (workflow chain — runs inside .then() callback)
  const jobsUpdateIn = vi.fn().mockResolvedValue({ error: null });
  const jobsUpdateEq2 = vi.fn().mockReturnValue({ in: jobsUpdateIn });
  const jobsUpdateEq1 = vi.fn().mockReturnValue({ eq: jobsUpdateEq2 });
  const jobsUpdate = vi.fn().mockReturnValue({ eq: jobsUpdateEq1 });

  // workflow_runs SELECT: .select().eq().eq().eq() → last eq is a Promise (.then() target)
  const wfData = workflowRunIds.map((id) => ({ id }));
  const wfEq3 = vi.fn().mockResolvedValue({ data: wfData, error: null });
  const wfEq2 = vi.fn().mockReturnValue({ eq: wfEq3 });
  const wfEq1 = vi.fn().mockReturnValue({ eq: wfEq2 });
  const wfSelect = vi.fn().mockReturnValue({ eq: wfEq1 });

  const from = vi.fn().mockImplementation((table: string) => {
    switch (table) {
      case 'appointments':
        return { select: apptSelect, update: apptUpdate };
      case 'scheduled_jobs':
        return { insert: jobsInsert, update: jobsUpdate };
      case 'workflow_runs':
        return { select: wfSelect };
      default:
        return {};
    }
  });

  return { from, _mocks: { apptMaybeSingle, apptUpdate, jobsInsert, jobsUpdate } };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/voice/tool/cancel-appointment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    vi.mocked(writeAudit).mockResolvedValue(undefined);
    vi.mocked(withIdempotency).mockImplementation(async (_db, _key, _tid, fn) => ({
      result: await fn(),
      cached: false,
    }));
  });

  // 1. Happy path — appointment cancelled, calendar job enqueued, workflow jobs cancelled
  it('cancels the appointment, enqueues a calendar delete job, and suppresses workflow jobs', async () => {
    const db = makeDb({ id: APPT_ID, status: 'confirmed', cancelled_at: null }, [RUN_ID]);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;
    // Flush the microtask queue so the fire-and-forget .then() callbacks execute
    await Promise.resolve();

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    expect(res._body.next_action).toBe('confirm');
    const data = res._body.data as Record<string, unknown>;
    expect(data.appointment_id).toBe(APPT_ID);
    expect(typeof data.cancelled_at).toBe('string');

    // Cancellation fields written to appointments
    expect(db._mocks.apptUpdate).toHaveBeenCalledOnce();
    const [updatePayload] = db._mocks.apptUpdate.mock.calls[0] as [Record<string, unknown>];
    expect(updatePayload.status).toBe('cancelled');
    expect(updatePayload.cancellation_reason).toBe(FULL_ARGS.reason);
    expect(typeof updatePayload.cancelled_at).toBe('string');

    // Calendar delete job enqueued
    expect(db._mocks.jobsInsert).toHaveBeenCalledOnce();
    const [insertPayload] = db._mocks.jobsInsert.mock.calls[0] as [Record<string, unknown>];
    expect(insertPayload.job_type).toBe('cancel_calendar_event');
    expect((insertPayload.payload as Record<string, unknown>).appointment_id).toBe(APPT_ID);

    // Workflow reminder jobs suppressed
    expect(db._mocks.jobsUpdate).toHaveBeenCalledOnce();
  });

  // 2. Already cancelled — returns success immediately without re-writing DB (idempotent)
  it('returns success without re-cancelling when the appointment is already cancelled', async () => {
    const ALREADY_CANCELLED_AT = '2026-01-15T10:00:00.000Z';
    const db = makeDb({ id: APPT_ID, status: 'cancelled', cancelled_at: ALREADY_CANCELLED_AT });
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    const data = res._body.data as Record<string, unknown>;
    expect(data.cancelled_at).toBe(ALREADY_CANCELLED_AT);

    expect(db._mocks.apptUpdate).not.toHaveBeenCalled();
    expect(db._mocks.jobsInsert).not.toHaveBeenCalled();
  });

  // 3. Wrong tenant — appointment filtered out by tenant_id guard, returns fail
  it('returns fail when the appointment belongs to a different tenant (tenant isolation)', async () => {
    // DB returns null because .eq('tenant_id', TENANT_A) filters out TENANT_B's appointment
    const db = makeDb(null);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const res = (await POST(makeReq(makePayload()))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('fail');
    expect(db._mocks.apptUpdate).not.toHaveBeenCalled();
  });

  // 4. Appointment not found — unknown appointment_id returns fail
  it('returns fail when the appointment_id does not exist', async () => {
    const db = makeDb(null);
    vi.mocked(createServiceClient).mockReturnValue(db as never);

    const args = {
      appointment_id: 'ffffffff-ffff-ffff-ffff-000000000099',
      reason: 'Test reason',
    };
    const res = (await POST(makeReq(makePayload(args)))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('fail');
    expect(res._body.next_action).toBe('escalate');
  });
});
