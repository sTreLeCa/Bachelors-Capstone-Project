import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceClient } from '@repo/db';
import { getAuthContext } from '@/lib/auth-context';

const Schema = z.object({
  zip_code: z.string().regex(/^\d{5}$/, 'Must be a 5-digit zip code'),
});

export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { error } = await createServiceClient()
    .from('service_areas')
    .insert({ tenant_id: ctx.tenantId, zip_code: parsed.data.zip_code });

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'Zip code already added' }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
