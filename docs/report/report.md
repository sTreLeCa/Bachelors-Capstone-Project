<!--
Format check: 30–50 pages, Sylfaen or Times New Roman 12pt, 1.5 line spacing.
Margins: left – 3 cm; right – 1.5 cm; top and bottom – 2.5 cm.
Citation format: IEEE or APA.
-->

# Bachelor's Thesis Report — Writing Skeleton

**Project:** AI-Powered Multi-Tenant Voice Reception and Business Automation Platform  
**Authors:** Aleksandre Pluzhnikovi, Luka Dumbadze  
**Supervisors:** Zeshan Ahmad (main), Salome Pirosmanishvili (co)  
**Institution:** Kutaisi International University (KIU), School of Computer Science  

> This file is a **structure and guidance skeleton**, not final thesis prose. Replace placeholders, expand bullets into paragraphs, and run `docs/report/build.sh` only after filling content. Target total length: **30–50 pages** (roughly 9,000–17,500 words at ~350 words/page).

---

## 1. Title Page

**Estimated pages:** 1 (not counted in main body page limit; preface)

**What to write:**

- Follow **KIU Annex N4** layout exactly (official template from the registrar / thesis handbook).
- Header block: **LEPL — Kutaisi International University**.
- School: **School of Computer Science**.
- Degree: **Bachelor of Computer Science**.
- Thesis title (English; Georgian title if required by Annex N4).
- Author name(s), student ID(s), academic year, submission date.
- Supervisor line(s): Zeshan Ahmad (main), Salome Pirosmanishvili (co).
- City and year (Kutaisi).

**Source files to reference:**

- `docs/spec.md` (project title, authors, supervisors, institution)
- KIU Annex N4 official PDF (not in repo — obtain from KIU thesis regulations)

---

## 2. Declaration Page

**Estimated pages:** 1 (preface; Roman numerals)

**What to write:**

- Reproduce **KIU Article 4** signed originality statement **verbatim** (no paraphrasing).
- Include full legal name, signature line, and date.
- If two authors: clarify whether one joint declaration or two separate statements per KIU guidance.

**Required statement (KIU Article 4 — verify against current handbook before submission):**

> I, the author of this bachelor's thesis, declare that the thesis is my own original work. I have not used any sources or materials other than those indicated and referenced in the thesis. All ideas, data, and results taken from other sources are properly cited. I understand that plagiarism and academic dishonesty are subject to disciplinary action under the university regulations.

*(Adjust wording only if the 2025/2026 KIU handbook text differs — Prompt 9.2 `check:report` will flag mismatches.)*

**Source files to reference:**

- KIU Rules for Preparing and Defending a Bachelor's Thesis (Article 4)
- `docs/spec.md` (author names)

---

## 3. Abstract

**Estimated pages:** 0.5 (preface)

**What to write:**

- **150–200 words** in English (count before submission).
- **No citations** and no reference numbers (KIU rule).
- One paragraph: problem (missed calls / manual reception), solution (multi-tenant voice + server-enforced booking + RAG), methods (Retell, Supabase, Next.js), key results (latency targets, EXCLUDE concurrency, RAG gating), conclusion (practical significance for local service businesses).
- Optional: 3–5 keywords line if Annex N4 requires it.

**Source files to reference:**

- `docs/spec.md` (§1 Goals, §1.3 Definition of done)
- `scripts/benchmark-results.json` (headline latency pass/fail)
- `scripts/rag-eval-results.csv` (accuracy summary after `npm run eval:rag` with server running)
- `docs/retell-agent-config.md` (high-level capability list)

---

## 4. Table of Contents

**Estimated pages:** 1–2 (preface)

**What to write:**

- List all preface sections (Title, Declaration, Abstract, TOC, List of Figures/Tables if used) with **Roman numerals** (i, ii, iii, …).
- List main chapters (Introduction through Appendices) with **Arabic numerals** starting at **1** for Introduction.
- Auto-generate via Pandoc `--toc` in `build.sh`; verify page numbers match final PDF.
- Add List of Figures if appendices include architecture PNGs from Phase 8.3.

**Source files to reference:**

- This `docs/report/report.md` outline (final headings)
- `docs/report/build.sh` (TOC generation flags)

---

## 5. Introduction

**Estimated pages:** 3–4

**What to write:**

- **Relevance:** Revenue loss from missed calls; limitations of human reception and generic IVR for trade businesses (HVAC focus).
- **Objectives:** Multi-tenant voice intake, concurrency-safe booking, calendar/SMS automation, tenant-isolated admin dashboard, RAG for business FAQs.
- **Practical significance:** Deployable capstone for real SMBs; extensibility toward SaaS operations.
- Scope and **non-goals** (no payments, no mobile app, English-only) to bound the thesis.
- Thesis structure: brief roadmap of Chapters 6–12.

**Source files to reference:**

- `docs/spec.md` (§1 Goals and non-goals, §2 Stakeholders)
- `docs/diagrams/system-overview.mmd` → `system-overview.png` (high-level figure in intro)
- Industry / competitor mentions: prepare References (§13) — e.g. Smith.ai, Ruby Receptionists, generic SaaS schedulers

---

## 6. Literature Review / System Overview

**Estimated pages:** 4–6

**What to write:**

- **Traditional reception:** human dispatch, after-hours gaps, CRM double-entry.
- **Existing SaaS / AI reception:** compare feature sets (multi-tenant, voice latency, policy enforcement, calendar sync, RAG) — table recommended.
- **System overview** of *this* platform: actors (caller, tenant admin, platform operator), major subsystems (Retell voice, Next.js API, Supabase, Twilio, Google Calendar, Gemini embeddings).
- Architectural principles preview: Smart Server Dumb Agent, database-first booking (detail in §7–9).
- Technology stack justification at survey level (not implementation depth).

**Source files to reference:**

- `docs/spec.md` (§2–§5, stack table)
- `docs/diagrams/system-overview.mmd`, `inbound-call-sequence.mmd`
- `docs/retell-agent-config.md`
- `docs/diagrams/erd.mmd` (data model overview figure)

---

## 7. Implementation: Backend and AI [Aleksandre's Section]

**Estimated pages:** 8–12

**What to write:**

- **Database-first booking:** `appointments` EXCLUDE constraint, conflict handling in `book-appointment`, async calendar sync after commit.
- **Smart Server, Dumb Agent:** `withVoiceTool` wrapper, HMAC `X-Retell-Signature`, uniform `{status, next_action, instructions, data}` responses; list all nine voice tools and responsibilities.
- **Multi-tenant data layer:** schema overview, `tenant_id` scoping, service role vs authenticated paths.
- **RAG pipeline:** document upload API, `ingest_document` job (chunking, `text-embedding-004`, 768-dim vectors), `kb/query` with `match_kb_chunks`, confidence threshold (0.8), `DO_NOT_SAY` filtering.
- **Background jobs:** `scheduled_jobs` handlers (calendar sync, ingest, messaging triggers) and idempotency via Retell `call_id`.
- **Security backend:** audit log append-only pattern, webhook verification.

**Source files to reference:**

- `docs/spec.md` (§6 data model, §7 voice tools, §9 RAG, §21 Decision log)
- `supabase/migrations/20260508000005_crm.sql` (EXCLUDE constraint)
- `supabase/migrations/20260508000015_match_kb_chunks_fn.sql`, `20260508000016_kb_storage_bucket.sql`
- `apps/admin-dashboard/src/lib/voice-tool-handler.ts`
- `apps/admin-dashboard/src/app/api/voice/tool/*/route.ts` (all 9 tools)
- `apps/admin-dashboard/src/app/api/kb/documents/route.ts`, `api/kb/query/route.ts`
- `apps/admin-dashboard/src/lib/jobs/ingest-document.ts`, `sync-calendar-event.ts`
- `packages/core/src/schemas/voice-tool-inputs.ts`
- `scripts/seed-kb.ts`, `scripts/eval-rag.ts`
- `docs/diagrams/inbound-call-sequence.mmd`, `erd.mmd`

---

## 8. Implementation: Frontend and Integrations [Luka's Section]

**Estimated pages:** 6–9

**What to write:**

- **Admin dashboard (Next.js 14):** App Router structure, protected `/admin` routes, leads/appointments/calls/contacts/kb UI flows.
- **Calendar OAuth adapter:** Google auth/callback routes, token storage, `sync_calendar_event` / `cancel_calendar_event` job integration.
- **Twilio SMS:** `send-message` voice tool + `packages/integrations/twilio`, delivery webhook, confirmation/reminder templates via workflow triggers.
- **Workflow Runner:** Vercel cron (`vercel.json`), `workflow-runner` route, `onAppointmentBooked` four-message chain, job polling and retry semantics.
- **Operational UX:** filters, transcript viewer, tool timeline from `audit_events`, resync actions.
- Deployment note: Vercel env vars and cron auth (`Authorization: Bearer`).

**Source files to reference:**

- `docs/spec.md` (§8 Admin dashboard, §10 Workflows, §11 Integrations)
- `apps/admin-dashboard/src/app/admin/(protected)/**` (pages and components)
- `apps/admin-dashboard/src/app/api/calendar/auth/route.ts`, `callback/route.ts`
- `apps/admin-dashboard/src/app/api/webhooks/twilio/route.ts`
- `apps/admin-dashboard/src/app/api/cron/workflow-runner/route.ts`
- `apps/admin-dashboard/src/lib/workflows/triggers.ts`
- `packages/integrations/twilio/src/send.ts`, `webhook.ts`
- `apps/admin-dashboard/vercel.json`
- `docs/diagrams/workflow-runner.mmd`

---

## 9. Design Decisions

**Estimated pages:** 3–5

**What to write:**

- Present **major architectural choices** as decision records: context, alternatives, rationale, consequences.
- Mandatory topics: **Postgres EXCLUDE** vs app locks; **Smart Server Dumb Agent**; **JWT custom claims + RLS** tenant scoping; **Gemini text-embedding-004** switch; **cron workflow runner** vs queue; **server-derived idempotency** from `call_id`; **cancel_appointment** tool; **after_hours_policy** enum; **Vercel Cron Bearer** auth.
- Cross-reference evaluation (§11) where decisions have measurable targets.
- Note schema/code drift decisions (e.g. `scheduled_jobs` column naming) if documenting technical debt.

**Source files to reference:**

- `docs/spec.md` (§21 Decision log — primary source; mirror or extract to `docs/decisions.md` if the team splits it out)
- `docs/decisions.md` *(create from §21 if desired — not in repo at Phase 8.4)*
- `supabase/migrations/20260508000018_jwt_hook.sql`, `20260508000019_rls_app_metadata_fallback.sql`
- `docs/diagrams/tenant-isolation.mmd`
- `scripts/test-rls.ts`

---

## 10. Problems and Solutions

**Estimated pages:** 3–4

**What to write:**

- **Schema gaps vs application code:** `scheduled_jobs` (`job_type`/`payload` vs legacy `handler`/`entity_id`), missing `messages.provider_message_id`, `calls.outcome` vs `status` — how you bridged with migrations, `@ts-expect-error`, or partial refactors.
- **API rate limits:** Google Calendar quota, Twilio throttling, Retell webhook retries — backoff and job re-queue strategy.
- **Next.js 14 typings:** `searchParams` as sync object (not `Promise`), server action patterns, route handler types.
- **RAG / embedding dimension migration:** `vector_3072` vs 768-dim `text-embedding-004` alignment.
- **E2E/demo pitfalls:** tenant UUID and zip code mismatches between seed data and scripts.
- Each problem: symptom → root cause → fix → lesson learned.

**Source files to reference:**

- `docs/spec.md` (§21 Decision log entries dated 2026-05-08)
- `supabase/migrations/20260508000020_vector_3072.sql`
- `apps/admin-dashboard/src/app/api/cron/workflow-runner/route.ts`
- `apps/admin-dashboard/src/app/admin/(protected)/leads/page.tsx`, `calls/page.tsx`
- `scripts/e2e-demo.ts`, `scripts/test-rls.ts`
- Git commit history / PR descriptions (optional narrative)

---

## 11. Evaluation

**Estimated pages:** 4–6

**What to write:**

- **Functional completeness:** map `docs/spec.md` §1.3 Definition of done to evidence (E2E demo, dashboard screenshots, real call optional).
- **Latency targets:** voice tools p95 &lt; 200 ms, `book-appointment` p99 &lt; 500 ms, RAG p95 &lt; 300 ms — tables from benchmark JSON, pass/fail column.
- **Concurrency:** parallel `book-appointment` / EXCLUDE tests (`test:concurrency` if present); explain why DB constraint beats app locks.
- **RAG accuracy:** 30-question eval set — precision/recall or pass rate by category; confidence gating and `escalate` / `DO_NOT_SAY` behavior.
- **Security:** RLS cross-tenant leakage tests summary.
- Honest limitations: e.g. RAG benchmark fail when API offline; embedding latency above target in `benchmark-results.json`.

**Source files to reference:**

- `scripts/benchmark-results.json`
- `scripts/benchmark.ts`
- `scripts/rag-eval-results.csv`
- `scripts/rag-eval-questions.json`
- `scripts/eval-rag.ts`
- `scripts/e2e-demo.ts` (`npm run demo:e2e`)
- `scripts/test-rls.ts`
- `docs/spec.md` (§17 Testing strategy, §18 Evaluation criteria)
- `package.json` scripts: `benchmark`, `eval:rag`, `demo:e2e`, `test:rls`

**Sample results to cite (update after re-run):**

| Metric | Result | Target |
|--------|--------|--------|
| Voice tools p95 | 17–49 ms (all pass) | &lt; 200 ms |
| book-appointment p99 | 54 ms (pass) | &lt; 500 ms |
| RAG p95 | 434 ms (fail) | &lt; 300 ms |
| RAG eval CSV | Re-run with dev server for valid PASS/FAIL rows | — |

---

## 12. Conclusion and Future Work

**Estimated pages:** 2–3

**What to write:**

- **Conclusion:** Summarize achievements against objectives — voice intake, safe booking, integrations, tenant isolation, measurable latency (except RAG tuning).
- **Scientific/practical significance:** What SMBs gain; what the capstone proves about server-enforced voice agents.
- **Future work:** tenant self-signup, additional calendars, queue-based jobs at scale, Georgian language, payment deposits, real-time dashboard, improved RAG latency and eval harness CI, production hardening of schema/code alignment.
- Closing paragraph tying back to introduction relevance.

**Source files to reference:**

- `docs/spec.md` (§1.3, §20 Roadmap / out of scope)
- `scripts/benchmark-results.json`, `scripts/rag-eval-results.csv` (headline numbers)
- `docs/spec.md` §21 (deferred decisions)

---

## 13. References

**Estimated pages:** 2–3

**What to write:**

- **Alphabetical order** by first author surname.
- **Georgian sources first** (if any — laws, KIU regulations, local industry reports), then international sources.
- **IEEE or APA** consistently (pick one; IEEE common for CS at KIU — confirm with supervisor).
- Minimum **10+ entries**: Supabase/Postgres docs, Retell API, Twilio, Google Calendar OAuth, pgvector, Next.js, Vercel Cron, relevant AI reception market reports, academic papers on RAG/voice agents.
- Every in-text citation must appear here; no uncited claims in main body (Abstract remains citation-free).

**Source files to reference:**

- All URLs cited from `docs/spec.md`, `docs/retell-agent-config.md`, package READMEs
- KIU thesis regulations (Georgian/English)
- Papers on multi-tenant SaaS, conversational AI, and gist exclusion constraints (research)

**Bibliography file (optional for Pandoc):**

- `docs/report/references.bib` — create when converting skeleton to final draft (`--citeproc`)

---

## 14. Appendices

**Estimated pages:** 4–8 (not always counted toward 30–50 — confirm KIU rules)

**What to write:**

- **Appendix A:** System architecture diagram (PNG from Phase 8.3).
- **Appendix B:** Inbound call sequence diagram.
- **Appendix C:** Entity-relationship diagram (23 tables, 8 groups).
- **Appendix D:** Tenant isolation / RLS defense-in-depth diagram.
- **Appendix E:** Workflow runner sequence diagram.
- **Appendix F (optional):** Voice tool request/response examples (redacted JSON).
- **Appendix G (optional):** Full benchmark table and RAG eval CSV excerpt.
- Caption every figure; reference appendices in §6–§8 main text.

**Diagram assets (generate before PDF build):**

```bash
cd docs/diagrams && ./render.sh
```

| Appendix | PNG path |
|----------|----------|
| A | `docs/diagrams/system-overview.png` |
| B | `docs/diagrams/inbound-call-sequence.png` |
| C | `docs/diagrams/erd.png` |
| D | `docs/diagrams/tenant-isolation.png` |
| E | `docs/diagrams/workflow-runner.png` |

**Source files to reference:**

- `docs/diagrams/*.mmd`, `docs/diagrams/render.sh`
- `scripts/benchmark-results.json`, `scripts/rag-eval-results.csv` (tabular appendix)
- `docs/retell-agent-config.md` (agent prompt appendix, if allowed by supervisor)

**Markdown figure embed example (for final prose chapters or appendices):**

```markdown
![System architecture](../diagrams/system-overview.png){ width=100% }
```

---

## Page budget summary (target 30–50 pages total)

| Section | Est. pages | Numbering |
|---------|------------|-----------|
| 1 Title | 1 | (preface) |
| 2 Declaration | 1 | i |
| 3 Abstract | 0.5 | ii |
| 4 TOC (+ lists) | 1–2 | iii–iv |
| 5 Introduction | 3–4 | 1 |
| 6 Literature / overview | 4–6 | 2 |
| 7 Backend & AI | 8–12 | 3 |
| 8 Frontend & integrations | 6–9 | 4 |
| 9 Design decisions | 3–5 | 5 |
| 10 Problems & solutions | 3–4 | 6 |
| 11 Evaluation | 4–6 | 7 |
| 12 Conclusion | 2–3 | 8 |
| 13 References | 2–3 | 9 |
| 14 Appendices | 4–8 | A–E |
| **Total (approx.)** | **42–55** | Trim §6/§8 if over 50 |

---

*Skeleton generated for Phase 8.4. Expand each section into formal academic prose before defense submission.*
