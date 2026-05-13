import crypto from 'crypto';

/**
 * Verifies the Retell webhook HMAC-SHA256 signature.
 *
 * Retell signs the raw request body with HMAC-SHA256 and sends the hex-encoded
 * digest in the `x-retell-signature` header.
 *
 * IMPORTANT: Verify the exact signing scheme (field name, encoding, body
 * construction) against the current Retell webhook docs at integration time
 * and update this comment with what you confirmed.
 * Ref: https://docs.retellai.com/api-references/webhook
 *
 * @param rawBody - The unparsed request body string (must not be JSON.parsed first)
 * @param signatureHeader - Value of the `x-retell-signature` header, or null if absent
 * @param secret - Value of RETELL_WEBHOOK_SECRET env var
 */
export function verifyRetellSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
): boolean {
  if (!signatureHeader) return false;

  const expected = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');

  // timingSafeEqual prevents timing-based secret extraction attacks.
  try {
    const expectedBuf = Buffer.from(expected, 'hex');
    const actualBuf = Buffer.from(signatureHeader.toLowerCase(), 'hex');
    if (expectedBuf.length !== actualBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  } catch {
    // signatureHeader was not valid hex
    return false;
  }
}
