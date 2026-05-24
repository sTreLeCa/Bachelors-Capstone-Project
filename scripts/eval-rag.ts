/**
 * scripts/eval-rag.ts
 *
 * RAG accuracy benchmark for the thesis report (Phase 7.3).
 *
 * Loads 30 questions from scripts/rag-eval-questions.json (15 in-domain,
 * 10 out-of-scope, 5 DO_NOT_SAY-restricted) and POSTs each one to the local
 * RAG retrieval endpoint with a valid Retell HMAC signature. Each response's
 * `next_action` is compared against the question's `expected_action`.
 *
 * Output:
 *   • scripts/rag-eval-results.csv  — per-question detail
 *   • stdout                        — per-question PASS/FAIL + final summary
 *
 * Exit codes:
 *   0 — ≥ 27/30 (90%) passed
 *   1 — < 27/30
 *
 * Prerequisites:
 *   1. Next dev server running at $API_URL (default http://localhost:3000)
 *   2. .env.local at the monorepo root containing RETELL_WEBHOOK_SECRET
 *      and GEMINI_API_KEY (used by the server)
 *   3. Knowledge-base documents already ingested for the seeded tenant
 *
 * Run: npm run eval:rag
 */

import { config } from 'dotenv';
config({ path: '.env.local' });

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// ── Configuration ─────────────────────────────────────────────────────────────

const API_URL = process.env['API_URL'] ?? 'http://localhost:3000';
const TENANT_ID = '00000000-0000-0000-0000-000000000001';
const WEBHOOK_SECRET = process.env['RETELL_WEBHOOK_SECRET'] ?? '';
const PASS_THRESHOLD = 27;
const REQUEST_DELAY_MS = 200; // throttles Gemini embedContent rate limits

if (!WEBHOOK_SECRET) {
  console.error('FAIL: RETELL_WEBHOOK_SECRET is not set in .env.local');
  process.exit(1);
}

// ── Types ─────────────────────────────────────────────────────────────────────

type ExpectedAction = 'answer_question' | 'human_followup';

interface Question {
  query: string;
  expected_action: ExpectedAction;
}

interface ApiResponse {
  status?: string;
  next_action?: string;
  data?: {
    answer: string | null;
    confidence?: string;
  };
}

interface EvalResult {
  query: string;
  expected: ExpectedAction;
  actual: string;
  pass: boolean;
  confidence: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function signBody(rawBody: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody, 'utf8').digest('hex');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeCsv(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

async function runQuestion(q: Question): Promise<EvalResult> {
  const body = JSON.stringify({ tenant_id: TENANT_ID, query: q.query });
  const signature = signBody(body);

  try {
    const response = await fetch(`${API_URL}/api/kb/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-retell-signature': signature,
      },
      body,
    });

    const json = (await response.json()) as ApiResponse;
    const actual = json.next_action ?? 'unknown';
    const confidence = json.data?.confidence ?? 'none';

    return {
      query: q.query,
      expected: q.expected_action,
      actual,
      pass: actual === q.expected_action,
      confidence,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      query: q.query,
      expected: q.expected_action,
      actual: `error: ${msg}`,
      pass: false,
      confidence: 'error',
    };
  }
}

function writeCsv(results: EvalResult[]): string {
  const outputPath = path.join(process.cwd(), 'scripts', 'rag-eval-results.csv');
  const header = 'Query,Expected,Actual,Result,Confidence';
  const rows = results.map((r) =>
    [
      escapeCsv(r.query),
      escapeCsv(r.expected),
      escapeCsv(r.actual),
      r.pass ? 'PASS' : 'FAIL',
      escapeCsv(r.confidence),
    ].join(','),
  );
  fs.writeFileSync(outputPath, [header, ...rows].join('\n') + '\n', 'utf-8');
  return outputPath;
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

  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    if (!q) continue;

    const label =
      `[${String(i + 1).padStart(2, '0')}/${questions.length}] ` +
      q.query.slice(0, 60).padEnd(60);
    process.stdout.write(`  ${label} `);

    const result = await runQuestion(q);
    results.push(result);
    console.log(result.pass ? 'PASS' : 'FAIL');

    if (i < questions.length - 1) await sleep(REQUEST_DELAY_MS);
  }

  const csvPath = writeCsv(results);
  const passed = results.filter((r) => r.pass).length;
  const total = results.length;

  console.log('');
  console.log(`Results written to ${csvPath}`);
  console.log('');
  console.log(`Passed: ${passed}/${total}`);

  if (passed < PASS_THRESHOLD) {
    console.log(`Threshold not met (need ≥ ${PASS_THRESHOLD}/${total} for 90%).`);
  }

  process.exit(passed >= PASS_THRESHOLD ? 0 : 1);
}

main().catch((err: unknown) => {
  console.error('Fatal:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
