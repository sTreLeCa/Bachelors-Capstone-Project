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

  return { service, tenantId: tenantUser.tenant_id, userId: user.id };
}

export async function updateLeadStatus(leadId: string, status: string): Promise<void> {
  const { service, tenantId } = await resolveTenantContext();

  const { error } = await service
    .from('leads')
    .update({ status })
    .eq('id', leadId)
    .eq('tenant_id', tenantId);

  if (error) {
    throw new Error(`Failed to update lead status: ${error.message}`);
  }

  revalidatePath('/admin/leads');
  revalidatePath(`/admin/leads/${leadId}`);
}

export async function addLeadNote(leadId: string, body: string): Promise<void> {
  const trimmed = body.trim();
  if (!trimmed) return;

  const { service, tenantId, userId } = await resolveTenantContext();

  const { error } = await service.from('notes').insert({
    tenant_id: tenantId,
    entity_type: 'lead',
    entity_id: leadId,
    body: trimmed,
    author_id: userId,
  });

  if (error) {
    throw new Error(`Failed to add note: ${error.message}`);
  }

  revalidatePath('/admin/leads');
  revalidatePath(`/admin/leads/${leadId}`);
}
