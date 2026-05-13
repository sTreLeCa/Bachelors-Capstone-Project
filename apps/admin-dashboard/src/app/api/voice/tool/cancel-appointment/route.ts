import { CancelAppointmentInput, buildSuccess, buildFail } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { withVoiceTool } from '@/lib/voice-tool-handler';

// ── Local types ────────────────────────────────────────────────────────────────

interface AppointmentRow {
  id: string;
  status: string;
  cancelled_at: string | null;
}

// ── Route ──────────────────────────────────────────────────────────────────────

export const POST = withVoiceTool(
  'cancel_appointment',
  CancelAppointmentInput,
  async (args, ctx) => {
    const db = createServiceClient();

    // 1. Fetch appointment — .eq('tenant_id') enforces tenant isolation
    const { data: apptData } = await db
      .from('appointments')
      .select('id, status, cancelled_at')
      .eq('tenant_id', ctx.tenantId)
      .eq('id', args.appointment_id)
      .maybeSingle();

    const appt = apptData as AppointmentRow | null;
    if (!appt) {
      return buildFail('Appointment not found.', 'escalate');
    }

    // 2. Already cancelled — idempotent success, no further writes
    if (appt.status === 'cancelled') {
      return buildSuccess(
        { appointment_id: appt.id, cancelled_at: appt.cancelled_at },
        'Appointment cancelled. Confirm to the caller.',
        'confirm',
      );
    }

    // 3. Mark appointment cancelled
    const cancelledAt = new Date().toISOString();
    await db
      .from('appointments')
      .update({
        status: 'cancelled',
        cancelled_at: cancelledAt,
        cancellation_reason: args.reason,
      })
      .eq('tenant_id', ctx.tenantId)
      .eq('id', args.appointment_id);

    // 4. Fire-and-forget: enqueue Google Calendar delete job
    db.from('scheduled_jobs')
      .insert({
        tenant_id: ctx.tenantId,
        job_type: 'cancel_calendar_event',
        payload: { appointment_id: args.appointment_id },
        status: 'pending',
        due_at: new Date().toISOString(),
      })
      .then(() => {})
      .catch(() => {});

    // 5. Fire-and-forget: cancel pending reminder jobs linked to this appointment's
    //    workflow runs so they don't fire after the slot is gone.
    db.from('workflow_runs')
      .select('id')
      .eq('tenant_id', ctx.tenantId)
      .eq('entity_type', 'appointment')
      .eq('entity_id', args.appointment_id)
      .then(({ data: runData }) => {
        const runIds = (runData as { id: string }[] | null)?.map((r) => r.id) ?? [];
        if (runIds.length === 0) return;
        return db
          .from('scheduled_jobs')
          .update({ status: 'cancelled' })
          .eq('tenant_id', ctx.tenantId)
          .eq('status', 'pending')
          .in('workflow_run_id', runIds);
      })
      .catch(() => {});

    return buildSuccess(
      { appointment_id: args.appointment_id, cancelled_at: cancelledAt },
      'Appointment cancelled. Confirm to the caller.',
      'confirm',
    );
  },
  { idempotent: true },
);
