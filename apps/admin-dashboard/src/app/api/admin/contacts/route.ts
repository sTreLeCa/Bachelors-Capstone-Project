import { NextResponse } from 'next/server';
import { createServiceClient } from '@repo/db';
import { getAuthContext } from '@/lib/auth-context';
import { parseBulkIds } from '@/lib/bulk-ids';

// Bulk delete: DELETE /api/admin/contacts with body { ids: string[] }
// Leads, jobs, appointments and messages cascade; calls keep their history
// with contact_id set to NULL (migration 021).
export async function DELETE(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const ids = parseBulkIds(body);
  if (!ids)
    return NextResponse.json({ error: 'Expected { ids: uuid[] } (1–100)' }, { status: 400 });

  const { data, error } = await createServiceClient()
    .from('contacts')
    .delete()
    .in('id', ids)
    .eq('tenant_id', ctx.tenantId)
    .select('id');

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, deleted: (data ?? []).length });
}
