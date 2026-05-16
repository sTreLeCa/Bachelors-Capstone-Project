-- Migration 006: Communications tables — message_templates, calls,
-- call_transcripts, messages.
-- Depends on: contacts (migration 005).
-- message_templates is created first because messages FKs to it.
-- Universal rules and composite FK pattern applied throughout.

-- ─────────────────────────────────────────────────────────────────────────────
-- message_templates
-- Keyed by (tenant_id, slug, channel) per spec §9.1.
-- Body uses {{variable}} syntax; no freeform agent-composed messages ever.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE message_templates (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  slug       TEXT        NOT NULL,
  channel    TEXT        NOT NULL CHECK (channel IN ('sms', 'email')),
  body       TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, slug, channel)   -- spec §9.1: lookup key for send_message tool
);

ALTER TABLE message_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON message_templates
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON message_templates
  FOR ALL TO service_role USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- calls
-- One row per Retell call. contact_id is nullable — the contact may not be
-- found or created before the call is logged (e.g. silent drop).
-- retell_call_id stores Retell's unique call identifier for webhook correlation
-- and is the source from which idempotency keys are derived (spec §7.2).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE calls (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contact_id       UUID,                   -- nullable composite FK → contacts
  retell_call_id   TEXT,
  status           TEXT        NOT NULL DEFAULT 'in_progress',
  duration_seconds INTEGER,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id)
);

ALTER TABLE calls ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON calls
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON calls
  FOR ALL TO service_role USING (true);

-- Call history per contact (spec §6.5)
CREATE INDEX ON calls (tenant_id, contact_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- call_transcripts
-- 1-to-1 with calls. Stores the full Retell transcript plus derived fields
-- written by voice tool 6 (create_call_log): summary, sentiment, intent.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE call_transcripts (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  call_id    UUID        NOT NULL,
  transcript JSONB,
  summary    TEXT,
  sentiment  TEXT,
  intent     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, call_id),          -- enforces 1-to-1 with calls
  FOREIGN KEY (tenant_id, call_id) REFERENCES calls(tenant_id, id)
);

ALTER TABLE call_transcripts ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON call_transcripts
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON call_transcripts
  FOR ALL TO service_role USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- messages
-- One row per outbound send attempt. status transitions: pending → sent | failed.
-- attempts and provider_response support the retry/backoff loop in spec §9.2.
-- template_id is nullable — FK not enforced when NULL (MATCH SIMPLE default).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE messages (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contact_id        UUID        NOT NULL,
  template_id       UUID,                  -- nullable composite FK → message_templates
  channel           TEXT        NOT NULL CHECK (channel IN ('sms', 'email')),
  body              TEXT        NOT NULL,
  status            TEXT        NOT NULL DEFAULT 'pending',
  provider_response JSONB,
  attempts          INTEGER     NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, contact_id)  REFERENCES contacts(tenant_id, id),
  FOREIGN KEY (tenant_id, template_id) REFERENCES message_templates(tenant_id, id)
);

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON messages
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON messages
  FOR ALL TO service_role USING (true);
