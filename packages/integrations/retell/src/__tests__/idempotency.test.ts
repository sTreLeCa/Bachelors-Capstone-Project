import { describe, it, expect, vi, beforeEach } from 'vitest';
import { withIdempotency } from '../idempotency';

// ── Mock Supabase builder factory ─────────────────────────────────────────────

function makeDb(cachedRow: { response: unknown } | null) {
  const maybySingle = vi.fn().mockResolvedValue({ data: cachedRow, error: null });
  const gt = vi.fn().mockReturnValue({ maybeSingle: maybySingle });
  const eq = vi.fn().mockReturnValue({ gt });
  const select = vi.fn().mockReturnValue({ eq });
  const upsert = vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn().mockReturnValue({ select, upsert });
  return { from, _mocks: { maybySingle, gt, eq, select, upsert } };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('withIdempotency', () => {
  const KEY = 'call_abc:book_appointment';
  const TENANT = 'tenant-uuid-001';

  beforeEach(() => vi.clearAllMocks());

  it('runs fn() on a cache miss and returns { cached: false }', async () => {
    const db = makeDb(null);
    const fn = vi.fn().mockResolvedValue({ status: 'success' });

    const { result, cached } = await withIdempotency(db, KEY, TENANT, fn);

    expect(fn).toHaveBeenCalledOnce();
    expect(cached).toBe(false);
    expect(result).toEqual({ status: 'success' });
  });

  it('returns the cached result without calling fn() on a cache hit', async () => {
    const cached_response = { status: 'success', data: { id: 'appt-1' } };
    const db = makeDb({ response: cached_response });
    const fn = vi.fn();

    const { result, cached } = await withIdempotency(db, KEY, TENANT, fn);

    expect(fn).not.toHaveBeenCalled();
    expect(cached).toBe(true);
    expect(result).toEqual(cached_response);
  });

  it('inserts the result into idempotency_keys on a cache miss', async () => {
    const db = makeDb(null);
    const fn = vi.fn().mockResolvedValue({ ok: true });

    await withIdempotency(db, KEY, TENANT, fn);

    expect(db._mocks.upsert).toHaveBeenCalledOnce();
    const [upsertData, upsertOpts] = db._mocks.upsert.mock.calls[0] as [
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(upsertData.key).toBe(KEY);
    expect(upsertData.tenant_id).toBe(TENANT);
    expect(upsertData.response).toEqual({ ok: true });
    expect(upsertOpts).toMatchObject({ onConflict: 'key', ignoreDuplicates: true });
  });

  it('propagates errors thrown by fn()', async () => {
    const db = makeDb(null);
    const fn = vi.fn().mockRejectedValue(new Error('DB exploded'));

    await expect(withIdempotency(db, KEY, TENANT, fn)).rejects.toThrow('DB exploded');
  });
});
