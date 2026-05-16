-- Migration 003: Configuration tables — the five per-tenant rules/settings tables.
-- All reference tenants(id) directly (no cross-references between them).
-- All carry UNIQUE(tenant_id, id) so later CRM/comms tables can reference them
-- via composite FKs: FOREIGN KEY (tenant_id, service_id) REFERENCES services(tenant_id, id).
-- Universal rules applied to every table: tenant_id NOT NULL, UNIQUE(tenant_id, id),
-- created_at TIMESTAMPTZ NOT NULL DEFAULT now(), gen_random_uuid() PK default.
-- RLS: default deny on all; authenticated users scoped to JWT tenant_id claim.

-- ─────────────────────────────────────────────────────────────────────────────
-- tenant_settings  (1-to-1 with tenants)
-- Columns sourced from spec: after_hours_policy (§8.3, §16), booking_rules (§8.3),
-- recording_enabled (§15.3).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE tenant_settings (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  after_hours_policy TEXT        NOT NULL DEFAULT 'capture_callback',
  booking_rules      JSONB       NOT NULL DEFAULT '{}',
  recording_enabled  BOOLEAN     NOT NULL DEFAULT false,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id)       -- enforces 1-to-1 with tenants
);

ALTER TABLE tenant_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON tenant_settings
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON tenant_settings
  FOR ALL TO service_role
  USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- business_hours
-- One row per day-of-week per tenant (0 = Sunday … 6 = Saturday).
-- is_closed = true rows are stored explicitly so the dashboard can display a
-- full weekly grid without inferring absence.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE business_hours (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  day_of_week  SMALLINT    NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  open_time    TIME        NOT NULL,
  close_time   TIME        NOT NULL,
  is_closed    BOOLEAN     NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, day_of_week)  -- one row per day per tenant
);

ALTER TABLE business_hours ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON business_hours
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON business_hours
  FOR ALL TO service_role
  USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- holiday_closures
-- Specific calendar dates on which the tenant is closed regardless of
-- business_hours. Checked by the availability engine after business_hours filter.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE holiday_closures (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  date       DATE        NOT NULL,
  name       TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, date)  -- one closure entry per calendar date per tenant
);

ALTER TABLE holiday_closures ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON holiday_closures
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON holiday_closures
  FOR ALL TO service_role
  USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- service_areas
-- Zip-code-based allowlist used by the check_service_area tool (spec §7 tool 2).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE service_areas (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  zip_code   TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, zip_code)  -- a zip can appear under multiple tenants but not twice within one
);

ALTER TABLE service_areas ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON service_areas
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON service_areas
  FOR ALL TO service_role
  USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- services
-- Bookable service types. duration_minutes and buffer_minutes drive the
-- availability engine (spec §8.3). Inactive services are hidden from the agent
-- but retained for historical appointment references.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE services (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name             TEXT        NOT NULL,
  duration_minutes INTEGER     NOT NULL CHECK (duration_minutes > 0),
  buffer_minutes   INTEGER     NOT NULL DEFAULT 0 CHECK (buffer_minutes >= 0),
  is_active        BOOLEAN     NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id)
);

ALTER TABLE services ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON services
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON services
  FOR ALL TO service_role
  USING (true);
