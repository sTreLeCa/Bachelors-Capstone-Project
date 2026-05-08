-- Migration 004: Additive columns from spec §6.3 update.
-- Migrations 001-003 are already applied; never edit them.
-- All additions use safe defaults so existing rows remain valid.

-- ─────────────────────────────────────────────────────────────────────────────
-- tenants.timezone
-- IANA timezone string required by the availability engine to convert UTC call
-- timestamps to local time before comparing against business_hours open/close.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE tenants
  ADD COLUMN timezone TEXT NOT NULL DEFAULT 'America/Chicago';

-- ─────────────────────────────────────────────────────────────────────────────
-- tenant_settings — integration + routing columns
-- retell_agent_id / twilio_phone_number: nullable; not every tenant will be
-- fully provisioned at row-creation time.
-- escalation_rules / calendar_config: JSONB blobs with empty-object defaults,
-- populated during tenant onboarding.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE tenant_settings
  ADD COLUMN retell_agent_id     TEXT,
  ADD COLUMN twilio_phone_number TEXT,
  ADD COLUMN referral_message    TEXT,
  ADD COLUMN escalation_rules    JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN calendar_config     JSONB NOT NULL DEFAULT '{}';

-- ─────────────────────────────────────────────────────────────────────────────
-- services.is_inquiry_only
-- When true the availability tool must exclude this service from bookable slots.
-- The agent gathers contact info and creates a lead for staff callback instead.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE services
  ADD COLUMN is_inquiry_only BOOLEAN NOT NULL DEFAULT false;

-- ─────────────────────────────────────────────────────────────────────────────
-- holiday_closures.is_recurring
-- When true the closure recurs annually on the same month/day; the availability
-- engine applies it to every future year without a new row.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE holiday_closures
  ADD COLUMN is_recurring BOOLEAN NOT NULL DEFAULT false;
