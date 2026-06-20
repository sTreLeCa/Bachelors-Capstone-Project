import { SubmitAnswerFeedbackInput, buildSuccess, writeAudit } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { withVoiceTool } from '@/lib/voice-tool-handler';

// Tool 11 — submit_answer_feedback
// The satisfaction gate the professor requested. After answer_question, the agent
// asks "Did that answer your question?" and reports the caller's yes/no here.
// The server records the boolean (queryable in audit_events for the evaluation
// chapter) and decides the next step: satisfied → continue, unsatisfied → escalate.
//
// No idempotency — each feedback event is recorded distinctly.

export const POST = withVoiceTool(
  'submit_answer_feedback',
  SubmitAnswerFeedbackInput,
  async (args, ctx) => {
    const db = createServiceClient();

    // Structured satisfaction record for Chapter 7 (separate from the generic
    // `${tool}.invoked` audit the wrapper writes — this one carries the boolean).
    await writeAudit(db, {
      tenant_id: ctx.tenantId,
      actor: 'ai_agent',
      action: 'answer_feedback.recorded',
      metadata: { satisfied: args.satisfied, question: args.question ?? null },
      trace_id: ctx.traceId,
      call_id: ctx.callId,
    });

    if (args.satisfied) {
      return buildSuccess(
        { satisfied: true },
        'Acknowledge warmly (e.g. "Glad I could help!") and ask if there\'s anything ' +
          'else you can do for them.',
        'continue_intake',
      );
    }

    return buildSuccess(
      { satisfied: false },
      'The caller was not satisfied. Tell them you will connect them with a team ' +
        'member who can help, then call handoff_to_human.',
      'escalate',
    );
  },
);
