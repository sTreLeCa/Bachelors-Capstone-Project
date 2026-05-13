// Structural type — avoids coupling @repo/core to a specific Supabase version.
// Any client with a `from` method (e.g. SupabaseClient, test mock) is accepted.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseLike = { from(table: string): any };

export interface AuditParams {
  tenant_id: string | null;
  actor: string;
  action: string;
  entity_type?: string;
  entity_id?: string;
  metadata?: unknown;
  trace_id?: string;
  call_id?: string;
}

/**
 * Writes an audit event. Fire-and-forget: errors are swallowed so that
 * audit failures never interrupt the primary request flow.
 * Errors remain visible in Supabase dashboard logs.
 *
 * @param supabase - Supabase client (service role or RLS-scoped)
 * @param params   - Audit event fields
 */
export async function writeAudit(supabase: SupabaseLike, params: AuditParams): Promise<void> {
  try {
    await supabase.from('audit_events').insert({
      tenant_id: params.tenant_id,
      actor: params.actor,
      action: params.action,
      entity_type: params.entity_type ?? null,
      entity_id: params.entity_id ?? null,
      metadata: params.metadata ?? null,
      trace_id: params.trace_id ?? null,
      call_id: params.call_id ?? null,
    });
  } catch {
    // Intentional: audit failures must never break the primary flow.
  }
}
