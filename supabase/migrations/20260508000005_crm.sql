-- Migration 005: CRM tables — contacts, accounts, leads, jobs, appointments,
-- notes, tags, entity_tags, tasks.
-- Tables are created in FK-dependency order: accounts → contacts → leads →
-- jobs → appointments; tags → entity_tags; notes and tasks last (polymorphic).
-- Universal rules applied to every table: tenant_id NOT NULL, UNIQUE(tenant_id, id),
-- created_at TIMESTAMPTZ NOT NULL DEFAULT now(), gen_random_uuid() PK default.
-- All cross-table references are composite (tenant_id, fk_col) per spec §6.2.
-- Polymorphic entity_id columns (notes, entity_tags, tasks) carry no FK — there
-- is no SQL mechanism for a typed composite FK on a polymorphic reference; the
-- application layer enforces integrity there.

-- ─────────────────────────────────────────────────────────────────────────────
-- accounts
-- Optional parent for contacts (e.g. property management companies).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE accounts (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name       TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id)
);

ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON accounts
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON accounts
  FOR ALL TO service_role USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- contacts
-- Primary caller identity record keyed by phone number within a tenant.
-- do_not_book: set by staff; lookup_customer tool returns this flag to the agent.
-- UNIQUE(tenant_id, phone_number) enforces spec §6.3 and serves as the §6.5 index.
-- account_id is nullable — many contacts are residential with no parent account.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE contacts (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  account_id   UUID,                       -- nullable composite FK → accounts
  first_name   TEXT,
  last_name    TEXT,
  phone_number TEXT        NOT NULL,
  email        TEXT,
  address      TEXT,
  zip_code     TEXT,
  do_not_book  BOOLEAN     NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, phone_number),         -- spec §6.3 + §6.5 index (one stone)
  FOREIGN KEY (tenant_id, account_id) REFERENCES accounts(tenant_id, id)
);

ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON contacts
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON contacts
  FOR ALL TO service_role USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- leads
-- Structured intake record created by voice tool 4 (create_or_update_lead).
-- Columns map directly to tool payload fields: problem, urgency, sentiment, intent.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE leads (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contact_id UUID        NOT NULL,
  status     TEXT        NOT NULL DEFAULT 'new',
  problem    TEXT,
  urgency    TEXT,
  sentiment  TEXT,
  intent     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id)
);

ALTER TABLE leads ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON leads
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON leads
  FOR ALL TO service_role USING (true);

-- Lead pipeline views (spec §6.5)
CREATE INDEX ON leads (tenant_id, status);

-- ─────────────────────────────────────────────────────────────────────────────
-- jobs
-- Work order created from a lead; staff marks it complete on the dashboard.
-- contact_id is denormalised here to avoid joins on the most common staff query.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE jobs (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  lead_id    UUID        NOT NULL,
  contact_id UUID        NOT NULL,
  status     TEXT        NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, lead_id)    REFERENCES leads(tenant_id, id),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id)
);

ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON jobs
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON jobs
  FOR ALL TO service_role USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- appointments
-- CRITICAL: the EXCLUDE constraint is the sole concurrency guarantee for
-- double-booking prevention (spec §6.3). btree_gist (migration 001) is required.
-- job_id is nullable — the voice agent books appointments before staff creates jobs.
-- sync_status tracks Google Calendar sync state (spec §8.2).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE appointments (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contact_id   UUID        NOT NULL,
  service_id   UUID        NOT NULL,
  job_id       UUID,                       -- nullable composite FK → jobs
  start_time   TIMESTAMPTZ NOT NULL,
  end_time     TIMESTAMPTZ NOT NULL,
  status       TEXT        NOT NULL DEFAULT 'scheduled',
  sync_status  TEXT        NOT NULL DEFAULT 'pending',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT appointments_end_after_start
    CHECK (end_time > start_time),

  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id),
  FOREIGN KEY (tenant_id, service_id) REFERENCES services(tenant_id, id),
  FOREIGN KEY (tenant_id, job_id)     REFERENCES jobs(tenant_id, id),

  -- THE booking integrity guarantee — physically prevents overlapping slots per tenant
  CONSTRAINT appointments_no_overlap
    EXCLUDE USING gist (
      tenant_id WITH =,
      tstzrange(start_time, end_time) WITH &&
    )
);

ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON appointments
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON appointments
  FOR ALL TO service_role USING (true);

-- Availability range scans (spec §6.5)
CREATE INDEX ON appointments (tenant_id, start_time, end_time);

-- ─────────────────────────────────────────────────────────────────────────────
-- tags
-- Tenant-scoped labels applied to any CRM entity via entity_tags.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE tags (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name       TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, name)
);

ALTER TABLE tags ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON tags
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON tags
  FOR ALL TO service_role USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- entity_tags
-- Polymorphic join table: a tag can be applied to any entity type.
-- entity_id carries no composite FK — SQL cannot express a typed polymorphic
-- composite reference. Tenant isolation prevents cross-tenant leakage even without it.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE entity_tags (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  tag_id      UUID        NOT NULL,
  entity_type TEXT        NOT NULL,
  entity_id   UUID        NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, tag_id, entity_type, entity_id),  -- prevent duplicate tags
  FOREIGN KEY (tenant_id, tag_id) REFERENCES tags(tenant_id, id)
);

ALTER TABLE entity_tags ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON entity_tags
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON entity_tags
  FOR ALL TO service_role USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- notes
-- Free-text notes attached to any CRM entity. Polymorphic — same caveat as
-- entity_tags: entity_id has no composite FK.
-- author_id references auth.users directly (system table, no tenant_id).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE notes (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  entity_type TEXT        NOT NULL,
  entity_id   UUID        NOT NULL,
  body        TEXT        NOT NULL,
  author_id   UUID        REFERENCES auth.users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id)
);

ALTER TABLE notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON notes
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON notes
  FOR ALL TO service_role USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- tasks
-- Action items created by the workflow runner or manually by staff.
-- Polymorphic entity reference (e.g. "review this lead", "retry this message").
-- assignee_id references auth.users directly (system table).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE tasks (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  entity_type TEXT,
  entity_id   UUID,
  title       TEXT        NOT NULL,
  status      TEXT        NOT NULL DEFAULT 'open',
  due_at      TIMESTAMPTZ,
  assignee_id UUID        REFERENCES auth.users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id)
);

ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON tasks
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON tasks
  FOR ALL TO service_role USING (true);
