import { createServiceClient } from '@repo/db';

const ONE_HOUR_MS = 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * ONE_HOUR_MS;
const TWO_HOURS_MS = 2 * ONE_HOUR_MS;

interface JobInsert {
  tenant_id: string;
  job_type: string;
  payload: Record<string, unknown>;
  status: string;
  due_at: string;
}

/**
 * Fan out the lifecycle of background jobs for a newly booked appointment.
 *
 * Inserted jobs (all `status='pending'`, `payload.appointment_id=appointmentId`):
 *   1. send_confirmation     — due immediately
 *   2. send_reminder_24h     — 24h before start_time
 *   3. send_reminder_2h      —  2h before start_time
 *   4. send_review_request   —  2h after  start_time
 *
 * Calendar-sync is handled separately by the book-appointment route.
 */
export async function onAppointmentBooked(
  appointmentId: string,
  tenantId: string,
  startTime: string,
): Promise<void> {
  const db = createServiceClient();
  const startMs = new Date(startTime).getTime();

  const rows: JobInsert[] = [
    {
      tenant_id: tenantId,
      job_type: 'send_confirmation',
      payload: { appointment_id: appointmentId },
      status: 'pending',
      due_at: new Date().toISOString(),
    },
    {
      tenant_id: tenantId,
      job_type: 'send_reminder_24h',
      payload: { appointment_id: appointmentId },
      status: 'pending',
      due_at: new Date(startMs - TWENTY_FOUR_HOURS_MS).toISOString(),
    },
    {
      tenant_id: tenantId,
      job_type: 'send_reminder_2h',
      payload: { appointment_id: appointmentId },
      status: 'pending',
      due_at: new Date(startMs - TWO_HOURS_MS).toISOString(),
    },
    {
      tenant_id: tenantId,
      job_type: 'send_review_request',
      payload: { appointment_id: appointmentId },
      status: 'pending',
      due_at: new Date(startMs + TWO_HOURS_MS).toISOString(),
    },
  ];

  await db.from('scheduled_jobs').insert(rows);
}
