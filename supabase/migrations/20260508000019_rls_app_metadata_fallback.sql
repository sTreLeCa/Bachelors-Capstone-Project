-- Migration 019: RLS helper that reads tenant_id from app_metadata
--
-- The original policies used auth.jwt() ->> 'tenant_id' which requires a
-- custom access token hook to promote the claim to the JWT top level.
-- This migration replaces every tenant_isolation policy with one that uses
-- a helper function reading from app_metadata directly (no hook required)
-- while also accepting a top-level claim if it is present.

-- ─────────────────────────────────────────────────────────────────────────────
-- Helper function
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(auth.jwt() ->> 'tenant_id', ''),
    NULLIF(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')
  )::uuid
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Tenancy tables
-- ─────────────────────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS tenant_isolation ON tenants;
CREATE POLICY tenant_isolation ON tenants
  FOR ALL TO authenticated
  USING     (id = public.current_tenant_id())
  WITH CHECK (id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON tenant_users;
CREATE POLICY tenant_isolation ON tenant_users
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

-- ─────────────────────────────────────────────────────────────────────────────
-- Configuration tables
-- ─────────────────────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS tenant_isolation ON tenant_settings;
CREATE POLICY tenant_isolation ON tenant_settings
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON business_hours;
CREATE POLICY tenant_isolation ON business_hours
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON holiday_closures;
CREATE POLICY tenant_isolation ON holiday_closures
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON service_areas;
CREATE POLICY tenant_isolation ON service_areas
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON services;
CREATE POLICY tenant_isolation ON services
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

-- ─────────────────────────────────────────────────────────────────────────────
-- CRM tables
-- ─────────────────────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS tenant_isolation ON accounts;
CREATE POLICY tenant_isolation ON accounts
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON contacts;
CREATE POLICY tenant_isolation ON contacts
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON leads;
CREATE POLICY tenant_isolation ON leads
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON jobs;
CREATE POLICY tenant_isolation ON jobs
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON appointments;
CREATE POLICY tenant_isolation ON appointments
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON tags;
CREATE POLICY tenant_isolation ON tags
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON entity_tags;
CREATE POLICY tenant_isolation ON entity_tags
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON notes;
CREATE POLICY tenant_isolation ON notes
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON tasks;
CREATE POLICY tenant_isolation ON tasks
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

-- ─────────────────────────────────────────────────────────────────────────────
-- Communications tables
-- ─────────────────────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS tenant_isolation ON message_templates;
CREATE POLICY tenant_isolation ON message_templates
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON calls;
CREATE POLICY tenant_isolation ON calls
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON call_transcripts;
CREATE POLICY tenant_isolation ON call_transcripts
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON messages;
CREATE POLICY tenant_isolation ON messages
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

-- ─────────────────────────────────────────────────────────────────────────────
-- Automation tables
-- ─────────────────────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS tenant_isolation ON workflows;
CREATE POLICY tenant_isolation ON workflows
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON workflow_runs;
CREATE POLICY tenant_isolation ON workflow_runs
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON scheduled_jobs;
CREATE POLICY tenant_isolation ON scheduled_jobs
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

-- ─────────────────────────────────────────────────────────────────────────────
-- Knowledge base tables
-- ─────────────────────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS tenant_isolation ON kb_documents;
CREATE POLICY tenant_isolation ON kb_documents
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS tenant_isolation ON kb_chunks;
CREATE POLICY tenant_isolation ON kb_chunks
  FOR ALL TO authenticated
  USING     (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

-- ─────────────────────────────────────────────────────────────────────────────
-- Audit table (SELECT + INSERT only; no UPDATE/DELETE by design)
-- ─────────────────────────────────────────────────────────────────────────────

-- Migration 009 created these as `tenant_select` / `tenant_insert` using a direct
-- auth.jwt() lookup. Drop both (and any prior tenant_isolation) before recreating
-- with the current_tenant_id() helper, so a fresh `supabase db reset` is idempotent.
DROP POLICY IF EXISTS tenant_isolation ON audit_events;
DROP POLICY IF EXISTS tenant_select ON audit_events;
DROP POLICY IF EXISTS tenant_insert ON audit_events;
CREATE POLICY tenant_isolation ON audit_events
  FOR SELECT TO authenticated
  USING (tenant_id = public.current_tenant_id());

CREATE POLICY tenant_insert ON audit_events
  FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.current_tenant_id());
