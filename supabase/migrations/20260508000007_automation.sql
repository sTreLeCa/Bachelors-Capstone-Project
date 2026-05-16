-- Migration 007: Automation tables — workflows, workflow_runs, scheduled_jobs.
-- workflows: reusable trigger/step/stop-condition definitions (spec §10.2).
-- workflow_runs: one instance per trigger event, attached to a specific entity.
-- scheduled_jobs: the actual pending work items polled by the cron runner (spec §10.1).
-- Creation order: workflows → workflow_runs → scheduled_jobs (FK chain).
-- Universal rules applied to every table. Polymorphic entity references on
-- workflow_runs carry no FK — same pattern as notes/entity_tags.

-- ─────────────────────────────────────────────────────────────────────────────
-- workflows
-- Reusable definition. steps and stop_conditions match the shape in spec §10.2.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE workflows (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name            TEXT        NOT NULL,
  trigger         TEXT        NOT NULL,
  steps           JSONB       NOT NULL DEFAULT '[]',
  stop_conditions JSONB       NOT NULL DEFAULT '[]',
  is_active       BOOLEAN     NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id)
);

ALTER TABLE workflows ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON workflows
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON workflows
  FOR ALL TO service_role USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- workflow_runs
-- One row per trigger event (e.g. one run per appointment booked).
-- entity_type / entity_id identify what triggered the run (polymorphic —
-- no composite FK possible on a typed polymorphic reference).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE workflow_runs (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  workflow_id UUID        NOT NULL,
  entity_type TEXT        NOT NULL,
  entity_id   UUID        NOT NULL,
  status      TEXT        NOT NULL DEFAULT 'active',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, workflow_id) REFERENCES workflows(tenant_id, id)
);

ALTER TABLE workflow_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON workflow_runs
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON workflow_runs
  FOR ALL TO service_role USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- scheduled_jobs
-- Polling target for /api/cron/workflow-runner (spec §10.1).
-- workflow_run_id is nullable — some jobs (e.g. calendar-sync retries) are
-- created outside of a workflow run.
-- last_error stores the most recent failure message (spec §13.3).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE scheduled_jobs (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  workflow_run_id UUID,                   -- nullable composite FK → workflow_runs
  job_type        TEXT        NOT NULL,
  payload         JSONB       NOT NULL DEFAULT '{}',
  status          TEXT        NOT NULL DEFAULT 'pending',
  due_at          TIMESTAMPTZ NOT NULL,
  attempts        INTEGER     NOT NULL DEFAULT 0,
  max_attempts    INTEGER     NOT NULL DEFAULT 3,
  last_error      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, workflow_run_id) REFERENCES workflow_runs(tenant_id, id)
);

ALTER TABLE scheduled_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON scheduled_jobs
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON scheduled_jobs
  FOR ALL TO service_role USING (true);

-- Workflow runner polling query (spec §6.5)
-- status is included even though it is in the WHERE clause — matches the spec
-- index definition exactly and ensures the planner sees it as a partial index.
CREATE INDEX ON scheduled_jobs (status, due_at) WHERE status = 'pending';
