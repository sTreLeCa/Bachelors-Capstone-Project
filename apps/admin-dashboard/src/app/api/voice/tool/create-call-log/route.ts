import { CreateCallLogInput, buildSuccess } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { withVoiceTool } from '@/lib/voice-tool-handler';

// ── Route ──────────────────────────────────────────────────────────────────────

export const POST = withVoiceTool(
  'create_call_log',
  CreateCallLogInput,
  async (args, ctx) => {
    const db = createServiceClient();

    // 1. Insert call row — Retell call_id stored for correlation; outcome sets status
    const { data: callData } = await db
      .from('calls')
      .insert({
        tenant_id: ctx.tenantId,
        retell_call_id: ctx.callId,
        contact_id: args.contact_id ?? null,
        status: args.outcome ?? 'completed',
        duration_seconds: args.duration_seconds ?? null,
      })
      .select('id')
      .single();

    const callRowId = (callData as { id: string }).id;

    // 2. Insert transcript row (1-to-1 with call; UNIQUE enforced by DB)
    const transcriptJson =
      args.transcript_text !== undefined || args.speaker_turns !== undefined
        ? {
            ...(args.transcript_text !== undefined
              ? { transcript_text: args.transcript_text }
              : {}),
            ...(args.speaker_turns !== undefined ? { speaker_turns: args.speaker_turns } : {}),
          }
        : null;

    await db.from('call_transcripts').insert({
      tenant_id: ctx.tenantId,
      call_id: callRowId,
      transcript: transcriptJson,
      summary: args.summary ?? null,
      sentiment: args.sentiment ?? null,
      intent: args.intent ?? null,
    });

    return buildSuccess({ call_log_id: callRowId }, 'Call log recorded.', 'end_call');
  },
  { idempotent: true },
);
