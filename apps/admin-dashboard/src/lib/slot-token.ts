import crypto from 'crypto';

function secret(): string {
  return process.env['SLOT_SIGNING_SECRET'] ?? process.env['RETELL_WEBHOOK_SECRET'] ?? '';
}

export function signSlotId(tenantId: string, start: string, end: string): string {
  const nonce = crypto.randomBytes(8).toString('hex');
  const payload = Buffer.from(JSON.stringify({ t: tenantId, s: start, e: end, n: nonce })).toString(
    'base64url',
  );
  const sig = crypto.createHmac('sha256', secret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifySlotId(
  slotId: string,
  tenantId: string,
): { valid: true; start: string; end: string } | { valid: false } {
  try {
    const dot = slotId.lastIndexOf('.');
    if (dot === -1) return { valid: false };
    const payload = slotId.slice(0, dot);
    const sig = slotId.slice(dot + 1);

    const expectedHex = crypto.createHmac('sha256', secret()).update(payload).digest('hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = Buffer.from(sig, 'hex');
    if (actualBuf.length !== expectedBuf.length) return { valid: false };
    if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return { valid: false };

    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      t: string;
      s: string;
      e: string;
    };
    if (parsed.t !== tenantId) return { valid: false };

    return { valid: true, start: parsed.s, end: parsed.e };
  } catch {
    return { valid: false };
  }
}
