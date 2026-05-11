# spec.md — AI-Powered Multi-Tenant Voice Reception Platform

**Project:** Capstone Project — AI-Powered Multi-Tenant Voice Reception and Business Automation Platform
**Authors:** Aleksandre Pluzhnikovi, Luka Dumbadze
**Supervisors:** Zeshan Ahmad (main), Salome Pirosmanishvili (co)
**Institution:** Kutaisi International University, School of Computer Science
**Status:** Living document — update as decisions change.

## 1. Goals and non-goals

### 1.1 Goals

The system answers inbound phone calls for local service businesses (HVAC primary, plumbing/electrical adaptable), conducts a structured intake conversation, verifies the caller is in service area, books an appointment with concurrency-safe scheduling, and triggers downstream messaging. It is multi-tenant: a single deployment serves multiple businesses, each with their own data, configuration, and rules, fully isolated from one another.

### 1.2 Non-goals

The following are explicitly out of scope for this build:

- Payment processing, invoicing, deposits
- Native mobile applications
- Real-time websocket dashboards
- Multi-language voice support (English only)
- A message-queue-based job processing system (cron polling is sufficient)
- Tenant self-service signup (tenants are seeded by admins)
- Voice recordings beyond what the voice provider stores by default

### 1.3 Definition of done for the capstone

The system is "done" when:

1. A real phone call to a configured number reaches the AI agent, completes intake, books an appointment, and produces a confirmation SMS — all without manual intervention.
2. The admin dashboard shows the call, the lead, the appointment, and the transcript.
3. Concurrency tests confirm double-booking is prevented under load.
4. RAG retrieval answers in-scope business questions and defers on out-of-scope ones.
5. Security tests confirm cross-tenant data leakage is impossible through RLS.

---

## 2. Stakeholders and users

| Role              | Who                                                      | Needs                                                                                |
| ----------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| End caller        | Customer of the trade business                           | Call gets answered, problem understood, time slot booked, confirmation received      |
| Tenant admin      | HVAC business owner                                      | View leads, appointments, call logs, transcripts; configure hours/services/templates |
| Tenant staff      | Dispatcher, technician                                   | View today's appointments, mark jobs complete, see call notes                        |
| Platform operator | Us during the capstone, hypothetical SaaS operator after | Onboard new tenants, monitor system health, audit call decisions                     |

---

## 3. Technology stack

| Layer         | Technology                                | Why                                                                                 |
| ------------- | ----------------------------------------- | ----------------------------------------------------------------------------------- |
| Database      | PostgreSQL via Supabase                   | RLS, exclusion constraints, pgvector all in one                                     |
| Auth          | Supabase Auth                             | JWT-based, integrates with RLS via token claims                                     |
| Backend / API | Next.js API routes (TypeScript) on Vercel | Edge runtime for latency-critical voice endpoints, Node runtime for everything else |
| Frontend      | Next.js + React + Tailwind CSS            | Same codebase as API for the dashboard                                              |
| Voice agent   | Retell AI                                 | Webhook-based tool calling, low latency, decent transcript quality                  |
| SMS           | Twilio                                    | De facto standard, well-documented                                                  |
| Email         | SendGrid                                  | Optional for the capstone; SMS-only is acceptable for the demo                      |
| Calendar      | Google Calendar API                       | Most likely provider a real HVAC business already uses                              |
| Embeddings    | Gemini text-embedding-004 (768-dim)       | Team already has Gemini Pro access                                                  |
| Hosting       | Vercel                                    | Free tier sufficient, native Next.js support                                        |
| Repo          | GitHub (monorepo)                         | Standard                                                                            |

### 3.1 Pinned versions (update when bumped)

- Node 20.x LTS
- Next.js 14.x or latest stable
- TypeScript 5.x
- Postgres 15+ (Supabase default)

---

## 4. Repository layout

```
/apps
  /admin-dashboard         Next.js admin UI (leads, calendar, settings, call logs)
/packages
  /core                    Shared TypeScript types, Zod schemas, utilities
  /db                      Supabase types, migrations, seed data, RLS policies
  /integrations
    /retell                Voice tool definitions, webhook handlers, idempotency
    /google-calendar       SchedulingAdapter implementation
    /twilio                SMS send/receive wrappers
  /trade-modules
    /hvac                  HVAC triage questions, scripts, default services
/supabase
  /migrations              SQL migration files
  /seed                    Seed data for development tenant
/docs
  spec.md                  This file
  /diagrams                Architecture and sequence diagrams
```

### 4.1 API route structure

```
/api/voice/tool/lookup-customer
/api/voice/tool/check-service-area
/api/voice/tool/get-availability
/api/voice/tool/create-or-update-lead
/api/voice/tool/book-appointment
/api/voice/tool/create-call-log
/api/voice/tool/handoff-to-human
/api/voice/tool/send-message
/api/voice/tool/cancel-appointment
/api/webhooks/retell-post-call
/api/webhooks/twilio-inbound-sms
/api/cron/workflow-runner
/api/cron/calendar-sync
/api/internal/leads
/api/internal/appointments
/api/internal/contacts
/api/internal/settings
/api/internal/call-logs
/api/internal/rag-ingest
```

---

## 5. Architecture overview

The system is a layered architecture with strict separation between the voice agent (which is pure I/O) and the backend (which holds all logic).

```
[Caller] → [Retell voice agent] → [Webhook] → [Voice tool API]
                                                    ↓
                                         [Postgres + RLS]
                                                    ↓
                              [Calendar adapter] [Messaging] [RAG]
                                                    ↓
                                          [Background workflows]
```

### 5.1 Core design principles

**Smart Server, Dumb Agent.** The voice AI never makes business decisions. It collects natural language, sends it to the server as structured tool calls, and follows server instructions about what to say next. All policy (hours, service areas, pricing, blocked customers, slot availability) is server-enforced. Every tool response includes `{status, next_action, instructions, data}` and the agent's behavior is driven by `next_action`.

**Database-first booking.** Appointment integrity is guaranteed by a Postgres `EXCLUDE USING gist` constraint on overlapping time ranges per tenant. Race conditions are physically impossible at the DB layer. External calendar sync happens after the DB commit, asynchronously, and never causes a false confirmation to the caller.

**Defense-in-depth multi-tenancy.** Every row carries `tenant_id`. Isolation is enforced at four independent layers:

1. Schema requires `tenant_id NOT NULL` on every business table
2. RLS policies filter by JWT `tenant_id` claim
3. Composite foreign keys `(tenant_id, parent_id)` prevent cross-tenant references at the DB level
4. Application code explicitly scopes every query

Any single layer failing does not compromise isolation.

**Confidence-gated RAG.** The retrieval pipeline requires cosine similarity ≥ 0.8 before the agent can use a retrieved chunk. Below threshold, the agent says "let me have a technician follow up." Chunks have metadata tags controlling what the agent may state (`APPROVED_PRICING`, `DO_NOT_SAY`, `POLICY`, etc.).

---

## 6. Data model

### 6.1 Schema overview

23 tables in 8 logical groups:

| Group          | Tables                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------ |
| Tenancy        | `tenants`, `tenant_users`                                                                        |
| Configuration  | `tenant_settings`, `business_hours`, `holiday_closures`, `service_areas`, `services`             |
| CRM            | `contacts`, `accounts`, `leads`, `jobs`, `appointments`, `notes`, `tags`, `entity_tags`, `tasks` |
| Communications | `calls`, `call_transcripts`, `messages`, `message_templates`                                     |
| Automation     | `workflows`, `workflow_runs`, `scheduled_jobs`                                                   |
| Knowledge base | `kb_documents`, `kb_chunks`                                                                      |
| Audit          | `audit_events`                                                                                   |
| Idempotency    | `idempotency_keys`                                                                               |

### 6.2 Universal rules

- Every business table has `tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE`.
- Every business table has `UNIQUE(tenant_id, id)` so it can be referenced by a composite FK.
- Every cross-table reference uses `FOREIGN KEY (tenant_id, parent_id) REFERENCES parent(tenant_id, id)` — never just `parent_id`.
- Every business table has `created_at TIMESTAMPTZ DEFAULT NOW()`.
- All UUIDs use `gen_random_uuid()` as default.
- All timestamps are `TIMESTAMPTZ`, never `TIMESTAMP`.

### 6.3 Required column definitions

These columns are not obvious from the schema overview and must be explicit to prevent implementation drift.

**`tenants` — minimum required columns:**

```sql
id          UUID PRIMARY KEY DEFAULT gen_random_uuid()
name        TEXT NOT NULL               -- display name, e.g. "Comfort Pro HVAC"
slug        TEXT NOT NULL UNIQUE        -- URL-safe identifier, e.g. "comfort-pro-hvac"
timezone    TEXT NOT NULL DEFAULT 'America/Chicago'
            -- IANA timezone string. Required for business-hours logic — business_hours
            -- stores open_time/close_time as TIME with no tz; the availability engine
            -- must convert UTC call timestamps to this local timezone before comparing.
created_at  TIMESTAMPTZ DEFAULT NOW()
```

**`tenant_settings` — required columns beyond JSONB blobs:**

```sql
id                  UUID PRIMARY KEY DEFAULT gen_random_uuid()
tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE
-- Retell/Twilio integration:
retell_agent_id     TEXT             -- Retell agent ID for this tenant's phone number
twilio_phone_number TEXT             -- The tenant's Twilio number in E.164 format
-- Caller routing:
referral_message    TEXT             -- Optional text for out-of-area callers (spec §16)
-- Policy:
after_hours_policy  TEXT NOT NULL DEFAULT 'capture_callback'
                    -- Allowed values: 'capture_callback' | 'escalate_emergency_only'
                    -- 'capture_callback': capture lead and promise callback
                    -- 'escalate_emergency_only': only escalate if urgency=emergency
recording_enabled   BOOLEAN NOT NULL DEFAULT FALSE
-- Retell call routing note: when Retell starts a call, it injects the tenant_id as a
-- dynamic variable. The server reads this from the webhook payload to scope all queries.
-- The retell_agent_id column is how the platform knows which Retell agent maps to which
-- tenant — needed for agent management and webhook routing validation.
booking_rules       JSONB NOT NULL DEFAULT '{}'
                    -- { emergency_slots: int, buffer_minutes: int }
escalation_rules    JSONB NOT NULL DEFAULT '{}'
                    -- { business_hours_number: text, after_hours_number: text, on_call_name?: text }
calendar_config     JSONB NOT NULL DEFAULT '{}'
                    -- { refresh_token?: string, external_calendar_id?: string }
```

**`services` — inquiry_only flag:**

```sql
is_inquiry_only   BOOLEAN NOT NULL DEFAULT FALSE
-- When true, the agent MUST NOT book an appointment for this service.
-- It gathers contact info and creates a lead for staff callback.
-- This mirrors the INQUIRY_ONLY tag on RAG chunks but operates at the
-- booking layer — the availability tool must skip is_inquiry_only services
-- when generating bookable slots.
```

**`business_hours` — day_of_week encoding:**

```sql
day_of_week   SMALLINT NOT NULL   -- 0=Sunday, 1=Monday, ..., 6=Saturday
              CHECK (day_of_week BETWEEN 0 AND 6)
open_time     TIME NOT NULL       -- local time, interpreted in tenants.timezone
close_time    TIME NOT NULL       -- local time, interpreted in tenants.timezone
is_closed     BOOLEAN NOT NULL DEFAULT FALSE
```

**`holiday_closures` — name is required:**

```sql
name          TEXT NOT NULL   -- e.g. "Christmas", "Custom company day"
date          DATE NOT NULL
is_recurring  BOOLEAN NOT NULL DEFAULT FALSE
              -- If true, recurs annually on the same month/day
```

### 6.4 Critical constraints

**Appointments — overlap prevention:**

```sql
EXCLUDE USING gist (
  tenant_id WITH =,
  tstzrange(start_time, end_time) WITH &&
)
```

Requires `btree_gist` extension. This is the single most important guarantee in the system.

**Contacts — phone uniqueness per tenant:**

```sql
UNIQUE(tenant_id, phone_number)
```

The same phone number can appear under different tenants but never twice within one tenant.

**Idempotency keys:**

```sql
key TEXT PRIMARY KEY
expires_at TIMESTAMPTZ DEFAULT NOW() + INTERVAL '24 hours'
```

A nightly cron drops expired rows.

### 6.5 RLS policy template

Apply to every table:

```sql
ALTER TABLE <table> ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON <table>
  FOR ALL TO authenticated
  USING (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid)
  WITH CHECK (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid);

CREATE POLICY service_role_access ON <table>
  FOR ALL TO service_role
  USING (true);
```

`audit_events` is the exception: no UPDATE or DELETE policies, making it append-only for authenticated users.

### 6.6 Required indexes

| Index                                       | Purpose                   | Where              |
| ------------------------------------------- | ------------------------- | ------------------ |
| `(tenant_id, phone_number)`                 | Voice agent caller lookup | `contacts`         |
| `(tenant_id, start_time, end_time)`         | Availability range scans  | `appointments`     |
| `(status, due_at) WHERE status = 'pending'` | Workflow runner polling   | `scheduled_jobs`   |
| `(tenant_id, status)`                       | Lead pipeline views       | `leads`            |
| `(tenant_id, contact_id)`                   | Call history per contact  | `calls`            |
| `IVFFlat (embedding vector_cosine_ops)`     | RAG similarity search     | `kb_chunks`        |
| `(tenant_id, created_at DESC)`              | Audit timeline            | `audit_events`     |
| `(expires_at)`                              | Idempotency cleanup       | `idempotency_keys` |

### 6.7 Full DDL

The full SQL is maintained in `/supabase/migrations`. Each migration is a single timestamped file. Never edit a migration after it has been applied — write a new one.

---

## 7. The voice tool contract

Nine tools, exactly. The agent has access to nothing else.

| #   | Tool                                              | Purpose                                                               | Idempotent?        |
| --- | ------------------------------------------------- | --------------------------------------------------------------------- | ------------------ |
| 1   | `lookup_customer(phone)`                          | Identify caller, check block status, return service history           | No (read-only)     |
| 2   | `check_service_area(zip, address?)`               | Verify caller is in tenant's service area                             | No (read-only)     |
| 3   | `get_availability(date_range, job_type, urgency)` | Return available slots with buffers and rules applied                 | No (read-only)     |
| 4   | `create_or_update_lead(payload)`                  | Persist structured intake (name, problem, urgency, sentiment, intent) | Yes (key required) |
| 5   | `book_appointment(payload)`                       | Atomic reservation + sync trigger                                     | Yes (key required) |
| 6   | `create_call_log(payload)`                        | Store transcript, summary, sentiment, intent                          | Yes (key required) |
| 7   | `handoff_to_human(reason)`                        | Escalate to human; return routing info                                | No                 |
| 8   | `send_message(template_id, channel, payload)`     | Send template-only SMS or email                                       | Yes (key required) |
| 9   | `cancel_appointment(appointment_id, reason)`      | Cancel an existing appointment, release the slot, stop reminder chain | Yes (key required) |

**Why tool 9 exists:** Without `cancel_appointment`, a caller rescheduling their appointment forces the agent to call `book_appointment` for the new slot while leaving the original appointment active in the database. The `EXCLUDE` constraint only prevents _overlapping_ slots — it does not prevent one contact holding two distinct non-overlapping appointments. Ghost bookings accumulate, availability calculations become wrong, and calendar sync creates phantom events. The cancel tool atomically marks the old slot cancelled and stops its reminder workflow chain before or after booking the new slot.

### 7.1 Standard response schema

Every tool returns:

```json
{
  "status": "success | fail | conflict | not_eligible",
  "next_action": "offer_slots | ask_zip | escalate | confirm | decline_politely | end_call",
  "instructions": "Human-readable instruction the agent reads or paraphrases",
  "data": {
    /* tool-specific */
  }
}
```

The agent's system prompt instructs it to follow `instructions` and let `next_action` drive the conversation flow. It cannot fabricate `data`; it can only relay `instructions` to the caller.

### 7.2 Idempotency

The server — not the AI agent — is responsible for deriving idempotency keys. The agent must never generate or pass its own `idempotency_key` field. Relying on the client (an LLM) to maintain a deterministic `step_index` counter across independent tool calls is brittle and is an anti-pattern; LLMs are not reliable state machines.

Instead, the `withVoiceTool` middleware extracts Retell's guaranteed-unique call identifier from the incoming webhook payload and constructs the key server-side:

```typescript
// Server derives key — agent passes nothing
const retellCallId = body.call?.call_id ?? body.call_id;
const idempotencyKey = `${retellCallId}:${toolName}`;
```

`retellCallId` is the unique call identifier Retell injects into every webhook, including retries of the same call. This value is guaranteed unique per call by Retell. **Verify the exact field name against current Retell docs at integration time** and document what you confirmed in a code comment.

The server then:

1. Looks up the key in `idempotency_keys`.
2. If found and not expired, returns the cached response without re-executing.
3. If not found, executes, stores `(key, response, tenant_id)` with `expires_at = NOW() + 24h`, returns response.

Zod input schemas for all mutating tools do **not** include an `idempotency_key` field — there is nothing for the agent to pass.

### 7.3 Authentication

Every voice tool endpoint requires the `X-Retell-Signature` HMAC header. The server verifies signature against Retell's signing secret (stored in env var `RETELL_WEBHOOK_SECRET`). Failed verifications return 401 and log to `audit_events` with `actor: 'security'`. No exceptions.

---

## 8. Scheduling subsystem

### 8.1 Adapter interface

```typescript
interface SchedulingAdapter {
  getAvailability(tenantId: string, params: AvailabilityParams): Promise<Slot[]>;
  createBooking(tenantId: string, booking: BookingInput): Promise<BookingResult>;
  cancelBooking(tenantId: string, appointmentId: string, reason: string): Promise<void>;
  rescheduleBooking(tenantId: string, appointmentId: string, newSlot: Slot): Promise<BookingResult>;
  syncFromExternal(tenantId: string): Promise<SyncResult>;
}
```

Phase-1 implementation backs this with Google Calendar. Future implementations (in-house calendar, other providers) require zero changes outside the integration package.

### 8.2 Booking flow

1. Validate inputs and idempotency key.
2. Begin Postgres transaction.
3. Insert into `appointments` — the EXCLUDE constraint will throw if the slot overlaps. Catch this and return `{status: "conflict"}` with the next available slot in `data`.
4. On success, commit.
5. After commit, fire async Google Calendar event creation. On failure, set `appointments.sync_status = 'sync_failed'` and create a task for staff review.
6. Trigger confirmation SMS workflow.
7. Return `{status: "success"}` to the agent.

**Critical:** the agent never tells the caller "confirmed" until step 4 succeeds. If sync fails after that, the caller has been told "your appointment is reserved and our team will confirm shortly."

### 8.3 Business-hour and buffer logic

Availability calculation applies, in order:

1. Filter by `business_hours` for the requested day-of-week.
2. Subtract `holiday_closures`.
3. Subtract existing `appointments` plus `services.buffer_minutes` on each side.
4. Apply emergency-slot rules from `tenant_settings.booking_rules` if `urgency = emergency`.
5. Return available slots sized to `services.duration_minutes`.

All rules are server-side. The agent cannot relax them.

---

## 9. Messaging subsystem

### 9.1 Templates

Stored in `message_templates` per tenant, keyed by `(tenant_id, slug, channel)`. Body uses `{{variable}}` syntax. No freeform agent-composed messages — ever.

Required templates for the capstone:

- `confirmation_sms` — sent immediately after booking
- `reminder_24h_sms` — fired by workflow runner
- `reminder_2h_sms` — fired by workflow runner
- `review_request_sms` — fired post-job
- `sms_fallback` — sent when the agent detects bad audio

### 9.2 Send flow

1. Resolve template by `(tenant_id, slug, channel)`.
2. Substitute variables from payload.
3. Insert row into `messages` with `status = 'pending'`.
4. Call provider API.
5. Update `messages.provider_response` and `messages.status` based on result.
6. Log to `audit_events`.

Failed sends are retried by the workflow runner with exponential backoff (10min, 1hr, 4hr). After 3 attempts, the row is marked `failed` and a task is created for admin review.

---

## 10. Workflow runner

### 10.1 Architecture

A Vercel cron hits `/api/cron/workflow-runner` every 5 minutes. The handler:

1. Selects up to 50 rows from `scheduled_jobs` where `status = 'pending' AND due_at <= NOW()`.
2. For each, marks `status = 'processing'`, calls the appropriate handler, marks `status = 'completed'` or `'failed'` based on result.
3. On failure, increments `attempts` and pushes `due_at` forward by the backoff schedule. After `max_attempts` (default 3), marks `failed` and creates a task.

### 10.2 Workflow definitions

Stored in `workflows.steps` as JSON:

```json
{
  "trigger": "appointment_booked",
  "steps": [
    { "delay": "T-24h", "channel": "sms", "template_id": "reminder_24h_sms" },
    { "delay": "T-2h", "channel": "sms", "template_id": "reminder_2h_sms" },
    { "delay": "T+2h", "channel": "sms", "template_id": "review_request_sms" }
  ],
  "stop_conditions": ["appointment_canceled", "appointment_no_show"]
}
```

When a stop condition fires, the runner deletes all pending `scheduled_jobs` for that workflow run.

### 10.3 Required workflows for the capstone

1. Appointment reminder sequence (T-24h, T-2h)
2. Post-job review request (T+2h)

The full library (no-show handling, seasonal re-engagement, lead nurture) is future work.

---

## 11. RAG subsystem

### 11.1 Ingestion pipeline

1. Admin uploads document via dashboard.
2. Server stores raw file in Supabase Storage and creates `kb_documents` row.
3. Server runs recursive character splitter: 500-char chunks, 50-char overlap.
4. For each chunk, call Gemini embeddings (`text-embedding-004`, 768-dim).
5. Insert into `kb_chunks` with `embedding`, `chunk_text`, and metadata tags assigned at upload time.

### 11.2 Retrieval

Tool: `rag_query(tenant_id, query, context)` — internal, called by the voice agent's intake or question-answering steps.

1. Embed query with same model.
2. Run `SELECT chunk_text, metadata, 1 - (embedding <=> $1) AS similarity FROM kb_chunks WHERE tenant_id = $2 ORDER BY embedding <=> $1 LIMIT 5`.
3. Filter results by `similarity >= 0.8`.
4. Return top results with metadata. If empty, return `{confidence: "low"}`.

### 11.3 Confidence gating

| Result                                        | Agent behavior                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| ≥1 chunk above threshold                      | Use chunk content, respect metadata constraints                          |
| All below threshold                           | "Let me have a technician confirm that for you." Create a callback task. |
| Pricing question, no `APPROVED_PRICING` chunk | "I'd need to have our team provide a specific quote."                    |
| Out-of-scope service                          | Treat as inquiry only — gather contact info, do not book                 |

Metadata tags supported in v1:

- `APPROVED_PRICING` — agent may quote price ranges
- `POLICY` — agent may state policy verbatim (paraphrased)
- `DO_NOT_SAY` — explicit content the agent must never claim
- `INQUIRY_ONLY` — service is supported only as a callback, no booking

---

## 12. Authentication and authorization

### 12.1 Dashboard users

Supabase Auth via email/password or magic link. On login, server-side middleware:

1. Verifies JWT.
2. Looks up `tenant_users` row by `auth.uid()`.
3. Injects `tenant_id` and `role` into the JWT custom claim.
4. All subsequent queries inherit the claim via RLS.

### 12.2 Roles

- `admin` — full access to all tenant data and settings
- `staff` — read/write on leads, appointments, contacts; read-only on settings
- `tech` — read-only on today's appointments and assigned jobs

Enforced via dashboard middleware on `/admin/*` routes. RLS policies do not currently differentiate by role (they only differentiate tenant); role-based row filtering is application-layer.

### 12.3 Voice tool endpoints

Not user-authenticated. HMAC signature verification only (see §7.3). The endpoints use Supabase service role (bypasses RLS) but every query explicitly filters by `tenant_id` extracted from the Retell payload's tenant identifier.

---

## 13. Error handling

### 13.1 Voice tool endpoints

| Error class                            | HTTP | Response shape                                                  | Logged?               |
| -------------------------------------- | ---- | --------------------------------------------------------------- | --------------------- |
| Invalid signature                      | 401  | `{error: "unauthorized"}`                                       | Yes, `audit_events`   |
| Validation error (Zod)                 | 400  | `{status: "fail", instructions: "..."}`                         | Yes                   |
| DB constraint violation (overlap)      | 200  | `{status: "conflict", next_action: "offer_slots", data: [...]}` | Yes                   |
| External API failure (Calendar/Twilio) | 200  | `{status: "success", data: {sync_status: "pending"}}`           | Yes                   |
| Unknown error                          | 200  | `{status: "fail", next_action: "escalate"}`                     | Yes, full stack trace |

Voice endpoints return 200 with a `status` field for almost everything because Retell treats non-200 as a tool error and may retry aggressively. The agent reads `status` to decide what to say.

### 13.2 Dashboard endpoints

Standard REST: 200/201 success, 400 validation, 401 auth, 403 permission, 404 not found, 500 server error. JSON error bodies with a `message` field.

### 13.3 Background jobs

All errors caught and stored in `scheduled_jobs.last_error`. After max retries, status flips to `failed` and a task is created for admin attention. No silent failures.

### 13.4 External API failures

| External system        | Failure handling                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Google Calendar        | Mark appointment `sync_status = 'sync_failed'`, never tell the caller it's confirmed externally, retry via `/api/cron/calendar-sync` |
| Twilio                 | Retry with backoff via workflow runner; after 3 attempts, mark message failed, create admin task                                     |
| Gemini embeddings      | RAG ingest fails on chunk; entire upload retries; partial success allowed                                                            |
| Retell webhook to us   | Retell retries; idempotency key prevents duplicates                                                                                  |
| Our outbound to Retell | Not applicable — Retell calls us, not the other way                                                                                  |

---

## 14. Audit and observability

### 14.1 Audit log

Every state-changing operation writes to `audit_events`:

- `actor` — `'ai_agent'`, `'system'`, `'user:<uuid>'`, or `'security'`
- `action` — verb-style (`booking.created`, `lead.updated`, `webhook.signature_failed`)
- `entity_type`, `entity_id`
- `metadata` — full request/response JSON
- `trace_id`, `call_id`

The table is append-only via RLS — no UPDATE or DELETE policy for `authenticated`. This enables full replay of any booking decision.

### 14.2 Structured logging

Every server-side log line includes `tenant_id`, `call_id` (when available), `trace_id`. Use `console.log(JSON.stringify({...}))` — Vercel ingests JSON logs natively.

### 14.3 Metrics for the dashboard

These ship in the admin dashboard's "System health" view:

- Calls answered today
- Booking success rate (booked / total calls)
- Tool error rate per endpoint (last 24h)
- Webhook latency p50/p95
- Workflow runner queue depth

Sentry integration is nice-to-have but not required for the capstone.

---

## 15. Security

### 15.1 Baseline

- HTTPS everywhere (Vercel default)
- Secrets only in environment variables
- API keys rotated quarterly minimum
- RLS on every table, default deny
- HMAC verification on every webhook
- Service role used only in server contexts, never exposed to client
- All client-side queries go through the authenticated Supabase client (RLS-enforced)
- Field-level encryption is future work, not v1

### 15.2 CI/CD security checks

Before deployment, CI runs a script that programmatically verifies every table in the schema has RLS enabled. Pseudo:

```sql
SELECT tablename FROM pg_tables
  WHERE schemaname = 'public' AND tablename NOT IN (
    SELECT tablename FROM pg_tables t
    JOIN pg_class c ON c.relname = t.tablename
    WHERE c.relrowsecurity = true
  );
```

If the result is non-empty, deployment fails.

### 15.3 PII handling

- Phone numbers, addresses, transcripts are PII.
- Stored only in our database, not in third-party logs.
- Twilio receives only the destination phone number and the rendered message body.
- Retell stores call recordings only if `tenant_settings.recording_enabled = true`.
- Deletion: when a tenant is deleted, `ON DELETE CASCADE` removes everything. No soft-delete in v1.

---

## 16. Edge cases that must be handled

| Edge case                                            | Required handling                                                                                                                                                                             |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Caller asks for a human                              | `handoff_to_human('caller_requested')` immediately, no friction                                                                                                                               |
| Bad audio / repeated misunderstandings               | `send_message('sms_fallback', ...)`, then end call gracefully                                                                                                                                 |
| Out-of-service-area caller                           | Polite decline; if `tenant_settings.referral_message` is set, offer it                                                                                                                        |
| After-hours call                                     | Apply `tenant_settings.after_hours_policy` — `'capture_callback'` captures lead and promises callback; `'escalate_emergency_only'` only escalates if urgency=emergency                        |
| Caller wants to reschedule                           | Agent calls `cancel_appointment` on the existing appointment, then calls `get_availability` and `book_appointment` for the new slot. Never leave two active appointments for the same caller. |
| Caller wants to cancel                               | `cancel_appointment(appointment_id, reason)` marks status='cancelled', enqueues a calendar DELETE job, and stops all pending reminder jobs for that workflow chain.                           |
| Two callers booking the same slot simultaneously     | One succeeds, the other gets `{status: "conflict"}` and is offered the next slot                                                                                                              |
| Caller books a service with `is_inquiry_only = true` | `get_availability` must not return slots for this service. Agent gathers contact info and creates a lead for staff callback.                                                                  |
| Retell sends the same webhook twice                  | Idempotency key (server-derived from call_id + tool_name) returns cached response; no duplicate state                                                                                         |
| Google Calendar API returns 500                      | Appointment exists in DB with `sync_status = 'sync_failed'`, caller hears "reserved, team will confirm"                                                                                       |
| RAG retrieval below threshold                        | Agent says "let me have a technician confirm," creates a callback task                                                                                                                        |
| Blocked customer calls                               | `lookup_customer` returns `do_not_book = true`; agent ends call politely                                                                                                                      |
| Call-recording consent (state-dependent)             | Disabled by default (`recording_enabled = false`), configurable per tenant; tenant takes legal responsibility                                                                                 |

---

## 17. Testing plan

### 17.1 Test categories and required coverage

| Category          | What                                                                       | Required for capstone?                     |
| ----------------- | -------------------------------------------------------------------------- | ------------------------------------------ |
| Unit tests        | Pure functions (validation, template rendering, time math)                 | Yes — at least the time/availability logic |
| Integration tests | API endpoints against a real test database                                 | Yes — every voice tool endpoint            |
| RLS tests         | Cross-tenant access attempts using JWTs from tenant A reading tenant B     | Yes — non-negotiable                       |
| Concurrency tests | Parallel `book_appointment` calls for same slot                            | Yes — proves EXCLUDE works                 |
| RAG eval          | 20+ in-domain questions + 10+ out-of-scope, measure correct/wrong/deferred | Yes                                        |
| End-to-end        | One scripted simulated call, full flow                                     | Yes — this is the demo                     |
| Load tests        | Sustained traffic                                                          | Nice-to-have, not required                 |

### 17.2 Specific test cases (bare minimum)

**RLS:**

- Tenant A user cannot SELECT, INSERT, UPDATE, or DELETE on tenant B's `leads`, `appointments`, `contacts`, `messages`, `kb_chunks`. One test per table per operation.
- Service role can access both. Verifies the policy structure works.

**Concurrency:**

- 50 parallel `book_appointment` calls for the same slot. Exactly one succeeds. The other 49 receive `{status: "conflict"}`. No duplicate rows in `appointments`.

**Idempotency:**

- Send the same `book_appointment` webhook twice with the same Retell `call_id` (simulating a Retell retry). Server derives the same idempotency key both times. Second call returns the cached response. `appointments` has one row.

**RAG:**

- Question set of 30: 20 answerable from uploaded docs (hours, services offered, basic pricing), 10 out-of-scope (random factual, off-topic, hostile). Measure: % answered correctly, % correctly deferred, % wrongly answered, % wrongly deferred. Target: <5% wrongly answered.

**Voice tool latency:**

- Each tool endpoint p95 < 200ms under solo load. Measured with a simple benchmark script hitting endpoints with realistic payloads.

**End-to-end demo script:**

- Caller: "My AC is broken." → intake → service area check → availability → slot selection → booking → confirmation SMS arrives. Verify all rows exist: `contacts`, `leads`, `appointments`, `calls`, `call_transcripts`, `messages`, `audit_events`.

### 17.3 Test infrastructure

- Test DB: a separate Supabase project used only for integration tests.
- Tests run against a fresh seeded state per test file (truncate + reseed in `beforeAll`).
- `vitest` or `jest` for the test runner.
- A `scripts/concurrency-test.ts` that fires the parallel booking script.
- A `scripts/rag-eval.ts` that runs the question set and outputs a CSV.

---

## 18. Deployment

### 18.1 Environments

| Env         | Purpose                               | Tenant data                          |
| ----------- | ------------------------------------- | ------------------------------------ |
| Development | Each developer's machine              | Personal seeded test tenant          |
| Staging     | Vercel preview deployments per branch | Shared test tenant                   |
| Production  | Vercel main branch                    | Real tenant (the demo HVAC business) |

### 18.2 Required environment variables

```
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
RETELL_API_KEY
RETELL_WEBHOOK_SECRET
TWILIO_ACCOUNT_SID
TWILIO_AUTH_TOKEN
TWILIO_FROM_NUMBER
GOOGLE_CALENDAR_CLIENT_ID
GOOGLE_CALENDAR_CLIENT_SECRET
GOOGLE_CALENDAR_REDIRECT_URI
GEMINI_API_KEY
CRON_SECRET                 (Vercel Cron auth — Authorization: Bearer header)
SENDGRID_API_KEY            (optional)
SENTRY_DSN                  (optional)
```

### 18.3 Migration strategy

- Migrations run automatically via Supabase CLI in CI on merge to main.
- Never edit a committed migration; always write a new one.
- Schema changes that are not backward-compatible require coordinated deployment (rare for our scope).

---

## 19. Performance targets

| Metric                          | Target      | Rationale                             |
| ------------------------------- | ----------- | ------------------------------------- |
| Voice tool endpoint latency p95 | < 200ms     | Conversational flow breaks above this |
| Booking endpoint p99            | < 500ms     | Tolerable; rare contention            |
| Dashboard initial load          | < 2s        | Standard web app expectation          |
| RAG retrieval                   | < 300ms p95 | Includes embedding the query          |
| Workflow runner per-batch       | < 30s       | Vercel serverless timeout limit       |

These are demo-day targets. Production tuning is out of scope.

---

## 20. Out of scope and future work

Everything not explicitly listed in §1.1 or as a "required" item elsewhere in this doc is out of scope. The following are tracked here so the capstone report can reference them as future work:

- Reschedule UI flows in the dashboard (cancel + rebook is supported by voice; the dashboard has no UI for it yet)
- Full workflow library (no-show handling, seasonal re-engagement)
- Plumbing and electrical trade modules
- Reconciliation cron for calendar drift
- Multi-language voice
- Field-level encryption for sensitive notes
- Real-time websocket updates in dashboard
- Tenant self-service signup
- Advanced RBAC beyond admin/staff/tech

---

## 21. Decision log

Append-only. Each entry: date, decision, alternatives considered, rationale.

| Date       | Decision                                                   | Alternatives                          | Rationale                                                                                                                                                                                         |
| ---------- | ---------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-03-12 | Retell over Vapi for voice                                 | Vapi, Bland.ai                        | Better webhook ergonomics, sub-200ms tool latency, mature transcripts API                                                                                                                         |
| 2026-03-12 | Postgres EXCLUDE for booking integrity                     | App-level locks, distributed locks    | DB-level guarantee independent of app bugs                                                                                                                                                        |
| 2026-03-12 | Google Calendar as Phase 1 source of truth                 | In-house calendar                     | Real HVAC businesses already use Google; less to build                                                                                                                                            |
| 2026-03-12 | Cron-based workflow runner                                 | Message queue (QStash, SQS)           | Simpler, sufficient for our volume, native to Vercel                                                                                                                                              |
| 2026-03-12 | OpenAI text-embedding-3-small                              | Cohere, sentence-transformers         | Cost/latency/quality balance; good ecosystem support                                                                                                                                              |
| 2026-05-08 | Switched to Gemini text-embedding-004                      | OpenAI                                | Team already has Gemini Pro access, saving money and setup time                                                                                                                                   |
| 2026-05-08 | Server-derived idempotency keys from Retell call_id        | Agent-passed step_index               | LLMs are not reliable state machines; client-generated idempotency keys are an anti-pattern. Provider-injected ID is guaranteed unique per request and retry.                                     |
| 2026-05-08 | Added cancel_appointment as tool 9                         | No cancel tool; rely on EXCLUDE       | EXCLUDE prevents overlapping slots but not a contact holding two distinct non-overlapping appointments. Ghost bookings accumulate on reschedule without an explicit cancel.                       |
| 2026-05-08 | Supabase Admin API for RLS test user seeding               | Raw SQL UUID inserts                  | auth.users is managed by Supabase Auth in a private schema. Raw SQL UUIDs create dangling FKs; users cannot sign in. supabase.auth.admin.createUser() mints real authenticatable users.           |
| 2026-05-08 | after_hours_policy as enumerated string on tenant_settings | Free-form text                        | Availability engine and handoff logic must branch on this value. Undocumented strings cause silent failures. Allowed: 'capture_callback', 'escalate_emergency_only'.                              |
| 2026-05-08 | timezone on tenants table                                  | timezone on tenant_settings or absent | business_hours stores TIME with no tz. Without a tenant timezone, UTC call timestamps cannot be correctly compared to local business hours.                                                       |
| 2026-05-08 | retell_agent_id and twilio_phone_number on tenant_settings | Not documented                        | Retell needs an agent ID to route calls; Twilio needs a from-number per tenant. Both are operationally required but were missing from the schema.                                                 |
| 2026-05-08 | is_inquiry_only on services table                          | RAG chunk tag only                    | INQUIRY_ONLY RAG tag controls what the agent says, but the booking system also needs to know not to offer slots. Without this flag the availability tool returns slots for inquiry-only services. |
| 2026-05-08 | Vercel Cron auth via Authorization: Bearer header          | Custom x-cron-secret header           | Vercel injects the secret as a standard Authorization Bearer header. Using a custom header causes silent 401s in production.                                                                      |

Add new rows as decisions evolve. Never delete a row — strikethrough and add a replacement.

---

## 22. Glossary

| Term            | Meaning                                                                             |
| --------------- | ----------------------------------------------------------------------------------- |
| Tenant          | An independent business using the platform (e.g., one HVAC company)                 |
| Lead            | A pre-customer opportunity captured during intake                                   |
| Job             | A work order tied to a lead                                                         |
| Appointment     | A scheduled time slot for a job                                                     |
| Tool            | A server endpoint the voice agent can invoke                                        |
| Workflow run    | An instance of a workflow attached to a specific entity                             |
| Scheduled job   | A pending background task (reminder, message send)                                  |
| Idempotency key | A unique identifier preventing duplicate execution of mutating operations           |
| RLS             | Row-Level Security — Postgres feature for per-row access control                    |
| RAG             | Retrieval-Augmented Generation — retrieving content to ground the agent's responses |

---

_End of spec._
