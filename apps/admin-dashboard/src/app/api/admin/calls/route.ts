import { NextResponse } from 'next/server';
import { createServiceClient } from '@repo/db';
import { getAuthContext } from '@/lib/auth-context';
import { parseBulkIds } from '@/lib/bulk-ids';

// Bulk delete: DELETE /api/admin/calls with body { ids: string[] }
export async function DELETE(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const ids = parseBulkIds(body);
  if (!ids)
    return NextResponse.json({ error: 'Expected { ids: uuid[] } (1–100)' }, { status: 400 });

  const db = createServiceClient();

  // Delete transcripts first (FK constraint), then the calls
  const { error: transcriptError } = await db
    .from('call_transcripts')
    .delete()
    .in('call_id', ids)
    .eq('tenant_id', ctx.tenantId);
  if (transcriptError) {
    return NextResponse.json({ error: transcriptError.message }, { status: 500 });
  }

  const { data, error } = await db
    .from('calls')
    .delete()
    .in('id', ids)
    .eq('tenant_id', ctx.tenantId)
    .select('id');

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, deleted: (data ?? []).length });
}
