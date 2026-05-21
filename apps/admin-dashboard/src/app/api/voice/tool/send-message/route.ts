import { SendMessageInput, buildSuccess, buildFail } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { sendSms } from '@repo/twilio';
import { withVoiceTool } from '@/lib/voice-tool-handler';

// ── Local types ────────────────────────────────────────────────────────────────

interface TemplateRow {
  id: string;
  body: string;
}

interface ContactRow {
  phone_number: string;
}

interface TenantRow {
  phone: string | null;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function substituteVariables(body: string, payload: Record<string, string>): string {
  return body.replace(/\{\{(\w+)\}\}/g, (_, key: string) => payload[key] ?? `{{${key}}}`);
}

// ── Route ──────────────────────────────────────────────────────────────────────

export const POST = withVoiceTool(
  'send_message',
  SendMessageInput,
  async (args, ctx) => {
    const db = createServiceClient();

    // 1. Fetch template by (tenant_id, slug, channel)
    const { data: tplData } = await db
      .from('message_templates')
      .select('id, body')
      .eq('tenant_id', ctx.tenantId)
      .eq('slug', args.template_id)
      .eq('channel', args.channel)
      .maybeSingle();

    const template = tplData as TemplateRow | null;
    if (!template) {
      return buildFail(
        `Message template "${args.template_id}" (${args.channel}) not found.`,
        'escalate',
      );
    }

    // 2. Substitute {{variable}} placeholders from caller-supplied payload
    const body = substituteVariables(template.body, args.payload);

    // 3. Insert message row — kept as the source of truth for status tracking
    const { data: msgData, error: insertError } = await db
      .from('messages')
      .insert({
        tenant_id: ctx.tenantId,
        contact_id: args.contact_id,
        template_id: template.id,
        channel: args.channel,
        body,
        status: 'pending',
      })
      .select('id')
      .single();

    if (insertError || !msgData) {
      return buildFail('Unable to queue message. Please try again.', 'escalate');
    }

    const messageId = (msgData as { id: string }).id;

    // 4. Email channel still rides the existing polling worker — Twilio is SMS only.
    if (args.channel !== 'sms') {
      return buildSuccess({ message_id: messageId }, 'Message queued for delivery.', 'confirm');
    }

    // 5. Look up the contact's destination number and the tenant's "from" number.
    const [contactResult, tenantResult] = await Promise.all([
      db
        .from('contacts')
        .select('phone_number')
        .eq('id', args.contact_id)
        .eq('tenant_id', ctx.tenantId)
        .maybeSingle(),
      db.from('tenants').select('phone').eq('id', ctx.tenantId).maybeSingle(),
    ]);

    const contact = contactResult.data as ContactRow | null;
    const tenant = tenantResult.data as TenantRow | null;

    const to = contact?.phone_number;
    const from = tenant?.phone ?? process.env['TWILIO_FROM_NUMBER'] ?? '';

    if (!to) {
      await db.from('messages').update({ status: 'failed' }).eq('id', messageId);
      return buildFail('Contact has no phone number on file.', 'escalate');
    }
    if (!from) {
      await db.from('messages').update({ status: 'failed' }).eq('id', messageId);
      return buildFail('Tenant has no SMS sender number configured.', 'escalate');
    }

    // 6. Hand off to Twilio. sendSms reconciles the row to 'sent' on success
    //    or 'failed' on error before rethrowing.
    try {
      await sendSms({
        to,
        from,
        body,
        tenantId: ctx.tenantId,
        messageId,
      });
    } catch {
      return buildFail('Message could not be delivered. Please try again.', 'escalate');
    }

    return buildSuccess({ message_id: messageId }, 'Message sent.', 'confirm');
  },
  { idempotent: true },
);
