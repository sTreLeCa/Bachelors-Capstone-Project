import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';
import LeadStatusFilter from './LeadStatusFilter';
import {
  BulkSelectProvider,
  BulkSelectCheckbox,
  BulkSelectAllCheckbox,
  BulkDeleteBar,
} from '@/components/BulkDelete';

const PAGE_SIZE = 20;
const STATUS_OPTIONS = ['all', 'new', 'contacted', 'converted', 'closed'] as const;

type ContactRow = {
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  phone_number: string;
};

type LeadListRow = {
  id: string;
  status: string;
  problem: string | null;
  urgency: string | null;
  created_at: string;
  contacts: ContactRow | null;
};

type PageProps = {
  searchParams: { page?: string | string[]; status?: string | string[] };
};

function firstValue(v: string | string[] | undefined): string | undefined {
  if (Array.isArray(v)) return v[0];
  return v;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString();
}

function formatName(contact: ContactRow | null): string {
  if (!contact) return 'Unknown contact';
  if (contact.first_name || contact.last_name) {
    return [contact.first_name, contact.last_name].filter(Boolean).join(' ');
  }
  return contact.full_name ?? 'Unknown contact';
}

function statusBadgeClass(status: string): string {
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

function Td({ children, className }: { children: React.ReactNode; className?: string }) {
  return <td className={`px-4 py-3 text-sm ${className ?? 'text-gray-900'}`}>{children}</td>;
}

export default async function LeadsPage({ searchParams }: PageProps) {
  const pageParam = parseInt(firstValue(searchParams.page) ?? '1', 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
  const status = firstValue(searchParams.status) ?? 'all';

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

  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let query = service
    .from('leads')
    .select(
      'id, status, problem, urgency, created_at, contacts(first_name, last_name, full_name, phone_number)',
      { count: 'exact' },
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (status !== 'all') {
    query = query.eq('status', status);
  }

  const { data: leadsRaw, count } = await query;
  const leads = (leadsRaw as unknown as LeadListRow[] | null) ?? [];
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const isFirstPage = page <= 1;
  const isLastPage = page >= totalPages;

  const prevHref = `/admin/leads?status=${encodeURIComponent(status)}&page=${page - 1}`;
  const nextHref = `/admin/leads?status=${encodeURIComponent(status)}&page=${page + 1}`;

  return (
    <BulkSelectProvider>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Leads</h1>
            <p className="mt-1 text-sm text-gray-500">
              {total} {total === 1 ? 'lead' : 'leads'} total
            </p>
          </div>
          <LeadStatusFilter currentStatus={status} statuses={STATUS_OPTIONS} />
        </div>

        <BulkDeleteBar
          endpoint="/api/admin/leads"
          itemLabel="lead"
          confirmSuffix="Associated jobs will be deleted too."
        />

        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="w-10 px-4 py-3">
                  <BulkSelectAllCheckbox ids={leads.map((l) => l.id)} />
                </th>
                <Th>Contact name</Th>
                <Th>Phone</Th>
                <Th>Problem</Th>
                <Th>Urgency</Th>
                <Th>Status</Th>
                <Th>Created</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-gray-500">
                    No leads found{status !== 'all' ? ` with status "${status}"` : ''}.
                  </td>
                </tr>
              ) : (
                leads.map((lead) => {
                  const name = formatName(lead.contacts);
                  return (
                    <tr key={lead.id} className="hover:bg-gray-50">
                      <td className="w-10 px-4 py-3">
                        <BulkSelectCheckbox id={lead.id} label="Select lead" />
                      </td>
                      <Td>
                        <Link
                          href={`/admin/leads/${lead.id}`}
                          className="font-medium text-blue-600 hover:text-blue-700 hover:underline"
                        >
                          {name}
                        </Link>
                      </Td>
                      <Td className="text-gray-600">{lead.contacts?.phone_number ?? '—'}</Td>
                      <Td className="max-w-xs truncate text-gray-700">{lead.problem ?? '—'}</Td>
                      <Td className="capitalize text-gray-700">{lead.urgency ?? '—'}</Td>
                      <Td>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${statusBadgeClass(lead.status)}`}
                        >
                          {lead.status}
                        </span>
                      </Td>
                      <Td className="text-gray-600">{formatDate(lead.created_at)}</Td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-600">
            Page {page} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            {isFirstPage ? (
              <button type="button" disabled className="btn-secondary">
                Previous
              </button>
            ) : (
              <Link href={prevHref} className="btn-secondary">
                Previous
              </Link>
            )}
            {isLastPage ? (
              <button type="button" disabled className="btn-secondary">
                Next
              </button>
            ) : (
              <Link href={nextHref} className="btn-secondary">
                Next
              </Link>
            )}
          </div>
        </div>
      </div>
    </BulkSelectProvider>
  );
}
