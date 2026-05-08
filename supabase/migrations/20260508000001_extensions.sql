-- Migration 001: Enable required Postgres extensions.
-- vector    — pgvector for RAG similarity search (kb_chunks.embedding, 1536-dim)
-- btree_gist — required by the appointments EXCLUDE USING gist overlap constraint (spec §6.3)
-- pgcrypto  — provides gen_random_uuid(); belt-and-suspenders on Supabase (PG 15 has it natively)

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
