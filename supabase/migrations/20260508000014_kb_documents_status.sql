-- Migration 014: Add status column to kb_documents for ingest pipeline tracking.
-- 'processing' → file uploaded, chunks not yet written.
-- 'indexed'    → all chunks written, document ready for RAG retrieval.
-- 'error'      → ingest job failed after max retries.
-- Default 'pending' keeps the constraint valid for any hypothetical pre-existing rows.
ALTER TABLE kb_documents
  ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'
    CONSTRAINT kb_documents_status_check
      CHECK (status IN ('pending', 'processing', 'indexed', 'error'));
