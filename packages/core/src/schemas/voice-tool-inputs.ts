import { z } from 'zod';
import { URGENCY_LEVELS, MESSAGE_CHANNELS } from '../types/entities';

// ── Shared helpers ──────────────────────────────────────────────────────────

const DateRangeSchema = z.object({
  start: z.string().min(1),
  end: z.string().min(1),
});

/**
 * Wraps an OPTIONAL string schema so the placeholders an LLM emits when it has
 * no value — `null` and `""` — are coerced to `undefined` instead of failing
 * validation. Without this, `z.string().min(1).optional()` rejects both `null`
 * (optional = `string | undefined`, not `null`) and `""` (fails `.min(1)`),
 * which aborts a live call over a soft field. Losing an intake mid-call is far
 * worse than dropping an empty value, so every optional free-text arg uses this.
 * Do NOT use it for required fields — those must genuinely be present.
 */
const softOptional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === null || v === '' ? undefined : v), schema);

// ── Tool 1: lookup_customer ────────────────────────────────────────────────────
// phone is received as raw user input; normalizePhone() is called server-side.
export const LookupCustomerInput = z.object({
  phone: softOptional(z.string().max(30).optional()),
});
export type LookupCustomerInput = z.infer<typeof LookupCustomerInput>;

// ── Tool 2: check_service_area ─────────────────────────────────────────────────
// NOTE: `address` was removed from the Retell tool definition — the handler only
// ever reads `zip`, so it was dead weight and a source of null/"" validation
// failures. Kept here (soft-optional) only for backward compatibility with any
// in-flight calls; it is ignored server-side.
export const CheckServiceAreaInput = z.object({
  zip: z.string().regex(/^\d{5}$/, 'Must be a 5-digit US ZIP code'),
  address: softOptional(z.string().min(1).max(300).optional()),
});
export type CheckServiceAreaInput = z.infer<typeof CheckServiceAreaInput>;

// ── Tool 3: get_availability ───────────────────────────────────────────────────
export const GetAvailabilityInput = z.object({
  date_range: DateRangeSchema,
  job_type: z.string().min(1).max(100),
  urgency: z.enum(URGENCY_LEVELS),
});
export type GetAvailabilityInput = z.infer<typeof GetAvailabilityInput>;

// ── Tool 4: create_or_update_lead ─────────────────────────────────────────────
// No idempotency_key — key is server-derived from Retell call_id (spec §7.2).
// full_name / address / zip are collected during intake and marked required in
// the Retell tool schema (a technician needs an address), but they stay OPTIONAL
// here on purpose: a forgotten soft field must never fail the whole lead —
// losing the intake is far worse than storing an incomplete contact. Missing
// address/zip is surfaced as a data-quality flag on the lead in the dashboard.
export const CreateOrUpdateLeadInput = z.object({
  phone: softOptional(z.string().max(30).optional()),
  full_name: softOptional(z.string().min(1).max(200).optional()),
  address: softOptional(z.string().min(1).max(500).optional()),
  zip: softOptional(z.string().max(20).optional()),
  problem: z.string().min(1).max(2000),
  urgency: z.enum(URGENCY_LEVELS),
  sentiment: softOptional(z.string().max(50).optional()),
  intent: softOptional(z.string().max(200).optional()),
});
export type CreateOrUpdateLeadInput = z.infer<typeof CreateOrUpdateLeadInput>;

// ── Tool 5: book_appointment ───────────────────────────────────────────────────
// No idempotency_key — server-derived.
export const BookAppointmentInput = z.object({
  slot_id: z.string().min(1),
  lead_id: z.string().uuid(),
  job_type: z.string().min(1).max(100),
  notes: softOptional(z.string().min(1).max(2000).optional()),
});
export type BookAppointmentInput = z.infer<typeof BookAppointmentInput>;

// ── Tool 6: create_call_log ────────────────────────────────────────────────────
// No idempotency_key — server-derived from Retell call_id (spec §7.2).
// call_id is NOT in args — it comes from ctx.callId (the Retell call body).
export const SpeakerTurnSchema = z.object({
  speaker: z.string().max(50),
  text: z.string(),
});
export type SpeakerTurn = z.infer<typeof SpeakerTurnSchema>;

export const CreateCallLogInput = z.object({
  transcript_text: softOptional(z.string().optional()),
  speaker_turns: z.array(SpeakerTurnSchema).optional(),
  summary: softOptional(z.string().min(1).max(2000).optional()),
  sentiment: softOptional(z.string().max(50).optional()),
  intent: softOptional(z.string().max(200).optional()),
  outcome: softOptional(z.string().max(100).optional()),
  duration_seconds: z.number().int().min(0).optional(),
  contact_id: z.string().uuid().optional(),
});
export type CreateCallLogInput = z.infer<typeof CreateCallLogInput>;

// ── Tool 7: handoff_to_human ───────────────────────────────────────────────────
export const HandoffToHumanInput = z.object({
  reason: z.string().min(1).max(500),
});
export type HandoffToHumanInput = z.infer<typeof HandoffToHumanInput>;

// ── Tool 8: send_message ───────────────────────────────────────────────────────
// No idempotency_key — server-derived.
// template_id is the template slug (not a UUID); looked up by (tenant_id, slug, channel).
// payload values must be strings only — no arbitrary objects.
export const SendMessageInput = z.object({
  contact_id: z.string().uuid(),
  template_id: z.string().min(1).max(200),
  channel: z.enum(MESSAGE_CHANNELS),
  payload: z.record(z.string()),
});
export type SendMessageInput = z.infer<typeof SendMessageInput>;

// ── Tool 9: cancel_appointment ─────────────────────────────────────────────────
// No idempotency_key — server-derived.
export const CancelAppointmentInput = z.object({
  appointment_id: z.string().uuid(),
  reason: z.string().min(1).max(500),
});
export type CancelAppointmentInput = z.infer<typeof CancelAppointmentInput>;

// ── Tool 10: answer_question ───────────────────────────────────────────────────
// Read-only RAG retrieval. The caller's technical question is embedded and matched
// against the tenant's knowledge base server-side (smart-server / dumb-agent: the
// agent only reads back human-authored, threshold-gated, DO_NOT_SAY-filtered text).
export const AnswerQuestionInput = z.object({
  query: z.string().min(1).max(2000),
});
export type AnswerQuestionInput = z.infer<typeof AnswerQuestionInput>;

// ── Tool 11: submit_answer_feedback ────────────────────────────────────────────
// The satisfaction gate that follows answer_question. The agent asks the caller
// whether the answer helped; the server records the boolean (for the evaluation
// chapter) and decides whether to escalate. No idempotency — each call records a
// distinct feedback event.
export const SubmitAnswerFeedbackInput = z.object({
  satisfied: z.boolean(),
  question: softOptional(z.string().max(2000).optional()),
});
export type SubmitAnswerFeedbackInput = z.infer<typeof SubmitAnswerFeedbackInput>;
