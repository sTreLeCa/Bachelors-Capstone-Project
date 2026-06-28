/** Next.js caches default fetch() GETs; Supabase REST reads must bypass that cache. */
export const noStoreFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, cache: 'no-store' });
