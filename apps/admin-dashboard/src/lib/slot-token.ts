import crypto from 'crypto';

function secret(): string {
  return process.env['SLOT_SIGNING_SECRET'] ?? process.env['RETELL_WEBHOOK_SECRET'] ?? '';
}

/**
 * Returns a hex HMAC-SHA256 of `tenantId|start|end` using SLOT_SIGNING_SECRET.
 * Used by get-availability to mint slot tokens and by book-appointment to verify them.
 */
export function signSlotId(tenantId: string, start: string, end: string): string {
  return crypto.createHmac('sha256', secret()).update(`${tenantId}|${start}|${end}`).digest('hex');
}

export function verifySlotId(
  slotId: string,
  tenantId: string,
  start: string,
  end: string,
): boolean {
  try {
    const expected = Buffer.from(signSlotId(tenantId, start, end), 'hex');
    const actual = Buffer.from(slotId, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
