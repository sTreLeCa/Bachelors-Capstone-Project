-- Migration 009: Audit and idempotency tables.
--
-- audit_events: APPEND-ONLY by design (spec §14.1, §6.4).
--   Authenticated users get SELECT and INSERT only — no UPDATE, no DELETE.
--   This is intentional and must never be changed; it enables full replay of
--   every booking decision and security event.
--   service_role retains FOR ALL so the server can write events from voice
--   tool endpoints (which use the service role key).
--
-- idempotency_keys: INTERNAL infrastructure table (spec §7.2).
--   No authenticated-user policies at all — only service_role may read/write.
--   Primary key is the derived text key, not a UUID, so UNIQUE(tenant_id, id)
--   does not apply (explicit exception to the universal rule).
--   A nightly cron drops rows where expires_at < NOW().

-- ─────────────────────────────────────────────────────────────────────────────
-- audit_events
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE audit_events (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor       TEXT        NOT NULL,
  action      TEXT        NOT NULL,
  entity_type TEXT,
  entity_id   UUID,
  metadata    JSONB,
  trace_id    TEXT,
  call_id     UUID,       -- correlation only; no FK — signature failures are logged
                          -- before any calls row exists
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id)
);

ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;

-- Authenticated users: SELECT scoped to their tenant
CREATE POLICY tenant_select ON audit_events
  FOR SELECT TO authenticated
  USING (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

-- Authenticated users: INSERT scoped to their tenant
CREATE POLICY tenant_insert ON audit_events
  FOR INSERT TO authenticated
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

-- NO UPDATE policy for authenticated — intentional
-- NO DELETE policy for authenticated — intentional

CREATE POLICY service_role_access ON audit_events
  FOR ALL TO service_role USING (true);

-- Audit timeline query (spec §6.5)
CREATE INDEX ON audit_events (tenant_id, created_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- idempotency_keys
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE idempotency_keys (
  key        TEXT        PRIMARY KEY,
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  response   JSONB       NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '24 hours',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()

  -- No UNIQUE(tenant_id, id): PK is the text key, not a UUID.
  -- No other table references this table as a parent, so the composite-FK
  -- prerequisite from spec §6.2 does not apply here.
);

ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;

-- No authenticated-user policy — idempotency keys are server-internal only
CREATE POLICY service_role_access ON idempotency_keys
  FOR ALL TO service_role USING (true);

-- Nightly cleanup scan (spec §6.5)
CREATE INDEX ON idempotency_keys (expires_at);
