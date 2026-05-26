'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';

type TenantUserRow = { tenant_id: string };

async function resolveTenantContext() {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Not authenticated');
  }

  const service = createServiceClient();
  const { data: tenantUserRaw, error } = await service
    .from('tenant_users')
    .select('tenant_id')
    .eq('user_id', user.id)
    .single();

  const tenantUser = tenantUserRaw as TenantUserRow | null;
  if (error || !tenantUser) {
    throw new Error('Tenant membership not found for current user');
  }

  return { service, tenantId: tenantUser.tenant_id };
}

export async function resyncAppointment(appointmentId: string): Promise<void> {
  const { service, tenantId } = await resolveTenantContext();

  const { error: updateError } = await service
    .from('appointments')
    .update({ sync_status: 'pending' })
    .eq('id', appointmentId)
    .eq('tenant_id', tenantId);

  if (updateError) {
    throw new Error(`Failed to mark appointment for resync: ${updateError.message}`);
  }

  const { error: jobError } = await service.from('scheduled_jobs').insert({
    tenant_id: tenantId,
    job_type: 'sync_calendar_event',
    payload: { appointment_id: appointmentId },
    status: 'pending',
    due_at: new Date().toISOString(),
  });

  if (jobError) {
    throw new Error(`Failed to enqueue resync job: ${jobError.message}`);
  }

  revalidatePath('/admin/appointments');
  revalidatePath(`/admin/appointments/${appointmentId}`);
}
