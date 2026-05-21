import { NextRequest, NextResponse } from 'next/server';
import { handleTwilioDeliveryWebhook } from '@repo/twilio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function getPublicUrl(req: NextRequest): string {
  // Prefer an explicit override so the URL matches the one configured in the
  // Twilio console exactly (the signature is computed against that URL).
  const override = process.env['TWILIO_WEBHOOK_URL'];
  if (override) return override;
  return req.url;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const formData = await req.formData();
  const params: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    params[key] = typeof value === 'string' ? value : '';
  }

  const signature = req.headers.get('x-twilio-signature') ?? req.headers.get('X-Twilio-Signature');

  const result = await handleTwilioDeliveryWebhook({
    signature,
    url: getPublicUrl(req),
    params,
  });

  if (!result.ok) {
    return new NextResponse(result.reason ?? 'unauthorized', { status: result.status });
  }

  // Twilio expects an empty 2xx response for callback acknowledgement.
  return new NextResponse('', { status: 200 });
}
