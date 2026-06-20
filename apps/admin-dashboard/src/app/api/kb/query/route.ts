import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyRetellSignature } from '@repo/retell';
import { searchKnowledgeBase, type KbChunkMatch } from '@/lib/rag-search';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const InputSchema = z.object({
  tenant_id: z.string().uuid(),
  query: z.string().min(1).max(2000),
  call_id: z.string().optional(),
});

interface LowConfidenceResponse {
  status: 'success';
  next_action: 'human_followup';
  data: { answer: null; confidence: 'low' };
}

interface HighConfidenceResponse {
  status: 'success';
  next_action: 'answer_question';
  data: { answer: string; confidence: 'high'; sources: KbChunkMatch[] };
}

function lowConfidence(): LowConfidenceResponse {
  return {
    status: 'success',
    next_action: 'human_followup',
    data: { answer: null, confidence: 'low' },
  };
}

function highConfidence(matches: KbChunkMatch[]): HighConfidenceResponse {
  const top = matches[0];
  if (!top) {
    // Defensive: searchKnowledgeBase only returns ok:true with >0 matches.
    throw new Error('highConfidence requires at least one match');
  }
  return {
    status: 'success',
    next_action: 'answer_question',
    data: { answer: top.chunk_text, confidence: 'high', sources: matches },
  };
}

export async function POST(request: NextRequest): Promise<Response> {
  // 1. Verify the Retell HMAC signature on the raw body.
  const rawBody = await request.text();
  const signature = request.headers.get('x-retell-signature');
  const secret = process.env['RETELL_WEBHOOK_SECRET'] ?? '';
  const skipVerification = process.env['SKIP_WEBHOOK_SIGNATURE'] === 'true';
  if (!skipVerification && !verifyRetellSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  // 2. Parse the JSON body.
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 });
  }

  const parsed = InputSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const { tenant_id, query } = parsed.data;

  // 3. Embed + search + confidence gate (shared with the live voice tool).
  const result = await searchKnowledgeBase(tenant_id, query);
  if (!result.ok) {
    return NextResponse.json(lowConfidence(), { status: 200 });
  }

  return NextResponse.json(highConfidence(result.matches), { status: 200 });
}
