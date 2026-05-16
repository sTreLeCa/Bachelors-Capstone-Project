import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceClient } from '@repo/db';
import { getAuthContext } from '@/lib/auth-context';

const Schema = z.object({
  name: z.string().min(1).max(200),
  address: z.string().max(500).nullable().optional(),
  phone: z.string().max(50).nullable().optional(),
  timezone: z.string().min(1).max(100),
});

export async function PATCH(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { error } = await createServiceClient()
    .from('tenants')
    .update({
      name: parsed.data.name,
      address: parsed.data.address ?? null,
      phone: parsed.data.phone ?? null,
      timezone: parsed.data.timezone,
    })
    .eq('id', ctx.tenantId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
