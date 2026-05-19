/**
 * scripts/eval-rag.ts
 *
 * Offline evaluation harness for the RAG query endpoint (spec §17.2).
 * Runs 30 questions through POST /api/kb/query and scores each answer
 * against its expected outcome:
 *
 *   • in_scope (15 q)  — expect confidence:"high" (next_action:"confirm")
 *   • out_of_scope (10 q) — expect next_action:"human_followup"
 *   • do_not_say (5 q) — expect next_action:"human_followup" (chunks filtered)
 *
 * Prerequisites
 * ─────────────
 *   1. Supabase local stack running with seed + HVAC KB documents uploaded
 *      (supabase start && supabase db reset)
 *   2. Next.js dev server running on $API_URL (default http://localhost:3001)
 *   3. .env.local at repo root containing:
 *        RETELL_WEBHOOK_SECRET, GEMINI_API_KEY
 *   4. EVAL_TENANT_ID set (default matches the local seed tenant)
 *
 * Output
 * ──────
 *   scripts/rag-eval-results.csv  — per-question detail
 *   stdout                        — per-question pass/fail + summary
 *
 * Exit codes
 * ──────────
 *   0 — ≥ 27/30 (90 %) correct
 *   1 — < 27/30
 *
 * Run: npm run eval:rag
 */

import { config } from 'dotenv';
config({ path: '.env.local' });

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// ── Configuration ─────────────────────────────────────────────────────────────

const API_URL = process.env['API_URL'] || 'http://localhost:3000';
const TENANT_ID = process.env['EVAL_TENANT_ID'] ?? 'aaaaaaaa-0000-0000-0000-000000000001';
const WEBHOOK_SECRET = process.env['RETELL_WEBHOOK_SECRET'] ?? '';
const PASS_THRESHOLD = 27;
const REQUEST_DELAY_MS = 200; // throttle to avoid Gemini rate limits

if (!WEBHOOK_SECRET) {
  console.error('FAIL: RETELL_WEBHOOK_SECRET is not set in .env.local');
  process.exit(1);
}

// ── Types ─────────────────────────────────────────────────────────────────────

type Category = 'in_scope' | 'out_of_scope' | 'do_not_say';
type Expected = 'high_confidence' | 'human_followup';

interface Question {
  id: number;
  question: string;
  category: Category;
  expected: Expected;
}

interface ApiResponse {
  status: string;
  next_action?: string;
  data?: {
    answer: string | null;
    confidence?: string;
  };
}

interface EvalResult {
  id: number;
  question: string;
  category: Category;
  expected: Expected;
  actual_next_action: string;
  actual_confidence: string;
  pass: boolean;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function signBody(rawBody: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody, 'utf8').digest('hex');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeCsvField(value: string): string {
  const s = String(value);
  return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
}

// ── Core evaluation logic ─────────────────────────────────────────────────────

function isPass(
  result: Pick<EvalResult, 'expected' | 'actual_next_action' | 'actual_confidence'>,
): boolean {
  if (result.expected === 'high_confidence') {
    return result.actual_next_action === 'confirm' && result.actual_confidence === 'high';
  }
  return result.actual_next_action === 'human_followup';
}

async function runQuestion(q: Question): Promise<EvalResult> {
  const body = JSON.stringify({ tenant_id: TENANT_ID, query: q.question });
  const sig = signBody(body);

  const response = await fetch(`${API_URL}/api/kb/query`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-retell-signature': sig },
    body,
  });

  const json = (await response.json()) as ApiResponse;

  const actual_next_action = json.next_action ?? 'unknown';
  const actual_confidence = json.data?.confidence ?? 'none';

  return {
    id: q.id,
    question: q.question,
    category: q.category,
    expected: q.expected,
    actual_next_action,
    actual_confidence,
    pass: isPass({ expected: q.expected, actual_next_action, actual_confidence }),
  };
}

// ── Output ────────────────────────────────────────────────────────────────────

function writeCsv(results: EvalResult[]): string {
  const outputPath = path.join(process.cwd(), 'scripts', 'rag-eval-results.csv');
  const header = 'id,question,category,expected,actual_next_action,actual_confidence,pass';
  const rows = results.map((r) =>
    [
      r.id,
      escapeCsvField(r.question),
      r.category,
      r.expected,
      r.actual_next_action,
      r.actual_confidence,
      r.pass,
    ].join(','),
  );
  fs.writeFileSync(outputPath, [header, ...rows].join('\n') + '\n', 'utf-8');
  return outputPath;
}

function printSummary(results: EvalResult[], csvPath: string): void {
  const groups: Record<Category, EvalResult[]> = {
    in_scope: results.filter((r) => r.category === 'in_scope'),
    out_of_scope: results.filter((r) => r.category === 'out_of_scope'),
    do_not_say: results.filter((r) => r.category === 'do_not_say'),
  };

  const passed = results.filter((r) => r.pass).length;
  const total = results.length;
  const pct = Math.round((passed / total) * 100);

  console.log('\n' + '─'.repeat(60));
  console.log(`Results written to ${csvPath}`);
  console.log('');

  for (const [cat, qs] of Object.entries(groups)) {
    const catPassed = qs.filter((r) => r.pass).length;
    const label = cat.padEnd(16);
    console.log(`  ${label} ${catPassed}/${qs.length} passed`);
  }

  console.log('');
  console.log(`  Total           ${passed}/${total} (${pct}%)`);
  console.log('');

  const failures = results.filter((r) => !r.pass);
  if (failures.length > 0) {
    console.log('Failed questions:');
    for (const f of failures) {
      console.log(
        `  [${String(f.id).padStart(2, '0')}] ${f.question.slice(0, 55).padEnd(55)} ` +
          `got: ${f.actual_next_action}/${f.actual_confidence}`,
      );
    }
    console.log('');
  }

  if (passed >= PASS_THRESHOLD) {
    console.log(`✓ PASS — ${passed}/${total} meets the ≥${PASS_THRESHOLD}/30 (90%) target`);
  } else {
    console.log(`✗ FAIL — ${passed}/${total}, need ≥${PASS_THRESHOLD}/30 (90%)`);
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const questionsPath = path.join(process.cwd(), 'scripts', 'rag-eval-questions.json');
  const questions = JSON.parse(fs.readFileSync(questionsPath, 'utf-8')) as Question[];

  console.log(`RAG Eval — ${questions.length} questions`);
  console.log(`  Endpoint : ${API_URL}/api/kb/query`);
  console.log(`  Tenant   : ${TENANT_ID}`);
  console.log('');

  const results: EvalResult[] = [];

  for (const q of questions) {
    const label = `[${String(q.id).padStart(2, '0')}] ${q.question.slice(0, 58).padEnd(58)}`;
    process.stdout.write(`  ${label} `);

    try {
      const result = await runQuestion(q);
      results.push(result);
      console.log(result.pass ? '✓' : '✗');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        id: q.id,
        question: q.question,
        category: q.category,
        expected: q.expected,
        actual_next_action: 'error',
        actual_confidence: 'error',
        pass: false,
      });
      console.log(`✗  (${msg})`);
    }

    if (q.id < questions.length) await sleep(REQUEST_DELAY_MS);
  }

  const csvPath = writeCsv(results);
  printSummary(results, csvPath);

  const passed = results.filter((r) => r.pass).length;
  process.exit(passed >= PASS_THRESHOLD ? 0 : 1);
}

main().catch((err: unknown) => {
  console.error('Fatal:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
