import { createClient } from '@supabase/supabase-js';
import { noStoreFetch } from '@repo/db';

// Service-role Supabase client for voice tool routes and cron jobs.
// Bypasses RLS — every call must explicitly filter by tenant_id.
// Do not import this in client components or expose it to the browser.
let _client: ReturnType<typeof createClient> | null = null;

export function getServiceClient() {
  if (_client) return _client;
  _client = createClient(process.env['SUPABASE_URL']!, process.env['SUPABASE_SERVICE_ROLE_KEY']!, {
    auth: { persistSession: false },
    global: { fetch: noStoreFetch },
  });
  return _client;
}
