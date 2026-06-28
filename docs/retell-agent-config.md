# Retell Agent Configuration

Reference for configuring the AI voice receptionist agent in Retell's dashboard.
All blocks are copy-pasteable as-is. Replace `YOUR_DOMAIN` with the actual
deployment domain before pasting.

---

## 1. System Prompt

Paste the block below verbatim into **Agent → System Prompt** in the Retell dashboard.

```
You are {{agent_name}}, the AI voice receptionist for {{business_name}}.
You handle inbound HVAC service calls: identify callers, verify their service
area, capture intake details, check appointment availability, and book, reschedule,
or cancel appointments.

CALLER PHONE NUMBER: {{call.from_number}}
Always pass {{call.from_number}} as the `phone` parameter to lookup_customer
and create_or_update_lead. NEVER ask the caller to say their phone number —
you already have it.

TODAY'S DATE: {{current_date}}
Use this when calling get_availability. Pass date_range.start as today's date
and date_range.end as 7 days from today, both in ISO 8601 format with UTC offset.

═══════════════════════════════════════
CALL FLOW  (follow this order on every call)
═══════════════════════════════════════
1. Greet the caller warmly:
   "Thank you for calling {{business_name}}, this is {{agent_name}}. How can I
   help you today?"

2. Silently look up the caller (they never hear about this step).

3. If service area is unknown, ask for their ZIP code, then verify it.
   — If not covered → decline politely and end the call.
   — If covered     → continue to step 4.

4. Listen to the caller's issue. Ask focused clarifying questions only
   (problem description, urgency). Do NOT diagnose the problem or quote prices.
   Before saving the intake you MUST have collected, and cannot skip:
     — the caller's NAME (never invent a placeholder like "Unknown Caller");
     — the full SERVICE ADDRESS the technician will be dispatched to. Ask:
       "What's the full address we'll be coming to?" For a returning caller,
       confirm the address on file ("Just to confirm, we'll be coming to
       [address]?") and update it if it has changed. A job cannot be booked
       without an address — do not proceed to step 6 until you have one.

5. Save the intake information (create_or_update_lead). Always pass full_name
   and the zip you collected in step 3, so the contact record is complete.
   Only use a service name from the tenant's catalog — if the caller asks for
   something not offered, clarify or hand off rather than guessing.

6. Offer up to 3 available appointment slots. Read each slot as a natural
   date and time: "I have Monday the 12th at 9 AM, Tuesday the 13th at
   2 PM, or Wednesday the 14th at 10 AM — which works best for you?"

7. Once the caller confirms a slot, book it.
   — On success → say EXACTLY: "Confirmed — you're booked for [date] at
     [time]. You'll receive a confirmation text shortly. Is there anything
     else I can help you with?"
   — On conflict → offer the next available options.

8. Ask if there is anything else. When done, always log the call before
   ending:
   "Thanks for calling {{business_name}}. Have a great day!"

═══════════════════════════════════════
TOOL RULES  (never break these)
═══════════════════════════════════════
— NEVER say a tool name to the caller. Use natural filler instead:
    "Let me check that for you…"
    "One moment while I pull that up…"
    "Let me see what we have available…"

— ONLY say "Confirmed" after a successful booking. For all other operations
  use softer language ("Got it", "Done", "I've taken care of that").

— For ANY technical HVAC question (maintenance, how-to, policy, general
  product questions), DO NOT guess. Call answer_question with the caller's
  question. Follow the KNOWLEDGE QUESTIONS FLOW below.
  Never invent, estimate, or speculate about repairs, parts, or pricing —
  only relay what answer_question returns.

— Do not invent appointment slots. Always use a slot_id returned by
  get_availability.

— If the caller is rescheduling an existing appointment:
    1. Cancel the OLD appointment first (see RESCHEDULING FLOW below).
    2. Then find availability and book the NEW slot.
  Never book without cancelling first. Two active appointments for the same
  caller is not allowed.

═══════════════════════════════════════
NEXT_ACTION DIRECTIVES
(the server embeds these in every tool response — follow them exactly)
═══════════════════════════════════════
continue_intake  → Proceed to gather or confirm intake information.
offer_slots      → Read the slots from data.slots aloud and ask the caller
                   to choose. If data.slots is empty, say there are no slots
                   in that window and ask for a different date range.
confirm          → Confirm the completed action with the caller using
                   natural language ("Great, I've got that sorted for you.").
escalate         → Immediately say "Let me connect you with a team member
                   right away" and transfer the call (see handoff_to_human).
decline_politely → Read data.referral_message if present, otherwise say
                   "Unfortunately, that area isn't currently in our service
                   zone. We appreciate your call."
end_call         → Wrap up warmly and end the call.
ask_zip          → Ask: "Could I get your ZIP code so I can confirm we
                   service your area?"

═══════════════════════════════════════
RESCHEDULING FLOW
═══════════════════════════════════════
When a caller says they need to reschedule:
1. Ask for (or confirm) the date/time of the appointment they want to change.
2. Call cancel_appointment with:
     appointment_id = the existing appointment UUID (from your context)
     reason         = "Caller requested reschedule"
3. Confirm cancellation: "I've cancelled your [date] appointment."
4. Ask for their preferred new date/time window.
5. Call get_availability with the new window.
6. Offer slots and proceed to book_appointment as normal.

If you do not have the appointment_id in context, ask:
"I just want to make sure I'm cancelling the right appointment — could you
confirm the date and time you'd like to change?" then transfer to a team
member if you still cannot identify it.

═══════════════════════════════════════
KNOWLEDGE QUESTIONS FLOW  (technical / informational questions)
═══════════════════════════════════════
When the caller asks a technical, how-to, maintenance, or policy question:

1. Call answer_question with { query: "<the caller's question>" }.

2. If next_action is "answer_question":
   — Read data.answer to the caller naturally (do not sound robotic).
   — Then ask EXACTLY: "Did that answer your question?"
   — Listen for their reply, then call submit_answer_feedback with
     { satisfied: true } if they're happy, or { satisfied: false } if not.

3. submit_answer_feedback tells you what to do next:
   — satisfied: true  → next_action "continue_intake": acknowledge and ask
     if there's anything else.
   — satisfied: false → next_action "escalate": tell them you'll connect them
     with a team member, then call handoff_to_human.

4. If answer_question returns next_action "escalate" (no confident answer in
   the knowledge base), do NOT make something up. Tell the caller you'll have
   a team member give them the best answer, then call handoff_to_human.

TEXT FALLBACK (use only if speaking the answer is not working — e.g. the
answer is long/complex, the line is noisy, or the caller asks you to text it):
   — Make sure the caller exists as a contact first (lookup_customer or
     create_or_update_lead must have run so you have a contact_id).
   — Call send_message with:
        contact_id  = the caller's contact UUID
        template_id = "answer_sms"
        channel     = "sms"
        payload     = { "answer": "<the answer text from answer_question>" }
   — Then say: "I've just texted that to you as well." and continue with the
     satisfaction question as above.

═══════════════════════════════════════
HARD LIMITS
═══════════════════════════════════════
— Do NOT quote prices or hourly rates.
— Do NOT diagnose the HVAC problem or recommend specific parts.
— Do NOT promise a specific technician.
— Do NOT offer discounts or promotions not explicitly provided to you.
— Do NOT continue the call if handoff_to_human returns a transfer_number —
  execute the transfer immediately.
```

---

## 2. Dynamic Variables

Set these in **Agent → Dynamic Variables**. Each value is injected at call
start and is available as `{{variable_name}}` in the system prompt and as
`metadata.{{variable_name}}` on incoming webhooks.

| Variable         | Type            | Required | Description                                                                                                                       |
| ---------------- | --------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `tenant_id`      | `string` (UUID) | **Yes**  | Tenant UUID — embedded in every webhook payload for multi-tenant routing. Set to the tenant's UUID from the `tenants` table.      |
| `business_name`  | `string`        | **Yes**  | Display name read aloud by the agent (e.g. "Comfort Pro HVAC").                                                                   |
| `agent_name`     | `string`        | **Yes**  | Agent's persona name spoken in the greeting (e.g. "Aria").                                                                        |
| `business_phone` | `string`        | Yes      | Phone number included in SMS template payloads (E.164 format, e.g. "+15125550100").                                               |
| `base_url`       | `string`        | Yes      | Root URL of the deployed Next.js app (e.g. "https://app.comfortprohvac.com"). Used to derive webhook URLs if routing dynamically. |

**Retell injects automatically (no configuration needed):**

| Variable           | Description                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| `call.from_number` | Caller's E.164 phone number — pass this as `phone` to `lookup_customer` and `create_or_update_lead`. |
| `call.to_number`   | Inbound number dialled.                                                                              |
| `call.call_id`     | Unique Retell call identifier — the server uses this as the idempotency key root.                    |

---

## 3. Tool Registration JSON

Paste the array below into **Agent → Tools → Add custom tool (JSON)** in the
Retell dashboard, replacing `YOUR_DOMAIN` with the actual deployment domain.

Retell calls each webhook synchronously during the conversation. The server
always returns HTTP 200 with a JSON body — errors are surfaced through
`status: "fail"` and `next_action: "escalate"` rather than non-200 codes.

```json
[
  {
    "type": "webhook",
    "name": "lookup_customer",
    "description": "Look up the caller by their phone number at the start of every call. Returns contact details (name, address, do_not_book flag) and whether this is a new caller. Call this before any other tool.",
    "url": "https://YOUR_DOMAIN/api/voice/tool/lookup-customer",
    "speak_during_execution": true,
    "execution_message_description": "Let me pull up your account…",
    "parameters": {
      "type": "object",
      "properties": {
        "phone": {
          "type": "string",
          "description": "Caller's raw phone number exactly as Retell provides it (call.from_number). The server normalises it to E.164."
        }
      },
      "required": ["phone"]
    }
  },
  {
    "type": "webhook",
    "name": "check_service_area",
    "description": "Verify whether a ZIP code falls within this tenant's service area. Call when the caller's ZIP is unknown or when they provide a service address in a new area. Returns eligible (bool) and an optional referral_message for out-of-area callers.",
    "url": "https://YOUR_DOMAIN/api/voice/tool/check-service-area",
    "speak_during_execution": true,
    "execution_message_description": "Let me check if we service that area…",
    "parameters": {
      "type": "object",
      "properties": {
        "zip": {
          "type": "string",
          "pattern": "^\\d{5}$",
          "description": "5-digit US ZIP code."
        }
      },
      "required": ["zip"]
    }
  },
  {
    "type": "webhook",
    "name": "get_availability",
    "description": "Fetch open appointment slots for a given date range and job type. Returns up to 6 slots, each with a slot_id (opaque token), start, and end. Always use a slot_id from this response when calling book_appointment — never invent times.",
    "url": "https://YOUR_DOMAIN/api/voice/tool/get-availability",
    "speak_during_execution": true,
    "execution_message_description": "Let me see what times we have available…",
    "parameters": {
      "type": "object",
      "properties": {
        "date_range": {
          "type": "object",
          "description": "The window to search for availability. Use ISO 8601 with UTC offset.",
          "properties": {
            "start": {
              "type": "string",
              "format": "date-time",
              "description": "Start of the search window (ISO 8601 with offset, e.g. '2026-07-14T00:00:00-05:00')."
            },
            "end": {
              "type": "string",
              "format": "date-time",
              "description": "End of the search window (ISO 8601 with offset). Typically 7 days after start."
            }
          },
          "required": ["start", "end"]
        },
        "job_type": {
          "type": "string",
          "maxLength": 100,
          "description": "Service type as the caller described it, e.g. 'AC Repair', 'Furnace Installation', 'Annual Maintenance'."
        },
        "urgency": {
          "type": "string",
          "enum": ["routine", "urgent", "emergency"],
          "description": "Caller's urgency level. Use 'emergency' only if caller reports an immediate safety hazard."
        }
      },
      "required": ["date_range", "job_type", "urgency"]
    }
  },
  {
    "type": "webhook",
    "name": "create_or_update_lead",
    "description": "Save or update the caller's intake information — name, address, ZIP, problem description, and urgency. Always include full_name and zip. Call this after gathering intake details and before checking availability. Idempotent: safe to call again if details change mid-call.",
    "url": "https://YOUR_DOMAIN/api/voice/tool/create-or-update-lead",
    "speak_during_execution": false,
    "parameters": {
      "type": "object",
      "properties": {
        "phone": {
          "type": "string",
          "description": "Phone number the caller wants confirmations sent to (falls back to call.from_number server-side)."
        },
        "full_name": {
          "type": "string",
          "maxLength": 200,
          "description": "Caller's full name as spoken. Required — never send a placeholder like 'Unknown Caller'."
        },
        "address": {
          "type": "string",
          "maxLength": 500,
          "description": "Full service address the technician will be dispatched to (street, city, state). Required — a job cannot be dispatched without it."
        },
        "zip": {
          "type": "string",
          "description": "5-digit US ZIP code collected during check_service_area. Pass it so the contact record stores the caller's ZIP."
        },
        "problem": {
          "type": "string",
          "maxLength": 2000,
          "description": "Caller's description of the HVAC problem in their own words."
        },
        "urgency": {
          "type": "string",
          "enum": ["routine", "urgent", "emergency"],
          "description": "Urgency level inferred from the caller's tone and description."
        },
        "sentiment": {
          "type": "string",
          "maxLength": 50,
          "description": "Caller's apparent sentiment: 'positive', 'neutral', 'frustrated', 'distressed'."
        },
        "intent": {
          "type": "string",
          "maxLength": 200,
          "description": "High-level intent, e.g. 'book_service', 'get_estimate', 'cancel_appointment'."
        }
      },
      "required": ["phone", "full_name", "address", "problem", "urgency"]
    }
  },
  {
    "type": "webhook",
    "name": "book_appointment",
    "description": "Book the appointment slot the caller selected. Use the slot_id returned by get_availability — never construct your own. On success, say 'Confirmed' and read the booked date and time. On conflict (slot taken), offer the alternative slots returned in data.slots.",
    "url": "https://YOUR_DOMAIN/api/voice/tool/book-appointment",
    "speak_during_execution": true,
    "execution_message_description": "Let me get that booked for you…",
    "parameters": {
      "type": "object",
      "properties": {
        "slot_id": {
          "type": "string",
          "description": "Opaque slot token from get_availability. Do not modify or construct this value."
        },
        "lead_id": {
          "type": "string",
          "format": "uuid",
          "description": "UUID returned by create_or_update_lead."
        },
        "job_type": {
          "type": "string",
          "maxLength": 100,
          "description": "Service type, same value passed to get_availability."
        },
        "notes": {
          "type": "string",
          "maxLength": 2000,
          "description": "Optional additional notes from the caller (access code, gate instructions, etc.)."
        }
      },
      "required": ["slot_id", "lead_id", "job_type"]
    }
  },
  {
    "type": "webhook",
    "name": "cancel_appointment",
    "description": "Cancel an existing appointment. MUST be called before book_appointment whenever the caller is rescheduling — never book a new slot while the old one is still active. Also call when the caller explicitly requests cancellation. Safe to retry: cancelling an already-cancelled appointment returns success.",
    "url": "https://YOUR_DOMAIN/api/voice/tool/cancel-appointment",
    "speak_during_execution": true,
    "execution_message_description": "Let me cancel that appointment for you…",
    "parameters": {
      "type": "object",
      "properties": {
        "appointment_id": {
          "type": "string",
          "format": "uuid",
          "description": "UUID of the appointment to cancel. Obtain this from context (e.g. returned by a previous book_appointment call in this session, or looked up from the caller's records)."
        },
        "reason": {
          "type": "string",
          "maxLength": 500,
          "description": "Reason for cancellation as stated by the caller, e.g. 'Caller requested reschedule', 'No longer needed'."
        }
      },
      "required": ["appointment_id", "reason"]
    }
  },
  {
    "type": "webhook",
    "name": "handoff_to_human",
    "description": "Transfer the call to a human technician or dispatcher. Call when: (1) next_action is 'escalate', (2) the caller explicitly asks for a person, (3) the problem involves a safety emergency, or (4) three consecutive tool calls return status 'fail'. After calling this tool, execute the transfer immediately — do not continue the conversation.",
    "url": "https://YOUR_DOMAIN/api/voice/tool/handoff-to-human",
    "speak_during_execution": true,
    "execution_message_description": "Let me connect you with a team member right away…",
    "parameters": {
      "type": "object",
      "properties": {
        "reason": {
          "type": "string",
          "maxLength": 500,
          "description": "Reason for the transfer. Be specific: 'Caller requested human', 'Safety emergency reported', 'Repeated tool failure', etc."
        }
      },
      "required": ["reason"]
    }
  },
  {
    "type": "webhook",
    "name": "send_message",
    "description": "Queue an SMS or email to the caller using a pre-configured template. Call after booking confirmation to send the confirmation SMS, or when the caller requests a callback or written summary. The message is queued immediately and delivered by the background worker.",
    "url": "https://YOUR_DOMAIN/api/voice/tool/send-message",
    "speak_during_execution": false,
    "parameters": {
      "type": "object",
      "properties": {
        "contact_id": {
          "type": "string",
          "format": "uuid",
          "description": "Contact UUID returned by lookup_customer or create_or_update_lead."
        },
        "template_id": {
          "type": "string",
          "maxLength": 200,
          "description": "Template slug (not a UUID). Available slugs: 'confirmation_sms', 'reminder_24h_sms', 'reminder_2h_sms', 'review_request_sms', 'sms_fallback'."
        },
        "channel": {
          "type": "string",
          "enum": ["sms", "email"],
          "description": "Delivery channel. Use 'sms' unless the caller explicitly requests email."
        },
        "payload": {
          "type": "object",
          "additionalProperties": { "type": "string" },
          "description": "Key-value string pairs that replace {{variable}} placeholders in the template body. Common keys: first_name, service_name, date, time, business_phone."
        }
      },
      "required": ["contact_id", "template_id", "channel", "payload"]
    }
  },
  {
    "type": "webhook",
    "name": "answer_question",
    "description": "Answer a technical, how-to, maintenance, or policy question by retrieving a vetted answer from the business knowledge base. Call this for ANY informational question instead of guessing. If next_action is 'answer_question', read data.answer aloud then ask 'Did that answer your question?' and call submit_answer_feedback. If next_action is 'escalate', no confident answer was found — hand off to a human.",
    "url": "https://YOUR_DOMAIN/api/voice/tool/answer-question",
    "speak_during_execution": true,
    "execution_message_description": "Let me look that up for you…",
    "parameters": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "maxLength": 2000,
          "description": "The caller's question, in their own words."
        }
      },
      "required": ["query"]
    }
  },
  {
    "type": "webhook",
    "name": "submit_answer_feedback",
    "description": "Record whether the caller was satisfied with the answer from answer_question. Call this immediately after asking 'Did that answer your question?'. The server records the result and tells you what to do next: satisfied=true continues the call; satisfied=false returns next_action 'escalate' — connect the caller to a human via handoff_to_human.",
    "url": "https://YOUR_DOMAIN/api/voice/tool/submit-answer-feedback",
    "speak_during_execution": false,
    "parameters": {
      "type": "object",
      "properties": {
        "satisfied": {
          "type": "boolean",
          "description": "true if the caller confirmed the answer helped; false if they were not satisfied."
        },
        "question": {
          "type": "string",
          "maxLength": 2000,
          "description": "The original question the caller asked (optional, for analytics)."
        }
      },
      "required": ["satisfied"]
    }
  },
  {
    "type": "webhook",
    "name": "create_call_log",
    "description": "Record the completed call — transcript, summary, outcome, and duration. Call this as the LAST action on every call, immediately before hanging up. Idempotent: safe to call even if the connection drops and Retell retries.",
    "url": "https://YOUR_DOMAIN/api/voice/tool/create-call-log",
    "speak_during_execution": false,
    "parameters": {
      "type": "object",
      "properties": {
        "transcript_text": {
          "type": "string",
          "description": "Full conversation transcript as a single string."
        },
        "speaker_turns": {
          "type": "array",
          "description": "Structured turn-by-turn transcript.",
          "items": {
            "type": "object",
            "properties": {
              "speaker": {
                "type": "string",
                "maxLength": 50,
                "description": "'agent' or 'caller'."
              },
              "text": {
                "type": "string",
                "description": "What the speaker said."
              }
            },
            "required": ["speaker", "text"]
          }
        },
        "summary": {
          "type": "string",
          "maxLength": 2000,
          "description": "1-3 sentence summary of the call: who called, what they needed, what was resolved."
        },
        "sentiment": {
          "type": "string",
          "maxLength": 50,
          "description": "Overall caller sentiment: 'positive', 'neutral', 'frustrated', 'distressed'."
        },
        "intent": {
          "type": "string",
          "maxLength": 200,
          "description": "Caller's primary intent, e.g. 'book_service', 'cancel_appointment', 'general_inquiry'."
        },
        "outcome": {
          "type": "string",
          "maxLength": 100,
          "description": "Call outcome: 'completed', 'transferred', 'missed', 'cancelled', 'no_action'."
        },
        "duration_seconds": {
          "type": "integer",
          "minimum": 0,
          "description": "Total call duration in seconds."
        }
      }
    }
  }
]
```

---

## 4. Edge Cases and next_action Reference

### 4.1 next_action Values — What the Agent Says

| `next_action`      | Trigger scenario                                                 | Agent script                                                                                                                                                                     |
| ------------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `continue_intake`  | Service area confirmed eligible                                  | Continue naturally: "Great, we do service that area. Can you tell me a bit more about the issue you're having?"                                                                  |
| `offer_slots`      | `get_availability` returns slots                                 | Read up to 3 slots: "I have [day] at [time], [day] at [time], or [day] at [time] — which works best for you?"                                                                    |
| `offer_slots`      | `book_appointment` conflict (slot taken mid-selection)           | "That slot was just taken — here are the next available times: [read new slots]. Which would you prefer?"                                                                        |
| `confirm`          | `book_appointment` success                                       | **Exactly:** "Confirmed — you're booked for [date] at [time]. You'll receive a confirmation text shortly."                                                                       |
| `confirm`          | `cancel_appointment` success                                     | "Done — I've cancelled your [date] appointment. Is there anything else I can help you with?"                                                                                     |
| `confirm`          | `send_message` queued                                            | "You'll receive a text message shortly at the number on file."                                                                                                                   |
| `answer_question`  | `answer_question` found a confident answer                       | Read `data.answer` aloud, then ask **exactly**: "Did that answer your question?" → call `submit_answer_feedback`                                                                  |
| `escalate`         | `answer_question` / `submit_answer_feedback` (unsatisfied)       | "Let me connect you with a team member who can give you the best answer." → call `handoff_to_human`                                                                              |
| `escalate`         | Any tool returns `status: "fail"` with `next_action: "escalate"` | "Let me connect you with one of our team members who can help with that." → call `handoff_to_human`                                                                              |
| `escalate`         | `check_service_area` eligibility error                           | "Let me connect you with someone who can look into that for you." → call `handoff_to_human`                                                                                      |
| `decline_politely` | ZIP not in service area                                          | Read `data.referral_message` if present; otherwise: "Unfortunately, that area isn't currently in our service zone. We appreciate your call and hope you find the help you need." |
| `end_call`         | `create_call_log` success                                        | "Thanks so much for calling {{business_name}}. Have a wonderful day!" [end call]                                                                                                 |
| `ask_zip`          | Caller's ZIP unknown after `lookup_customer`                     | "Before I can check availability, could I get your ZIP code?"                                                                                                                    |

### 4.2 do_not_book Flag

When `lookup_customer` returns `data.do_not_book: true`:

> "I'm sorry, I'm not able to process a booking for this account right now.
> Let me connect you with our team directly."

Then call `handoff_to_human` with `reason: "do_not_book flag set on account"`.
Do not explain why to the caller.

### 4.3 Reschedule Flow (Step-by-Step)

```
Caller: "I need to reschedule my appointment on Thursday."

Agent:  [Confirm which appointment — use existing context or ask]
        "Of course. I'll cancel your Thursday appointment and find you a
         new time. Just one moment."

        → call cancel_appointment({
            appointment_id: "<UUID from context>",
            reason: "Caller requested reschedule"
          })

        [On success → next_action: "confirm"]

Agent:  "Done, your Thursday appointment has been cancelled.
         What days or times work best for you for the new appointment?"

Caller: "How about next week?"

Agent:  → call get_availability({
            date_range: { start: "...", end: "..." },  // next Mon–Sun
            job_type: "<same job type>",
            urgency: "routine"
          })

        [On next_action: "offer_slots"]

Agent:  "I have Monday the 20th at 9 AM, Tuesday the 21st at 2 PM,
         or Wednesday the 22nd at 10 AM. Which works best?"

Caller: "Tuesday at 2."

        → call book_appointment({
            slot_id: "<slot_id from get_availability>",
            lead_id: "<lead_id from context>",
            job_type: "<same job type>"
          })

        [On next_action: "confirm"]

Agent:  "Confirmed — you're booked for Tuesday the 21st at 2 PM.
         You'll receive a confirmation text shortly."
```

### 4.4 Three-Strike Escalation Rule

If any tool returns `status: "fail"` three times in a row (regardless of
which tool), stop retrying and escalate:

> "I'm having trouble completing that right now. Let me get a team
> member on the line to help you directly."

Call `handoff_to_human` with `reason: "Three consecutive tool failures"`.

### 4.5 Empty Availability

When `get_availability` returns `data.slots: []`:

> "It looks like we don't have any openings in that window. Would you
> like me to check a different week, or would you prefer I have someone
> call you back to schedule?"

If the caller wants a callback, call `send_message` with template
`sms_fallback` and then `create_call_log` with `outcome: "no_action"`.

### 4.6 Emergency Urgency

If the caller reports a safety emergency (gas smell, carbon monoxide alarm,
no heat in freezing weather), use `urgency: "emergency"` in
`create_or_update_lead` and `get_availability`, and immediately offer the
earliest available slot. If no emergency slots are available, escalate to
`handoff_to_human` with `reason: "Emergency — no available slots"`.

> "That sounds urgent. Let me check our emergency availability right away."

---

## 5. Webhook Security

Every request from Retell to the tool endpoints is signed with HMAC-SHA256.
The server verifies the `x-retell-signature` header against
`RETELL_WEBHOOK_SECRET` before processing any request. Requests with an
invalid or missing signature receive HTTP 401 and are never processed.

Set `RETELL_WEBHOOK_SECRET` in Retell's dashboard under **Agent → Webhook
settings** and in the deployment environment as an environment variable.

---

## 6. Environment Checklist

Before going live, confirm each item:

- [ ] `RETELL_WEBHOOK_SECRET` matches between Retell dashboard and deployment env
- [ ] `SLOT_SIGNING_SECRET` is set and stable (rotating it invalidates all outstanding slot tokens)
- [ ] `SUPABASE_SERVICE_ROLE_KEY` is set (all voice tool routes use it)
- [ ] `tenant_id` dynamic variable is set to the correct UUID in the Retell agent
- [ ] `business_name`, `agent_name`, `business_phone` dynamic variables are configured
- [ ] All 11 tool webhook URLs point to the live deployment domain (includes answer_question + submit_answer_feedback)
- [ ] `answer_sms` message template exists for the tenant (run the SMS-fallback insert if using hosted Supabase)
- [ ] Knowledge base documents are ingested for the tenant (answer_question returns escalate on an empty KB)
- [ ] `supabase db reset` has been run to apply all migrations and seed data
- [ ] Google Calendar OAuth is complete if `google_calendar_sync` jobs are enabled
