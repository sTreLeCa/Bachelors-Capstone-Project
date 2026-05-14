import { NextResponse } from 'next/server';
import { createServerClient } from '@repo/db';

export async function POST(request: Request) {
  // 1. Verify user is logged in
  const supabase = await createServerClient();
  const { data: { session } } = await supabase.auth.getSession();
  
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // 2. Fetch the tenant_settings row to get the ID
    const { data: settings } = await supabase
      .from('tenant_settings')
      .select('id')
      .single();

    if (settings) {
      // 3. Clear the calendar config
      await supabase
        .from('tenant_settings')
        .update({
          calendar_config: {} 
        })
        .eq('id', settings.id);
    }

    return NextResponse.json({ status: 'success' });
  } catch (error) {
    console.error('Calendar disconnect error:', error);
    return NextResponse.json({ error: 'Failed to disconnect calendar' }, { status: 500 });
  }
}