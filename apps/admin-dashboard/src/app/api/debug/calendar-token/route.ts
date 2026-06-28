import { NextResponse } from 'next/server';
import { createServiceClient } from '@repo/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Decodes a Supabase JWT (anon/service_role key) and returns its `ref` claim —
// the project the key actually belongs to. Reveals key/URL mismatches without
// exposing the secret itself.
function keyProjectRef(key: string | undefined): string {
  try {
    const payload = key!.split('.')[1]!;
    const json = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
    return (json.ref as string) ?? 'no-ref-claim';
  } catch {
    return 'undecodable';
  }
}

export async function GET(request: Request): Promise<Response> {
  const authHeader = request.headers.get('authorization');
  const secret = process.env['CRON_SECRET'];
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const url = process.env['SUPABASE_URL'] ?? '';
  const urlRef = url.replace('https://', '').replace('.supabase.co', '');

  // Read tenant_settings exactly the way the cron does: same service client.
  const db = createServiceClient();
  const tenantId = 'aaaaaaaa-0000-0000-0000-000000000001';
  const { data: allRows, error } = await db
    .from('tenant_settings')
    .select('tenant_id, calendar_config');

  const { data: syncSettings, error: syncSettingsError } = await db
    .from('tenant_settings')
    .select('calendar_config')
    .eq('tenant_id', tenantId)
    .single();

  const syncCalendarConfig = syncSettings as {
    calendar_config?: { refresh_token?: string };
  } | null;
  const syncTokenTail = syncCalendarConfig?.calendar_config?.refresh_token?.slice(-6) ?? null;

  const rows =
    (
      allRows as { tenant_id: string; calendar_config: { refresh_token?: string } | null }[] | null
    )?.map((r) => ({
      tenant_id: r.tenant_id,
      tokenTail: r.calendar_config?.refresh_token?.slice(-6) ?? null,
    })) ?? [];

  return NextResponse.json({
    // Which project the DEPLOYED function is actually wired to:
    supabaseUrlRef: urlRef,
    anonKeyRef: keyProjectRef(process.env['SUPABASE_ANON_KEY']),
    serviceKeyRef: keyProjectRef(process.env['SUPABASE_SERVICE_ROLE_KEY']),
    // OAuth wiring:
    googleRedirectUri: process.env['GOOGLE_CALENDAR_REDIRECT_URI'] ?? null,
    googleClientIdPrefix: (process.env['GOOGLE_CALENDAR_CLIENT_ID'] ?? '').slice(0, 14),
    // Exact query path used by syncCalendarEvent:
    syncQueryTokenTail: syncTokenTail,
    syncQueryError: syncSettingsError?.message ?? null,
    // Full table scan (sanity check for duplicate rows):
    tenantSettings: rows,
    readError: error?.message ?? null,
    vercelEnv: process.env['VERCEL_ENV'] ?? null,
  });
}
