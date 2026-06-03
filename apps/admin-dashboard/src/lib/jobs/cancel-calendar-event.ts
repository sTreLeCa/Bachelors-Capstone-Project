import { createServiceClient } from '@repo/db';
import { GoogleCalendarAdapter } from '@repo/google-calendar';
import { type ScheduledJob } from './sync-calendar-event';

export async function cancelCalendarEvent(job: ScheduledJob): Promise<void> {
  const appointmentId = job.payload['appointment_id'] as string | undefined;

  if (!appointmentId) {
    throw new Error(`Missing appointment_id in payload for job ${job.id}`);
  }

  const supabase = createServiceClient();

  const { data: appointment } = await supabase
    .from('appointments')
    .select('external_event_id')
    .eq('id', appointmentId)
    .eq('tenant_id', job.tenant_id)
    .single();

  if (!appointment?.external_event_id) {
    // Appointment was never synced to Google Calendar — nothing to delete.
    return;
  }

  const { data: settings } = await supabase
    .from('tenant_settings')
    .select('calendar_config')
    .eq('tenant_id', job.tenant_id)
    .single();

  // @ts-expect-error - Handle JSONB typing safely
  const refreshToken = settings?.calendar_config?.refresh_token as string | undefined;

  if (!refreshToken) {
    console.warn(`[cancelCalendarEvent] No refresh token for tenant ${job.tenant_id}`);
    return;
  }

  const adapter = new GoogleCalendarAdapter(refreshToken);
  await adapter.deleteEvent(appointment.external_event_id);
}
