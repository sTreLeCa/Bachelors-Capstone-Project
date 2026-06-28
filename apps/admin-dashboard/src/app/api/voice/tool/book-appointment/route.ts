import { BookAppointmentInput, buildSuccess, buildFail, buildConflict } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { withVoiceTool } from '@/lib/voice-tool-handler';
import { verifySlotId, signSlotId } from '@/lib/slot-token';
import { onAppointmentBooked } from '@/lib/workflows/triggers';
import {
  parseOffsetMinutes,
  localDatesInRange,
  localTimeToUtcMs,
  subtractBusy,
  sliceSlots,
} from '@/lib/availability-helpers';

// ── Local row types ────────────────────────────────────────────────────────────

interface ServiceRow {
  id: string;
  duration_minutes: number;
  buffer_minutes: number;
  is_inquiry_only: boolean;
}
interface LeadRow {
  contact_id: string;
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

// ── Route ──────────────────────────────────────────────────────────────────────

export const POST = withVoiceTool(
  'book_appointment',
  BookAppointmentInput,
  async (args, ctx) => {
    // 1. Verify slot token — decodes start/end without caller re-passing them
    const verified = verifySlotId(args.slot_id, ctx.tenantId);
    if (!verified.valid) {
      return buildFail(
        'That slot is no longer available. Let me find you another time.',
        'offer_slots',
      );
    }
    const { start, end } = verified;

    const db = createServiceClient();

    // 2. Service lookup — get id, duration, buffer, inquiry-only flag.
    //    Uses the SAME case-insensitive match as get_availability so a job_type
    //    that produced slots is guaranteed to resolve here too (an earlier `.eq`
    //    exact match failed on casing/whitespace and broke booking mid-call).
    const { data: svcData } = await db
      .from('services')
      .select('id, duration_minutes, buffer_minutes, is_inquiry_only')
      .eq('tenant_id', ctx.tenantId)
      .ilike('name', args.job_type)
      .maybeSingle();

    const service = svcData as ServiceRow | null;
    if (!service) {
      return buildFail(
        `No service found for job type "${args.job_type}". Please ask the caller to clarify.`,
        'escalate',
      );
    }
    if (service.is_inquiry_only) {
      return buildFail(
        `"${args.job_type}" is an inquiry-only service and cannot be booked directly. Transferring to a team member.`,
        'escalate',
      );
    }

    // 3. Lead → contact_id
    const { data: leadData } = await db
      .from('leads')
      .select('contact_id')
      .eq('id', args.lead_id)
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle();

    const lead = leadData as LeadRow | null;
    if (!lead?.contact_id) {
      return buildFail('Lead not found. Please restart the intake.', 'escalate');
    }

    // 4. Insert appointment — EXCLUDE constraint catches overlapping ranges (23P01)
    const { data: apptData, error } = await db
      .from('appointments')
      .insert({
        tenant_id: ctx.tenantId,
        contact_id: lead.contact_id,
        lead_id: args.lead_id,
        service_id: service.id,
        start_time: start,
        end_time: end,
        status: 'confirmed',
        sync_status: 'pending',
        notes: args.notes ?? null,
      })
      .select('id')
      .single();

    // 5. Handle conflicts and other DB errors
    if (error) {
      const dbError = error as { code?: string };
      if (dbError.code === '23P01') {
        // Slot was just taken — re-query next 48 h of availability
        const nowMs = Date.now();
        const windowEndMs = nowMs + 48 * 3_600_000;
        const offsetMin = parseOffsetMinutes(start);
        const dates = localDatesInRange(nowMs, windowEndMs, offsetMin);

        const { data: hoursData } = await db
          .from('business_hours')
          .select('day_of_week, open_time, close_time, is_closed')
          .eq('tenant_id', ctx.tenantId);

        const hoursByDay = new Map<number, HoursRow>(
          ((hoursData as HoursRow[] | null) ?? []).map((h) => [h.day_of_week, h]),
        );

        const { data: conflictAppts } = await db
          .from('appointments')
          .select('start_time, end_time')
          .eq('tenant_id', ctx.tenantId)
          .lt('start_time', new Date(windowEndMs).toISOString())
          .gt('end_time', new Date(nowMs).toISOString());

        const durationMs = service.duration_minutes * 60_000;
        const bufferMs = service.buffer_minutes * 60_000;
        const busyIntervals: [number, number][] = ((conflictAppts as ApptRow[] | null) ?? []).map(
          (a) => [
            new Date(a.start_time).getTime() - bufferMs,
            new Date(a.end_time).getTime() + bufferMs,
          ],
        );

        const newSlots: { start: string; end: string }[] = [];
        for (const date of dates) {
          if (newSlots.length >= 6) break;
          const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
          const hours = hoursByDay.get(dow);
          if (!hours || hours.is_closed) continue;
          const openMs = localTimeToUtcMs(date, hours.open_time, offsetMin);
          const closeMs = localTimeToUtcMs(date, hours.close_time, offsetMin);
          const dayBusy = busyIntervals.filter(([s, e]) => s < closeMs && e > openMs);
          const free = subtractBusy(openMs, closeMs, dayBusy);
          newSlots.push(...sliceSlots(free, durationMs));
        }

        const conflictSlots = newSlots.slice(0, 6).map((slot) => ({
          slot_id: signSlotId(ctx.tenantId, slot.start, slot.end),
          start: slot.start,
          end: slot.end,
        }));

        return buildConflict(
          { slots: conflictSlots },
          'That slot was just taken. Here are the next available times — which works best for you?',
          'offer_slots',
        );
      }

      return buildFail('Unable to book the appointment right now. Please try again.', 'escalate');
    }

    const appointmentId = (apptData as { id: string }).id;

    // 6. Fan out the messaging lifecycle (confirmation, reminders, review request)
    //    via the workflow trigger, and enqueue the calendar-sync job separately.
    onAppointmentBooked(appointmentId, ctx.tenantId, start).catch(() => {});

    db.from('scheduled_jobs')
      .insert({
        tenant_id: ctx.tenantId,
        job_type: 'sync_calendar_event',
        payload: { appointment_id: appointmentId },
        status: 'pending',
        due_at: new Date().toISOString(),
      })
      .then(() => {})
      .catch(() => {});

    return buildSuccess(
      {
        appointment_id: appointmentId,
        start,
        end,
      },
      'Appointment confirmed! You will receive a confirmation shortly.',
      'confirm',
    );
  },
  { idempotent: true, idempotencyKeySuffix: (args) => args.slot_id },
);
