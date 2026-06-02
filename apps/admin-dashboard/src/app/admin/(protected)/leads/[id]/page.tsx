import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';
import LeadStatusDropdown from './LeadStatusDropdown';
import AddNoteForm from './AddNoteForm';
import DeleteButton from '@/components/DeleteButton';

type ContactRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  phone_number: string;
};

type LeadRow = {
  id: string;
  status: string;
  problem: string | null;
  urgency: string | null;
  sentiment: string | null;
  intent: string | null;
  created_at: string;
  contact_id: string;
  contacts: ContactRow | null;
};

type AppointmentRow = {
  id: string;
  start_time: string;
  status: string;
};

type NoteRow = {
  id: string;
  body: string;
  created_at: string;
};

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString();
}

function formatName(contact: ContactRow | null | undefined): string {
  const parts = [contact?.first_name, contact?.last_name].filter((p): p is string =>
    Boolean(p && p.trim()),
  );
  if (parts.length > 0) return parts.join(' ');
  return contact?.full_name?.trim() || 'Unknown contact';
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

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt>
      <dd className="mt-1 text-sm text-gray-900">{value && value.trim() ? value : '—'}</dd>
    </div>
  );
}

export default async function LeadDetailPage({ params }: { params: { id: string } }) {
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

  const { data: leadRaw } = await service
    .from('leads')
    .select(
      `
      id, status, problem, urgency, sentiment, intent, created_at, contact_id,
      contacts ( id, first_name, last_name, full_name, phone_number )
    `,
    )
    .eq('id', params.id)
    .eq('tenant_id', tenantId)
    .single();

  const lead = leadRaw as unknown as LeadRow | null;
  if (!lead) notFound();

  const [apptResult, notesResult] = await Promise.all([
    service
      .from('appointments')
      .select('id, start_time, status')
      .eq('contact_id', lead.contact_id)
      .eq('tenant_id', tenantId)
      .order('start_time', { ascending: false })
      .limit(1),
    service
      .from('notes')
      .select('id, body, created_at')
      .eq('entity_type', 'lead')
      .eq('entity_id', params.id)
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false }),
  ]);

  const appointment = ((apptResult.data as AppointmentRow[] | null) ?? [])[0] ?? null;
  const notes = (notesResult.data as NoteRow[] | null) ?? [];

  const contactName = formatName(lead.contacts);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <Link href="/admin/leads" className="text-sm font-medium text-blue-600 hover:text-blue-700">
          ← Back to leads
        </Link>
        <div className="mt-2 flex items-center gap-3 flex-wrap">
          <h1 className="text-2xl font-semibold text-gray-900">{contactName}</h1>
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${statusBadgeClass(lead.status)}`}
          >
            {lead.status}
          </span>
          <DeleteButton
            endpoint={`/api/admin/leads/${params.id}`}
            redirectTo="/admin/leads"
            label="Delete lead"
            confirmMessage="Delete this lead? This cannot be undone."
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Lead information</h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Field label="Problem" value={lead.problem} />
              <Field label="Urgency" value={lead.urgency} />
              <Field label="Sentiment" value={lead.sentiment} />
              <Field label="Intent" value={lead.intent} />
              <Field label="Created" value={formatDateTime(lead.created_at)} />
            </dl>
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Contact</h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Field label="Name" value={contactName} />
              <Field label="Phone" value={lead.contacts?.phone_number ?? null} />
            </dl>
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Latest appointment</h2>
            {appointment ? (
              <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
                <Field label="When" value={formatDateTime(appointment.start_time)} />
                <Field label="Status" value={appointment.status} />
              </dl>
            ) : (
              <p className="text-sm text-gray-500">No appointments yet for this contact.</p>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Status</h2>
            <LeadStatusDropdown leadId={lead.id} currentStatus={lead.status} />
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">
              Notes <span className="text-sm font-normal text-gray-500">({notes.length})</span>
            </h2>

            <div className="mb-5 max-h-80 space-y-3 overflow-y-auto pr-1">
              {notes.length === 0 ? (
                <p className="text-sm text-gray-500">No notes yet.</p>
              ) : (
                notes.map((note) => (
                  <div key={note.id} className="rounded-md border border-gray-200 bg-gray-50 p-3">
                    <p className="mb-1 text-xs text-gray-500">{formatDateTime(note.created_at)}</p>
                    <p className="whitespace-pre-wrap text-sm text-gray-900">{note.body}</p>
                  </div>
                ))
              )}
            </div>

            <AddNoteForm leadId={lead.id} />
          </section>
        </aside>
      </div>
    </div>
  );
}
