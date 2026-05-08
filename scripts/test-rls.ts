/**
 * scripts/test-rls.ts
 *
 * Verifies tenant Row Level Security isolation end-to-end.
 * Exits 0 when all 8 tests pass; exits 1 on any failure.
 *
 * Prerequisites
 * ─────────────
 * 1. .env.local in repo root:
 *      SUPABASE_URL=
 *      SUPABASE_ANON_KEY=
 *      SUPABASE_SERVICE_ROLE_KEY=
 * 2. A custom access token hook must be installed in Supabase Auth so that
 *    auth.jwt() ->> 'tenant_id' resolves after sign-in. Without it, every
 *    USING / WITH CHECK clause compares against NULL and all queries are denied.
 */
import { config } from 'dotenv';
config({ path: '.env.local' });

import { createClient } from '@supabase/supabase-js';

// ─── environment ─────────────────────────────────────────────────────────────

const url = process.env['SUPABASE_URL'];
const anonKey = process.env['SUPABASE_ANON_KEY'];
const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];

if (!url || !anonKey || !serviceKey) {
  console.error(
    'Missing required env vars: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY',
  );
  process.exit(1);
}

// TypeScript narrowing: url/anonKey/serviceKey are string from here on.
const SUPABASE_URL: string = url;
const SUPABASE_ANON_KEY: string = anonKey;
const SUPABASE_SERVICE_ROLE_KEY: string = serviceKey;

// ─── output helpers ───────────────────────────────────────────────────────────

const G = '\x1b[32m';
const R = '\x1b[31m';
const B = '\x1b[1m';
const Z = '\x1b[0m';

let passed = 0;
let failed = 0;

function ok(label: string): void {
  console.log(`  ${G}✓${Z} ${label}`);
  passed++;
}

function ko(label: string, detail: string): void {
  console.log(`  ${R}✗${Z} ${label}`);
  if (detail) console.log(`      ${R}→${Z} ${detail}`);
  failed++;
}

function check(label: string, condition: boolean, detail: string): void {
  if (condition) ok(label);
  else ko(label, detail);
}

function isRejected(error: { message: string } | null | undefined): boolean {
  return error != null;
}

// ─── main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const svc = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  // IDs captured during setup; used in the finally block for cleanup.
  let uidA: string | undefined;
  let uidB: string | undefined;
  let tenantAId: string | undefined;
  let tenantBId: string | undefined;

  try {
    // ── Setup ─────────────────────────────────────────────────────────────
    console.log(`\n${B}Setup${Z}`);

    // Tenants
    const tARes = await svc
      .from('tenants')
      .insert({ name: 'RLS Test Tenant A', slug: 'rls-test-a', timezone: 'America/Chicago' })
      .select('id')
      .single();
    if (tARes.error || !tARes.data) throw new Error(`Create tenant A: ${tARes.error?.message}`);
    tenantAId = (tARes.data as Record<string, unknown>)['id'] as string;

    const tBRes = await svc
      .from('tenants')
      .insert({ name: 'RLS Test Tenant B', slug: 'rls-test-b', timezone: 'America/Chicago' })
      .select('id')
      .single();
    if (tBRes.error || !tBRes.data) throw new Error(`Create tenant B: ${tBRes.error?.message}`);
    tenantBId = (tBRes.data as Record<string, unknown>)['id'] as string;

    // Real authenticatable auth.users rows via Admin API
    const authARes = await svc.auth.admin.createUser({
      email: 'rls-test-a@example.com',
      password: 'test-password-a',
      email_confirm: true,
      app_metadata: { tenant_id: tenantAId },
    });
    if (!authARes.data?.user) throw new Error(`Create auth user A: ${authARes.error?.message}`);
    uidA = authARes.data.user.id;

    const authBRes = await svc.auth.admin.createUser({
      email: 'rls-test-b@example.com',
      password: 'test-password-b',
      email_confirm: true,
      app_metadata: { tenant_id: tenantBId },
    });
    if (!authBRes.data?.user) throw new Error(`Create auth user B: ${authBRes.error?.message}`);
    uidB = authBRes.data.user.id;

    // Link users to tenants
    await svc.from('tenant_users').insert({ tenant_id: tenantAId, user_id: uidA, role: 'admin' });
    await svc.from('tenant_users').insert({ tenant_id: tenantBId, user_id: uidB, role: 'admin' });

    // ── Seed Tenant A fixtures (service role bypasses RLS) ────────────────
    const contARes = await svc
      .from('contacts')
      .insert({ tenant_id: tenantAId, first_name: 'Alice', phone_number: '+15120010001' })
      .select('id')
      .single();
    if (!contARes.data) throw new Error(`Create contact A: ${contARes.error?.message}`);
    const contAId = (contARes.data as Record<string, unknown>)['id'] as string;

    const svcARes = await svc
      .from('services')
      .insert({
        tenant_id: tenantAId,
        name: 'Test Service',
        duration_minutes: 60,
        buffer_minutes: 0,
      })
      .select('id')
      .single();
    if (!svcARes.data) throw new Error(`Create service A: ${svcARes.error?.message}`);
    const serviceAId = (svcARes.data as Record<string, unknown>)['id'] as string;

    const leadARes = await svc
      .from('leads')
      .insert({ tenant_id: tenantAId, contact_id: contAId, status: 'new' })
      .select('id')
      .single();
    if (!leadARes.data) throw new Error(`Create lead A: ${leadARes.error?.message}`);
    const leadAId = (leadARes.data as Record<string, unknown>)['id'] as string;

    await svc.from('appointments').insert({
      tenant_id: tenantAId,
      contact_id: contAId,
      service_id: serviceAId,
      start_time: '2026-10-01T10:00:00+00:00',
      end_time: '2026-10-01T11:00:00+00:00',
    });

    await svc.from('messages').insert({
      tenant_id: tenantAId,
      contact_id: contAId,
      channel: 'sms',
      body: 'Seed message A',
    });

    const docARes = await svc
      .from('kb_documents')
      .insert({ tenant_id: tenantAId, title: 'Doc A', storage_path: 'test/a.pdf', metadata: {} })
      .select('id')
      .single();
    if (!docARes.data) throw new Error(`Create kb_document A: ${docARes.error?.message}`);
    const docAId = (docARes.data as Record<string, unknown>)['id'] as string;

    // pgvector accepts a JSON-array string for the embedding column
    const zeroVec = `[${new Array<number>(1536).fill(0).join(',')}]`;
    await svc.from('kb_chunks').insert({
      tenant_id: tenantAId,
      document_id: docAId,
      chunk_index: 0,
      chunk_text: 'test chunk A',
      embedding: zeroVec,
      metadata: {},
    });

    const auditARes = await svc
      .from('audit_events')
      .insert({ tenant_id: tenantAId, actor: 'test-script', action: 'rls.setup' })
      .select('id, actor')
      .single();
    if (!auditARes.data) throw new Error(`Create audit event A: ${auditARes.error?.message}`);
    const auditAId = (auditARes.data as Record<string, unknown>)['id'] as string;
    const auditAOrigActor = (auditARes.data as Record<string, unknown>)['actor'] as string;

    // ── Seed Tenant B fixtures (minimal — only cross-tenant tests need these) ─
    const contBRes = await svc
      .from('contacts')
      .insert({ tenant_id: tenantBId, first_name: 'Bob', phone_number: '+15120010002' })
      .select('id')
      .single();
    if (!contBRes.data) throw new Error(`Create contact B: ${contBRes.error?.message}`);
    const contBId = (contBRes.data as Record<string, unknown>)['id'] as string;

    await svc.from('leads').insert({ tenant_id: tenantBId, contact_id: contBId, status: 'new' });

    console.log('  tenants, auth users, and fixture rows created\n');

    // Sign in as Tenant A — JWT carries the claims that trigger RLS policies
    const signInRes = await anon.auth.signInWithPassword({
      email: 'rls-test-a@example.com',
      password: 'test-password-a',
    });
    if (signInRes.error ?? !signInRes.data.session) {
      throw new Error(`Sign in tenant A: ${signInRes.error?.message}`);
    }
    const { access_token } = signInRes.data.session;

    const clientA = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${access_token}` } },
    });

    // ── Tests ─────────────────────────────────────────────────────────────
    console.log(`${B}Tests${Z}`);

    // ── 1: SELECT isolation across 5 tables ─────────────────────────────
    {
      const tables = ['leads', 'appointments', 'contacts', 'messages', 'kb_chunks'] as const;
      let allOk = true;
      let detail = '';
      for (const table of tables) {
        const { data, error } = await clientA.from(table).select('tenant_id');
        if (error) {
          detail = `${table}: ${error.message}`;
          allOk = false;
          break;
        }
        const rows = (data as Array<Record<string, unknown>>) ?? [];
        if (rows.length === 0) {
          detail =
            `${table}: 0 rows — custom access token hook may be missing` +
            ` (auth.jwt() ->> 'tenant_id' must resolve)`;
          allOk = false;
          break;
        }
        const wrong = rows.filter((r) => r['tenant_id'] !== tenantAId);
        if (wrong.length > 0) {
          detail = `${table}: ${wrong.length} row(s) from a different tenant`;
          allOk = false;
          break;
        }
      }
      check('Test 1 — SELECT on 5 tables returns only tenant-A rows', allOk, detail);
    }

    // ── 2: Explicit cross-tenant WHERE returns 0 rows ────────────────────
    {
      const { data, error } = await clientA.from('leads').select('id').eq('tenant_id', tenantBId);
      check(
        'Test 2 — SELECT leads WHERE tenant_id=B returns 0 rows',
        !error && ((data as unknown[]) ?? []).length === 0,
        error?.message ?? `got ${((data as unknown[]) ?? []).length} rows`,
      );
    }

    // ── 3: INSERT with B's tenant_id rejected by RLS WITH CHECK ──────────
    {
      const { error } = await clientA.from('leads').insert({
        tenant_id: tenantBId,
        contact_id: contAId,
        status: 'new',
      });
      check(
        'Test 3 — INSERT leads with tenant_id=B rejected by RLS',
        isRejected(error),
        error ? `correctly rejected (${error.message})` : 'INSERT succeeded — RLS not enforced',
      );
    }

    // ── 4: UPDATE cannot change tenant_id (WITH CHECK blocks it) ─────────
    {
      const { error } = await clientA
        .from('leads')
        .update({ tenant_id: tenantBId })
        .eq('id', leadAId);
      // Verify the row still carries A's tenant_id regardless of whether an
      // error was returned or 0 rows were silently skipped.
      const { data: verify } = await svc
        .from('leads')
        .select('tenant_id')
        .eq('id', leadAId)
        .single();
      const unchanged =
        ((verify as Record<string, unknown> | null)?.['tenant_id'] ?? '') === tenantAId;
      check(
        'Test 4 — UPDATE leads SET tenant_id=B rejected',
        isRejected(error) || unchanged,
        error?.message ??
          (unchanged
            ? 'tenant_id unchanged (0 rows modified)'
            : 'tenant_id was changed — RLS not enforced'),
      );
    }

    // ── 5: INSERT appointment with cross-tenant contact_id rejected by FK ─
    // clientA's JWT enforces tenant_id = tenantAId; using contBId means the
    // composite FK (tenantAId, contBId) does not exist in contacts → FK error.
    {
      const { error } = await clientA.from('appointments').insert({
        tenant_id: tenantAId,
        contact_id: contBId,
        service_id: serviceAId,
        start_time: '2026-10-02T10:00:00+00:00',
        end_time: '2026-10-02T11:00:00+00:00',
      });
      check(
        'Test 5 — INSERT appointment with cross-tenant contact_id rejected by composite FK',
        isRejected(error),
        error
          ? `correctly rejected (${error.message})`
          : 'INSERT succeeded — composite FK not enforced',
      );
    }

    // ── 6: INSERT into audit_events succeeds ──────────────────────────────
    {
      const { error } = await clientA.from('audit_events').insert({
        tenant_id: tenantAId,
        actor: 'rls-test-a@example.com',
        action: 'rls.test6',
      });
      check('Test 6 — INSERT into audit_events succeeds', !isRejected(error), error?.message ?? '');
    }

    // ── 7: UPDATE on audit_events rejected (no UPDATE policy) ────────────
    {
      const { error } = await clientA
        .from('audit_events')
        .update({ actor: 'tampered' })
        .eq('id', auditAId);
      const { data: verify } = await svc
        .from('audit_events')
        .select('actor')
        .eq('id', auditAId)
        .single();
      const row = verify as Record<string, unknown> | null;
      const unchanged = (row?.['actor'] ?? '') === auditAOrigActor;
      check(
        'Test 7 — UPDATE audit_events rejected (no UPDATE policy)',
        isRejected(error) || unchanged,
        error?.message ??
          (unchanged
            ? 'actor unchanged (0 rows modified)'
            : `actor changed to "${String(row?.['actor'] ?? '')}" — policy missing`),
      );
    }

    // ── 8: DELETE on audit_events rejected (no DELETE policy) ────────────
    {
      const { error } = await clientA.from('audit_events').delete().eq('id', auditAId);
      const { data: verify } = await svc
        .from('audit_events')
        .select('id')
        .eq('id', auditAId)
        .single();
      const stillExists = verify !== null;
      check(
        'Test 8 — DELETE audit_events rejected (no DELETE policy)',
        isRejected(error) || stillExists,
        error?.message ??
          (stillExists ? '0 rows deleted, row still exists' : 'ROW DELETED — policy missing'),
      );
    }
  } finally {
    // ── Cleanup (always runs even if setup or a test throws) ──────────────
    console.log(`\n${B}Cleanup${Z}`);
    if (uidA) {
      const { error } = await svc.auth.admin.deleteUser(uidA);
      if (error) console.warn(`  Warning: delete auth user A — ${error.message}`);
    }
    if (uidB) {
      const { error } = await svc.auth.admin.deleteUser(uidB);
      if (error) console.warn(`  Warning: delete auth user B — ${error.message}`);
    }
    // ON DELETE CASCADE removes all child rows (tenant_users, contacts,
    // leads, appointments, messages, kb_chunks, audit_events …)
    if (tenantAId) await svc.from('tenants').delete().eq('id', tenantAId);
    if (tenantBId) await svc.from('tenants').delete().eq('id', tenantBId);
    console.log('  auth users and tenants deleted (CASCADE removed all child rows)');
  }

  // ── Result ────────────────────────────────────────────────────────────────
  console.log(
    `\n${B}Result:${Z} ${G}${passed} passed${Z}  ${failed > 0 ? R : G}${failed} failed${Z}\n`,
  );
  if (failed > 0) process.exit(1);
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`\n${R}Fatal:${Z} setup failed — ${msg}`);
  process.exit(1);
});
