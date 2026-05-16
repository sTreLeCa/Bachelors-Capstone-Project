-- Migration 013: Columns required by the /admin/settings page.
-- tenants.address and phone: Business Info tab fields; nullable because existing
--   rows have no address/phone at row-creation time.
-- tenant_settings.notification_config: Notifications tab; default keeps existing
--   rows valid with email notifications off.

ALTER TABLE tenants
  ADD COLUMN address TEXT,
  ADD COLUMN phone   TEXT;

ALTER TABLE tenant_settings
  ADD COLUMN notification_config JSONB NOT NULL DEFAULT '{"email_new_lead": false}';
