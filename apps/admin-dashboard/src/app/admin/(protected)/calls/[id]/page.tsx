import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';
import TranscriptViewer from './TranscriptViewer';
import ToolTimeline, { type AuditEvent } from './ToolTimeline';
import DeleteButton from '@/components/DeleteButton';

type ContactRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  phone_number: string;
};

type CallDetailRow = {
  id: string;
  contact_id: string | null;
  retell_call_id: string | null;
  status: string;
  duration_seconds: number | null;
  created_at: string;
  contacts: ContactRow | null;
};

type RawSpeakerTurn = {
  speaker?: string;
  role?: string;
  text?: string;
};

type TranscriptBlob = {
  transcript_text?: string;
  speaker_turns?: RawSpeakerTurn[];
};

type CallTranscriptRow = {
  transcript: TranscriptBlob | null;
  summary: string | null;
  sentiment: string | null;
  intent: string | null;
};

type AuditEventRow = {
  id: string;
  action: string;
  actor: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

type LeadStub = {
  id: string;
  status: string;
  problem: string | null;
  created_at: string;
};

type AppointmentStub = {
  id: string;
  start_time: string;
  status: string;
  sync_status: string;
};

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString();
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || seconds === undefined) return '—';
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  if (min === 0) return `${sec}s`;
  return `${min}m ${sec.toString().padStart(2, '0')}s`;
}

function formatName(c: ContactRow | null): string {
  const parts = [c?.first_name, c?.last_name].filter((p): p is string => Boolean(p && p.trim()));
  if (parts.length > 0) return parts.join(' ');
  return c?.full_name?.trim() || 'Unknown contact';
}

function outcomeBadgeClass(outcome: string): string {
  switch (outcome) {
    case 'booked':
      return 'bg-emerald-100 text-emerald-800';
    case 'escalated':
      return 'bg-amber-100 text-amber-800';
    case 'resolved':
      return 'bg-blue-100 text-blue-800';
    case 'voicemail':
      return 'bg-gray-200 text-gray-700';
    case 'completed':
      return 'bg-indigo-100 text-indigo-800';
    default:
      return 'bg-gray-100 text-gray-700';
  }
}

function leadStatusBadgeClass(status: string): string {
  switch (status) {
    case 'new':
      return 'bg-blue-100 text-blue-800';
    case 'contacted':
      return 'bg-amber-100 text-amber-800';
    case 'converted':
      return 'bg-emerald-100 text-emerald-800';
    case 'closed':
      return 'bg-gray-200 text-gray-700';
    default:
      return 'bg-gray-100 text-gray-700';
  }
}

function appointmentStatusBadgeClass(status: string): string {
  switch (status) {
    case 'confirmed':
      return 'bg-blue-100 text-blue-800';
    case 'completed':
      return 'bg-emerald-100 text-emerald-800';
    case 'cancelled':
      return 'bg-rose-100 text-rose-800';
    case 'pending':
      return 'bg-amber-100 text-amber-800';
    default:
      return 'bg-gray-100 text-gray-700';
  }
}

function MetricCard({
  label,
  value,
  badgeClass,
}: {
  label: string;
  value: string | null | undefined;
  badgeClass?: string;
}) {
  const displayValue = value && value.trim() ? value : '—';
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      {badgeClass && displayValue !== '—' ? (
        <span
          className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 text-sm font-medium capitalize ${badgeClass}`}
        >
          {displayValue}
        </span>
      ) : (
        <p className="mt-2 text-lg font-semibold capitalize text-gray-900">{displayValue}</p>
      )}
    </div>
  );
}

function normalizeSpeakerTurns(blob: TranscriptBlob | null): { role: string; text: string }[] {
  const raw = blob?.speaker_turns;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((t) => ({
      role: (t.role ?? t.speaker ?? '').toString(),
      text: (t.text ?? '').toString(),
    }))
    .filter((t) => t.text.length > 0);
}

export default async function CallDetailPage({ params }: { params: { id: string } }) {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/admin/login');

  const service = createServiceClient();

  const { data: tenantUserRaw } = await service
    .from('tenant_users')
    .select('tenant_id')
    .eq('user_id', user.id)
    .single();

  const tenantUser = tenantUserRaw as { tenant_id: string } | null;
  if (!tenantUser) redirect('/admin/login');
  const tenantId = tenantUser.tenant_id;

  const { data: callRaw } = await service
    .from('calls')
    .select(
      `
      id, contact_id, retell_call_id, status, duration_seconds, created_at,
      contacts ( id, first_name, last_name, full_name, phone_number )
    `,
    )
    .eq('id', params.id)
    .eq('tenant_id', tenantId)
    .single();

  const call = callRaw as unknown as CallDetailRow | null;
  if (!call) notFound();

  // Audit events written during a live call are correlated by Retell's call id
  // (text, e.g. "call_3f1a…"), not by our internal calls.id UUID — include both
  // so the tool timeline works for live calls as well as legacy/seeded rows.
  const auditCallIds = [params.id, call.retell_call_id].filter((v): v is string => Boolean(v));

  const [transcriptResult, auditResult] = await Promise.all([
    service
      .from('call_transcripts')
      .select('transcript, summary, sentiment, intent')
      .eq('call_id', params.id)
      .eq('tenant_id', tenantId)
      .maybeSingle(),
    service
      .from('audit_events')
      .select('id, action, actor, metadata, created_at')
      .in('call_id', auditCallIds)
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: true }),
  ]);

  const transcriptRow = transcriptResult.data as unknown as CallTranscriptRow | null;
  const auditRows = (auditResult.data as unknown as AuditEventRow[] | null) ?? [];
  const auditEvents: AuditEvent[] = auditRows.map((row) => ({
    id: row.id,
    action: row.action,
    actor: row.actor,
    metadata: row.metadata,
    created_at: row.created_at,
  }));

  const speakerTurns = normalizeSpeakerTurns(transcriptRow?.transcript ?? null);

  let linkedLead: LeadStub | null = null;
  let linkedAppointment: AppointmentStub | null = null;

  if (call.contact_id) {
    const [leadResult, apptResult] = await Promise.all([
      service
        .from('leads')
        .select('id, status, problem, created_at')
        .eq('contact_id', call.contact_id)
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(1),
      service
        .from('appointments')
        .select('id, start_time, status, sync_status')
        .eq('contact_id', call.contact_id)
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(1),
    ]);

    linkedLead = ((leadResult.data as LeadStub[] | null) ?? [])[0] ?? null;
    linkedAppointment = ((apptResult.data as AppointmentStub[] | null) ?? [])[0] ?? null;
  }

  const contactName = formatName(call.contacts);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <Link href="/admin/calls" className="text-sm font-medium text-blue-600 hover:text-blue-700">
          ← Back to calls
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-gray-900">{contactName}</h1>
          <span className="text-sm text-gray-500">{formatDateTime(call.created_at)}</span>
          <DeleteButton
            endpoint={`/api/admin/calls/${params.id}`}
            redirectTo="/admin/calls"
            label="Delete call"
            confirmMessage="Delete this call and its transcript? This cannot be undone."
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <MetricCard label="Duration" value={formatDuration(call.duration_seconds)} />
        <MetricCard
          label="Outcome"
          value={call.status}
          badgeClass={outcomeBadgeClass(call.status)}
        />
        <MetricCard label="Sentiment" value={transcriptRow?.sentiment ?? null} />
        <MetricCard label="Intent" value={transcriptRow?.intent ?? null} />
      </div>

      {transcriptRow?.summary && (
        <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
            Call summary
          </h2>
          <p className="text-sm text-gray-800">{transcriptRow.summary}</p>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm lg:col-span-3">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Transcript</h2>
          <TranscriptViewer
            speakerTurns={speakerTurns}
            transcriptText={transcriptRow?.transcript?.transcript_text ?? null}
          />
        </section>

        <aside className="space-y-6 lg:col-span-2">
          <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-1 text-lg font-semibold text-gray-900">Tool timeline</h2>
            <p className="mb-4 text-xs text-gray-500">
              Server-driven decisions (Smart Server → Dumb Agent).
            </p>
            <ToolTimeline events={auditEvents} />
          </section>

          {(linkedLead || linkedAppointment) && (
            <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-lg font-semibold text-gray-900">Linked entities</h2>
              <div className="space-y-4">
                {linkedLead && (
                  <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="text-xs font-medium uppercase tracking-wide text-gray-500">
                        Lead
                      </span>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${leadStatusBadgeClass(linkedLead.status)}`}
                      >
                        {linkedLead.status}
                      </span>
                    </div>
                    <p className="mb-2 text-sm text-gray-800">
                      {linkedLead.problem ?? 'No problem description'}
                    </p>
                    <Link
                      href={`/admin/leads/${linkedLead.id}`}
                      className="text-sm font-medium text-blue-600 hover:text-blue-700"
                    >
                      View lead →
                    </Link>
                  </div>
                )}

                {linkedAppointment && (
                  <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="text-xs font-medium uppercase tracking-wide text-gray-500">
                        Appointment
                      </span>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${appointmentStatusBadgeClass(linkedAppointment.status)}`}
                      >
                        {linkedAppointment.status}
                      </span>
                    </div>
                    <p className="mb-2 text-sm text-gray-800">
                      {formatDateTime(linkedAppointment.start_time)}
                    </p>
                    <Link
                      href={`/admin/appointments/${linkedAppointment.id}`}
                      className="text-sm font-medium text-blue-600 hover:text-blue-700"
                    >
                      View appointment →
                    </Link>
                  </div>
                )}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
