import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';
import AppointmentFilters from './AppointmentFilters';
import DeleteButton from '@/components/DeleteButton';
import {
  BulkSelectProvider,
  BulkSelectCheckbox,
  BulkSelectAllCheckbox,
  BulkDeleteBar,
} from '@/components/BulkDelete';

const ALLOWED_STATUSES = new Set(['pending', 'confirmed', 'cancelled', 'completed']);

type ContactRow = {
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
};

type ServiceRow = {
  name: string;
};

type AppointmentListRow = {
  id: string;
  start_time: string;
  end_time: string;
  status: string;
  sync_status: string;
  contacts: ContactRow | null;
  services: ServiceRow | null;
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

function formatName(c: ContactRow | null): string {
  const parts = [c?.first_name, c?.last_name].filter((p): p is string => Boolean(p && p.trim()));
  if (parts.length > 0) return parts.join(' ');
  return c?.full_name?.trim() || 'Unknown contact';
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

export default async function AppointmentsPage({ searchParams }: PageProps) {
  const statusRaw = firstValue(searchParams.status);
  const startRaw = firstValue(searchParams.start);
  const endRaw = firstValue(searchParams.end);

  const status = statusRaw && ALLOWED_STATUSES.has(statusRaw) ? statusRaw : null;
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
    .from('appointments')
    .select(
      `
      id, start_time, end_time, status, sync_status,
      contacts ( first_name, last_name, full_name ),
      services ( name )
    `,
    )
    .eq('tenant_id', tenantId)
    .order('start_time', { ascending: true });

  if (status) query = query.eq('status', status);
  if (startIso) query = query.gte('start_time', startIso);
  if (endIso) query = query.lte('start_time', endIso);

  const { data: appointmentsRaw } = await query;
  const appointments = (appointmentsRaw as unknown as AppointmentListRow[] | null) ?? [];

  return (
    <BulkSelectProvider>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Appointments</h1>
          <p className="mt-1 text-sm text-gray-500">
            {appointments.length} {appointments.length === 1 ? 'appointment' : 'appointments'}
          </p>
        </div>

        <AppointmentFilters />

        <BulkDeleteBar
          endpoint="/api/admin/appointments"
          itemLabel="appointment"
          confirmSuffix="No cancellation SMS will be sent."
        />

        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="w-10 px-4 py-3">
                  <BulkSelectAllCheckbox ids={appointments.map((a) => a.id)} />
                </th>
                <Th>Date / time</Th>
                <Th>Contact</Th>
                <Th>Service</Th>
                <Th>Status</Th>
                <Th>Sync status</Th>
                <Th></Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {appointments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-gray-500">
                    No appointments found.
                  </td>
                </tr>
              ) : (
                appointments.map((appt) => {
                  const href = `/admin/appointments/${appt.id}`;
                  return (
                    <tr key={appt.id} className="group hover:bg-gray-50">
                      <td className="w-10 px-4 py-3">
                        <BulkSelectCheckbox id={appt.id} label="Select appointment" />
                      </td>
                      <td className="p-0">
                        <Link
                          href={href}
                          className="block px-4 py-3 text-sm font-medium text-blue-600 group-hover:underline"
                        >
                          {formatDateTime(appt.start_time)}
                        </Link>
                      </td>
                      <td className="p-0">
                        <Link href={href} className="block px-4 py-3 text-sm text-gray-700">
                          {formatName(appt.contacts)}
                        </Link>
                      </td>
                      <td className="p-0">
                        <Link href={href} className="block px-4 py-3 text-sm text-gray-700">
                          {appt.services?.name ?? '—'}
                        </Link>
                      </td>
                      <td className="p-0">
                        <Link href={href} className="block px-4 py-3 text-sm">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${statusBadgeClass(appt.status)}`}
                          >
                            {appt.status}
                          </span>
                        </Link>
                      </td>
                      <td className="p-0">
                        <Link href={href} className="block px-4 py-3 text-sm">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${syncBadgeClass(appt.sync_status)}`}
                          >
                            {formatSyncStatus(appt.sync_status)}
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <DeleteButton
                          endpoint={`/api/admin/appointments/${appt.id}`}
                          confirmMessage="Cancel and delete this appointment? A cancellation SMS will be sent to the contact."
                          label="Delete"
                        />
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
