-- Migration 002: Tenancy tables — tenants and tenant_users.
-- tenants is the root isolation boundary; every downstream business table carries
-- tenant_id NOT NULL REFERENCES tenants(id) ON DELETE CASCADE.
-- tenant_users links Supabase Auth UIDs to a tenant with a role (spec §12.2).
-- RLS: default deny; authenticated users are scoped to their own JWT tenant_id claim.
-- Note: tenants itself does not carry tenant_id — it IS the tenant root — so its
-- RLS policy uses id instead of tenant_id.

-- ─────────────────────────────────────────────────────────────────────────────
-- tenants
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE tenants (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT        NOT NULL,
  slug       TEXT        NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON tenants
  FOR ALL TO authenticated
  USING     (id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON tenants
  FOR ALL TO service_role
  USING (true);

-- ─────────────────────────────────────────────────────────────────────────────
-- tenant_users
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE tenant_users (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id    UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role       TEXT        NOT NULL CHECK (role IN ('admin', 'staff', 'tech')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (tenant_id, id),      -- enables composite FK from any future child table
  UNIQUE (tenant_id, user_id)  -- one role per user per tenant
);

ALTER TABLE tenant_users ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON tenant_users
  FOR ALL TO authenticated
  USING     (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid))
  WITH CHECK (tenant_id = (select (auth.jwt() ->> 'tenant_id')::uuid));

CREATE POLICY service_role_access ON tenant_users
  FOR ALL TO service_role
  USING (true);
