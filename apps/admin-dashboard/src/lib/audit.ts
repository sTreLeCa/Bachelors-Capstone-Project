import { getServiceClient } from './supabase/service';

interface AuditParams {
  tenant_id: string | null;
  actor: string;
  action: string;
  entity_type?: string;
  entity_id?: string;
  metadata?: unknown;
  trace_id?: string;
  call_id?: string;
}

export async function writeAudit(params: AuditParams): Promise<void> {
  const db = getServiceClient();
  // Never throws — audit must not break the primary flow — but DB errors are
  // logged (supabase-js returns them in `{ error }` rather than throwing).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (db.from('audit_events') as any).insert({
    tenant_id: params.tenant_id,
    actor: params.actor,
    action: params.action,
    entity_type: params.entity_type ?? null,
    entity_id: params.entity_id ?? null,
    metadata: params.metadata ?? null,
    trace_id: params.trace_id ?? null,
    call_id: params.call_id ?? null,
  });
  if (error) {
    console.error('[writeAudit] insert failed', { action: params.action, message: error.message });
  }
}
