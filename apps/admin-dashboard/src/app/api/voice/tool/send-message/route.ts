import { SendMessageInput, buildSuccess, buildFail } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { withVoiceTool } from '@/lib/voice-tool-handler';

// ── Local types ────────────────────────────────────────────────────────────────

interface TemplateRow {
  id: string;
  body: string;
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

    // 3. Insert message row — delivery worker polls status='pending' rows
    const { data: msgData } = await db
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

    // TODO(Phase 5): Invoke Twilio (SMS) / SendGrid (email) here for immediate
    // delivery rather than relying on the scheduled_jobs polling worker.
    // On provider success → UPDATE messages SET status='sent', provider_response=...
    // On provider failure → UPDATE messages SET status='failed', increment attempts.

    return buildSuccess(
      { message_id: (msgData as { id: string }).id },
      'Message queued for delivery.',
      'confirm',
    );
  },
  { idempotent: true },
);
