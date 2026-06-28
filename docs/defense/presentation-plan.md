# Thesis Defense — Presentation Plan & Playbook

**Project:** AI-Powered Multi-Tenant Voice Reception and Business Automation Platform
**Authors:** Aleksandre Pluzhnikovi & Luka Dumbadze
**Supervisors:** Zeshan Ahmad & Salome Pirosmanishvili
**Kutaisi International University — School of Computer Science**

This is the master plan for the defense: what goes on each slide, exactly what to
say, what to demo, which screenshots/logs to prepare, and who does what.
The Marp deck lives in `docs/defense/slides.md` (build with `docs/defense/build.sh`).

---

## 0. Format & timing

KIU regulations (Article 5) require: presentation before the defense committee,
followed by committee questions. Submit **presentation materials to the School
before the defense** — export the deck to PDF and hand it in with the thesis.

Recommended budget (≈15 minutes of content + Q&A):

| Segment | Time | Presenter |
|---|---|---|
| Problem & what we built (slides 1–3) | 3 min | Luka |
| Live demo | 3–4 min | Aleksandre drives, Luka narrates |
| Architecture & "Smart Server, Dumb Agent" (slides 5–6) | 3 min | Aleksandre |
| Integrity: concurrency, multi-tenancy (slides 7–8) | 2.5 min | Luka |
| RAG + evaluation results (slides 9–10) | 2.5 min | Aleksandre |
| Limitations, lessons, future work, thank-you (slides 11–14) | 2 min | Luka |
| Q&A | committee | both |

Rule of thumb: **one slide ≈ one minute**, never read slides aloud — the slide
carries numbers and diagrams, you carry the story.

---

## 1. Slide-by-slide content

`slides.md` is up to date with the final thesis PDF (corrections in §2 are
applied). The notes below are the speaking guide for each slide.

### Slide 1 — Title
Title, authors, supervisors, university. Nothing else.
**Say:** one sentence — "We built one platform that answers real phone calls
for local service businesses, books appointments safely, and keeps every
business's data isolated."

### Slide 2 — The Problem
- Local service businesses (HVAC, plumbing, electrical) lose revenue when calls go unanswered
- After-hours / peak overflow → voicemail → lost leads
- Human reception is costly; generic IVR can't book, verify service area, or answer policy questions
- A missed call is often a lost job worth hundreds of dollars

**Say:** frame it in business terms first, technology second.

### Slide 3 — What We Built
- Inbound voice agent (Retell) with **nine server-controlled tools**
- Concurrency-safe booking in **PostgreSQL**
- **Google Calendar** sync + **Twilio SMS** confirmations/reminders
- **Confidence-gated RAG** knowledge base with a **caller-satisfaction feedback gate**
- Admin dashboard: leads, calls + transcripts + tool timeline, appointments, contacts, KB uploads, **bulk management**
- Multi-tenant: one deployment, many businesses

`[IMAGE: docs/diagrams/system-overview.png]`

### Slide 4 — Live Demo (pause slide)
See §3 for the full demo script. Slide contains only the three fallback options
so the committee sees you planned for failure:
1. Live phone call → booking → SMS
2. `npm run demo:e2e` scripted tool chain
3. Dashboard walkthrough of pre-recorded call

### Slide 5 — Architecture Overview
The stack table (Retell / Next.js 14 on Vercel / Supabase Postgres + pgvector /
Twilio / Google Calendar / Gemini `gemini-embedding-001` / Vercel Cron).
Walk the diagram left to right: caller → Retell → our API → Postgres as the
single source of truth → integrations after commit.

`[IMAGE: docs/diagrams/system-overview.png]`

### Slide 6 — Smart Server, Dumb Agent (core thesis slide)
- The LLM collects language; **the server makes every decision**
- Every tool returns `{ status, next_action, instructions, data }`
- Policy lives server-side: hours, ZIP service area, slot validity, blocked customers
- HMAC signature verification on every webhook; **idempotency** keyed on Retell `call_id`
- Slot tokens are **HMAC-signed** — the agent cannot fabricate or tamper with a slot

**Say:** "We treat the voice model as a user interface, not a business-rules
engine. The agent physically cannot confirm a slot the database rejected."

`[IMAGE placeholder: docs/diagrams/inbound-call-sequence.png — walk through one booking]`

### Slide 7 — Concurrency & Integrity
Keep the `EXCLUDE USING gist` snippet.
- 50 parallel `book-appointment` requests for the same slot → **1 success, 49 structured conflicts**
- Race safety at the database layer, not app locks
- Calendar sync runs **after commit** as an async job — a slow Google API can never cause a false "yes" on the phone

### Slide 8 — Multi-Tenant Defense in Depth
Four independent layers (schema `tenant_id NOT NULL` → RLS on JWT claim →
composite FKs `(tenant_id, id)` → application scoping). Mention
`scripts/test-rls.ts` and `scripts/check-rls-coverage.ts` as automated evidence.

`[IMAGE: docs/diagrams/tenant-isolation.png]`

### Slide 9 — Confidence-Gated RAG + Satisfaction Gate
1. Tenant uploads KB → chunked & embedded (`gemini-embedding-001`, pgvector, 3072-dim)
2. Caller question → embedding → `match_kb_chunks` RPC (cosine ANN)
3. Gate: similarity **≥ 0.7** AND no `DO_NOT_SAY` tag → answer with cited chunk; otherwise **escalate to human**
4. After answering, the agent asks "did that answer your question?" → `submit-answer-feedback` records a structured **satisfaction signal** per call

**Say:** "Below the threshold the agent says 'let me have a technician follow
up' instead of guessing. An HVAC business cannot afford invented pricing."

### Slide 10 — Evaluation Results (use THESE numbers — they match thesis Ch. 7)

| Area | Result | Target |
|---|---|---|
| Latency (10 endpoints) | **9/10 pass**; voice tools p95 **22–46 ms** | p95 < 200 ms ✅ |
| `send_message` (external Twilio API) | p95 696 ms | expected outlier — provider round-trip; SMS delivery is async anyway |
| `book_appointment` | p99 **52 ms** | p99 < 500 ms ✅ |
| `rag_query` retrieval | p95 **13 ms** | p95 < 200 ms ✅ |
| RAG golden set (30 questions: 15 in-domain / 10 out-of-scope / 5 restricted) | **27 / 30 correct (90%)** | ≥ 90% ✅ (was 15/30 before the embedding-dimension fix, thesis §6.4) |
| Concurrency (50 parallel same-slot bookings) | **1 winner, 49 conflicts, 1 DB row, 0 duplicates** | EXCLUDE integrity ✅ |
| Tenant isolation | **8/8** RLS tests pass, **27/27** public tables covered | ✅ |

**Say:** be honest about the two imperfect numbers — send_message latency is
Twilio's API not our code, and the 3 RAG misses break down as: 2 in-domain
questions ("business hours" at 0.63, "payment methods" at 0.66) deferred just
below the 0.7 gate — the *safe* failure mode — and 1 restricted question
("will it last forever with no repairs?") answered when it should have
deferred, the one true false positive. Honesty here buys credibility for
everything else.

### Slide 11 — Known Limitations (NEW — mirrors thesis §7.7)
Daily-cron reminders (Hobby tier); human handoff logs the decision but the
demo transfer number is a dummy; concurrency tested at the extreme case only;
no MFA yet; manual data deletion; latency excludes Retell speech + cold starts.
**Say:** presenting limitations before being asked signals engineering honesty —
and none of them touch the core claims (booking integrity, isolation, gated RAG).

### Slide 12 — What We Learned / Would Do Differently
Keep the existing five bullets. The "silent audit failure" story (UUID vs text
call-id) is not on the slide because it is not in the thesis — save it as your
verbal answer to the "hardest bug" question (Q&A #6).

### Slide 13 — Future Work (mirrors thesis §8.2)
Stripe phone deposits · Spanish + Georgian voice · WebSockets live transcripts
in the dashboard · automated RAG chunk-quality review · productize as SaaS.
Pick ONE to be excited about when speaking — Georgian-language voice is the
natural choice for a KIU defense.

### Slide 14 — Thank You / Q&A
Names + thank supervisors. Offer: "we can walk through the booking sequence
diagram, re-run the 50-request concurrency test, or dive into any code."

---

## 2. Corrections to `slides.md` — ✅ APPLIED (June 28)

The deck now matches the final thesis PDF (Chapter 7) and the code exactly:

| Where | Was | Now |
|---|---|---|
| RAG slide | similarity ≥ 0.8 | **≥ 0.7** (`rag-search.ts` `SIMILARITY_THRESHOLD`) |
| Architecture slide | `text-embedding-004` | **`gemini-embedding-001`, 3072-dim** |
| Evaluation slide | RAG 15/30 | **27/30 (90%)** per thesis Table 5 |
| Evaluation slide | p95 17–49 ms, 8 endpoints | 10 endpoints, **9/10 pass**, p95 22–46 ms + send_message exception |
| Evaluation slide | (missing) | tenant isolation row: 8/8 tests, 27/27 tables (thesis Table 6) |
| RAG slide | (missing) | satisfaction-gate step + SMS fallback (thesis §7.4 live test) |
| New slide | (missing) | **Known Limitations** — mirrors thesis §7.7 so the committee hears it from you first |
| Future Work slide | mobile app / Outlook / RBAC | Stripe deposits, Spanish + Georgian voice, WebSockets live transcripts, RAG quality review — mirrors thesis §8.2 |

Deck, thesis, and code now tell one consistent story. If you edit the thesis
again, re-check this table.

---

## 3. Demo script (3–4 minutes)

### Before the defense (the day before, at home)

1. **Clean the database** — run `supabase/snippets/demo-cleanup.sql` in the
   Supabase SQL editor. It deletes calls/leads/contacts/appointments/messages/
   audit rows but keeps your login, tenant, settings, services and the
   knowledge base. The final SELECT in the script shows the sanity counts.
2. Confirm you can log into the dashboard (your Gmail + password still work —
   cleanup does not touch `auth.users`).
3. Make **one rehearsal call** end-to-end and verify: call row + transcript +
   tool timeline + lead + appointment + SMS all appear. Then run the cleanup
   **again** so the demo DB is empty for the real thing.
4. Charge the phone. Save the tenant's Twilio number in contacts. Test venue Wi-Fi/hotspot.

### Live sequence (Aleksandre drives, Luka narrates)

1. Show the empty dashboard first — "no leads, no calls" (10 s).
2. **Call the Twilio number on speaker.** Complete a booking:
   - give a name + ZIP inside the service area
   - describe a problem ("my AC is blowing warm air")
   - ask ONE knowledge-base question ("do you service heat pumps?") → RAG answers, agent asks if that answered it → say yes (satisfaction gate fires)
   - accept an offered slot, finish the call
3. Refresh the dashboard, in this order (this is the story arc):
   - **Leads** — the new lead with problem + urgency
   - **Calls → the call** — transcript, summary, sentiment, and the **tool timeline** (say: "every server decision during that call, from the audit log")
   - **Appointments** — the booking, sync status
   - Phone up: show the **confirmation SMS** that just arrived
4. If time allows (30 s): select a few rows with the new **bulk-select checkboxes**
   and delete them — "operations tooling: staff can clean up test data in one action."

**Do NOT demo the human transfer end-to-end** — the escalation number is a
dummy (thesis §7.7): the agent decides and logs the handoff correctly but no
real dial-out happens. If you trigger it, narrate exactly that ("the decision
and audit trail are the deliverable; the dispatcher number is deployment
config"). The satisfaction-gate "not satisfied → handoff" moment is safe to
show for the same reason.

### Fallbacks (rehearse both)

- **Phone/network fails:** `npm run demo:e2e` against prod — narrate the printed
  tool chain (lookup → service-area → lead → availability → book → call log),
  then show the same dashboard walkthrough.
- **Everything fails:** pre-recorded screen capture of a rehearsal call
  `[TODO: record this video during your rehearsal — OBS or phone camera]`
  plus the screenshots from §4.

---

## 4. Assets to prepare (placeholders — how to make each)

| # | Asset | How |
|---|---|---|
| A1 | `[SCREENSHOT: empty dashboard after cleanup]` | run cleanup SQL, log in, screenshot Leads page |
| A2 | `[SCREENSHOT: call detail — transcript + tool timeline]` | after rehearsal call, `/admin/calls/<id>`; timeline now populates for live calls (June 28 fix) |
| A3 | `[SCREENSHOT: appointment with synced calendar event + Google Calendar side-by-side]` | rehearsal booking + calendar.google.com |
| A4 | `[SCREENSHOT: confirmation SMS on phone]` | photo/screenshot of the phone |
| A5 | `[SCREENSHOT: bulk select + delete bar]` | any list page, tick 2–3 checkboxes |
| A6 | `[LOG: concurrency test output]` | `npm run test:concurrency` — paste "1 success / 49 conflicts" tail into a slide appendix |
| A7 | `[LOG: RLS test output]` | `npm run test:rls` — keep as Q&A ammunition |
| A8 | `[LOG: RAG eval summary]` | `npm run eval:rag` or show `scripts/rag-eval-results.csv` — 26/30 |
| A9 | Diagrams | already rendered in `docs/diagrams/*.png` |
| A10 | Pre-recorded demo video | record during rehearsal (see §3 fallbacks) |

Keep A6–A8 as **appendix slides after the Thank-You slide** — don't present
them, but flip to them instantly when a committee member asks.

---

## 5. Likely committee questions (prepare answers)

1. **"What happens if the LLM hallucinates?"** → next_action contract: the agent
   can only relay server-authorized outcomes; slot tokens are HMAC-signed; RAG
   escalates below 0.7 similarity. Show the tool timeline as evidence.
2. **"How is tenant data isolated?"** → four layers (slide 8), automated tests
   (`test-rls.ts`, `check-rls-coverage.ts` — every table verified).
3. **"Why not fine-tune a model instead of RAG?"** → per-tenant knowledge changes
   weekly (pricing, hours); RAG updates instantly per tenant, no training cost,
   and the confidence gate gives a controllable safety knob.
4. **"What breaks under two simultaneous callers?"** → nothing: EXCLUDE
   constraint demo, 1 winner / 49 conflicts; idempotency for webhook retries.
5. **"Why 0.7 threshold?"** → empirically chosen from the 30-question golden
   set — balances precision vs recall with safety first: if uncertain, defer
   rather than guess (thesis §7.4). The 2 in-domain misses landed at 0.63 and
   0.66 — just under the gate, deferred safely; future work is a larger eval
   set and automated chunk-quality review.
6. **"What was the hardest bug?"** → the silent audit failure: UUID column vs
   Retell's text call-id; writeAudit swallowed the error. Lesson: log every
   error, even in fire-and-forget paths.
7. **"Who did what?"** → answer exactly as in thesis Appendix E:
   - **Aleksandre:** database schema design, PostgreSQL EXCLUDE constraints,
     RLS security policies, AI voice-tool endpoints, RAG pipeline (ingestion +
     retrieval), Retell AI integration.
   - **Luka:** Next.js App Router architecture, admin dashboard UI (Tailwind),
     Google Calendar OAuth adapter, Twilio SMS integration, Vercel Cron
     workflow runner.
8. **"Cost of running this?"** → per thesis §7.3: a completed call touches ~6
   tool endpoints + 1 Twilio SMS + 1 Gemini embedding per question; total cost
   is **a few US cents per call, dominated by Retell voice minutes** —
   database/server cost is negligible at this scale; in-depth paid-tier cost
   study is future work. `[Optional: pull exact numbers from your billing
   dashboards for extra confidence]`
9. **"Does the human transfer actually dial a person?"** → the server decides
   and audit-logs the handoff correctly; the dispatcher number in the demo is
   a dummy — wiring a real number is a production config step (thesis §7.7).
   Don't let this be discovered — it's on the Known Limitations slide.

---

## 6. Final checklist

- [x] §2 corrections applied to `slides.md` (June 28) — rebuild PDF (`docs/defense/build.sh`)
- [ ] Submit presentation PDF to the School (required before defense)
- [ ] Run cleanup SQL → rehearse full demo → run cleanup again
- [ ] Record fallback video, take screenshots A1–A5, capture logs A6–A8
- [ ] Appendix slides added (concurrency log, RLS log, RAG eval)
- [ ] Phone charged, Twilio number saved, hotspot tested
- [ ] Q&A answers rehearsed — 7 (division of labor, from thesis Appendix E) and 8 (cost) especially
- [ ] Time a full dry run — cut content until it fits the slot with 1 min spare
