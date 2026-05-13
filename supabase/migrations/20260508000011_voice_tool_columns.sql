-- Migration 011: Add columns required by voice tool routes.
-- contacts.full_name  — voice AI receives a single name string; first/last split is not reliable.
-- appointments.lead_id — links a booked appointment back to the intake lead.
-- appointments.notes  — optional caller notes captured at booking time.

-- ─────────────────────────────────────────────────────────────────────────────
-- contacts.full_name
-- Nullable; populated by lookup_customer / create_or_update_lead tool calls.
-- Existing rows retain NULL until updated by a voice tool call.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE contacts
  ADD COLUMN full_name TEXT;

-- ─────────────────────────────────────────────────────────────────────────────
-- appointments.lead_id
-- Nullable composite FK → leads; voice agent always provides this, staff-created
-- appointments may not have a lead.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE appointments
  ADD COLUMN lead_id UUID,
  ADD CONSTRAINT appointments_lead_fk
    FOREIGN KEY (tenant_id, lead_id) REFERENCES leads(tenant_id, id);

-- ─────────────────────────────────────────────────────────────────────────────
-- appointments.notes
-- Optional free-text captured from the caller at booking time.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE appointments
  ADD COLUMN notes TEXT;
