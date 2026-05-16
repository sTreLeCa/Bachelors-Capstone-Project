import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceClient } from '@repo/db';
import { getAuthContext } from '@/lib/auth-context';

const Schema = z.object({
  email_new_lead: z.boolean(),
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
    .from('tenant_settings')
    .update({ notification_config: { email_new_lead: parsed.data.email_new_lead } })
    .eq('tenant_id', ctx.tenantId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
