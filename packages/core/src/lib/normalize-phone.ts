/**
 * Normalizes a raw US phone number string to E.164 format (+1XXXXXXXXXX).
 * Strips all non-digit characters, then accepts:
 *   - 10 digits  → prepends "+1"
 *   - 11 digits starting with "1" → prepends "+"
 * Throws if the result would not be a valid 11-digit US E.164 number.
 */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');

  if (digits.length === 10) {
    return `+1${digits}`;
  }

  if (digits.length === 11 && digits.startsWith('1')) {
    return `+${digits}`;
  }

  throw new Error(
    `Cannot normalize "${raw}" to E.164: expected 10 or 11 US digits, got ${digits.length}`,
  );
}
