import { LookupCustomerInput, buildSuccess, buildFail, normalizePhone } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { withVoiceTool } from '@/lib/voice-tool-handler';

export const POST = withVoiceTool('lookup_customer', LookupCustomerInput, async (_args, ctx) => {
  let normalizedPhone: string;
  try {
    normalizedPhone = normalizePhone(ctx.fromNumber);
  } catch {
    return buildFail(
      'Unable to identify caller phone number. Please ask the caller for their phone number including country code.',
      'continue_intake',
    );
  }

  const db = createServiceClient();

  const { data: contact } = await db
    .from('contacts')
    .select('id, full_name, do_not_book')
    .eq('tenant_id', ctx.tenantId)
    .eq('phone_number', normalizedPhone)
    .maybeSingle();

  if (contact === null || contact === undefined) {
    return buildSuccess(
      { is_new: true, phone: normalizedPhone },
      'This is a new caller. Ask for their ZIP code to verify service area.',
      'ask_zip',
    );
  }

  if (contact.do_not_book) {
    return {
      status: 'fail' as const,
      next_action: 'escalate' as const,
      instructions:
        'This caller has requested not to be booked. Transfer to a human agent immediately.',
      data: { do_not_book: true },
    };
  }

  const { data: latestAppt } = await db
    .from('appointments')
    .select('start_time')
    .eq('tenant_id', ctx.tenantId)
    .eq('contact_id', contact.id)
    .order('start_time', { ascending: false })
    .limit(1)
    .maybeSingle();

  return buildSuccess(
    {
      is_new: false,
      contact_id: contact.id,
      name: contact.full_name,
      last_service_date: latestAppt?.start_time ?? null,
    },
    `Welcome back, ${contact.full_name}. How can we help you today?`,
  );
});
