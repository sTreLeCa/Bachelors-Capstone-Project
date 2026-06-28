import { CreateOrUpdateLeadInput, buildSuccess, buildFail, normalizePhone } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { withVoiceTool } from '@/lib/voice-tool-handler';

export const POST = withVoiceTool(
  'create_or_update_lead',
  CreateOrUpdateLeadInput,
  async (args, ctx) => {
    // Prefer the number the caller wants confirmations sent to; fall back to caller ID.
    let normalizedPhone: string;
    try {
      const raw = args.phone ?? ctx.fromNumber;
      normalizedPhone = normalizePhone(raw);
    } catch {
      return buildFail('Unable to identify caller phone number.', 'continue_intake');
    }

    const db = createServiceClient();

    // Upsert contact: look up by (tenant_id, phone_number), then patch null fields only
    const { data: existing } = await db
      .from('contacts')
      .select('id, full_name, address, zip_code')
      .eq('tenant_id', ctx.tenantId)
      .eq('phone_number', normalizedPhone)
      .maybeSingle();

    let contactId: string;

    if (existing) {
      // Never overwrite data that is already present
      const updates: Record<string, string> = {};
      if (!existing.full_name && args.full_name) updates.full_name = args.full_name;
      if (!existing.address && args.address) updates.address = args.address;
      if (!existing.zip_code && args.zip) updates.zip_code = args.zip;

      if (Object.keys(updates).length > 0) {
        await db.from('contacts').update(updates).eq('id', existing.id);
      }
      contactId = existing.id as string;
    } else {
      const { data: newContact } = await db
        .from('contacts')
        .insert({
          tenant_id: ctx.tenantId,
          phone_number: normalizedPhone,
          full_name: args.full_name ?? null,
          address: args.address ?? null,
          zip_code: args.zip ?? null,
          do_not_book: false,
        })
        .select('id')
        .single();

      contactId = (newContact as { id: string }).id;
    }

    // Insert lead
    const { data: lead } = await db
      .from('leads')
      .insert({
        tenant_id: ctx.tenantId,
        contact_id: contactId,
        status: 'new',
        problem: args.problem,
        urgency: args.urgency,
        sentiment: args.sentiment ?? null,
        intent: args.intent ?? null,
      })
      .select('id')
      .single();

    return buildSuccess(
      { lead_id: (lead as { id: string }).id, contact_id: contactId },
      'Lead recorded. Continuing intake.',
      'confirm',
    );
  },
  { idempotent: true },
);
