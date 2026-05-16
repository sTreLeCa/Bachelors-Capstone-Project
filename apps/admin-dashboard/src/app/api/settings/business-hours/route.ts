import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceClient } from '@repo/db';
import { getAuthContext } from '@/lib/auth-context';

const DaySchema = z.object({
  day_of_week: z.number().int().min(0).max(6),
  open_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  close_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  is_closed: z.boolean(),
});

const Schema = z.object({
  hours: z.array(DaySchema).length(7),
});

export async function PATCH(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const rows = parsed.data.hours.map((h) => ({
    tenant_id: ctx.tenantId,
    day_of_week: h.day_of_week,
    open_time: h.open_time,
    close_time: h.close_time,
    is_closed: h.is_closed,
  }));

  const { error } = await createServiceClient()
    .from('business_hours')
    .upsert(rows, { onConflict: 'tenant_id,day_of_week' });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
