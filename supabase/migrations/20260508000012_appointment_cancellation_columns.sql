-- Migration 012: Add cancellation tracking columns to appointments.
-- Required by the cancel_appointment voice tool (spec §7 row 9).
-- Both columns are nullable — existing rows have no cancellation data.

ALTER TABLE appointments
  ADD COLUMN cancelled_at        TIMESTAMPTZ,
  ADD COLUMN cancellation_reason TEXT;
