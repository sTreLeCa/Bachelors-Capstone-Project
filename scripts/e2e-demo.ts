/**
 * scripts/e2e-demo.ts
 *
 * End-to-end demo script for the thesis defense (Phase 8.2).
 * Simulates the full voice-tool call flow against a running Next.js dev server.
 *
 * Prerequisites:
 *   1. `npm run dev` in apps/admin-dashboard (default http://localhost:3000)
 *   2. `.env.local` at repo root with RETELL_WEBHOOK_SECRET
 *   3. Seeded database with tenant, service areas, and services
 *
 * Run: npm run demo:e2e
 */

import { config } from 'dotenv';
config({ path: '.env.local' });

import crypto from 'crypto';
import fs from 'fs';

const API_BASE = process.env['API_URL'] ?? 'http://localhost:3000';
const TENANT_ID = 'aaaaaaaa-0000-0000-0000-000000000001';
const CALL_ID = `demo-call-${crypto.randomUUID()}`;
// Caller ID for the simulated call. lookup_customer identifies the caller from
// call.from_number, so this must be set on the webhook payload.
const CALLER_NUMBER = '+15125559999';
const WEBHOOK_SECRET = process.env['RETELL_WEBHOOK_SECRET'] ?? '';

if (!fs.existsSync('.env.local')) {
  console.warn('Warning: .env.local not found at repo root');
}

if (!WEBHOOK_SECRET) {
  console.error('FAIL: RETELL_WEBHOOK_SECRET is not set in .env.local');
  process.exit(1);
}

interface ToolResponse {
  status: string;
  next_action?: string;
  instructions?: string;
  data?: Record<string, unknown>;
}

function signBody(rawBody: string): string {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody, 'utf8').digest('hex');
}

function normalizeToolArgs(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...args };

  if (typeof out.problem_description === 'string' && out.problem === undefined) {
    out.problem = out.problem_description;
    delete out.problem_description;
  }

  if (out.urgency_level !== undefined && out.urgency === undefined) {
    out.urgency = out.urgency_level === 'normal' ? 'routine' : out.urgency_level;
    delete out.urgency_level;
  } else if (out.urgency === 'normal') {
    out.urgency = 'routine';
  }

  if (typeof out.job_type === 'string' && out.job_type.toLowerCase() === 'ac repair') {
    out.job_type = 'AC Repair';
  }

  delete out.source;

  return out;
}

function buildWebhookBody(input: Record<string, unknown>): string {
  const tenant_id = (input.tenant_id as string | undefined) ?? TENANT_ID;
  const call_id = (input.call_id as string | undefined) ?? CALL_ID;

  const rawArgs =
    input.payload !== undefined &&
    typeof input.payload === 'object' &&
    input.payload !== null &&
    !Array.isArray(input.payload)
      ? (input.payload as Record<string, unknown>)
      : Object.fromEntries(
          Object.entries(input).filter(
            ([key]) => key !== 'tenant_id' && key !== 'call_id' && key !== 'payload',
          ),
        );

  const args = normalizeToolArgs(rawArgs);

  return JSON.stringify({
    call: {
      call_id,
      from_number: CALLER_NUMBER,
      metadata: { tenant_id },
    },
    tenant_id,
    call_id,
    args,
  });
}

async function sendVoiceToolRequest(
  endpoint: string,
  payload: Record<string, unknown>,
): Promise<ToolResponse> {
  const body = buildWebhookBody(payload);
  const signature = signBody(body);

  const response = await fetch(`${API_BASE}/api/voice/tool/${endpoint}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-retell-signature': signature,
    },
    body,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`HTTP ${response.status}: ${text}`);
  }

  return (await response.json()) as ToolResponse;
}

function assertSuccess(stepName: string, result: ToolResponse): void {
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== 'success') {
    console.error(`\nDEMO FAIL: ${stepName}`);
    console.error(`  status: ${result.status}`);
    process.exit(1);
  }
}

function getTomorrowDateRange(): { start: string; end: string } {
  const start = new Date();
  start.setUTCDate(start.getUTCDate() + 1);
  start.setUTCHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setUTCHours(23, 59, 59, 0);

  return {
    start: start.toISOString(),
    end: end.toISOString(),
  };
}

function extractLeadId(data: Record<string, unknown> | undefined): string {
  const leadId = data?.['lead_id'];
  if (typeof leadId !== 'string' || leadId.length === 0) {
    throw new Error('create-or-update-lead response missing data.lead_id');
  }
  return leadId;
}

function extractSlotId(data: Record<string, unknown> | undefined): string {
  const slots = data?.['slots'];
  if (!Array.isArray(slots) || slots.length === 0) {
    throw new Error('get-availability response missing data.slots[0]');
  }
  const first = slots[0] as Record<string, unknown>;
  const slotId = first['slot_id'];
  if (typeof slotId !== 'string' || slotId.length === 0) {
    throw new Error('get-availability first slot missing slot_id');
  }
  return slotId;
}

async function main(): Promise<void> {
  console.log('E2E Demo — Multi-Tenant AI Voice Reception Platform');
  console.log(`  API      : ${API_BASE}`);
  console.log(`  Tenant   : ${TENANT_ID}`);
  console.log(`  Call ID  : ${CALL_ID}`);
  console.log('');

  const dateRange = getTomorrowDateRange();

  console.log('\nStep 1: lookup-customer');
  const step1 = await sendVoiceToolRequest('lookup-customer', {
    tenant_id: TENANT_ID,
    call_id: CALL_ID,
    phone: '+15125559999',
    phone_number: '+15125559999',
    call: { from_number: '+15125559999' },
  });
  console.log(JSON.stringify(step1, null, 2));

  console.log('\nStep 2: check-service-area');
  const areaResult = await sendVoiceToolRequest('check-service-area', {
    tenant_id: TENANT_ID,
    call_id: CALL_ID,
    zip: '78702',
  });
  assertSuccess('check-service-area', areaResult);

  console.log('\nStep 3: create-or-update-lead');
  const leadResult = await sendVoiceToolRequest('create-or-update-lead', {
    tenant_id: TENANT_ID,
    call_id: CALL_ID,
    payload: {
      phone: '+15125559999',
      full_name: 'Demo User',
      problem_description: 'AC is blowing warm air',
      urgency_level: 'normal',
      source: 'phone',
    },
  });
  assertSuccess('create-or-update-lead', leadResult);
  let leadId: string;
  try {
    leadId = extractLeadId(leadResult.data);
  } catch (err) {
    console.error('\nDEMO FAIL: create-or-update-lead');
    console.error(`  ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  console.log('\nStep 4: get-availability');
  const availabilityResult = await sendVoiceToolRequest('get-availability', {
    tenant_id: TENANT_ID,
    call_id: CALL_ID,
    date_range: dateRange,
    job_type: 'AC repair',
    urgency: 'normal',
  });
  assertSuccess('get-availability', availabilityResult);
  let slotId: string;
  try {
    slotId = extractSlotId(availabilityResult.data);
  } catch (err) {
    console.error('\nDEMO FAIL: get-availability');
    console.error(`  ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  console.log('\nStep 5: book-appointment');
  const bookResult = await sendVoiceToolRequest('book-appointment', {
    tenant_id: TENANT_ID,
    call_id: CALL_ID,
    payload: {
      slot_id: slotId,
      lead_id: leadId,
      job_type: 'AC repair',
    },
  });
  assertSuccess('book-appointment', bookResult);

  console.log('\nStep 6: create-call-log');
  const callLogResult = await sendVoiceToolRequest('create-call-log', {
    tenant_id: TENANT_ID,
    call_id: CALL_ID,
    payload: {
      transcript_text: 'Call completed',
      speaker_turns: [],
      summary: 'Demo run',
      sentiment: 'Positive',
      intent: 'Booking',
      outcome: 'completed',
      duration_seconds: 120,
    },
  });
  assertSuccess('create-call-log', callLogResult);

  console.log('\n==========================');
  console.log('DEMO PASS: End-to-End flow successful!');
  console.log('==========================');
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error('\nDEMO FAIL: unexpected error');
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
