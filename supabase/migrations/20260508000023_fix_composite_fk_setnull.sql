-- Migration 023: Fix composite FK ON DELETE SET NULL nulling the whole key.
--
-- Migration 021 set calls.contact_id and appointments.job_id to ON DELETE SET NULL
-- on a COMPOSITE foreign key (tenant_id, <col>). Postgres applies SET NULL to EVERY
-- column of the key — including tenant_id, which is NOT NULL — so deleting a contact
-- that had any calls (or a job that had appointments) failed with:
--   null value in column "tenant_id" of relation "calls" violates not-null constraint
-- Contacts with no calls deleted fine, which is why the failure looked intermittent.
--
-- Postgres 15+ supports column-scoped SET NULL: only the listed column is nulled,
-- leaving tenant_id intact. That preserves the intent of migration 021 (keep the
-- call/appointment history, just unlink it) without violating NOT NULL.

-- calls.contact_id — null only contact_id, keep tenant_id and the call row
ALTER TABLE calls
  DROP CONSTRAINT calls_tenant_id_contact_id_fkey,
  ADD  CONSTRAINT calls_tenant_id_contact_id_fkey
    FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id)
    ON DELETE SET NULL (contact_id);

-- appointments.job_id — same latent bug when a job with appointments is deleted
ALTER TABLE appointments
  DROP CONSTRAINT appointments_tenant_id_job_id_fkey,
  ADD  CONSTRAINT appointments_tenant_id_job_id_fkey
    FOREIGN KEY (tenant_id, job_id) REFERENCES jobs(tenant_id, id)
    ON DELETE SET NULL (job_id);
