import { z } from 'zod';
import { URGENCY_LEVELS, MESSAGE_CHANNELS } from '../types/entities';

// ── Shared sub-schemas ─────────────────────────────────────────────────────────

const DateRangeSchema = z.object({
  start: z.string().datetime({ offset: true }),
  end: z.string().datetime({ offset: true }),
});

// ── Tool 1: lookup_customer ────────────────────────────────────────────────────
// phone is received as raw user input; normalizePhone() is called server-side.
export const LookupCustomerInput = z.object({
  phone: z.string().min(1).max(30),
});
export type LookupCustomerInput = z.infer<typeof LookupCustomerInput>;

// ── Tool 2: check_service_area ─────────────────────────────────────────────────
export const CheckServiceAreaInput = z.object({
  zip: z.string().regex(/^\d{5}$/, 'Must be a 5-digit US ZIP code'),
  address: z.string().min(1).max(300).optional(),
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
export const CreateOrUpdateLeadInput = z.object({
  phone: z.string().min(1).max(30),
  full_name: z.string().min(1).max(200).optional(),
  address: z.string().min(1).max(500).optional(),
  problem: z.string().min(1).max(2000),
  urgency: z.enum(URGENCY_LEVELS),
  sentiment: z.string().max(50).optional(),
  intent: z.string().max(200).optional(),
});
export type CreateOrUpdateLeadInput = z.infer<typeof CreateOrUpdateLeadInput>;

// ── Tool 5: book_appointment ───────────────────────────────────────────────────
// No idempotency_key — server-derived.
export const BookAppointmentInput = z.object({
  contact_id: z.string().uuid(),
  lead_id: z.string().uuid().optional(),
  service_id: z.string().uuid(),
  start_time: z.string().datetime({ offset: true }),
  end_time: z.string().datetime({ offset: true }),
});
export type BookAppointmentInput = z.infer<typeof BookAppointmentInput>;

// ── Tool 6: create_call_log ────────────────────────────────────────────────────
// No idempotency_key — server-derived.
export const CreateCallLogInput = z.object({
  call_id: z.string().min(1).max(200),
  transcript: z.string().optional(),
  summary: z.string().max(2000).optional(),
  sentiment: z.string().max(50).optional(),
  intent: z.string().max(200).optional(),
  duration_seconds: z.number().int().min(0).optional(),
});
export type CreateCallLogInput = z.infer<typeof CreateCallLogInput>;

// ── Tool 7: handoff_to_human ───────────────────────────────────────────────────
export const HandoffToHumanInput = z.object({
  reason: z.string().min(1).max(500),
});
export type HandoffToHumanInput = z.infer<typeof HandoffToHumanInput>;

// ── Tool 8: send_message ───────────────────────────────────────────────────────
// No idempotency_key — server-derived.
// payload values must be strings only — no arbitrary objects.
export const SendMessageInput = z.object({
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
