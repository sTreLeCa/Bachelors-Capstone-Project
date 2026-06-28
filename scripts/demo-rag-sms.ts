/**
 * scripts/demo-rag-sms.ts
 *
 * Live demo of the RAG-answer + SMS-fallback flow for the defense.
 * It simulates the voice tools the agent calls and sends a REAL text message
 * (the retrieved knowledge-base answer) to a phone number you provide.
 *
 * Flow:
 *   1. create-or-update-lead   → registers a contact with YOUR FRIEND'S phone
 *   2. answer_question         → retrieves a vetted answer from the knowledge base
 *   3. submit_answer_feedback  → records the satisfaction step
 *   4. send_message            → texts the answer to the friend's phone (answer_sms)
 *
 * Usage:
 *   npm run demo:sms -- +15551234567            (friend's number in E.164)
 *   npm run demo:sms -- +15551234567 "Do you service heat pumps?"
 *
 * Or with env vars:
 *   DEMO_PHONE=+15551234567 DEMO_QUESTION="How often should I service my AC?" npm run demo:sms
 *
 * Important — to send a REAL text you must hit the DEPLOYED app (which has the
 * verified Twilio number + hosted DB), not localhost:
 *   API_URL=https://bachelors-capstone-project.vercel.app \
 *   DEMO_TENANT_ID=<your real tenant uuid> \
 *   npm run demo:sms -- +15551234567
 *
 * Prerequisites:
 *   • .env.local at repo root with RETELL_WEBHOOK_SECRET matching the target
 *     deployment's secret.
 *   • The target tenant has the `answer_sms` template and ingested KB documents.
 *   • The friend's number is one the verified Twilio number is allowed to text.
 */

import { config } from 'dotenv';
config({ path: '.env.local' });

import crypto from 'crypto';

// ── Configuration ─────────────────────────────────────────────────────────────

const API_BASE = process.env['API_URL'] ?? 'http://localhost:3000';
const TENANT_ID = process.env['DEMO_TENANT_ID'] ?? 'aaaaaaaa-0000-0000-0000-000000000001';
const WEBHOOK_SECRET = process.env['RETELL_WEBHOOK_SECRET'] ?? '';
const CALL_ID = `demo-sms-${crypto.randomUUID()}`;

// Friend's phone: first CLI arg, or DEMO_PHONE env. Question: second CLI arg, or env.
const FRIEND_PHONE = process.argv[2] ?? process.env['DEMO_PHONE'] ?? '';
const QUESTION =
  process.argv[3] ?? process.env['DEMO_QUESTION'] ?? 'How often should I change my air filter?';

if (!WEBHOOK_SECRET) {
  console.error('FAIL: RETELL_WEBHOOK_SECRET is not set in .env.local');
  process.exit(1);
}
if (!FRIEND_PHONE) {
  console.error("FAIL: pass the friend's phone number in E.164 format, e.g.");
  console.error('  npm run demo:sms -- +15551234567');
  process.exit(1);
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface ToolResponse {
  status: string;
  next_action?: string;
  instructions?: string;
  data?: Record<string, unknown>;
}

// ── Request helpers ───────────────────────────────────────────────────────────

function signBody(rawBody: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody, 'utf8').digest('hex');
}

function buildWebhookBody(args: Record<string, unknown>): string {
  return JSON.stringify({
    call: {
      call_id: CALL_ID,
      from_number: FRIEND_PHONE,
      metadata: { tenant_id: TENANT_ID },
    },
    tenant_id: TENANT_ID,
    call_id: CALL_ID,
    args,
  });
}

async function callTool(endpoint: string, args: Record<string, unknown>): Promise<ToolResponse> {
  const body = buildWebhookBody(args);
  const response = await fetch(`${API_BASE}/api/voice/tool/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-retell-signature': signBody(body) },
    body,
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} on ${endpoint}: ${await response.text()}`);
  }
  return (await response.json()) as ToolResponse;
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Expected ${label} in response`);
  }
  return value;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log('RAG + SMS demo');
  console.log(`  API      : ${API_BASE}`);
  console.log(`  Tenant   : ${TENANT_ID}`);
  console.log(`  Texting  : ${FRIEND_PHONE}`);
  console.log(`  Question : "${QUESTION}"`);
  console.log('');

  // 1. Register the friend as a contact so send_message has a number to text.
  console.log('Step 1: create-or-update-lead');
  const lead = await callTool('create-or-update-lead', {
    phone: FRIEND_PHONE,
    full_name: 'Demo Friend',
    problem: 'General question (RAG/SMS demo)',
    urgency: 'routine',
  });
  console.log(JSON.stringify(lead, null, 2));
  const contactId = requireString(lead.data?.['contact_id'], 'contact_id');

  // 2. Retrieve a confident answer from the knowledge base.
  console.log('\nStep 2: answer_question');
  const answerResult = await callTool('answer-question', { query: QUESTION });
  console.log(JSON.stringify(answerResult, null, 2));

  if (answerResult.next_action !== 'answer_question') {
    console.error('\nNo confident answer was found (next_action != answer_question).');
    console.error('The agent would escalate to a human here. For the SMS demo, make sure');
    console.error('the knowledge base is ingested for this tenant and try an in-domain question.');
    process.exit(1);
  }
  const answer = requireString(answerResult.data?.['answer'], 'answer');

  // 3. The satisfaction gate (here we report "satisfied" to continue the call).
  console.log('\nStep 3: submit_answer_feedback (satisfied: true)');
  const feedback = await callTool('submit-answer-feedback', {
    satisfied: true,
    question: QUESTION,
  });
  console.log(JSON.stringify(feedback, null, 2));

  // 4. Text the answer to the friend's phone (the voice-to-text fallback path).
  console.log('\nStep 4: send_message (answer_sms → real SMS)');
  const sms = await callTool('send-message', {
    payload: {
      contact_id: contactId,
      template_id: 'answer_sms',
      channel: 'sms',
      payload: { answer },
    },
  });
  console.log(JSON.stringify(sms, null, 2));

  if (sms.status !== 'success') {
    console.error('\nDEMO FAIL: send_message did not succeed.');
    process.exit(1);
  }

  console.log('\n==========================');
  console.log(`DEMO PASS: answer texted to ${FRIEND_PHONE}.`);
  console.log('Check the phone for the message.');
  console.log('==========================');
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error('\nDEMO FAIL: unexpected error');
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
