import { HandoffToHumanInput, buildSuccess } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { withVoiceTool } from '@/lib/voice-tool-handler';

// ── Local types ────────────────────────────────────────────────────────────────

interface EscalationRules {
  escalation_phone?: string;
  emergency_urgency_keyword?: string;
}

// ── Route ──────────────────────────────────────────────────────────────────────

export const POST = withVoiceTool(
  'handoff_to_human',
  HandoffToHumanInput,
  async (args, ctx) => {
    const db = createServiceClient();

    // Fetch routing config from tenant_settings
    const { data: settingsData } = await db
      .from('tenant_settings')
      .select('escalation_rules')
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle();

    const rules = (settingsData as { escalation_rules: unknown } | null)?.escalation_rules as
      | EscalationRules
      | undefined;

    const transferNumber = rules?.escalation_phone ?? null;

    // Simple urgency detection — full time-based routing is Phase 5
    const keyword = rules?.emergency_urgency_keyword;
    const isUrgent =
      keyword !== undefined && args.reason.toLowerCase().includes(keyword.toLowerCase());

    const instructions = transferNumber
      ? `${isUrgent ? '[URGENT] ' : ''}Transferring to ${transferNumber}. Reason: ${args.reason}`
      : `No transfer number configured for this tenant. Reason: ${args.reason}`;

    // withVoiceTool writes the standard tool audit; no extra writeAudit needed here.
    return buildSuccess({ transfer_number: transferNumber }, instructions, 'escalate');
  },
  // No idempotency — every handoff attempt must execute (Retell retry = re-escalate)
);
