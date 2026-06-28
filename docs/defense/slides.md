---
marp: true
theme: default
paginate: true
title: AI-Powered Multi-Tenant Voice Reception Platform
description: KIU Bachelor's Thesis Defense — Aleksandre Pluzhnikovi & Luka Dumbadze
---

# AI-Powered Multi-Tenant Voice Reception and Business Automation Platform

**Authors:** Aleksandre Pluzhnikovi & Luka Dumbadze  
**Supervisors:** Zeshan Ahmad & Salome Pirosmanishvili  
**Kutaisi International University** — School of Computer Science

<!-- Speaker Notes: Welcome the committee and introduce yourselves and the project title. State that you built a single deployment that answers real phone calls for local HVAC-style businesses, books appointments safely, and keeps each tenant's data isolated. Mention the defense runs about twelve minutes of content plus a three-minute live demo slot. -->

---

## The Problem

- Local service businesses (HVAC, plumbing, electrical) **lose revenue** when calls go unanswered
- After-hours and peak-season overflow → voicemail, callbacks, and **lost leads**
- Human reception is costly; generic IVR cannot **book**, **verify service area**, or **answer policy questions**
- Owners need one system: answer → qualify → schedule → confirm — **without manual double-entry**

<!-- Speaker Notes: Frame the pain in business terms: a missed call is often a lost job worth hundreds of dollars. Explain that your target users are small trade businesses that cannot staff a 24/7 desk but still compete on responsiveness. This slide sets up why an AI receptionist must be reliable, not just conversational. -->

---

## What We Built

**AI-Powered Multi-Tenant Voice Reception**

- Inbound **voice agent** (Retell) with nine server-controlled tools
- **Concurrency-safe** appointment booking in PostgreSQL
- **Google Calendar** sync + **Twilio SMS** confirmations and reminders
- **Confidence-gated RAG** knowledge base with a caller **satisfaction gate**
- **Admin dashboard** — leads, appointments, calls, transcripts, KB uploads
- **Multi-tenant** — one platform, many businesses, defense-in-depth isolation

<!-- Speaker Notes: Give a thirty-second tour of capabilities, not implementation yet. Emphasize "multi-tenant" early so the committee knows one deployment serves many businesses. Point out the full loop: call in, book, SMS out, staff see everything in the dashboard. -->

---

## Live Demo

### Pause here (~3 minutes)

Choose one:

1. **`npm run demo:e2e`** — scripted voice-tool chain (lookup → service area → lead → availability → book → call log)
2. **Live phone call** — dial the tenant Twilio number and complete intake + booking
3. **Dashboard walkthrough** — show the lead, appointment, and call record created by the demo

*Have dev server + Supabase running before the defense.*

<!-- Speaker Notes: Tell the committee you will now show the system working end-to-end rather than only describing it. If the phone line is risky, fall back to the E2E script and then open the admin UI. Keep this segment under three minutes and narrate what the server is deciding at each step. -->

---

## Architecture Overview

| Layer | Technology |
|-------|------------|
| Voice | **Retell AI** (webhooks + HMAC-signed tools) |
| API & UI | **Next.js 14** on Vercel |
| Data | **Supabase** — PostgreSQL, Auth, Storage, **pgvector** |
| Messaging | **Twilio** SMS |
| Calendar | **Google Calendar** OAuth |
| Embeddings | **Gemini** (`gemini-embedding-001`, 3072-dim, pgvector) |
| Jobs | Vercel **Cron** → workflow runner |

![w:900](../diagrams/system-overview.png)

<!-- Speaker Notes: Walk left-to-right on the diagram if displayed: caller hits Retell, Retell calls your Next.js API, Postgres is the source of truth, integrations run after commit. Stress that the database sits in the center so policy and booking integrity are never delegated to the LLM. -->

---

## Smart Server, Dumb Agent

- The **LLM collects language**; the **server makes decisions**
- Each tool returns `{ status, next_action, instructions, data }`
- Policy enforced server-side: hours, ZIP/service area, slots, blocked customers, pricing tags
- **HMAC webhook verification** on every Retell request
- **Idempotency** keyed on provider `call_id` — safe retries, no duplicate bookings

> *The agent cannot invent availability or confirm a slot the database rejected.*

<!-- Speaker Notes: This is your core design thesis: treat the voice model as a UI, not a business rules engine. Give one example—e.g., get-availability only returns slots the server computed from business hours and existing appointments. Mention that hallucinated confirmations are prevented because the agent only speaks what the server authorizes via next_action. -->

---

## Concurrency & Integrity

**Database-first booking**

```sql
EXCLUDE USING gist (
  tenant_id WITH =,
  tstzrange(start_time, end_time) WITH &&
)
```

- **50 parallel** `book-appointment` requests for the **same slot** → **1 success**, **49 conflict**
- Race safety at the **DB layer** — not app locks or agent discipline
- Google Calendar sync runs **after** commit (async job) — never blocks a false "yes" to the caller

<!-- Speaker Notes: Explain why this matters for voice: two callers or a retry storm cannot double-book. Describe the concurrency test script result: exactly one row wins, others get a structured conflict response with the next slot. Contrast with SaaS that only checks availability in application memory. -->

---

## Multi-Tenant Defense in Depth

Four **independent** layers — one failure does not leak data:

1. **Schema** — `tenant_id NOT NULL` on every business table  
2. **RLS** — JWT `tenant_id` claim gates authenticated access  
3. **Composite FKs** — `(tenant_id, id)` prevents cross-tenant parent references  
4. **Application scoping** — every service-role query uses `.eq('tenant_id', …)`

**Verified:** 8 / 8 cross-tenant tests pass · all **27** public tables RLS-covered

![w:850](../diagrams/tenant-isolation.png)

<!-- Speaker Notes: Say explicitly that capstone threat model includes buggy application code, not only external hackers. RLS protects dashboard users; composite keys stop a developer from attaching a lead to another tenant's contact by mistake. Cite the automated evidence: npm run test:rls (8 cross-tenant tests — reads scoped, cross-tenant SELECT returns 0, cross-tenant INSERT/UPDATE rejected, composite-FK cross-tenant insert rejected, audit_events append-only) and npm run check:rls-coverage (27 of 27 public tables). -->

---

## Confidence-Gated RAG + Satisfaction Gate

1. Tenant uploads KB → **chunked** (500 chars, 50 overlap) **& embedded** (`gemini-embedding-001`, 3072-dim, pgvector)
2. Caller question → query embedding → **`match_kb_chunks`** RPC (cosine ANN)
3. Top hits must pass **similarity ≥ 0.7** and must not carry **`DO_NOT_SAY`** tag
4. **High confidence** → `answer_question` with cited chunk text
5. **Low confidence / out-of-scope** → `human_followup` + **SMS fallback** (no fabricated answer)
6. After answering, the agent **asks if the caller is satisfied** — "not satisfied" → immediate human handoff; both outcomes recorded in `audit_events`

> *Below threshold, the agent escalates: "Let me have a technician follow up."*

<!-- Speaker Notes: Tie RAG to trust: HVAC businesses cannot afford wrong pricing or guarantees. Explain the 0.7 gate as a product decision to prefer escalation over hallucination — precision over recall. Cite the live test: "do you install heat pumps?" answered at similarity 0.84 and the caller confirmed satisfaction; "business hours" and "payment methods" scored 0.63 and 0.66, fell under the gate, and were deferred to a human; a second question where the caller said they were NOT satisfied triggered an immediate handoff — all captured in audit_events. Briefly note ingestion runs as a background job so uploads do not block calls. -->

---

## Evaluation Results

| Area | Result | Target |
|------|--------|--------|
| Latency (10 endpoints) | **9 / 10 pass** — voice tools p95 **22–46 ms** | p95 &lt; 200 ms |
| `send_message` | p95 696 ms — **external Twilio round-trip** | expected exception |
| `book_appointment` | **p99: 52 ms** — pass | p99 &lt; 500 ms |
| `rag_query` retrieval | **p95: 13 ms** — pass | p95 &lt; 200 ms |
| RAG golden set (30 questions) | **27 / 30 correct (90%)** | ≥ 90% pass |
| Concurrency (same slot) | 50 parallel → **1 success, 49 conflicts, 1 row, 0 duplicates** | EXCLUDE integrity |
| Tenant isolation | **8 / 8** RLS tests pass · **27 / 27** tables covered | RLS everywhere |

*Benchmarks: `scripts/benchmark-results.json` · Eval: `npm run eval:rag` · RLS: `npm run test:rls`*

<!-- Speaker Notes: Lead with what passed: voice latency is well under Retell's conversational budget. Be transparent about the two imperfect numbers. send_message p95 is dominated by the synchronous Twilio API call, not our processing — and actual SMS delivery is asynchronous anyway. The three RAG misses: two in-domain questions ("business hours" at 0.63, "payment methods" at 0.66) fell just below the 0.7 gate and were safely deferred — the conservative failure mode; one restricted question ("will it last forever with no repairs") was answered when it should have deferred — the one true false positive. Highlight the concurrency test as the strongest integrity proof: forty-nine structured conflicts, one success, one row, zero duplicates. -->

---

## Known Limitations

- Reminders run on a **daily cron** (Vercel Hobby tier) — finer schedules need a paid tier or queue
- Human handoff **decides and logs correctly**, but the demo transfer number is a dummy — real dial-out is a production config step
- Concurrency validated at the **extreme case only** (50 parallel, one slot); smaller loads not separately profiled
- No **MFA** on dashboard accounts yet; old personal data is deleted manually
- Latency figures exclude Retell **speech processing** and serverless **cold starts**

<!-- Speaker Notes: Present limitations before the committee asks — it signals engineering honesty. Each item has a clear, known remediation path and none undermines the core claims: booking integrity, tenant isolation, and gated RAG are all verified. -->

---

## What We Would Do Differently

- Align **`scheduled_jobs`** schema and TypeScript handlers **earlier** (fewer `@ts-expect-error` bridges)
- Run **RAG eval in CI** on every PR with a warm API — catch regressions before defense
- Consider a **message queue** if cron polling becomes insufficient at higher volume
- Standardize **one embedding model name** across ingest, query, and docs from day one
- Invest in **observability** (structured traces per `call_id`) sooner for demo debugging

<!-- Speaker Notes: Show maturity: you would not rewrite the architecture, but you would tighten the contract between migrations and app code. Mention that cron was the right capstone trade-off, yet you now see where queues and better typing would save time. Keep this slide under one minute. -->

---

## Future Work

- **Payments** — phone deposits via Stripe to cut last-minute cancellations
- **Multi-language voice** — Spanish and **Georgian** for the local market
- **WebSockets** — live AI transcripts in the dashboard while the caller is still on the phone
- **RAG hardening** — automated chunk-quality review so large PDF uploads are safe
- Productize: from capstone to a publicly marketed SaaS

<!-- Speaker Notes: These mirror thesis §8.2 so the deck and document agree. Pick one item you are most excited about — Georgian-language voice is the natural choice for KIU's regional impact. End with a single sentence on SaaS potential if the platform were productized. -->

---

## Thank You — Q&A

**Aleksandre Pluzhnikovi & Luka Dumbadze**

Kutaisi International University · School of Computer Science

Questions?

<!-- Speaker Notes: Thank the supervisors by name and the committee for their time. Offer to dive deeper into EXCLUDE, RLS, or the demo trace. If silence, suggest a prompt: "We can walk through the inbound call sequence diagram or re-run the fifty-request concurrency test." -->
