import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';
import ResyncButton from './ResyncButton';

type ContactRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  phone_number: string;
};

type ServiceRow = {
  name: string;
  duration_minutes: number;
};

type AppointmentDetailRow = {
  id: string;
  contact_id: string;
  start_time: string;
  end_time: string;
  status: string;
  sync_status: string;
  created_at: string;
  contacts: ContactRow | null;
  services: ServiceRow | null;
};

type LeadRow = {
  id: string;
  status: string;
  problem: string | null;
  created_at: string;
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function formatTimeRange(start: string, end: string): string {
  const opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  return `${new Date(start).toLocaleTimeString(undefined, opts)} – ${new Date(end).toLocaleTimeString(undefined, opts)}`;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatName(c: ContactRow | null | undefined): string {
  const parts = [c?.first_name, c?.last_name].filter((p): p is string => Boolean(p && p.trim()));
  return parts.length > 0 ? parts.join(' ') : 'Unknown contact';
}

function formatSyncStatus(s: string): string {
  return s.replace(/_/g, ' ');
}

function statusBadgeClass(status: string): string {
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

function syncBadgeClass(syncStatus: string): string {
  switch (syncStatus) {
    case 'synced':
      return 'bg-emerald-100 text-emerald-800';
    case 'pending':
      return 'bg-amber-100 text-amber-800';
    case 'sync_failed':
      return 'bg-rose-100 text-rose-800';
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

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt>
      <dd className="mt-1 text-sm text-gray-900">{value || '—'}</dd>
    </div>
  );
}

export default async function AppointmentDetailPage({ params }: { params: { id: string } }) {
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

  const { data: apptRaw } = await service
    .from('appointments')
    .select(
      `
      id, contact_id, start_time, end_time, status, sync_status, created_at,
      contacts ( id, first_name, last_name, phone_number ),
      services ( name, duration_minutes )
    `,
    )
    .eq('id', params.id)
    .eq('tenant_id', tenantId)
    .single();

  const appointment = apptRaw as unknown as AppointmentDetailRow | null;
  if (!appointment) notFound();

  const { data: leadRaw } = await service
    .from('leads')
    .select('id, status, problem, created_at')
    .eq('contact_id', appointment.contact_id)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(1);

  const linkedLead = ((leadRaw as LeadRow[] | null) ?? [])[0] ?? null;

  const contactName = formatName(appointment.contacts);
  const serviceName = appointment.services?.name ?? 'Unknown service';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link
          href="/admin/appointments"
          className="text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          ← Back to appointments
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-gray-900">{serviceName}</h1>
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${statusBadgeClass(appointment.status)}`}
          >
            {appointment.status}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Schedule</h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Field label="Date" value={formatDate(appointment.start_time)} />
              <Field
                label="Time"
                value={formatTimeRange(appointment.start_time, appointment.end_time)}
              />
              <Field label="Service" value={serviceName} />
              <Field
                label="Duration"
                value={
                  appointment.services?.duration_minutes
                    ? `${appointment.services.duration_minutes} minutes`
                    : '—'
                }
              />
            </dl>
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Contact</h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Field label="Name" value={contactName} />
              <Field label="Phone" value={appointment.contacts?.phone_number ?? null} />
            </dl>
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Linked lead</h2>
            {linkedLead ? (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${leadStatusBadgeClass(linkedLead.status)}`}
                  >
                    {linkedLead.status}
                  </span>
                  <p className="text-sm text-gray-700">
                    {linkedLead.problem ?? 'No problem description'}
                  </p>
                </div>
                <Link
                  href={`/admin/leads/${linkedLead.id}`}
                  className="self-start text-sm font-medium text-blue-600 hover:text-blue-700"
                >
                  View lead details →
                </Link>
              </div>
            ) : (
              <p className="text-sm text-gray-500">No lead linked to this contact.</p>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-3 text-lg font-semibold text-gray-900">Calendar sync</h2>
            <div className="mb-4 flex items-center gap-2">
              <span
                className={`inline-flex rounded-full px-3 py-1 text-sm font-medium capitalize ${syncBadgeClass(appointment.sync_status)}`}
              >
                {formatSyncStatus(appointment.sync_status)}
              </span>
            </div>
            <ResyncButton
              appointmentId={appointment.id}
              currentSyncStatus={appointment.sync_status}
            />
            {appointment.sync_status === 'sync_failed' && (
              <p className="mt-3 text-xs text-gray-500">
                The last sync attempt failed. Click to retry.
              </p>
            )}
            {appointment.sync_status === 'pending' && (
              <p className="mt-3 text-xs text-gray-500">
                Waiting for the calendar sync job to run.
              </p>
            )}
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-3 text-lg font-semibold text-gray-900">Metadata</h2>
            <dl className="space-y-3">
              <Field label="Booked" value={formatDateTime(appointment.created_at)} />
              <Field label="Appointment ID" value={appointment.id} />
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
