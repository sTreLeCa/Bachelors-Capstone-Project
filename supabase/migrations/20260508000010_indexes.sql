-- Migration 010: Named performance indexes (spec §6.5).
-- Migrations 005–009 created several indexes anonymously as part of their table
-- definitions. This migration drops those auto-named indexes and recreates them
-- with stable, spec-defined names so they are unambiguous in EXPLAIN plans,
-- monitoring dashboards, and future ALTER INDEX / REINDEX commands.
--
-- contacts is the one exception: UNIQUE(tenant_id, phone_number) in migration 005
-- cannot be dropped (it enforces data integrity), so idx_contacts_phone is created
-- alongside it. PostgreSQL allows both; the planner prefers the unique index for
-- equality lookups and the named index is used for observability and spec alignment.

-- ─────────────────────────────────────────────────────────────────────────────
-- contacts
-- ─────────────────────────────────────────────────────────────────────────────

-- lookup_customer tool: resolve a caller by (tenant_id, phone_number)
CREATE INDEX idx_contacts_phone
  ON contacts (tenant_id, phone_number);

-- ─────────────────────────────────────────────────────────────────────────────
-- appointments
-- ─────────────────────────────────────────────────────────────────────────────
DROP INDEX IF EXISTS appointments_tenant_id_start_time_end_time_idx;

-- check_availability tool: range scan for overlapping slots within a tenant
CREATE INDEX idx_appointments_range
  ON appointments (tenant_id, start_time, end_time);

-- ─────────────────────────────────────────────────────────────────────────────
-- scheduled_jobs
-- ─────────────────────────────────────────────────────────────────────────────
DROP INDEX IF EXISTS scheduled_jobs_status_due_at_idx;

-- workflow runner cron: poll for pending jobs due now, ordered by due_at
CREATE INDEX idx_scheduled_jobs_due
  ON scheduled_jobs (status, due_at)
  WHERE status = 'pending';

-- ─────────────────────────────────────────────────────────────────────────────
-- leads
-- ─────────────────────────────────────────────────────────────────────────────
DROP INDEX IF EXISTS leads_tenant_id_status_idx;

-- dashboard pipeline view: filter and count leads by status per tenant
CREATE INDEX idx_leads_status
  ON leads (tenant_id, status);

-- ─────────────────────────────────────────────────────────────────────────────
-- calls
-- ─────────────────────────────────────────────────────────────────────────────
DROP INDEX IF EXISTS calls_tenant_id_contact_id_idx;

-- call history tab: fetch all calls for a given contact within a tenant
CREATE INDEX idx_calls_contact
  ON calls (tenant_id, contact_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- kb_chunks
-- ─────────────────────────────────────────────────────────────────────────────
DROP INDEX IF EXISTS kb_chunks_embedding_idx;

-- query_knowledge_base tool: ANN cosine-distance search over tenant embeddings
CREATE INDEX idx_kb_chunks_vector
  ON kb_chunks USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

-- ─────────────────────────────────────────────────────────────────────────────
-- audit_events
-- ─────────────────────────────────────────────────────────────────────────────
DROP INDEX IF EXISTS audit_events_tenant_id_created_at_idx;

-- audit timeline query: fetch audit events newest-first for a tenant
CREATE INDEX idx_audit_events_time
  ON audit_events (tenant_id, created_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- idempotency_keys
-- ─────────────────────────────────────────────────────────────────────────────
DROP INDEX IF EXISTS idempotency_keys_expires_at_idx;

-- nightly expiry cleanup cron: find all keys past their TTL
CREATE INDEX idx_idempotency_expires
  ON idempotency_keys (expires_at);
