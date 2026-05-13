import { NextRequest, NextResponse } from 'next/server';
import { verifyRetellSignature } from './verify-signature';

type RetellRouteHandler = (req: NextRequest, rawBody: string) => Promise<NextResponse>;

/**
 * Wraps a Next.js App Router route handler with Retell HMAC signature
 * verification. Returns 401 immediately if the signature is absent or invalid.
 *
 * The verified raw body string is forwarded to the handler so it can be
 * JSON-parsed without a second `req.text()` call (the request body stream
 * can only be consumed once).
 *
 * Usage:
 *   export const POST = withRetellAuth(async (req, rawBody) => {
 *     const payload = JSON.parse(rawBody);
 *     ...
 *   });
 */
export function withRetellAuth(handler: RetellRouteHandler) {
  return async (req: NextRequest): Promise<NextResponse> => {
    const rawBody = await req.text();
    const signature = req.headers.get('x-retell-signature');
    const secret = process.env['RETELL_WEBHOOK_SECRET'] ?? '';

    if (!verifyRetellSignature(rawBody, signature, secret)) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    return handler(req, rawBody);
  };
}
