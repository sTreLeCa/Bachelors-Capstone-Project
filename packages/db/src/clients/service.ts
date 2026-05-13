import { createClient } from '@supabase/supabase-js';

// ─────────────────────────────────────────────────────────────────────────────
// THIS BYPASSES RLS — every query MUST explicitly filter by tenant_id.
//
// The service role key grants unrestricted access to all rows in every table.
// Any missing `WHERE tenant_id = $1` clause will silently expose cross-tenant
// data to the caller. There are zero row-level guardrails at the DB layer when
// this client is used — isolation is entirely the caller's responsibility.
//
// Acceptable call sites:
//   • Voice tool route handlers (tenant_id extracted from Retell webhook payload)
//   • Cron jobs that process rows across all tenants intentionally
//   • Admin scripts run by platform operators
//
// Never import this in a client component or expose the returned client
// (or the SUPABASE_SERVICE_ROLE_KEY env var) to the browser.
// ─────────────────────────────────────────────────────────────────────────────

let _client: ReturnType<typeof createClient> | null = null;

export function createServiceClient() {
  if (_client) return _client;
  _client = createClient(process.env['SUPABASE_URL']!, process.env['SUPABASE_SERVICE_ROLE_KEY']!, {
    auth: { persistSession: false },
  });
  return _client;
}
