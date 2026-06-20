import { GoogleGenerativeAI } from '@google/generative-ai';
import { createServiceClient } from '@repo/db';

// Shared RAG retrieval core. Used by BOTH:
//   • /api/kb/query        — standalone endpoint exercised by scripts/eval-rag.ts
//   • /api/voice/tool/answer-question — the live voice tool (smart-server/dumb-agent)
// Keeping the embed → ANN search → confidence gate in one place guarantees the
// evaluated component and the live component behave identically.

const EMBEDDING_MODEL = 'gemini-embedding-001';
const MATCH_LIMIT = 5;
const SIMILARITY_THRESHOLD = 0.7;
const DO_NOT_SAY_TAG = 'DO_NOT_SAY';

export interface KbChunkMatch {
  id: string;
  chunk_text: string;
  metadata: { tags?: string[]; chunk_index?: number };
  similarity: number;
}

export type RagSearchResult =
  | { ok: true; matches: KbChunkMatch[] }
  | { ok: false; reason: 'no_api_key' | 'embed_failed' | 'rpc_error' | 'no_match' };

/**
 * Embed a caller's question, run cosine ANN search over the tenant's KB, and
 * apply the confidence gate (similarity >= 0.7, excluding DO_NOT_SAY chunks).
 *
 * Returns the eligible matches (best first) or a typed failure reason. Never
 * throws — embedding/RPC errors degrade to `{ ok: false }` so callers can map
 * cleanly to a "no confident answer → human" response.
 */
export async function searchKnowledgeBase(
  tenantId: string,
  query: string,
): Promise<RagSearchResult> {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    console.error('[rag-search] GEMINI_API_KEY not configured');
    return { ok: false, reason: 'no_api_key' };
  }

  // 1. Embed the query with the same model used at ingestion time.
  const genai = new GoogleGenerativeAI(apiKey);
  const model = genai.getGenerativeModel({ model: EMBEDDING_MODEL });
  let embedding: number[];
  try {
    const result = await model.embedContent(query);
    embedding = result.embedding.values;
  } catch (err) {
    console.error('[rag-search] Failed to embed query', err);
    return { ok: false, reason: 'embed_failed' };
  }

  // 2. ANN cosine-distance search via the Postgres RPC (pgvector).
  const db = createServiceClient();
  // @ts-expect-error - match_kb_chunks RPC is not in the generated types
  const { data: matchesRaw, error: rpcError } = await db.rpc('match_kb_chunks', {
    query_embedding: embedding,
    match_tenant_id: tenantId,
    match_limit: MATCH_LIMIT,
  });

  if (rpcError) {
    console.error('[rag-search] RPC error', rpcError);
    return { ok: false, reason: 'rpc_error' };
  }

  const matches = (matchesRaw as KbChunkMatch[] | null) ?? [];

  // 3. Confidence gate: drop low-similarity hits and anything tagged DO_NOT_SAY.
  const eligible = matches
    .filter((m) => typeof m.similarity === 'number' && m.similarity >= SIMILARITY_THRESHOLD)
    .filter((m) => !(m.metadata?.tags ?? []).includes(DO_NOT_SAY_TAG));

  if (eligible.length === 0) {
    return { ok: false, reason: 'no_match' };
  }

  return { ok: true, matches: eligible };
}
