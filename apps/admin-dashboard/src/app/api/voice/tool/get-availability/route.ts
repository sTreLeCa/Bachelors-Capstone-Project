import { GetAvailabilityInput, buildSuccess, buildFail } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { withVoiceTool } from '@/lib/voice-tool-handler';
import { signSlotId } from '@/lib/slot-token';

// ── Local row types ────────────────────────────────────────────────────────────

interface ServiceRow {
  duration_minutes: number;
  buffer_minutes: number;
}
interface HoursRow {
  day_of_week: number;
  open_time: string;
  close_time: string;
  is_closed: boolean;
}
interface ApptRow {
  start_time: string;
  end_time: string;
}
interface EmergencySlot {
  start: string;
  end: string;
}

// ── Time helpers ───────────────────────────────────────────────────────────────

function parseOffsetMinutes(iso: string): number {
  const m = iso.match(/([+-])(\d{2}):(\d{2})$/);
  if (!m) return 0; // 'Z' or bare UTC
  return (m[1] === '+' ? 1 : -1) * (parseInt(m[2]) * 60 + parseInt(m[3]));
}

function msToLocalDate(ms: number, offsetMin: number): string {
  return new Date(ms + offsetMin * 60_000).toISOString().slice(0, 10);
}

// All YYYY-MM-DD strings (in local time) covered by [startMs, endMs]
function localDatesInRange(startMs: number, endMs: number, offsetMin: number): string[] {
  const first = msToLocalDate(startMs, offsetMin);
  const last = msToLocalDate(endMs, offsetMin);
  const dates: string[] = [];
  let cursor = new Date(`${first}T00:00:00Z`);
  const stop = new Date(`${last}T00:00:00Z`);
  while (cursor.getTime() <= stop.getTime()) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor = new Date(cursor.getTime() + 86_400_000);
  }
  return dates;
}

// Local HH:MM time on a given date → UTC milliseconds
function localTimeToUtcMs(date: string, hhmm: string, offsetMin: number): number {
  return new Date(`${date}T${hhmm.slice(0, 5)}:00Z`).getTime() - offsetMin * 60_000;
}

// ── Interval arithmetic ────────────────────────────────────────────────────────

// Returns free sub-intervals of [open, close] after removing busy windows
function subtractBusy(open: number, close: number, busy: [number, number][]): [number, number][] {
  const sorted = busy.filter(([s, e]) => s < close && e > open).sort(([a], [b]) => a - b);

  const free: [number, number][] = [];
  let cursor = open;
  for (const [bs, be] of sorted) {
    const freeEnd = Math.max(bs, open);
    if (freeEnd > cursor) free.push([cursor, freeEnd]);
    cursor = Math.max(cursor, Math.min(be, close));
  }
  if (cursor < close) free.push([cursor, close]);
  return free;
}

// Slice free intervals into fixed-duration slots (no overlap)
function sliceSlots(
  intervals: [number, number][],
  durationMs: number,
): { start: string; end: string }[] {
  const slots: { start: string; end: string }[] = [];
  for (const [open, close] of intervals) {
    let t = open;
    while (t + durationMs <= close) {
      slots.push({
        start: new Date(t).toISOString(),
        end: new Date(t + durationMs).toISOString(),
      });
      t += durationMs;
    }
  }
  return slots;
}

// ── Route ──────────────────────────────────────────────────────────────────────

export const POST = withVoiceTool('get_availability', GetAvailabilityInput, async (args, ctx) => {
  const db = createServiceClient();

  // 1. Service → duration + buffer
  const { data: svcData } = await db
    .from('services')
    .select('duration_minutes, buffer_minutes')
    .eq('tenant_id', ctx.tenantId)
    .eq('name', args.job_type)
    .maybeSingle();

  const service = svcData as ServiceRow | null;
  if (!service) {
    return buildFail(
      `No service found for job type "${args.job_type}". Please ask the caller to clarify.`,
      'escalate',
    );
  }

  const durationMs = service.duration_minutes * 60_000;
  const bufferMs = service.buffer_minutes * 60_000;
  const offsetMin = parseOffsetMinutes(args.date_range.start);
  const startMs = new Date(args.date_range.start).getTime();
  const endMs = new Date(args.date_range.end).getTime();
  const localDates = localDatesInRange(startMs, endMs, offsetMin);

  // 2. Business hours for tenant (all days; filter by DOW below)
  const { data: hoursData } = await db
    .from('business_hours')
    .select('day_of_week, open_time, close_time, is_closed')
    .eq('tenant_id', ctx.tenantId);

  const hoursByDay = new Map<number, HoursRow>(
    ((hoursData as HoursRow[] | null) ?? []).map((h) => [h.day_of_week, h]),
  );

  // 3. Holiday closures in the date range
  const { data: holidayData } = await db
    .from('holiday_closures')
    .select('date')
    .eq('tenant_id', ctx.tenantId)
    .gte('date', localDates[0]!)
    .lte('date', localDates[localDates.length - 1]!);

  const holidays = new Set<string>(
    ((holidayData as { date: string }[] | null) ?? []).map((h) => h.date),
  );

  // 4. Appointments overlapping the requested range
  const { data: apptData } = await db
    .from('appointments')
    .select('start_time, end_time')
    .eq('tenant_id', ctx.tenantId)
    .lt('start_time', args.date_range.end)
    .gt('end_time', args.date_range.start);

  // Expand each appointment by buffer on both sides
  const busyIntervals: [number, number][] = ((apptData as ApptRow[] | null) ?? []).map((a) => [
    new Date(a.start_time).getTime() - bufferMs,
    new Date(a.end_time).getTime() + bufferMs,
  ]);

  // 5. Generate slots per day
  const allSlots: { start: string; end: string }[] = [];

  for (const date of localDates) {
    if (allSlots.length >= 6) break;
    if (holidays.has(date)) continue;

    const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
    const hours = hoursByDay.get(dow);
    if (!hours || hours.is_closed) continue;

    const openMs = localTimeToUtcMs(date, hours.open_time, offsetMin);
    const closeMs = localTimeToUtcMs(date, hours.close_time, offsetMin);
    const dayBusy = busyIntervals.filter(([s, e]) => s < closeMs && e > openMs);
    const free = subtractBusy(openMs, closeMs, dayBusy);
    allSlots.push(...sliceSlots(free, durationMs));
  }

  // 6. Emergency reserved slots (only queried when urgency = emergency)
  if (args.urgency === 'emergency' && allSlots.length < 6) {
    const { data: settingsData } = await db
      .from('tenant_settings')
      .select('booking_rules')
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle();

    const rules = (settingsData as { booking_rules: unknown } | null)?.booking_rules as
      | { emergency_slots?: EmergencySlot[] }
      | undefined;

    for (const slot of rules?.emergency_slots ?? []) {
      if (allSlots.length >= 6) break;
      if (!allSlots.some((s) => s.start === slot.start)) {
        allSlots.push({ start: slot.start, end: slot.end });
      }
    }
  }

  // 7. Sign slot tokens and cap at 6
  const slots = allSlots.slice(0, 6).map((slot) => ({
    slot_id: signSlotId(ctx.tenantId, slot.start, slot.end),
    start: slot.start,
    end: slot.end,
  }));

  return buildSuccess(
    { slots },
    slots.length > 0
      ? `I found ${slots.length} available slot${slots.length !== 1 ? 's' : ''}. Which works best for you?`
      : 'No available slots found in that date range. Would you like to try different dates?',
    'offer_slots',
  );
});
