-- Migration 020: Upgrade embedding column from vector(768) to vector(3072)
--
-- text-embedding-004 (768-dim) is no longer available in the Gemini API.
-- The replacement model gemini-embedding-001 outputs 3072-dimensional vectors.
-- This migration updates the column, index, and RPC function to match.

-- Drop the IVFFlat index before altering the column type (ivfflat caps at 2000
-- dimensions). Migration 008 created it auto-named (kb_chunks_embedding_idx);
-- migration 010 renamed it to idx_kb_chunks_vector. Drop both names to be safe.
DROP INDEX IF EXISTS idx_kb_chunks_vector;
DROP INDEX IF EXISTS kb_chunks_embedding_idx;

-- Change column type
ALTER TABLE kb_chunks
  ALTER COLUMN embedding TYPE vector(3072);

-- No index recreated: IVFFlat/HNSW cap at 2000 dims; exact cosine search
-- is sufficient for the thesis KB size (< 1000 chunks).

-- Recreate the RPC function with the new input type
CREATE OR REPLACE FUNCTION match_kb_chunks(
  query_embedding vector(3072),
  match_tenant_id uuid,
  match_limit     int DEFAULT 5
)
RETURNS TABLE (
  id          uuid,
  chunk_text  text,
  metadata    jsonb,
  similarity  double precision
)
LANGUAGE sql STABLE
AS $$
  SELECT
    id,
    chunk_text,
    metadata,
    1 - (embedding <=> query_embedding) AS similarity
  FROM kb_chunks
  WHERE tenant_id = match_tenant_id
  ORDER BY embedding <=> query_embedding
  LIMIT match_limit;
$$;
