import crypto from 'crypto';
import { describe, it, expect } from 'vitest';
import { verifyRetellSignature } from '../verify-signature';

function sign(body: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body, 'utf8').digest('hex');
}

const SECRET = 'test-webhook-secret';
const BODY = JSON.stringify({ call_id: 'call_abc123', event: 'tool_call' });

describe('verifyRetellSignature', () => {
  it('returns true for a valid signature', () => {
    const sig = sign(BODY, SECRET);
    expect(verifyRetellSignature(BODY, sig, SECRET)).toBe(true);
  });

  it('returns false when the secret is wrong', () => {
    const sig = sign(BODY, 'wrong-secret');
    expect(verifyRetellSignature(BODY, sig, SECRET)).toBe(false);
  });

  it('returns false when the signature header is null (missing)', () => {
    expect(verifyRetellSignature(BODY, null, SECRET)).toBe(false);
  });

  it('returns false for a replayed payload (valid sig but different body)', () => {
    const originalBody = JSON.stringify({ call_id: 'call_original' });
    const replayedSig = sign(originalBody, SECRET);
    const differentBody = JSON.stringify({ call_id: 'call_tampered' });
    // Attacker replays the original signature against a different body
    expect(verifyRetellSignature(differentBody, replayedSig, SECRET)).toBe(false);
  });
});
