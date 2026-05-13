/**
 * scripts/concurrency-test.ts
 *
 * Concurrency stress-test for POST /api/voice/tool/book-appointment.
 * Fires 50 parallel requests for the same slot and asserts the EXCLUDE
 * constraint guarantees exactly one winner:
 *
 *   - 1 response with status="success"
 *   - 49 responses with status="conflict"
 *   - 1 appointment row in the DB
 *   - 0 duplicate rows
 *
 * Prerequisites
 * ─────────────
 *   1. Supabase local stack running with seed data applied
 *      (supabase start && supabase db reset)
 *   2. Next.js dev server running on $API_URL (default http://localhost:3001)
 *   3. .env.local at repo root (or apps/admin-dashboard) containing:
 *        SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *        RETELL_WEBHOOK_SECRET, SLOT_SIGNING_SECRET
 *
 * Run: npm run test:concurrency
 */

import { config } from 'dotenv';
// Load root .env.local first, then app-level as fallback for tool-specific vars
config({ path: '.env.local' });
config({ path: 'apps/admin-dashboard/.env.local' });

import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

// ── Configuration ─────────────────────────────────────────────────────────────

const API_URL = process.env['API_URL'] ?? 'http://localhost:3001';
const SUPABASE_URL = process.env['SUPABASE_URL'] ?? 'http://127.0.0.1:54321';
const SERVICE_ROLE_KEY = process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '';
const WEBHOOK_SECRET = process.env['RETELL_WEBHOOK_SECRET'] ?? 'local-dev-secret';
const SLOT_SECRET = process.env['SLOT_SIGNING_SECRET'] ?? WEBHOOK_SECRET;
const N = 50;

if (!SERVICE_ROLE_KEY) {
  console.error('FAIL: SUPABASE_SERVICE_ROLE_KEY is not set in .env.local');
  process.exit(1);
}

// Fixed UUIDs from supabase/seed.sql — deterministic across re-seeds
const TENANT_ID = 'aaaaaaaa-0000-0000-0000-000000000001';
const JOB_TYPE = 'AC Repair'; // 90-minute service seeded in §8

// ── Helpers ────────────────────────────────────────────────────────────────────

/** Replicates the slot-token signing in apps/admin-dashboard/src/lib/slot-token.ts */
function buildSlotId(tenantId: string, start: string, end: string): string {
  const payload = Buffer.from(JSON.stringify({ t: tenantId, s: start, e: end })).toString(
    'base64url',
  );
  const sig = crypto.createHmac('sha256', SLOT_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

/** Replicates Retell HMAC-SHA256 signing from packages/integrations/retell */
function signBody(rawBody: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody, 'utf8').digest('hex');
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  // Millisecond-precise run ID → unique phone and slot time across concurrent runs
  const runMs = Date.now();

  // E.164 phone derived from run timestamp (last 10 digits after country code)
  const contactPhone = `+1${(runMs % 10_000_000_000).toString().padStart(10, '0')}`;

  // Slot 90 days out at the exact run millisecond — unique per run, avoids
  // cross-run EXCLUDE constraint collisions if cleanup ever fails
  const slotStart = new Date(runMs + 90 * 24 * 3_600_000).toISOString();
  const slotEnd = new Date(runMs + 90 * 24 * 3_600_000 + 90 * 60_000).toISOString();

  let contactId = '';
  let leadId = '';
  const callIds: string[] = [];
  let passed = false;

  try {
    // 1. Insert test contact (bypasses RLS via service-role key)
    const { data: cData, error: cErr } = await db
      .from('contacts')
      .insert({ tenant_id: TENANT_ID, phone_number: contactPhone, full_name: 'Concurrency Test' })
      .select('id')
      .single();
    if (cErr || !cData) throw new Error(`Contact insert failed: ${cErr?.message ?? 'no data'}`);
    contactId = (cData as { id: string }).id;

    // 2. Insert test lead pointing to that contact
    const { data: lData, error: lErr } = await db
      .from('leads')
      .insert({
        tenant_id: TENANT_ID,
        contact_id: contactId,
        problem: 'Concurrency test fixture — safe to delete',
        urgency: 'routine',
      })
      .select('id')
      .single();
    if (lErr || !lData) throw new Error(`Lead insert failed: ${lErr?.message ?? 'no data'}`);
    leadId = (lData as { id: string }).id;

    // 3. Build slot token and N request bodies
    //    Each request uses a fresh UUID call_id so withIdempotency treats them
    //    as independent calls and all 50 actually execute the handler.
    const slotId = buildSlotId(TENANT_ID, slotStart, slotEnd);

    for (let i = 0; i < N; i++) {
      callIds.push(crypto.randomUUID());
    }

    const bodies = callIds.map((callId) =>
      JSON.stringify({
        call: { call_id: callId, metadata: { tenant_id: TENANT_ID } },
        args: { slot_id: slotId, lead_id: leadId, job_type: JOB_TYPE },
      }),
    );

    // 4. Fire all N requests in parallel
    console.log(`Sending ${N} parallel requests to ${API_URL}/api/voice/tool/book-appointment …`);
    const settled = await Promise.allSettled(
      bodies.map((body) =>
        fetch(`${API_URL}/api/voice/tool/book-appointment`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-retell-signature': signBody(body),
          },
          body,
        }).then((r) => r.json() as Promise<{ status: string }>),
      ),
    );

    // 5. Tally HTTP-level outcomes
    let successes = 0;
    let conflicts = 0;
    let unexpected = 0;

    for (const r of settled) {
      if (r.status === 'fulfilled') {
        const s = r.value?.status;
        if (s === 'success') successes++;
        else if (s === 'conflict') conflicts++;
        else unexpected++;
      } else {
        unexpected++;
      }
    }

    // 6. Verify the DB reflects exactly one booked row
    const { data: apptRows } = await db
      .from('appointments')
      .select('id')
      .eq('tenant_id', TENANT_ID)
      .eq('start_time', slotStart);
    const dbRows = apptRows?.length ?? 0;

    // 7. Assert all invariants
    passed = successes === 1 && conflicts === N - 1 && dbRows === 1 && unexpected === 0;

    if (passed) {
      console.log(`PASS: 1 success, ${N - 1} conflicts, 1 DB row`);
    } else {
      const parts: string[] = [];
      if (successes !== 1) parts.push(`successes=${successes} (want 1)`);
      if (conflicts !== N - 1) parts.push(`conflicts=${conflicts} (want ${N - 1})`);
      if (dbRows !== 1) parts.push(`DB rows=${dbRows} (want 1)`);
      if (unexpected > 0) parts.push(`unexpected=${unexpected}`);
      console.error(`FAIL: ${parts.join(', ')}`);
    }
  } finally {
    // Clean up in FK-safe order so re-runs always start with a blank slate.
    // appointments must go first because lead_id FKs reference leads.
    if (slotStart) {
      await db.from('appointments').delete().eq('tenant_id', TENANT_ID).eq('start_time', slotStart);
    }
    if (callIds.length > 0) {
      const idemKeys = callIds.map((id) => `${id}:book_appointment`);
      await db.from('idempotency_keys').delete().in('key', idemKeys);
    }
    if (leadId) {
      await db.from('leads').delete().eq('id', leadId).eq('tenant_id', TENANT_ID);
    }
    if (contactId) {
      await db.from('contacts').delete().eq('id', contactId).eq('tenant_id', TENANT_ID);
    }
  }

  process.exit(passed ? 0 : 1);
}

main().catch((err: unknown) => {
  console.error('FAIL:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
