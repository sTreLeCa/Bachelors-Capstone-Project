import twilio from 'twilio';
import { createServiceClient } from '@repo/db';

export interface SendSmsParams {
  to: string;
  from: string;
  body: string;
  tenantId: string;
  messageId: string;
}

export interface SendSmsResult {
  providerMessageId: string;
}

function getCredentials(): { accountSid: string; authToken: string } {
  const accountSid = process.env['TWILIO_ACCOUNT_SID'];
  const authToken = process.env['TWILIO_AUTH_TOKEN'];

  if (!accountSid || !authToken) {
    throw new Error(
      'Twilio credentials missing: TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN must be set',
    );
  }

  return { accountSid, authToken };
}

/**
 * Send an SMS via Twilio and reconcile the local `messages` row.
 *
 * On success: messages.status='sent', messages.provider_message_id=<Twilio SID>.
 * On failure: messages.status='failed' and the error is rethrown so the caller
 * can decide how to surface the failure (idempotency cache, audit, etc.).
 *
 * Tenant scoping is enforced on every write — the service client bypasses RLS,
 * so the caller-supplied `tenantId` is the only guardrail.
 */
export async function sendSms({
  to,
  from,
  body,
  tenantId,
  messageId,
}: SendSmsParams): Promise<SendSmsResult> {
  const { accountSid, authToken } = getCredentials();
  const client = twilio(accountSid, authToken);
  const db = createServiceClient();

  try {
    const message = await client.messages.create({ body, from, to });

    await db
      .from('messages')
      // @ts-expect-error - provider_message_id column is pending in the database schema
      .update({
        status: 'sent',
        provider_message_id: message.sid,
      })
      .eq('id', messageId)
      .eq('tenant_id', tenantId);

    return { providerMessageId: message.sid };
  } catch (error) {
    await db
      .from('messages')
      // @ts-expect-error - messages status uses a custom database enum
      .update({ status: 'failed' })
      .eq('id', messageId)
      .eq('tenant_id', tenantId);

    throw error;
  }
}
