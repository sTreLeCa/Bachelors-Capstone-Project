-- Migration 021: Add ON DELETE CASCADE to all FK constraints referencing contacts.
-- Without this, deleting a contact with any associated records (messages, calls,
-- appointments, leads, jobs) fails with a FK violation. Contacts with no history
-- deleted fine, which caused the "random" delete behaviour reported in testing.
--
-- Cascade strategy:
--   NOT NULL contact_id columns  → CASCADE  (row has no meaning without the contact)
--   nullable  contact_id columns → SET NULL (keep the record, just unlink it)
--   jobs.lead_id                 → CASCADE  (job has no meaning without the lead)
--   appointments.job_id          → SET NULL (keep the appointment, just unlink the job)

-- leads.contact_id
ALTER TABLE leads
  DROP CONSTRAINT leads_tenant_id_contact_id_fkey,
  ADD  CONSTRAINT leads_tenant_id_contact_id_fkey
    FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id) ON DELETE CASCADE;

-- jobs.lead_id (NOT NULL — must cascade so leads can be deleted)
ALTER TABLE jobs
  DROP CONSTRAINT jobs_tenant_id_lead_id_fkey,
  ADD  CONSTRAINT jobs_tenant_id_lead_id_fkey
    FOREIGN KEY (tenant_id, lead_id) REFERENCES leads(tenant_id, id) ON DELETE CASCADE;

-- jobs.contact_id
ALTER TABLE jobs
  DROP CONSTRAINT jobs_tenant_id_contact_id_fkey,
  ADD  CONSTRAINT jobs_tenant_id_contact_id_fkey
    FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id) ON DELETE CASCADE;

-- appointments.contact_id
ALTER TABLE appointments
  DROP CONSTRAINT appointments_tenant_id_contact_id_fkey,
  ADD  CONSTRAINT appointments_tenant_id_contact_id_fkey
    FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id) ON DELETE CASCADE;

-- appointments.job_id (nullable — keep appointment if job deleted independently)
ALTER TABLE appointments
  DROP CONSTRAINT appointments_tenant_id_job_id_fkey,
  ADD  CONSTRAINT appointments_tenant_id_job_id_fkey
    FOREIGN KEY (tenant_id, job_id) REFERENCES jobs(tenant_id, id) ON DELETE SET NULL;

-- calls.contact_id (nullable — keep call history, just unlink the contact)
ALTER TABLE calls
  DROP CONSTRAINT calls_tenant_id_contact_id_fkey,
  ADD  CONSTRAINT calls_tenant_id_contact_id_fkey
    FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id) ON DELETE SET NULL;

-- messages.contact_id (NOT NULL — must cascade)
ALTER TABLE messages
  DROP CONSTRAINT messages_tenant_id_contact_id_fkey,
  ADD  CONSTRAINT messages_tenant_id_contact_id_fkey
    FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id) ON DELETE CASCADE;
