const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_BULK_IDS = 100;

/**
 * Validates the body of a bulk-delete request: `{ ids: string[] }` where every
 * id is a UUID and the list is non-empty and bounded. Returns the de-duplicated
 * ids, or null if the shape is invalid.
 */
export function parseBulkIds(body: unknown): string[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const ids = (body as { ids?: unknown }).ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_BULK_IDS) return null;
  if (!ids.every((id): id is string => typeof id === 'string' && UUID_RE.test(id))) return null;
  return Array.from(new Set(ids));
}
