import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';
import CallFilters from './CallFilters';
import {
  BulkSelectProvider,
  BulkSelectCheckbox,
  BulkSelectAllCheckbox,
  BulkDeleteBar,
} from '@/components/BulkDelete';

const ALLOWED_OUTCOMES = new Set(['booked', 'escalated', 'resolved', 'voicemail', 'completed']);

type ContactRow = {
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  phone_number: string;
};

type TranscriptStub = {
  sentiment: string | null;
};

type CallListRow = {
  id: string;
  status: string;
  duration_seconds: number | null;
  created_at: string;
  contacts: ContactRow | null;
  call_transcripts: TranscriptStub[] | TranscriptStub | null;
};

type PageProps = {
  searchParams: { [key: string]: string | string[] | undefined };
};

function firstValue(v: string | string[] | undefined): string | undefined {
  if (Array.isArray(v)) return v[0];
  return v;
}

function isIsoDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function startOfDayIso(dateStr: string): string | null {
  if (!isIsoDate(dateStr)) return null;
  return `${dateStr}T00:00:00.000Z`;
}

function endOfDayIso(dateStr: string): string | null {
  if (!isIsoDate(dateStr)) return null;
  return `${dateStr}T23:59:59.999Z`;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || seconds === undefined) return '—';
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  if (min === 0) return `${sec}s`;
  return `${min}m ${sec.toString().padStart(2, '0')}s`;
}

function formatName(c: ContactRow | null): string {
  if (!c) return 'Unknown contact';
  if (c.first_name || c.last_name) {
    return [c.first_name, c.last_name].filter(Boolean).join(' ');
  }
  return c.full_name ?? 'Unknown contact';
}

function extractSentiment(joined: TranscriptStub[] | TranscriptStub | null): string | null {
  if (!joined) return null;
  if (Array.isArray(joined)) return joined[0]?.sentiment ?? null;
  return joined.sentiment ?? null;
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

function sentimentBadgeClass(sentiment: string | null): string {
  switch ((sentiment ?? '').toLowerCase()) {
    case 'positive':
      return 'bg-emerald-100 text-emerald-800';
    case 'neutral':
      return 'bg-gray-100 text-gray-700';
    case 'negative':
      return 'bg-rose-100 text-rose-800';
    case 'frustrated':
      return 'bg-amber-100 text-amber-800';
    default:
      return 'bg-gray-100 text-gray-700';
  }
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th
      scope="col"
      className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500"
    >
      {children}
    </th>
  );
}

export default async function CallsPage({ searchParams }: PageProps) {
  const outcomeRaw = firstValue(searchParams.outcome);
  const startRaw = firstValue(searchParams.start);
  const endRaw = firstValue(searchParams.end);

  const outcome = outcomeRaw && ALLOWED_OUTCOMES.has(outcomeRaw) ? outcomeRaw : null;
  const startIso = startRaw ? startOfDayIso(startRaw) : null;
  const endIso = endRaw ? endOfDayIso(endRaw) : null;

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

  let query = service
    .from('calls')
    .select(
      `
      id, status, duration_seconds, created_at,
      contacts ( first_name, last_name, full_name, phone_number ),
      call_transcripts ( sentiment )
    `,
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (outcome) query = query.eq('status', outcome);
  if (startIso) query = query.gte('created_at', startIso);
  if (endIso) query = query.lte('created_at', endIso);

  const { data: callsRaw } = await query;
  const calls = (callsRaw as unknown as CallListRow[] | null) ?? [];

  return (
    <BulkSelectProvider>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Calls</h1>
          <p className="mt-1 text-sm text-gray-500">
            {calls.length} {calls.length === 1 ? 'call' : 'calls'}
          </p>
        </div>

        <CallFilters />

        <BulkDeleteBar
          endpoint="/api/admin/calls"
          itemLabel="call"
          confirmSuffix="Their transcripts will be deleted too."
        />

        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="w-10 px-4 py-3">
                  <BulkSelectAllCheckbox ids={calls.map((c) => c.id)} />
                </th>
                <Th>Date / time</Th>
                <Th>Contact</Th>
                <Th>Phone</Th>
                <Th>Duration</Th>
                <Th>Outcome</Th>
                <Th>Sentiment</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {calls.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-gray-500">
                    No calls found.
                  </td>
                </tr>
              ) : (
                calls.map((call) => {
                  const href = `/admin/calls/${call.id}`;
                  const sentiment = extractSentiment(call.call_transcripts);

                  return (
                    <tr key={call.id} className="group hover:bg-gray-50">
                      <td className="w-10 px-4 py-3">
                        <BulkSelectCheckbox id={call.id} label="Select call" />
                      </td>
                      <td className="p-0">
                        <Link
                          href={href}
                          className="block px-4 py-3 text-sm font-medium text-blue-600 group-hover:underline"
                        >
                          {formatDateTime(call.created_at)}
                        </Link>
                      </td>
                      <td className="p-0">
                        <Link href={href} className="block px-4 py-3 text-sm text-gray-700">
                          {formatName(call.contacts)}
                        </Link>
                      </td>
                      <td className="p-0">
                        <Link href={href} className="block px-4 py-3 text-sm text-gray-700">
                          {call.contacts?.phone_number ?? '—'}
                        </Link>
                      </td>
                      <td className="p-0">
                        <Link href={href} className="block px-4 py-3 text-sm text-gray-700">
                          {formatDuration(call.duration_seconds)}
                        </Link>
                      </td>
                      <td className="p-0">
                        <Link href={href} className="block px-4 py-3 text-sm">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${outcomeBadgeClass(call.status)}`}
                          >
                            {call.status}
                          </span>
                        </Link>
                      </td>
                      <td className="p-0">
                        <Link href={href} className="block px-4 py-3 text-sm">
                          {sentiment ? (
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${sentimentBadgeClass(sentiment)}`}
                            >
                              {sentiment}
                            </span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </BulkSelectProvider>
  );
}
