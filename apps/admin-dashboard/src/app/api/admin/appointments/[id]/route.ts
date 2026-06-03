import { NextResponse } from 'next/server';
import { createServiceClient } from '@repo/db';
import { sendSms } from '@repo/twilio';
import { getAuthContext } from '@/lib/auth-context';

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = createServiceClient();

  // Fetch appointment + contact phone for cancellation SMS
  const { data: appt } = await db
    .from('appointments')
    .select('id, start_time, contact_id, contacts ( phone_number, full_name )')
    .eq('id', params.id)
    .eq('tenant_id', ctx.tenantId)
    .maybeSingle();

  if (!appt) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const contact = appt.contacts as { phone_number: string; full_name: string | null } | null;
  const from = process.env['TWILIO_FROM_NUMBER'];

  // Send cancellation SMS if contact has a phone number
  if (contact?.phone_number && from) {
    const dateStr = new Date(appt.start_time).toLocaleString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'America/Chicago',
    });

    // Insert message row for tracking
    const { data: msgRow } = await db
      .from('messages')
      .insert({
        tenant_id: ctx.tenantId,
        contact_id: appt.contact_id,
        channel: 'sms',
        body: `Your appointment on ${dateStr} has been cancelled. Please call us to reschedule.`,
        status: 'pending',
      })
      .select('id')
      .single();

    if (msgRow) {
      await sendSms({
        to: contact.phone_number,
        from,
        body: `Your appointment on ${dateStr} has been cancelled. Please call us to reschedule.`,
        tenantId: ctx.tenantId,
        messageId: (msgRow as { id: string }).id,
      }).catch(() => {});
    }
  }

  // Cancel scheduled jobs for this appointment, then delete
  await db
    .from('scheduled_jobs')
    .update({ status: 'cancelled' })
    .eq('tenant_id', ctx.tenantId)
    .contains('payload', { appointment_id: params.id });

  const { error } = await db
    .from('appointments')
    .delete()
    .eq('id', params.id)
    .eq('tenant_id', ctx.tenantId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
