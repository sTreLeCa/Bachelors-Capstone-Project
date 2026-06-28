import { createClient } from '@supabase/supabase-js';
import { noStoreFetch } from './no-store-fetch';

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
  if (_client) {
    // #region agent log
    fetch('http://127.0.0.1:7663/ingest/8d498ad7-6016-461a-842d-005e7e064291', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '3f839c' },
      body: JSON.stringify({
        sessionId: '3f839c',
        location: 'service.ts:24',
        message: 'createServiceClient reused singleton',
        data: { singletonReused: true },
        timestamp: Date.now(),
        hypothesisId: 'D',
        runId: 'pre-fix',
      }),
    }).catch(() => {});
    // #endregion
    return _client;
  }
  const supabaseUrl = process.env['SUPABASE_URL']!;
  const supabaseHost = new URL(supabaseUrl).host;
  // #region agent log
  console.log(
    '[dbg][createServiceClient] creating singleton supabaseHost=',
    supabaseHost,
    'noStoreFetch=true',
  );
  fetch('http://127.0.0.1:7663/ingest/8d498ad7-6016-461a-842d-005e7e064291', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '3f839c' },
    body: JSON.stringify({
      sessionId: '3f839c',
      location: 'service.ts:32',
      message: 'createServiceClient new singleton',
      data: { supabaseHost, singletonReused: false },
      timestamp: Date.now(),
      hypothesisId: 'A-D',
      runId: 'pre-fix',
    }),
  }).catch(() => {});
  // #endregion
  _client = createClient(supabaseUrl, process.env['SUPABASE_SERVICE_ROLE_KEY']!, {
    auth: { persistSession: false },
    global: { fetch: noStoreFetch },
  });
  return _client;
}
