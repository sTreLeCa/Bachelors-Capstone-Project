import { NextResponse } from 'next/server';
import { createServiceClient } from '@repo/db';
import { getAuthContext } from '@/lib/auth-context';
import { parseBulkIds } from '@/lib/bulk-ids';

// Bulk delete: DELETE /api/admin/appointments with body { ids: string[] }
// Unlike the single-appointment DELETE (which notifies the contact), bulk
// delete is an admin cleanup action: it cancels any scheduled jobs for the
// appointments but intentionally sends no cancellation SMS.
export async function DELETE(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const ids = parseBulkIds(body);
  if (!ids)
    return NextResponse.json({ error: 'Expected { ids: uuid[] } (1–100)' }, { status: 400 });

  const db = createServiceClient();

  // scheduled_jobs reference appointments inside a JSONB payload, so cancel
  // them one appointment at a time (payload @> containment match).
  for (const id of ids) {
    await db
      .from('scheduled_jobs')
      .update({ status: 'cancelled' })
      .eq('tenant_id', ctx.tenantId)
      .eq('status', 'pending')
      .contains('payload', { appointment_id: id });
  }

  const { data, error } = await db
    .from('appointments')
    .delete()
    .in('id', ids)
    .eq('tenant_id', ctx.tenantId)
    .select('id');

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, deleted: (data ?? []).length });
}
