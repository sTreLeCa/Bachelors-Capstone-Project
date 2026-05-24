import { NextResponse } from 'next/server';
import { createServiceClient } from '@repo/db';
import { syncCalendarEvent, type ScheduledJob } from '@/lib/jobs/sync-calendar-event';
import { ingestDocument } from '@/lib/jobs/ingest-document';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BATCH_SIZE = 50;
const MAX_ATTEMPTS = 3;

// Exponential backoff per attempt number (1-indexed): 10m, 1h, 4h.
const BACKOFF_MINUTES: readonly number[] = [10, 60, 240];

interface JobRow {
  id: string;
  tenant_id: string;
  handler: string;
  entity_id: string;
  status: string;
  due_at: string;
  attempt_count: number | null;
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
  switch (job.handler) {
    case 'sync_calendar_event': {
      const handlerJob: ScheduledJob = {
        id: job.id,
        tenant_id: job.tenant_id,
        handler: job.handler,
        entity_id: job.entity_id,
        status: job.status,
        due_at: job.due_at,
      };
      await syncCalendarEvent(handlerJob);
      return;
    }
    case 'ingest_document': {
      const handlerJob: ScheduledJob = {
        id: job.id,
        tenant_id: job.tenant_id,
        handler: job.handler,
        entity_id: job.entity_id,
        status: job.status,
        due_at: job.due_at,
      };
      await ingestDocument(handlerJob);
      return;
    }
    case 'send_confirmation':
    case 'send_reminder_24h':
    case 'send_reminder_2h':
    case 'send_review_request':
      console.log(
        `[workflow-runner] (mock) ${job.handler} -> appointment=${job.entity_id} tenant=${job.tenant_id}`,
      );
      return;
    default:
      throw new Error(`Unknown handler: ${job.handler}`);
  }
}

export async function GET(request: Request): Promise<Response> {
  const authHeader = request.headers.get('authorization');
  const secret = process.env['CRON_SECRET'];
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const db = createServiceClient();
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
    .select('id, tenant_id, handler, entity_id, status, due_at, attempt_count')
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
    // @ts-expect-error - scheduled_jobs.status enum + column rename pending migration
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

      // @ts-expect-error - scheduled_jobs missing `completed_at` column (pending migration)
      await db
        .from('scheduled_jobs')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
        })
        .eq('id', job.id);

      summary.succeeded += 1;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const nextAttempt = (job.attempt_count ?? 0) + 1;

      if (nextAttempt >= MAX_ATTEMPTS) {
        // @ts-expect-error - scheduled_jobs uses `attempt_count` + `dead_letter` status (pending migration; schema has `attempts`)
        await db
          .from('scheduled_jobs')
          .update({
            status: 'dead_letter',
            attempt_count: nextAttempt,
            last_error: errorMessage,
          })
          .eq('id', job.id);
        summary.dead_lettered += 1;
      } else {
        const backoffMinutes =
          BACKOFF_MINUTES[nextAttempt - 1] ?? BACKOFF_MINUTES[BACKOFF_MINUTES.length - 1] ?? 240;
        const nextDueAt = new Date(Date.now() + backoffMinutes * 60_000).toISOString();

        // @ts-expect-error - scheduled_jobs uses `attempt_count` (pending migration; schema has `attempts`)
        await db
          .from('scheduled_jobs')
          .update({
            status: 'pending',
            attempt_count: nextAttempt,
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
