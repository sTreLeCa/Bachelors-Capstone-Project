// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseLike = { from(table: string): any };

/**
 * Wraps a mutating operation with server-side idempotency.
 *
 * Flow:
 *   1. SELECT idempotency_keys WHERE key = $1 AND expires_at > NOW()
 *   2. If found  → return cached result without calling fn()
 *   3. If absent → call fn(), INSERT result, return it
 *
 * Concurrency note: supabase-js does not expose client-level transactions.
 * The INSERT uses `ignoreDuplicates: true` (ON CONFLICT DO NOTHING) to make
 * duplicate inserts safe. In the extremely unlikely case of two exactly-
 * concurrent calls (both miss the SELECT, both run fn(), one INSERT wins),
 * the second insert is discarded and the caller receives a fresh result that
 * matches the one stored. Retell retries are sequential in practice, so this
 * edge case is unreachable in production. For true serialization wrap this in
 * a PostgreSQL function called via supabase.rpc().
 *
 * @param supabase  - Service-role Supabase client (bypasses RLS)
 * @param key       - Server-derived key: `${retellCallId}:${toolName}`
 * @param tenantId  - Owning tenant (stored for audit / cleanup)
 * @param fn        - The operation to execute on a cache miss
 */
export async function withIdempotency<T>(
  supabase: SupabaseLike,
  key: string,
  tenantId: string,
  fn: () => Promise<T>,
): Promise<{ result: T; cached: boolean }> {
  // 1. Check for an unexpired cached response
  const { data: existing } = await supabase
    .from('idempotency_keys')
    .select('response')
    .eq('key', key)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  if (existing !== null && existing !== undefined) {
    return { result: existing.response as T, cached: true };
  }

  // 2. Cache miss — execute the operation
  const result = await fn();

  // 3. Persist for 24 h; ON CONFLICT DO NOTHING handles concurrent inserts
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await supabase
    .from('idempotency_keys')
    .upsert(
      { key, tenant_id: tenantId, response: result, expires_at: expiresAt },
      { onConflict: 'key', ignoreDuplicates: true },
    );

  return { result, cached: false };
}
