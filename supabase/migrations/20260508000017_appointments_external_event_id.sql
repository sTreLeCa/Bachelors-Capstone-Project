-- Adds external Google Calendar event ID to appointments for update/delete support
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS external_event_id TEXT;
COMMENT ON COLUMN appointments.external_event_id IS 'Google Calendar event ID, set by sync-calendar-event job';
