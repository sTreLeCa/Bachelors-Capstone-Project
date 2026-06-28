import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';

export async function POST(_request: Request) {
  // 1. Verify user is logged in (cookie-based client reads the session)
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // 2. Look up tenant via service client with explicit tenant_id filter
    const service = createServiceClient();
    const { data: tenantUser } = await service
      .from('tenant_users')
      .select('tenant_id')
      .eq('user_id', user.id)
      .single();

    if (!tenantUser) {
      return NextResponse.json({ error: 'Tenant not found' }, { status: 404 });
    }

    const tenantId = (tenantUser as unknown as { tenant_id: string }).tenant_id;

    // 3. Clear the calendar config — service client bypasses RLS, explicit tenant_id required
    await service.from('tenant_settings').update({ calendar_config: {} }).eq('tenant_id', tenantId);

    return NextResponse.json({ status: 'success' });
  } catch (error) {
    console.error('Calendar disconnect error:', error);
    return NextResponse.json({ error: 'Failed to disconnect calendar' }, { status: 500 });
  }
}
