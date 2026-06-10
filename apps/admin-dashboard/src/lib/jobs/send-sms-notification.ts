import { createServiceClient } from '@repo/db';
import { sendSms } from '@repo/twilio';
import type { ScheduledJob } from './sync-calendar-event';

interface AppointmentRow {
  id: string;
  start_time: string;
  contact_id: string;
  contacts: { full_name: string | null; phone_number: string } | null;
  services: { name: string } | null;
}

interface TemplateRow {
  id: string;
  body: string;
}

function substituteVariables(body: string, vars: Record<string, string>): string {
  return body.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? `{{${key}}}`);
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC',
  });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC',
  });
}

export async function sendSmsNotification(job: ScheduledJob): Promise<void> {
  const db = createServiceClient();
  const appointmentId = job.payload['appointment_id'] as string | undefined;
  if (!appointmentId) throw new Error(`Missing appointment_id in payload for job ${job.id}`);

  const templateSlugMap: Record<string, string> = {
    send_confirmation:   'confirmation_sms',
    send_reminder_24h:  'reminder_24h_sms',
    send_reminder_2h:   'reminder_2h_sms',
    send_review_request: 'review_request_sms',
  };

  const slug = templateSlugMap[job.job_type];
  if (!slug) throw new Error(`No template slug for job_type ${job.job_type}`);

  const { data: apptData } = await db
    .from('appointments')
    .select('id, start_time, contact_id, contacts(full_name, phone_number), services(name)')
    .eq('id', appointmentId)
    .eq('tenant_id', job.tenant_id)
    .single();

  const appt = apptData as AppointmentRow | null;
  if (!appt) throw new Error(`Appointment ${appointmentId} not found`);

  const to = appt.contacts?.phone_number;
  if (!to) throw new Error(`Contact has no phone number for appointment ${appointmentId}`);

  const from = process.env['TWILIO_FROM_NUMBER'] ?? '';
  if (!from) throw new Error('TWILIO_FROM_NUMBER is not set');

  const { data: tplData } = await db
    .from('message_templates')
    .select('id, body')
    .eq('tenant_id', job.tenant_id)
    .eq('slug', slug)
    .eq('channel', 'sms')
    .maybeSingle();

  const template = tplData as TemplateRow | null;
  if (!template) throw new Error(`Template "${slug}" not found for tenant ${job.tenant_id}`);

  const fullName = appt.contacts?.full_name ?? '';
  const firstName = fullName.split(' ')[0] ?? fullName ?? 'there';

  const body = substituteVariables(template.body, {
    first_name:    firstName,
    service_name:  appt.services?.name ?? 'HVAC service',
    date:          formatDate(appt.start_time),
    time:          formatTime(appt.start_time),
    business_phone: process.env['TWILIO_FROM_NUMBER'] ?? '',
    review_link:   '',
  });

  const { data: msgData } = await db
    .from('messages')
    .insert({
      tenant_id:  job.tenant_id,
      contact_id: appt.contact_id,
      template_id: template.id,
      channel:    'sms',
      body,
      status:     'pending',
    })
    .select('id')
    .single();

  const messageId = (msgData as { id: string } | null)?.id;
  if (!messageId) throw new Error('Failed to insert message row');

  await sendSms({ to, from, body, tenantId: job.tenant_id, messageId });
}
