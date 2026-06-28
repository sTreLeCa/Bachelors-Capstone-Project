import { GetAvailabilityInput, buildSuccess, buildFail } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { withVoiceTool } from '@/lib/voice-tool-handler';
import { signSlotId } from '@/lib/slot-token';
import {
  parseOffsetMinutes,
  localDatesInRange,
  localTimeToUtcMs,
  subtractBusy,
  sliceSlots,
} from '@/lib/availability-helpers';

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

// ── Route ──────────────────────────────────────────────────────────────────────

export const POST = withVoiceTool('get_availability', GetAvailabilityInput, async (args, ctx) => {
  const db = createServiceClient();

  // 1. Service → duration + buffer (case-insensitive exact match on the tenant's
  //    catalog). NO fallback: if the requested job type is not a real service we
  //    must not silently offer slots for a *different* service — book_appointment
  //    resolves the same job_type and would then fail with "no service found",
  //    leaving the caller with offered times that cannot be booked. Fail clearly
  //    here instead so the agent can clarify or hand off.
  const { data: svcData } = await db
    .from('services')
    .select('duration_minutes, buffer_minutes')
    .eq('tenant_id', ctx.tenantId)
    .ilike('name', args.job_type)
    .maybeSingle();

  const service = svcData as ServiceRow | null;
  if (!service) {
    return buildFail(
      `We don't currently offer "${args.job_type}". Please clarify the service the caller needs, or transfer to a team member.`,
      'escalate',
    );
  }

  const durationMs = service.duration_minutes * 60_000;
  const bufferMs = service.buffer_minutes * 60_000;
  const offsetMin = parseOffsetMinutes(args.date_range.start);
  // The agent's "today" comes from a dynamic variable that can be stale, which
  // would push the whole search window into the past and return zero slots.
  // Treat the server clock as authoritative: if the window starts in the past,
  // shift it forward to now and preserve its length (at least 7 days).
  const requestedStartMs = new Date(args.date_range.start).getTime();
  const requestedEndMs = new Date(args.date_range.end).getTime();
  const nowMsForRange = Date.now();
  const isPastWindow = requestedStartMs < nowMsForRange;
  const windowMs = Math.max(requestedEndMs - requestedStartMs, 7 * 24 * 60 * 60_000);
  const startMs = isPastWindow ? nowMsForRange : requestedStartMs;
  const endMs = isPastWindow ? startMs + windowMs : requestedEndMs;
  const startIso = new Date(startMs).toISOString();
  const endIso = new Date(endMs).toISOString();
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
    .lt('start_time', endIso)
    .gt('end_time', startIso);

  // Expand each appointment by buffer on both sides
  const busyIntervals: [number, number][] = ((apptData as ApptRow[] | null) ?? []).map((a) => [
    new Date(a.start_time).getTime() - bufferMs,
    new Date(a.end_time).getTime() + bufferMs,
  ]);

  // 5. Generate slots per day — only future slots
  const nowMs = Date.now();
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
    allSlots.push(
      ...sliceSlots(free, durationMs).filter((s) => new Date(s.start).getTime() > nowMs),
    );
  }

  // 6. Emergency reserved slots (only queried when urgency = emergency)
  if (args.urgency === 'emergency' && allSlots.length < 6) {
    try {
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
    } catch {
      // Emergency slot config missing or malformed — continue with regular slots
    }
  }

  console.log(
    JSON.stringify({
      tool: 'get_availability',
      dateRange: args.date_range,
      jobType: args.job_type,
      service,
      localDates,
      offsetMin,
      slotsFound: allSlots.length,
    }),
  );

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
