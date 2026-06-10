import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { verifyRetellSignature } from '@repo/retell';
import { createServiceClient } from '@repo/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EMBEDDING_MODEL = 'gemini-embedding-001';
const MATCH_LIMIT = 5;
const SIMILARITY_THRESHOLD = 0.7;
const DO_NOT_SAY_TAG = 'DO_NOT_SAY';

const InputSchema = z.object({
  tenant_id: z.string().uuid(),
  query: z.string().min(1).max(2000),
  call_id: z.string().optional(),
});

interface KbChunkMatch {
  id: string;
  chunk_text: string;
  metadata: { tags?: string[]; chunk_index?: number };
  similarity: number;
}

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
    // Defensive: callers only invoke this when matches.length > 0, but TS needs
    // the non-empty assertion to be explicit.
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

  // 3. Embed the query with the same model used at ingestion time.
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    return NextResponse.json({ error: 'GEMINI_API_KEY not configured' }, { status: 500 });
  }
  const genai = new GoogleGenerativeAI(apiKey);
  const model = genai.getGenerativeModel({ model: 'gemini-embedding-001' });
  let embedding: number[];
  try {
    const result = await model.embedContent(parsed.data.query);
    // პირდაპირ embedding ცვლადში ვინახავთ მოჭრილ (768) ვერსიას!
    embedding = result.embedding.values.slice(0, 768); 
  } catch (err) {
    console.error('[kb/query] Failed to embed query', err);
    return NextResponse.json(lowConfidence(), { status: 200 });
  }

  // 4. ANN cosine-distance search via the Postgres RPC (pgvector index).
  const db = createServiceClient();
  // @ts-expect-error - RPC match_kb_chunks is pending in migration
  const { data: matchesRaw, error: rpcError } = await db.rpc('match_kb_chunks', {
    query_embedding: embedding,
    match_tenant_id: tenant_id,
    match_limit: MATCH_LIMIT,
  });

  if (rpcError) {
    console.error('[kb/query] RPC error', rpcError);
    return NextResponse.json(lowConfidence(), { status: 200 });
  }

  const matches = (matchesRaw as KbChunkMatch[] | null) ?? [];

  // 5. Confidence gate: drop low-similarity hits and anything tagged DO_NOT_SAY.
  const eligible = matches
    .filter((m) => typeof m.similarity === 'number' && m.similarity >= SIMILARITY_THRESHOLD)
    .filter((m) => !(m.metadata?.tags ?? []).includes(DO_NOT_SAY_TAG));

  if (eligible.length === 0) {
    return NextResponse.json(lowConfidence(), { status: 200 });
  }

  return NextResponse.json(highConfidence(eligible), { status: 200 });
}
