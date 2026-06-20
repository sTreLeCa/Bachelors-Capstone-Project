import { AnswerQuestionInput, buildSuccess } from '@repo/core';
import { withVoiceTool } from '@/lib/voice-tool-handler';
import { searchKnowledgeBase } from '@/lib/rag-search';

// Tool 10 — answer_question
// Retrieves a confident, human-authored answer from the tenant's knowledge base
// and hands it to the agent to read aloud, followed by the satisfaction question.
// If nothing clears the confidence gate, we route to a human instead of guessing.
//
// Read-only: no idempotency (mirrors get_availability).

export const POST = withVoiceTool('answer_question', AnswerQuestionInput, async (args, ctx) => {
  const result = await searchKnowledgeBase(ctx.tenantId, args.query);

  if (!result.ok) {
    // No confident match (or an embedding/RPC failure). Never guess — escalate.
    return buildSuccess(
      { answer: null },
      "Tell the caller you'd like a team member to give them the most accurate answer, " +
        'then call handoff_to_human.',
      'escalate',
    );
  }

  const answer = result.matches[0]!.chunk_text;

  return buildSuccess(
    { answer, sources: result.matches },
    `Read the following answer to the caller in a natural, conversational way (do not ` +
      `read it verbatim if it sounds robotic). Then ask exactly: "Did that answer your ` +
      `question?" Wait for their reply, then call submit_answer_feedback with whether ` +
      `they were satisfied. ANSWER: ${answer}`,
    'answer_question',
  );
});
