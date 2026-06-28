import { createServiceClient } from '@repo/db';
import { GoogleCalendarAdapter } from '@repo/google-calendar';

export interface ScheduledJob {
  id: string;
  tenant_id: string;
  job_type: string;
  payload: Record<string, unknown>;
  status: string;
  due_at: string;
}

export async function syncCalendarEvent(job: ScheduledJob): Promise<void> {
  const supabase = createServiceClient();
  const appointmentId = job.payload['appointment_id'] as string | undefined;

  if (!appointmentId) {
    throw new Error(`Missing appointment_id in payload for job ${job.id}`);
  }

  try {
    const { data: appointment, error: aptError } = await supabase
      .from('appointments')
      .select(
        `
        id, start_time, end_time, sync_status, notes,
        services ( name ),
        contacts ( full_name, phone_number )
      `,
      )
      .eq('id', appointmentId)
      .eq('tenant_id', job.tenant_id)
      .single();

    if (aptError || !appointment) {
      console.error(`[syncCalendarEvent] Appointment ${appointmentId} not found`);
      return;
    }

    const { data: settings, error: settingsError } = await supabase
      .from('tenant_settings')
      .select('calendar_config')
      .eq('tenant_id', job.tenant_id)
      .single();

    // @ts-expect-error - Handle JSONB typing safely
    const refreshToken = settings?.calendar_config?.refresh_token;

    if (settingsError || !refreshToken) {
      console.warn(`[syncCalendarEvent] No refresh token for tenant ${job.tenant_id}`);
      await setSyncFailed(supabase, appointment.id, job.tenant_id);
      return;
    }

    // #region agent log
    const supabaseHost = new URL(process.env['SUPABASE_URL']!).host;
    const tokenTail = refreshToken.slice(-6);
    console.log(
      '[dbg][syncCalendarEvent] supabaseHost=',
      supabaseHost,
      'tokenTail=',
      tokenTail,
      'tenant=',
      job.tenant_id,
      'appointment=',
      appointmentId,
      'job=',
      job.id,
    );
    fetch('http://127.0.0.1:7663/ingest/8d498ad7-6016-461a-842d-005e7e064291', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '3f839c' },
      body: JSON.stringify({
        sessionId: '3f839c',
        location: 'sync-calendar-event.ts:58',
        message: 'syncCalendarEvent token read',
        data: {
          supabaseHost,
          tokenTail,
          tenantId: job.tenant_id,
          appointmentId,
          jobId: job.id,
          settingsError: settingsError?.message ?? null,
        },
        timestamp: Date.now(),
        hypothesisId: 'A-B-E',
        runId: 'pre-fix',
      }),
    }).catch(() => {});
    // #endregion

    const adapter = new GoogleCalendarAdapter(refreshToken);

    if (appointment.sync_status === 'pending' || appointment.sync_status === 'sync_failed') {
      const serviceData = appointment.services as { name?: string } | null;
      const contactData = appointment.contacts as {
        full_name?: string;
        phone_number?: string;
      } | null;

      const serviceName = serviceData?.name || 'Appointment';
      const contactName = contactData?.full_name || 'Customer';
      const contactPhone = contactData?.phone_number || '';

      const { externalEventId } = await adapter.createEvent({
        startTime: new Date(appointment.start_time),
        endTime: new Date(appointment.end_time),
        summary: `${serviceName} - ${contactName}`,
        description: `Phone: ${contactPhone}\nNotes: ${appointment.notes || 'None'}`,
      });

      const { error: syncUpdateError } = await supabase
        .from('appointments')
        .update({
          external_event_id: externalEventId,
          sync_status: 'synced',
        })
        .eq('id', appointment.id)
        .eq('tenant_id', job.tenant_id);

      if (syncUpdateError) {
        console.error(
          `[syncCalendarEvent] Failed to update appointment ${appointment.id}`,
          syncUpdateError,
        );
        await setSyncFailed(supabase, appointment.id, job.tenant_id);
        throw new Error(
          `Failed to update appointment ${appointment.id}: ${syncUpdateError.message}`,
        );
      }
    }
  } catch (error) {
    const detail =
      (error as { response?: { data?: unknown } })?.response?.data ??
      (error instanceof Error ? error.message : String(error));
    console.error(
      `[syncCalendarEvent] Failed to sync event for appointment ${appointmentId}`,
      detail,
    );
    await setSyncFailed(supabase, appointmentId, job.tenant_id);
    throw error instanceof Error ? error : new Error(String(error));
  }
}

async function setSyncFailed(
  supabase: ReturnType<typeof createServiceClient>,
  appointmentId: string,
  tenantId: string,
) {
  await supabase
    .from('appointments')
    .update({ sync_status: 'sync_failed' })
    .eq('id', appointmentId)
    .eq('tenant_id', tenantId);
}
