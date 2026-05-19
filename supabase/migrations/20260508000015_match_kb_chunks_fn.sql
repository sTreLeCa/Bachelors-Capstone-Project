-- Migration 015: Postgres function for vector similarity search (spec §11.2).
-- Called by /api/kb/query via db.rpc('match_kb_chunks', { ... }).
-- Returns up to match_limit chunks ordered by cosine distance; caller filters
-- by similarity >= 0.8 and excludes DO_NOT_SAY-tagged chunks.
-- STABLE: reads kb_chunks, no side effects.
-- No SECURITY DEFINER needed — invoked by the service role which already bypasses RLS.

CREATE OR REPLACE FUNCTION match_kb_chunks(
  query_embedding vector(768),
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
