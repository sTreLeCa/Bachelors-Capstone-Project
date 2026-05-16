import { NextResponse } from 'next/server';
import { createServiceClient } from '@repo/db';
import { getAuthContext } from '@/lib/auth-context';

export async function DELETE(_request: Request, { params }: { params: { zip: string } }) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { error } = await createServiceClient()
    .from('service_areas')
    .delete()
    .eq('tenant_id', ctx.tenantId)
    .eq('zip_code', params.zip);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
