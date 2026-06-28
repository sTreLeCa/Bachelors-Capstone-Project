import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';
import DeleteButton from '@/components/DeleteButton';
import {
  BulkSelectProvider,
  BulkSelectCheckbox,
  BulkSelectAllCheckbox,
  BulkDeleteBar,
} from '@/components/BulkDelete';

const PAGE_SIZE = 20;

type ContactListRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  phone_number: string;
  email: string | null;
  zip_code: string | null;
  do_not_book: boolean;
  created_at: string;
};

type PageProps = {
  searchParams: { page?: string | string[] };
};

function firstValue(v: string | string[] | undefined): string | undefined {
  if (Array.isArray(v)) return v[0];
  return v;
}

function formatName(c: ContactListRow): string {
  if (c.first_name || c.last_name) {
    return [c.first_name, c.last_name].filter(Boolean).join(' ');
  }
  return c.full_name ?? 'Unknown';
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString();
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

export default async function ContactsPage({ searchParams }: PageProps) {
  const pageParam = parseInt(firstValue(searchParams.page) ?? '1', 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;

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

  const { data: contactsRaw, count } = await service
    .from('contacts')
    .select(
      'id, first_name, last_name, full_name, phone_number, email, zip_code, do_not_book, created_at',
      {
        count: 'exact',
      },
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .range(from, to);

  const contacts = (contactsRaw as unknown as ContactListRow[] | null) ?? [];
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const isFirstPage = page <= 1;
  const isLastPage = page >= totalPages;

  const prevHref = `/admin/contacts?page=${page - 1}`;
  const nextHref = `/admin/contacts?page=${page + 1}`;

  return (
    <BulkSelectProvider>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Contacts</h1>
          <p className="mt-1 text-sm text-gray-500">
            {total} {total === 1 ? 'contact' : 'contacts'} total
          </p>
        </div>

        <BulkDeleteBar
          endpoint="/api/admin/contacts"
          itemLabel="contact"
          confirmSuffix="Their leads, calls, and appointments will also be affected."
        />

        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="w-10 px-4 py-3">
                  <BulkSelectAllCheckbox ids={contacts.map((c) => c.id)} />
                </th>
                <Th>Name</Th>
                <Th>Phone</Th>
                <Th>Email</Th>
                <Th>ZIP</Th>
                <Th>Status</Th>
                <Th>Created</Th>
                <Th></Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {contacts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-gray-500">
                    No contacts yet. They appear here after the first call.
                  </td>
                </tr>
              ) : (
                contacts.map((c) => (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="w-10 px-4 py-3">
                      <BulkSelectCheckbox id={c.id} label="Select contact" />
                    </td>
                    <Td>
                      <Link
                        href={`/admin/leads?contact=${c.id}`}
                        className="font-medium text-blue-600 hover:text-blue-700 hover:underline"
                      >
                        {formatName(c)}
                      </Link>
                    </Td>
                    <Td className="text-gray-600">{c.phone_number}</Td>
                    <Td className="text-gray-600">{c.email ?? '—'}</Td>
                    <Td className="text-gray-600">{c.zip_code ?? '—'}</Td>
                    <Td>
                      {c.do_not_book ? (
                        <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">
                          Do not book
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
                          Active
                        </span>
                      )}
                    </Td>
                    <Td className="text-gray-600">{formatDate(c.created_at)}</Td>
                    <Td>
                      <DeleteButton
                        endpoint={`/api/admin/contacts/${c.id}`}
                        confirmMessage={`Delete contact ${formatName(c)}? This will also delete their leads, calls, and appointments.`}
                        label="Delete"
                      />
                    </Td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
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
        )}
      </div>
    </BulkSelectProvider>
  );
}
