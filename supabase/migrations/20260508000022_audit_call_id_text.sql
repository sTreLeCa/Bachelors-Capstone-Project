-- Migration 022: audit_events.call_id must store Retell's call identifier (TEXT), not a UUID.
--
-- WHY: The voice-tool wrapper (withVoiceTool) correlates every audit event with the
-- originating call using Retell's call_id. That identifier is a TEXT string
-- (e.g. "call_3f1a…"), NOT a dashed UUID. The original UUID column therefore
-- rejected every audit INSERT during a real call with
--   "invalid input syntax for type uuid".
-- writeAudit swallows insert errors (so audit never breaks a live call), so this
-- failed silently and NO audit events were recorded for real traffic — including
-- the answer_feedback.recorded rows that back the RAG satisfaction metric.
--
-- FIX: store the Retell id as TEXT. This matches the column's documented intent
-- ("correlation only; no FK — signature failures are logged before any calls row
-- exists") and is consistent with calls.retell_call_id, which is already TEXT.
-- Existing UUID values cast cleanly to text via the USING clause.

ALTER TABLE audit_events
  ALTER COLUMN call_id TYPE TEXT USING call_id::text;
