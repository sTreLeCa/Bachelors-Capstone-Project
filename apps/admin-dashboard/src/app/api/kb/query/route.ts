import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { verifyRetellSignature } from '@repo/retell';
import { createServiceClient } from '@repo/db';

const InputSchema = z.object({
  tenant_id: z.string().uuid(),
  query: z.string().min(1).max(2000),
  call_id: z.string().optional(),
});

type KbChunk = {
  id: string;
  chunk_text: string;
  metadata: { tags?: string[]; position?: number };
  similarity: number;
};

const SIMILARITY_THRESHOLD = 0.8;

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const sig = request.headers.get('x-retell-signature');

  if (!verifyRetellSignature(rawBody, sig, process.env['RETELL_WEBHOOK_SECRET'] ?? '')) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 });
  }

  const parsed = InputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { tenant_id, query } = parsed.data;

  // Embed query with the same model used at ingestion time (spec §11.2)
  const genai = new GoogleGenerativeAI(process.env['GEMINI_API_KEY']!);
  const embeddingModel = genai.getGenerativeModel({ model: 'gemini-embedding-2' });
  const embedResult = await embeddingModel.embedContent(query);
  const queryEmbedding = `[${embedResult.embedding.values.slice(0, 768).join(',')}]`;

  const db = createServiceClient();

  // ANN cosine-distance search via pgvector IVFFlat index (spec §11.2)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: rawChunks, error } = await (db as any).rpc('match_kb_chunks', {
    query_embedding: queryEmbedding,
    match_tenant_id: tenant_id,
    match_limit: 5,
  });

  if (error) {
    console.error(
      JSON.stringify({
        event: 'rag_query_db_error',
        tenant_id,
        error: (error as { message: string }).message,
      }),
    );
    return NextResponse.json({
      status: 'success',
      next_action: 'human_followup',
      instructions:
        "I couldn't retrieve the information right now. Let me have a technician confirm that for you.",
      data: { answer: null, confidence: 'low' },
    });
  }

  const chunks = (rawChunks as KbChunk[] | null) ?? [];

  // Confidence gate (spec §11.2): similarity >= 0.8 AND exclude DO_NOT_SAY
  const eligible = chunks
    .filter((c) => c.similarity >= SIMILARITY_THRESHOLD)
    .filter((c) => !(c.metadata?.tags ?? []).includes('DO_NOT_SAY'));

  if (eligible.length === 0) {
    return NextResponse.json({
      status: 'success',
      next_action: 'human_followup',
      instructions: 'Let me have a technician confirm that for you.',
      data: { answer: null, confidence: 'low' },
    });
  }

  const answer = eligible.map((c) => c.chunk_text).join('\n\n');
  const sources = eligible.map((c) => ({
    chunk_text: c.chunk_text,
    metadata: c.metadata,
    similarity: c.similarity,
  }));

  return NextResponse.json({
    status: 'success',
    next_action: 'confirm',
    instructions:
      'Use the answer below. Respect any metadata constraints when communicating it to the caller.',
    data: { answer, confidence: 'high', sources },
  });
}
