import { NextResponse } from 'next/server';
import { createServiceClient } from '@repo/db';
import { syncCalendarEvent, type ScheduledJob } from '@/lib/jobs/sync-calendar-event';
import { cancelCalendarEvent } from '@/lib/jobs/cancel-calendar-event';
import { ingestDocument } from '@/lib/jobs/ingest-document';
import { sendSmsNotification } from '@/lib/jobs/send-sms-notification';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BATCH_SIZE = 50;
const MAX_ATTEMPTS = 3;

// Exponential backoff per attempt number (1-indexed): 10m, 1h, 4h.
const BACKOFF_MINUTES: readonly number[] = [10, 60, 240];

interface JobRow {
  id: string;
  tenant_id: string;
  job_type: string;
  payload: Record<string, unknown>;
  status: string;
  due_at: string;
  attempts: number;
}

interface RunSummary {
  fetched: number;
  processed: number;
  succeeded: number;
  retried: number;
  dead_lettered: number;
  skipped: number;
}

async function dispatch(job: JobRow): Promise<void> {
  switch (job.job_type) {
    case 'sync_calendar_event': {
      const handlerJob: ScheduledJob = {
        id: job.id,
        tenant_id: job.tenant_id,
        job_type: job.job_type,
        payload: job.payload,
        status: job.status,
        due_at: job.due_at,
      };
      await syncCalendarEvent(handlerJob);
      return;
    }
    case 'cancel_calendar_event': {
      const handlerJob: ScheduledJob = {
        id: job.id,
        tenant_id: job.tenant_id,
        job_type: job.job_type,
        payload: job.payload,
        status: job.status,
        due_at: job.due_at,
      };
      await cancelCalendarEvent(handlerJob);
      return;
    }
    case 'ingest_document': {
      const handlerJob: ScheduledJob = {
        id: job.id,
        tenant_id: job.tenant_id,
        job_type: job.job_type,
        payload: job.payload,
        status: job.status,
        due_at: job.due_at,
      };
      await ingestDocument(handlerJob);
      return;
    }
    case 'send_confirmation':
    case 'send_reminder_24h':
    case 'send_reminder_2h':
    case 'send_review_request': {
      const handlerJob: ScheduledJob = {
        id: job.id,
        tenant_id: job.tenant_id,
        job_type: job.job_type,
        payload: job.payload,
        status: job.status,
        due_at: job.due_at,
      };
      await sendSmsNotification(handlerJob);
      return;
    }
    default:
      throw new Error(`Unknown job_type: ${job.job_type}`);
  }
}

export async function GET(request: Request): Promise<Response> {
  const authHeader = request.headers.get('authorization');
  const secret = process.env['CRON_SECRET'];
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const db = createServiceClient();
  // #region agent log
  const cronSupabaseHost = process.env['SUPABASE_URL']
    ? new URL(process.env['SUPABASE_URL']).host
    : 'missing';
  console.log(
    '[dbg][workflow-runner] supabaseHost=',
    cronSupabaseHost,
    'vercelEnv=',
    process.env['VERCEL_ENV'] ?? 'unknown',
  );
  fetch('http://127.0.0.1:7663/ingest/8d498ad7-6016-461a-842d-005e7e064291', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '3f839c' },
    body: JSON.stringify({
      sessionId: '3f839c',
      location: 'workflow-runner/route.ts:103',
      message: 'workflow-runner cron start',
      data: { supabaseHost: cronSupabaseHost, vercelEnv: process.env['VERCEL_ENV'] ?? null },
      timestamp: Date.now(),
      hypothesisId: 'A-C',
      runId: 'pre-fix',
    }),
  }).catch(() => {});
  // #endregion
  const summary: RunSummary = {
    fetched: 0,
    processed: 0,
    succeeded: 0,
    retried: 0,
    dead_lettered: 0,
    skipped: 0,
  };

  const nowIso = new Date().toISOString();

  // 1. Pull a batch of due, pending jobs.
  const { data: jobsRaw, error: selectError } = await db
    .from('scheduled_jobs')
    .select('id, tenant_id, job_type, payload, status, due_at, attempts')
    .eq('status', 'pending')
    .lte('due_at', nowIso)
    .order('due_at', { ascending: true })
    .limit(BATCH_SIZE);

  if (selectError) {
    return NextResponse.json(
      { error: `Failed to fetch jobs: ${selectError.message}` },
      { status: 500 },
    );
  }

  const jobs = (jobsRaw as unknown as JobRow[] | null) ?? [];
  summary.fetched = jobs.length;

  for (const job of jobs) {
    // 2. Best-effort lock: only the runner that flips pending→processing owns it.
    const { data: lockedRaw, error: lockError } = await db
      .from('scheduled_jobs')
      .update({ status: 'processing' })
      .eq('id', job.id)
      .eq('status', 'pending')
      .select('id');

    if (lockError || !lockedRaw || (lockedRaw as { id: string }[]).length === 0) {
      summary.skipped += 1;
      continue;
    }

    summary.processed += 1;

    try {
      await dispatch(job);

      await db.from('scheduled_jobs').update({ status: 'completed' }).eq('id', job.id);

      summary.succeeded += 1;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const nextAttempt = (job.attempts ?? 0) + 1;

      if (nextAttempt >= MAX_ATTEMPTS) {
        await db
          .from('scheduled_jobs')
          .update({
            status: 'dead_letter',
            attempts: nextAttempt,
            last_error: errorMessage,
          })
          .eq('id', job.id);
        summary.dead_lettered += 1;
      } else {
        const backoffMinutes =
          BACKOFF_MINUTES[nextAttempt - 1] ?? BACKOFF_MINUTES[BACKOFF_MINUTES.length - 1] ?? 240;
        const nextDueAt = new Date(Date.now() + backoffMinutes * 60_000).toISOString();

        await db
          .from('scheduled_jobs')
          .update({
            status: 'pending',
            attempts: nextAttempt,
            due_at: nextDueAt,
            last_error: errorMessage,
          })
          .eq('id', job.id);
        summary.retried += 1;
      }
    }
  }

  return NextResponse.json(summary, { status: 200 });
}
