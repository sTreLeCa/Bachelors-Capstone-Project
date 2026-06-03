/**
 * Normalizes a phone number string to E.164 format.
 * Accepts:
 *   - E.164 with leading +  (e.g. +995577395834, +17542562546) → returned as-is
 *   - 10 digits (US)        → prepends "+1"
 *   - 11 digits starting 1  → prepends "+"
 *   - 7–15 digits (intl)    → prepends "+"
 * Throws if the digit count is outside the ITU-T E.164 range (7–15).
 */
export function normalizePhone(raw: string): string {
  const stripped = raw.trim();

  if (stripped.startsWith('+')) {
    const digits = stripped.slice(1).replace(/\D/g, '');
    if (digits.length >= 7 && digits.length <= 15) {
      return `+${digits}`;
    }
    throw new Error(`Cannot normalize "${raw}" to E.164: invalid length ${digits.length}`);
  }

  const digits = stripped.replace(/\D/g, '');

  if (digits.length === 10) {
    return `+1${digits}`;
  }

  if (digits.length === 11 && digits.startsWith('1')) {
    return `+${digits}`;
  }

  if (digits.length >= 7 && digits.length <= 15) {
    return `+${digits}`;
  }

  throw new Error(`Cannot normalize "${raw}" to E.164: got ${digits.length} digits`);
}
