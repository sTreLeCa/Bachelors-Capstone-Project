import twilio from 'twilio';
import { createServiceClient } from '@repo/db';

export interface TwilioWebhookInput {
  /** Value of the X-Twilio-Signature request header (case-insensitive). */
  signature: string | null;
  /** The exact URL Twilio called (must match the one configured in the Twilio console). */
  url: string;
  /** Parsed application/x-www-form-urlencoded form parameters from the webhook body. */
  params: Record<string, string>;
}

export interface TwilioWebhookResult {
  ok: boolean;
  /** HTTP status code the route should respond with. */
  status: number;
  /** Optional human-readable diagnostic — never echoed back to Twilio. */
  reason?: string;
}

/**
 * Maps Twilio's MessageStatus values onto our internal `messages.status`.
 * See https://www.twilio.com/docs/sms/api/message-resource#message-status-values
 */
const STATUS_MAP: Record<string, string> = {
  accepted: 'queued',
  scheduled: 'queued',
  queued: 'queued',
  sending: 'sending',
  sent: 'sent',
  delivered: 'delivered',
  read: 'delivered',
  undelivered: 'failed',
  failed: 'failed',
  canceled: 'failed',
};

function mapStatus(raw: string): string {
  return STATUS_MAP[raw.toLowerCase()] ?? raw.toLowerCase();
}

/**
 * Handles a Twilio delivery-callback webhook.
 *
 * The signature is verified before any DB write — an invalid or missing
 * X-Twilio-Signature returns 401 and never touches the database.
 */
export async function handleTwilioDeliveryWebhook(
  input: TwilioWebhookInput,
): Promise<TwilioWebhookResult> {
  const authToken = process.env['TWILIO_AUTH_TOKEN'];
  if (!authToken) {
    return { ok: false, status: 500, reason: 'TWILIO_AUTH_TOKEN not configured' };
  }

  if (!input.signature) {
    return { ok: false, status: 401, reason: 'Missing X-Twilio-Signature header' };
  }

  const valid = twilio.validateRequest(authToken, input.signature, input.url, input.params);
  if (!valid) {
    return { ok: false, status: 401, reason: 'Invalid Twilio signature' };
  }

  const messageSid = input.params['MessageSid'] ?? input.params['SmsSid'];
  const messageStatus = input.params['MessageStatus'] ?? input.params['SmsStatus'];

  if (!messageSid || !messageStatus) {
    return { ok: false, status: 400, reason: 'Missing MessageSid or MessageStatus' };
  }

  const internalStatus = mapStatus(messageStatus);
  const db = createServiceClient();

  await db
    .from('messages')
    // @ts-expect-error - messages status uses a custom database enum
    .update({ status: internalStatus })
    .eq('provider_message_id', messageSid);

  return { ok: true, status: 200 };
}
