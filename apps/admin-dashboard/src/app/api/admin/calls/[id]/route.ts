import { NextResponse } from 'next/server';
import { createServiceClient } from '@repo/db';
import { getAuthContext } from '@/lib/auth-context';

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = createServiceClient();

  // Delete transcript first (FK constraint), then the call
  await db
    .from('call_transcripts')
    .delete()
    .eq('call_id', params.id)
    .eq('tenant_id', ctx.tenantId);

  const { error } = await db
    .from('calls')
    .delete()
    .eq('id', params.id)
    .eq('tenant_id', ctx.tenantId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
