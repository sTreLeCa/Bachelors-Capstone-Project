/**
 * scripts/benchmark.ts
 *
 * Latency benchmark for the voice-reception platform.
 *
 * §1  Voice tool latency   — 8 endpoints × 100 sequential requests
 *                            Target: p95 < 200 ms
 * §2  book_appointment     — 100 unique slots (each actually books)
 *                            Target: p99 < 500 ms
 * §3  RAG query latency    — 20 questions from rag-eval-questions.json
 *                            Target: p95 < 300 ms
 *
 * Prerequisites
 * ─────────────
 *   1. Supabase local stack running with seed data applied
 *      (supabase start && supabase db reset)
 *   2. Next.js dev server on $API_URL (default http://localhost:3000)
 *   3. .env.local at repo root containing:
 *        SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *        RETELL_WEBHOOK_SECRET, SLOT_SIGNING_SECRET
 *
 * Output
 * ──────
 *   scripts/benchmark-results.json — machine-readable results
 *   stdout                         — markdown table for copy-paste into report
 *
 * Run: npm run benchmark
 */

import { config } from 'dotenv';
config({ path: '.env.local' });
config({ path: 'apps/admin-dashboard/.env.local' });

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

// ── Configuration ─────────────────────────────────────────────────────────────

const API_URL = process.env['API_URL'] ?? 'http://localhost:3000';
const SUPABASE_URL = process.env['SUPABASE_URL'] ?? 'http://127.0.0.1:54321';
const SERVICE_ROLE_KEY = process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '';
const WEBHOOK_SECRET = process.env['RETELL_WEBHOOK_SECRET'] ?? 'local-dev-secret';
const SLOT_SECRET = process.env['SLOT_SIGNING_SECRET'] ?? WEBHOOK_SECRET;

const TENANT_ID = 'aaaaaaaa-0000-0000-0000-000000000001';
const AC_REPAIR_SERVICE_ID = 'dddddddd-0000-0000-0000-000000000001';
const VOICE_TOOL_RUNS = 100;
const BOOK_RUNS = 100;
const RAG_RUNS = 20;
const RAG_DELAY_MS = 200;

if (!SERVICE_ROLE_KEY) {
  console.error('FAIL: SUPABASE_SERVICE_ROLE_KEY is not set in .env.local');
  process.exit(1);
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface EndpointResult {
  endpoint: string;
  n: number;
  p50: number;
  p95: number;
  p99: number;
  target: string;
  pass: boolean;
}

interface BenchmarkResults {
  timestamp: string;
  api_url: string;
  sections: {
    voice_tools: EndpointResult[];
    book_appointment: EndpointResult;
    rag: EndpointResult;
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function signBody(rawBody: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody, 'utf8').digest('hex');
}

/** Replicates apps/admin-dashboard/src/lib/slot-token.ts */
function buildSlotId(tenantId: string, start: string, end: string): string {
  const payload = Buffer.from(JSON.stringify({ t: tenantId, s: start, e: end })).toString(
    'base64url',
  );
  const sig = crypto.createHmac('sha256', SLOT_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((sorted.length * p) / 100) - 1;
  return sorted[Math.max(0, idx)]!;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function voiceBody(callId: string, toolArgs: Record<string, unknown>): string {
  // lookup_customer reads the caller from call.from_number; derive it from the
  // tool's phone arg when present so that endpoint exercises the real DB path.
  const fromNumber = typeof toolArgs.phone === 'string' ? toolArgs.phone : '+15125550000';
  return JSON.stringify({
    call: { call_id: callId, from_number: fromNumber, metadata: { tenant_id: TENANT_ID } },
    args: toolArgs,
  });
}

async function timedPost(
  url: string,
  rawBody: string,
): Promise<{ ms: number; json: Record<string, unknown> }> {
  const t0 = performance.now();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-retell-signature': signBody(rawBody) },
    body: rawBody,
  });
  const ms = performance.now() - t0;
  const json = (await res.json()) as Record<string, unknown>;
  return { ms, json };
}

function computeStats(
  endpoint: string,
  latencies: number[],
  targetLabel: string,
  passFn: (p50: number, p95: number, p99: number) => boolean,
): EndpointResult {
  const sorted = [...latencies].sort((a, b) => a - b);
  const p50 = Math.round(percentile(sorted, 50));
  const p95 = Math.round(percentile(sorted, 95));
  const p99 = Math.round(percentile(sorted, 99));
  return {
    endpoint,
    n: latencies.length,
    p50,
    p95,
    p99,
    target: targetLabel,
    pass: passFn(p50, p95, p99),
  };
}

// ── Section 1: 8 voice tool endpoints ────────────────────────────────────────

async function runVoiceTools(
  fixtureContactId: string,
  fixtureApptId: string,
  runMs: number,
  createdCallLogIds: string[],
): Promise<EndpointResult[]> {
  console.log('\n§1 Voice tool latency (8 endpoints × 100 requests)');

  // get-availability needs a date range in the future; 30-37 days out covers a full week
  const rangeStart = new Date(runMs + 30 * 24 * 3_600_000).toISOString();
  const rangeEnd = new Date(runMs + 37 * 24 * 3_600_000).toISOString();

  // Contact phone used for create-or-update-lead (fixture contact exists → hits update path)
  const fixturePhone = `+1${(runMs % 10_000_000_000).toString().padStart(10, '0')}`;

  const endpoints: Array<{
    path: string;
    toolName: string;
    args: () => Record<string, unknown>;
  }> = [
    {
      path: 'lookup-customer',
      toolName: 'lookup_customer',
      // Nonexistent phone → fast DB miss, no side effects
      args: () => ({ phone: '+10000000000' }),
    },
    {
      path: 'check-service-area',
      toolName: 'check_service_area',
      // ZIP not in service_areas → not_eligible, no side effects
      args: () => ({ zip: '99999' }),
    },
    {
      path: 'get-availability',
      toolName: 'get_availability',
      args: () => ({
        job_type: 'AC Repair',
        date_range: { start: rangeStart, end: rangeEnd },
        urgency: 'routine',
      }),
    },
    {
      path: 'create-or-update-lead',
      toolName: 'create_or_update_lead',
      // Uses fixture contact phone → existing contact branch, inserts new lead each time
      args: () => ({
        phone: fixturePhone,
        problem: 'benchmark fixture — AC not cooling',
        urgency: 'routine',
      }),
    },
    {
      path: 'send-message',
      toolName: 'send_message',
      // Each request uses a unique call_id so idempotency never short-circuits
      args: () => ({
        contact_id: fixtureContactId,
        template_id: 'confirmation_sms',
        channel: 'sms',
        payload: {
          first_name: 'Bench',
          service_name: 'AC Repair',
          date: '2026-06-01',
          time: '10:00 AM',
          business_phone: '5125550100',
        },
      }),
    },
    {
      path: 'cancel-appointment',
      toolName: 'cancel_appointment',
      // First request cancels; remaining 99 read the cancelled status (idempotent return)
      args: () => ({ appointment_id: fixtureApptId, reason: 'benchmark' }),
    },
    {
      path: 'handoff-to-human',
      toolName: 'handoff_to_human',
      args: () => ({ reason: 'benchmark test' }),
    },
    {
      path: 'create-call-log',
      toolName: 'create_call_log',
      args: () => ({ outcome: 'completed', duration_seconds: 30, summary: 'benchmark run' }),
    },
  ];

  const results: EndpointResult[] = [];

  for (const ep of endpoints) {
    const latencies: number[] = [];
    process.stdout.write(`  ${ep.path.padEnd(26)}`);

    for (let i = 0; i < VOICE_TOOL_RUNS; i++) {
      const callId = `bench-${runMs}-${ep.path}-${i}`;
      const body = voiceBody(callId, ep.args());
      const url = `${API_URL}/api/voice/tool/${ep.path}`;

      try {
        const { ms, json } = await timedPost(url, body);
        latencies.push(ms);
        // Track internal call UUIDs so we can clean up call_transcripts → calls
        if (ep.path === 'create-call-log') {
          const data = (json as { data?: { call_log_id?: string } }).data;
          if (data?.call_log_id) createdCallLogIds.push(data.call_log_id);
        }
      } catch {
        latencies.push(9999);
      }
    }

    const r = computeStats(ep.path, latencies, 'p95<200ms', (_, p95) => p95 < 200);
    results.push(r);
    console.log(`p50=${r.p50}ms  p95=${r.p95}ms  p99=${r.p99}ms  ${r.pass ? '✓' : '✗'}`);
  }

  return results;
}

// ── Section 2: book_appointment ───────────────────────────────────────────────

async function runBookAppointment(
  fixtureLeadId: string,
  runMs: number,
  bookSlotStarts: string[],
  bookCallIds: string[],
): Promise<EndpointResult> {
  console.log('\n§2 book_appointment latency (100 unique slots)');

  const latencies: number[] = [];
  // Slots start far in the future (randomised), spaced 2 h apart, so they don't
  // collide with existing appointments under the exclusion constraint.
  const baseMs = runMs + (7300 + Math.floor(Math.random() * 3650)) * 24 * 3_600_000;

  for (let i = 0; i < BOOK_RUNS; i++) {
    const slotStart = new Date(baseMs + i * 2 * 3_600_000).toISOString();
    const slotEnd = new Date(baseMs + i * 2 * 3_600_000 + 90 * 60_000).toISOString();
    bookSlotStarts.push(slotStart);

    const callId = crypto.randomUUID();
    bookCallIds.push(callId);

    const body = voiceBody(callId, {
      slot_id: buildSlotId(TENANT_ID, slotStart, slotEnd),
      lead_id: fixtureLeadId,
      job_type: 'AC Repair',
    });

    try {
      const { ms } = await timedPost(`${API_URL}/api/voice/tool/book-appointment`, body);
      latencies.push(ms);
    } catch {
      latencies.push(9999);
    }

    if (i % 10 === 9) process.stdout.write('.');
  }

  console.log('');
  const r = computeStats('book-appointment', latencies, 'p99<500ms', (_, __, p99) => p99 < 500);
  console.log(`  p50=${r.p50}ms  p95=${r.p95}ms  p99=${r.p99}ms  ${r.pass ? '✓' : '✗'}`);
  return r;
}

// ── Section 3: RAG query ──────────────────────────────────────────────────────

async function runRag(runMs: number): Promise<EndpointResult> {
  void runMs; // no fixtures needed for RAG
  console.log('\n§3 RAG query latency (20 questions)');

  const questionsPath = path.join(process.cwd(), 'scripts', 'rag-eval-questions.json');
  const questions = (
    JSON.parse(fs.readFileSync(questionsPath, 'utf-8')) as Array<{ question: string }>
  ).slice(0, RAG_RUNS);

  const latencies: number[] = [];

  for (let i = 0; i < questions.length; i++) {
    const body = JSON.stringify({ tenant_id: TENANT_ID, query: questions[i]!.question });
    try {
      const { ms } = await timedPost(`${API_URL}/api/kb/query`, body);
      latencies.push(ms);
    } catch {
      latencies.push(9999);
    }
    if (i < questions.length - 1) await sleep(RAG_DELAY_MS);
    if (i % 5 === 4) process.stdout.write('.');
  }

  console.log('');
  const r = computeStats('rag-query', latencies, 'p95<300ms', (_, p95) => p95 < 300);
  console.log(`  p50=${r.p50}ms  p95=${r.p95}ms  p99=${r.p99}ms  ${r.pass ? '✓' : '✗'}`);
  return r;
}

// ── Output ────────────────────────────────────────────────────────────────────

function printMarkdown(results: BenchmarkResults): void {
  const rows = [
    ...results.sections.voice_tools,
    results.sections.book_appointment,
    results.sections.rag,
  ];

  console.log('\n' + '─'.repeat(76));
  console.log('## Benchmark Results\n');
  console.log(
    '| Endpoint                  | n   | p50 (ms) | p95 (ms) | p99 (ms) | Target    | Status |',
  );
  console.log(
    '|---------------------------|-----|----------|----------|----------|-----------|--------|',
  );

  for (const r of rows) {
    const ep = r.endpoint.padEnd(25);
    const n = String(r.n).padStart(3);
    const p50 = String(r.p50).padStart(8);
    const p95 = String(r.p95).padStart(8);
    const p99 = String(r.p99).padStart(8);
    const tgt = r.target.padEnd(9);
    console.log(
      `| ${ep} | ${n} | ${p50} | ${p95} | ${p99} | ${tgt} | ${r.pass ? '✓ PASS' : '✗ FAIL'} |`,
    );
  }

  const passed = rows.filter((r) => r.pass).length;
  console.log(
    `\n_Generated: ${results.timestamp} · Endpoint: ${results.api_url} · ${passed}/${rows.length} targets met_\n`,
  );
}

function writeJson(results: BenchmarkResults): string {
  const outputPath = path.join(process.cwd(), 'scripts', 'benchmark-results.json');
  fs.writeFileSync(outputPath, JSON.stringify(results, null, 2) + '\n', 'utf-8');
  return outputPath;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const runMs = Date.now();

  // Unique phone derived from timestamp — avoids collisions across concurrent runs
  const contactPhone = `+1${(runMs % 10_000_000_000).toString().padStart(10, '0')}`;

  // Fixture appointment far in the future (randomised) so it never collides with
  // existing rows under the exclusion constraint in a populated database.
  const fixtureOffsetMs = (3650 + Math.floor(Math.random() * 3650)) * 24 * 3_600_000;
  const fixtureApptStart = new Date(runMs + fixtureOffsetMs).toISOString();
  const fixtureApptEnd = new Date(runMs + fixtureOffsetMs + 90 * 60_000).toISOString();

  let fixtureContactId = '';
  let fixtureLeadId = '';
  let fixtureApptId = '';

  // Mutable cleanup lists populated during benchmark runs
  const createdCallLogIds: string[] = []; // internal call UUIDs from create_call_log responses
  const bookSlotStarts: string[] = []; // ISO start times of book_appointment slots
  const bookCallIds: string[] = []; // call UUIDs used in §2 (for idempotency_keys)

  console.log(`Benchmark — ${new Date(runMs).toISOString()}`);
  console.log(`  Endpoint : ${API_URL}`);
  console.log(`  Tenant   : ${TENANT_ID}`);

  try {
    // ── Create fixtures ──────────────────────────────────────────────────────

    const { data: cData, error: cErr } = await db
      .from('contacts')
      .insert({ tenant_id: TENANT_ID, phone_number: contactPhone, full_name: 'Benchmark Contact' })
      .select('id')
      .single();
    if (cErr || !cData) throw new Error(`Contact insert: ${cErr?.message ?? 'no data'}`);
    fixtureContactId = (cData as { id: string }).id;

    const { data: lData, error: lErr } = await db
      .from('leads')
      .insert({
        tenant_id: TENANT_ID,
        contact_id: fixtureContactId,
        problem: 'benchmark fixture',
        urgency: 'routine',
      })
      .select('id')
      .single();
    if (lErr || !lData) throw new Error(`Lead insert: ${lErr?.message ?? 'no data'}`);
    fixtureLeadId = (lData as { id: string }).id;

    const { data: aData, error: aErr } = await db
      .from('appointments')
      .insert({
        tenant_id: TENANT_ID,
        contact_id: fixtureContactId,
        lead_id: fixtureLeadId,
        service_id: AC_REPAIR_SERVICE_ID,
        start_time: fixtureApptStart,
        end_time: fixtureApptEnd,
        status: 'confirmed',
        sync_status: 'pending',
      })
      .select('id')
      .single();
    if (aErr || !aData) throw new Error(`Appointment insert: ${aErr?.message ?? 'no data'}`);
    fixtureApptId = (aData as { id: string }).id;

    // ── Run sections ─────────────────────────────────────────────────────────

    const voiceToolResults = await runVoiceTools(
      fixtureContactId,
      fixtureApptId,
      runMs,
      createdCallLogIds,
    );
    const bookResult = await runBookAppointment(fixtureLeadId, runMs, bookSlotStarts, bookCallIds);
    const ragResult = await runRag(runMs);

    // ── Write output ─────────────────────────────────────────────────────────

    const benchmarkResults: BenchmarkResults = {
      timestamp: new Date().toISOString(),
      api_url: API_URL,
      sections: {
        voice_tools: voiceToolResults,
        book_appointment: bookResult,
        rag: ragResult,
      },
    };

    printMarkdown(benchmarkResults);
    const jsonPath = writeJson(benchmarkResults);
    console.log(`Results written to ${jsonPath}`);
  } finally {
    // Cleanup in FK-safe order (appointments before leads before contacts)

    if (bookSlotStarts.length > 0) {
      await db
        .from('appointments')
        .delete()
        .eq('tenant_id', TENANT_ID)
        .in('start_time', bookSlotStarts);
    }
    if (fixtureApptId) {
      await db.from('appointments').delete().eq('tenant_id', TENANT_ID).eq('id', fixtureApptId);
    }

    // call_transcripts FK → calls has no ON DELETE CASCADE; delete child first
    if (createdCallLogIds.length > 0) {
      await db
        .from('call_transcripts')
        .delete()
        .eq('tenant_id', TENANT_ID)
        .in('call_id', createdCallLogIds);
      await db.from('calls').delete().eq('tenant_id', TENANT_ID).in('id', createdCallLogIds);
    }

    if (fixtureContactId) {
      await db
        .from('messages')
        .delete()
        .eq('tenant_id', TENANT_ID)
        .eq('contact_id', fixtureContactId);
      // Deletes fixture lead + 100 leads created by create-or-update-lead bench
      await db.from('leads').delete().eq('tenant_id', TENANT_ID).eq('contact_id', fixtureContactId);
    }

    // Idempotency keys: §1 idempotent tools used string call_ids prefixed bench-${runMs}-
    // §2 used UUID call_ids with key pattern `${uuid}:book_appointment`
    if (runMs) {
      await db
        .from('idempotency_keys')
        .delete()
        .eq('tenant_id', TENANT_ID)
        .like('key', `bench-${runMs}-%`);
    }
    if (bookCallIds.length > 0) {
      const bookKeys = bookCallIds.map((id) => `${id}:book_appointment`);
      await db.from('idempotency_keys').delete().in('key', bookKeys);
    }

    if (fixtureContactId) {
      await db.from('contacts').delete().eq('tenant_id', TENANT_ID).eq('id', fixtureContactId);
    }
  }
}

main().catch((err: unknown) => {
  console.error('Fatal:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
