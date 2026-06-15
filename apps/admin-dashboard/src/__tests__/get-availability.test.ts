import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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

// Deterministic slot tokens for test assertions
vi.mock('@/lib/slot-token', () => ({
  signSlotId: vi.fn((_tid: string, start: string) => `tok:${start}`),
  verifySlotId: vi.fn(() => true),
}));

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import { POST } from '../app/api/voice/tool/get-availability/route';
import { verifyRetellSignature } from '@repo/retell';
import { writeAudit } from '@repo/core';
import { createServiceClient } from '@repo/db';
import type { NextRequest } from 'next/server';

// ── Helpers ───────────────────────────────────────────────────────────────────

const TENANT_ID = 'tenant-uuid-001';
const CALL_ID = 'call_abc123';

// 2025-03-10 = Monday, 2025-03-09 = Sunday (UTC)
const MONDAY = '2025-03-10';
const SUNDAY = '2025-03-09';

type FakeResponse = { _body: Record<string, unknown>; _status: number };
type SlotShape = { slot_id: string; start: string; end: string };

function makePayload(args: Record<string, unknown>) {
  return JSON.stringify({
    call: { call_id: CALL_ID, metadata: { tenant_id: TENANT_ID } },
    args,
  });
}

function defaultArgs(
  overrides: Partial<{
    date: string;
    urgency: string;
    job_type: string;
  }> = {},
) {
  const date = overrides.date ?? MONDAY;
  return {
    date_range: { start: `${date}T00:00:00+00:00`, end: `${date}T23:59:59+00:00` },
    job_type: overrides.job_type ?? 'HVAC Tune-Up',
    urgency: overrides.urgency ?? 'routine',
  };
}

function makeReq(body: string, sig = 'valid-sig') {
  return {
    text: () => Promise.resolve(body),
    headers: { get: (name: string) => (name === 'x-retell-signature' ? sig : null) },
  } as unknown as NextRequest;
}

interface DbConfig {
  service: { duration_minutes: number; buffer_minutes: number } | null;
  businessHours: {
    day_of_week: number;
    open_time: string;
    close_time: string;
    is_closed: boolean;
  }[];
  holidays: { date: string }[];
  appointments: { start_time: string; end_time: string }[];
  tenantSettings?: { booking_rules: unknown } | null;
}

function makeDb(cfg: DbConfig) {
  // services: two possible chains:
  //   .select().eq(tenant).ilike(name).maybeSingle()          — primary
  //   .select().eq(tenant).eq(is_active).limit(1).maybeSingle() — fallback
  const svcMaybe = vi.fn().mockResolvedValue({ data: cfg.service });
  const svcLimit = vi.fn().mockReturnValue({ maybeSingle: svcMaybe });
  const svcEqActive = vi.fn().mockReturnValue({ limit: svcLimit });
  const svcIlike = vi.fn().mockReturnValue({ maybeSingle: svcMaybe });
  const svcEqTenant = vi.fn().mockReturnValue({ ilike: svcIlike, eq: svcEqActive });
  const svcSelect = vi.fn().mockReturnValue({ eq: svcEqTenant });

  // business_hours: .select().eq()  (terminal — no maybeSingle)
  const bhEq = vi.fn().mockResolvedValue({ data: cfg.businessHours });
  const bhSelect = vi.fn().mockReturnValue({ eq: bhEq });

  // holiday_closures: .select().eq().gte().lte()
  const holLte = vi.fn().mockResolvedValue({ data: cfg.holidays });
  const holGte = vi.fn().mockReturnValue({ lte: holLte });
  const holEq = vi.fn().mockReturnValue({ gte: holGte });
  const holSelect = vi.fn().mockReturnValue({ eq: holEq });

  // appointments: .select().eq().lt().gt()
  const apptGt = vi.fn().mockResolvedValue({ data: cfg.appointments });
  const apptLt = vi.fn().mockReturnValue({ gt: apptGt });
  const apptEq = vi.fn().mockReturnValue({ lt: apptLt });
  const apptSelect = vi.fn().mockReturnValue({ eq: apptEq });

  // tenant_settings: .select().eq().maybeSingle()
  const settingsMaybe = vi.fn().mockResolvedValue({ data: cfg.tenantSettings ?? null });
  const settingsEq = vi.fn().mockReturnValue({ maybeSingle: settingsMaybe });
  const settingsSelect = vi.fn().mockReturnValue({ eq: settingsEq });

  const from = vi.fn().mockImplementation((table: string) => {
    switch (table) {
      case 'services':
        return { select: svcSelect };
      case 'business_hours':
        return { select: bhSelect };
      case 'holiday_closures':
        return { select: holSelect };
      case 'appointments':
        return { select: apptSelect };
      case 'tenant_settings':
        return { select: settingsSelect };
      default:
        return {};
    }
  });

  return { from };
}

const SVC_60_0 = { duration_minutes: 60, buffer_minutes: 0 };
const SVC_60_15 = { duration_minutes: 60, buffer_minutes: 15 };
const HOURS_MON: DbConfig['businessHours'][0] = {
  day_of_week: 1,
  open_time: '08:00',
  close_time: '18:00',
  is_closed: false,
};
const HOURS_SUN_CLOSED: DbConfig['businessHours'][0] = {
  day_of_week: 0,
  open_time: '08:00',
  close_time: '18:00',
  is_closed: true,
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/voice/tool/get-availability', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyRetellSignature).mockReturnValue(true);
    vi.mocked(writeAudit).mockResolvedValue(undefined);
    // Pin "now" before the fixed test dates so the route's future-slot filter
    // (start > Date.now()) keeps the 2025-03-10 slots.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-03-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // 1. Unknown job_type (service not found) → 200 + fail
  it('returns 200 + fail when the service name has no matching row', async () => {
    vi.mocked(createServiceClient).mockReturnValue(
      makeDb({ service: null, businessHours: [], holidays: [], appointments: [] }) as never,
    );

    const res = (await POST(makeReq(makePayload(defaultArgs())))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('fail');
  });

  // 2. Open Monday, no conflicts → returns up to 6 slots
  it('returns 6 slots for an open day with no existing appointments', async () => {
    vi.mocked(createServiceClient).mockReturnValue(
      makeDb({
        service: SVC_60_0,
        businessHours: [HOURS_MON],
        holidays: [],
        appointments: [],
      }) as never,
    );

    const res = (await POST(makeReq(makePayload(defaultArgs())))) as unknown as FakeResponse;

    expect(res._status).toBe(200);
    expect(res._body.status).toBe('success');
    expect(res._body.next_action).toBe('offer_slots');
    const slots = (res._body.data as { slots: SlotShape[] }).slots;
    expect(slots).toHaveLength(6);
    // First slot starts at 08:00 UTC
    expect(slots[0].start).toBe('2025-03-10T08:00:00.000Z');
    expect(typeof slots[0].slot_id).toBe('string');
  });

  // 3. Appointment + 15-min buffer shrinks free windows
  it('excludes the buffer zones around existing appointments', async () => {
    vi.mocked(createServiceClient).mockReturnValue(
      makeDb({
        service: SVC_60_15,
        businessHours: [HOURS_MON],
        holidays: [],
        appointments: [
          { start_time: '2025-03-10T10:00:00.000Z', end_time: '2025-03-10T11:00:00.000Z' },
        ],
      }) as never,
    );

    const res = (await POST(makeReq(makePayload(defaultArgs())))) as unknown as FakeResponse;

    const slots = (res._body.data as { slots: SlotShape[] }).slots;
    const busyWindowStart = new Date('2025-03-10T09:45:00Z').getTime();
    const busyWindowEnd = new Date('2025-03-10T11:15:00Z').getTime();

    const inBusy = slots.filter((s) => {
      const t = new Date(s.start).getTime();
      return t >= busyWindowStart && t < busyWindowEnd;
    });
    expect(inBusy).toHaveLength(0);

    // First slot is before the appointment (08:00)
    expect(slots[0].start).toBe('2025-03-10T08:00:00.000Z');
    // Second slot jumps to after the buffer (11:15)
    expect(slots[1].start).toBe('2025-03-10T11:15:00.000Z');
  });

  // 4. Holiday → no slots
  it('returns 0 slots when the requested date is in holiday_closures', async () => {
    vi.mocked(createServiceClient).mockReturnValue(
      makeDb({
        service: SVC_60_0,
        businessHours: [HOURS_MON],
        holidays: [{ date: MONDAY }],
        appointments: [],
      }) as never,
    );

    const res = (await POST(makeReq(makePayload(defaultArgs())))) as unknown as FakeResponse;

    const slots = (res._body.data as { slots: SlotShape[] }).slots;
    expect(slots).toHaveLength(0);
  });

  // 5. Sunday with is_closed = true → no slots
  it('returns 0 slots when business_hours marks the day as closed', async () => {
    vi.mocked(createServiceClient).mockReturnValue(
      makeDb({
        service: SVC_60_0,
        businessHours: [HOURS_SUN_CLOSED],
        holidays: [],
        appointments: [],
      }) as never,
    );

    const res = (await POST(
      makeReq(makePayload(defaultArgs({ date: SUNDAY }))),
    )) as unknown as FakeResponse;

    const slots = (res._body.data as { slots: SlotShape[] }).slots;
    expect(slots).toHaveLength(0);
  });

  // 6. Emergency urgency → includes emergency_slots from tenant_settings
  it('includes emergency_slots when urgency is emergency and no regular slots exist', async () => {
    const eSlot = { start: '2025-03-10T07:00:00.000Z', end: '2025-03-10T08:00:00.000Z' };
    vi.mocked(createServiceClient).mockReturnValue(
      makeDb({
        service: SVC_60_0,
        businessHours: [], // no regular hours → 0 regular slots
        holidays: [],
        appointments: [],
        tenantSettings: { booking_rules: { emergency_slots: [eSlot] } },
      }) as never,
    );

    const res = (await POST(
      makeReq(makePayload(defaultArgs({ urgency: 'emergency' }))),
    )) as unknown as FakeResponse;

    const slots = (res._body.data as { slots: SlotShape[] }).slots;
    expect(slots.length).toBeGreaterThan(0);
    expect(slots.some((s) => s.start === eSlot.start)).toBe(true);
  });

  // 7. A stale (past-dated) window is shifted forward to "now" by the server clock
  it('shifts a past-dated window forward so it still returns future slots', async () => {
    vi.setSystemTime(new Date('2025-03-10T00:00:00Z')); // Monday 00:00 UTC
    vi.mocked(createServiceClient).mockReturnValue(
      makeDb({
        service: SVC_60_0,
        businessHours: [HOURS_MON],
        holidays: [],
        appointments: [],
      }) as never,
    );

    // Caller window is entirely in the past (the agent had a stale "today").
    const res = (await POST(
      makeReq(
        makePayload({
          date_range: { start: '2025-03-01T00:00:00+00:00', end: '2025-03-08T00:00:00+00:00' },
          job_type: 'HVAC Tune-Up',
          urgency: 'routine',
        }),
      ),
    )) as unknown as FakeResponse;

    const slots = (res._body.data as { slots: SlotShape[] }).slots;
    expect(slots.length).toBeGreaterThan(0);
    expect(slots[0].start).toBe('2025-03-10T08:00:00.000Z');
  });
});
