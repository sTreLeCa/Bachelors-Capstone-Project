-- Migration 008: RAG tables — kb_documents, kb_chunks.
-- Depends on: vector extension (migration 001).
-- The statement below is idempotent and makes the dependency explicit; it will
-- no-op if the extension is already installed, and fail fast with a clear error
-- if migration 001 was somehow skipped.
CREATE EXTENSION IF NOT EXISTS vector;

-- kb_documents: one row per uploaded file (spec §11.1).
-- The raw file lives in Supabase Storage; storage_path is the lookup key.
-- metadata carries document-level tags propagated to all child chunks at ingest time.
--
-- kb_chunks: 500-char chunks with 50-char overlap, embedded with
-- text-embedding-004 (768-dim) per spec §11.1.
-- The IVFFlat index enables cosine-distance ANN search (spec §6.5, §11.2).
-- chunk_index preserves the original document order for context reconstruction.

-- ─────────────────────────────────────────────────────────────────────────────
-- kb_documents
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE kb_documents (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title        TEXT        NOT NULL,
  storage_path TEXT        NOT NULL,
  metadata     JSONB       NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id)
);

ALTER TABLE kb_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON kb_documents
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON kb_documents
  FOR ALL TO service_role USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- kb_chunks
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE kb_chunks (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  document_id UUID         NOT NULL,
  chunk_index INTEGER      NOT NULL,
  chunk_text  TEXT         NOT NULL,
  embedding   vector(768) NOT NULL,
  metadata    JSONB        NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, document_id) REFERENCES kb_documents(tenant_id, id)
);

ALTER TABLE kb_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON kb_chunks
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON kb_chunks
  FOR ALL TO service_role USING (true);

-- IVFFlat index for cosine-distance ANN search (spec §6.5, §11.2).
-- lists = 100 is a safe starting value; tune to sqrt(row_count) in production
-- once the knowledge base is populated. Rebuild with REINDEX if row count grows
-- significantly beyond 10 000 chunks.
CREATE INDEX ON kb_chunks USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);
