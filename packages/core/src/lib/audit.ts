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
 * Writes an audit event. Never throws — audit failures must not interrupt the
 * primary request flow. But the failure IS logged: supabase-js returns DB errors
 * in the `{ error }` result rather than throwing, so a silent `catch` would hide
 * real problems (this is exactly how the call_id type mismatch went unnoticed).
 *
 * @param supabase - Supabase client (service role or RLS-scoped)
 * @param params   - Audit event fields
 */
export async function writeAudit(supabase: SupabaseLike, params: AuditParams): Promise<void> {
  try {
    const { error } = await supabase.from('audit_events').insert({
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
      // Visible in server logs, but does not break the primary flow.
      console.error('[writeAudit] insert failed', {
        action: params.action,
        message: error.message,
      });
    }
  } catch (err) {
    console.error('[writeAudit] unexpected error', { action: params.action, err });
  }
}
