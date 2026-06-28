-- ============================================================================
-- Comfort Pro HVAC — complete test tenant seed
-- ============================================================================
-- Run via: supabase db seed  (Supabase CLI) or psql
-- All IDs are fixed so the seed is deterministic and fully re-runnable.
-- ON CONFLICT DO NOTHING makes every INSERT idempotent.
-- ============================================================================

BEGIN;

-- ────────────────────────────────────────────────────────────────────────────
-- §1  Tenant
-- ────────────────────────────────────────────────────────────────────────────

INSERT INTO tenants (id, name, slug, timezone)
VALUES (
  'aaaaaaaa-0000-0000-0000-000000000001',
  'Comfort Pro HVAC',
  'comfort-pro-hvac',
  'America/Chicago'
)
ON CONFLICT (id) DO NOTHING;

-- ────────────────────────────────────────────────────────────────────────────
-- §2  Auth user stubs
-- ────────────────────────────────────────────────────────────────────────────
-- These are minimal stub rows inserted solely to satisfy the FK constraint
-- tenant_users.user_id → auth.users(id).
--
-- IMPORTANT: These UUIDs are placeholders. Do NOT try to log in with these
-- users yet — auth.users is managed by Supabase Auth and cannot be seeded
-- via raw SQL. A stub row with no valid password hash cannot authenticate.
-- Real authenticatable users are created in the test setup via
-- supabase.auth.admin.createUser() in Prompt 1.6. Replace these UUIDs
-- after running that script.

INSERT INTO auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  created_at,
  updated_at,
  raw_app_meta_data,
  raw_user_meta_data,
  is_super_admin
)
VALUES
  (
    '22222222-0000-0000-0000-000000000001',
    'authenticated', 'authenticated',
    'admin@comfortprohvac.test',
    '',           -- no valid hash — cannot authenticate
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Admin User"}'::jsonb,
    false
  ),
  (
    '22222222-0000-0000-0000-000000000002',
    'authenticated', 'authenticated',
    'staff@comfortprohvac.test',
    '',
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Staff User"}'::jsonb,
    false
  ),
  (
    '22222222-0000-0000-0000-000000000003',
    'authenticated', 'authenticated',
    'tech@comfortprohvac.test',
    '',
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Tech User"}'::jsonb,
    false
  )
ON CONFLICT (id) DO NOTHING;

-- ────────────────────────────────────────────────────────────────────────────
-- §3  Tenant users
-- ────────────────────────────────────────────────────────────────────────────

INSERT INTO tenant_users (id, tenant_id, user_id, role)
VALUES
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 'admin'),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000002', 'staff'),
  ('11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000003', 'tech')
ON CONFLICT (id) DO NOTHING;

-- ────────────────────────────────────────────────────────────────────────────
-- §4  Tenant settings
-- ────────────────────────────────────────────────────────────────────────────
-- booking_rules: drives the availability engine (spec §8.3).
--   emergency_slots: reserved urgent-callout slots held outside normal booking.
--   buffer_minutes:  default gap between consecutive appointments.
-- escalation_rules: after-hours and retry behaviour (spec §16).
-- calendar_config:  empty — populated during Google Calendar OAuth in onboarding.

INSERT INTO tenant_settings (
  id,
  tenant_id,
  after_hours_policy,
  booking_rules,
  recording_enabled,
  retell_agent_id,
  twilio_phone_number,
  referral_message,
  escalation_rules,
  calendar_config
)
VALUES (
  'cccccccc-0000-0000-0000-000000000001',
  'aaaaaaaa-0000-0000-0000-000000000001',
  'capture_callback',
  '{
    "emergency_slots": 2,
    "buffer_minutes": 15,
    "max_daily_bookings": 10,
    "advance_booking_days": 60,
    "min_advance_hours": 2,
    "allow_same_day": true,
    "preferred_slot_interval_minutes": 30
  }',
  true,
  NULL,         -- retell_agent_id: set after Retell agent is provisioned
  NULL,         -- twilio_phone_number: set after Twilio number is purchased
  'Love our service? Tell your neighbors! Comfort Pro HVAC serves all of Central Austin. Call or text us for a free estimate.',
  '{
    "missed_call_delay_minutes": 5,
    "after_hours_sms_enabled": true,
    "escalation_phone": "+15125550100",
    "max_retry_attempts": 3,
    "emergency_urgency_keyword": "urgent"
  }',
  '{}'
)
ON CONFLICT (tenant_id) DO NOTHING;

-- ────────────────────────────────────────────────────────────────────────────
-- §5  Business hours
-- ────────────────────────────────────────────────────────────────────────────
-- day_of_week: 0 = Sunday … 6 = Saturday
-- Closed days store is_closed = true; open_time / close_time are still present
-- so the dashboard can render a consistent weekly grid.

INSERT INTO business_hours (tenant_id, day_of_week, open_time, close_time, is_closed)
VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 0, '08:00', '18:00', true),   -- Sunday: closed
  ('aaaaaaaa-0000-0000-0000-000000000001', 1, '08:00', '18:00', false),  -- Monday
  ('aaaaaaaa-0000-0000-0000-000000000001', 2, '08:00', '18:00', false),  -- Tuesday
  ('aaaaaaaa-0000-0000-0000-000000000001', 3, '08:00', '18:00', false),  -- Wednesday
  ('aaaaaaaa-0000-0000-0000-000000000001', 4, '08:00', '18:00', false),  -- Thursday
  ('aaaaaaaa-0000-0000-0000-000000000001', 5, '08:00', '18:00', false),  -- Friday
  ('aaaaaaaa-0000-0000-0000-000000000001', 6, '09:00', '14:00', false)   -- Saturday
ON CONFLICT (tenant_id, day_of_week) DO NOTHING;

-- ────────────────────────────────────────────────────────────────────────────
-- §6  Holiday closures
-- ────────────────────────────────────────────────────────────────────────────

INSERT INTO holiday_closures (tenant_id, date, name, is_recurring)
VALUES
  -- Federal holiday: recurs every July 4
  ('aaaaaaaa-0000-0000-0000-000000000001', '2026-07-04', 'Independence Day',           true),
  -- One-time internal closure
  ('aaaaaaaa-0000-0000-0000-000000000001', '2026-08-14', 'Annual Company Training Day', false)
ON CONFLICT (tenant_id, date) DO NOTHING;

-- ────────────────────────────────────────────────────────────────────────────
-- §7  Service areas  (zip codes near 78701 Austin TX)
-- ────────────────────────────────────────────────────────────────────────────

INSERT INTO service_areas (tenant_id, zip_code)
VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', '78702'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '78703'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '78704'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '78705'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '78731')
ON CONFLICT (tenant_id, zip_code) DO NOTHING;

-- ────────────────────────────────────────────────────────────────────────────
-- §8  Services
-- ────────────────────────────────────────────────────────────────────────────

INSERT INTO services (id, tenant_id, name, duration_minutes, buffer_minutes, is_active, is_inquiry_only)
VALUES
  ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'AC Repair',            90,  15, true, false),
  ('dddddddd-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Furnace Installation', 180, 30, true, false),
  ('dddddddd-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'Annual Maintenance',   60,  15, true, false),
  ('dddddddd-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'Emergency Callout',    90,  0,  true, false),
  ('dddddddd-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'Diagnostic',           45,  15, true, false),
  ('dddddddd-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001', 'Heat Pump Installation', 240, 30, true, false)
ON CONFLICT (id) DO NOTHING;

-- ────────────────────────────────────────────────────────────────────────────
-- §9  Message templates
-- ────────────────────────────────────────────────────────────────────────────
-- Variables use {{name}} syntax; the send_message tool interpolates them at
-- send time from the contact / appointment / tenant context.

INSERT INTO message_templates (id, tenant_id, slug, channel, body)
VALUES
  (
    'eeeeeeee-0000-0000-0000-000000000001',
    'aaaaaaaa-0000-0000-0000-000000000001',
    'confirmation_sms', 'sms',
    'Hi {{first_name}}, your {{service_name}} with Comfort Pro HVAC is confirmed for {{date}} at {{time}}. Questions? Call {{business_phone}}. Reply STOP to opt out.'
  ),
  (
    'eeeeeeee-0000-0000-0000-000000000002',
    'aaaaaaaa-0000-0000-0000-000000000001',
    'reminder_24h_sms', 'sms',
    'Reminder: Your {{service_name}} appointment is tomorrow at {{time}}. Reply C to confirm or call {{business_phone}} to reschedule. Reply STOP to opt out.'
  ),
  (
    'eeeeeeee-0000-0000-0000-000000000003',
    'aaaaaaaa-0000-0000-0000-000000000001',
    'reminder_2h_sms', 'sms',
    'Your Comfort Pro HVAC technician is on the way for your {{service_name}} and will arrive in approximately 2 hours. Reply STOP to opt out.'
  ),
  (
    'eeeeeeee-0000-0000-0000-000000000004',
    'aaaaaaaa-0000-0000-0000-000000000001',
    'review_request_sms', 'sms',
    'Hi {{first_name}}, thank you for choosing Comfort Pro HVAC! How was your experience? We''d love a review: {{review_link}} Reply STOP to opt out.'
  ),
  (
    'eeeeeeee-0000-0000-0000-000000000005',
    'aaaaaaaa-0000-0000-0000-000000000001',
    'sms_fallback', 'sms',
    'We missed your call at Comfort Pro HVAC! A team member will follow up shortly. For urgent HVAC emergencies call {{business_phone}}. Reply STOP to opt out.'
  ),
  (
    'eeeeeeee-0000-0000-0000-000000000006',
    'aaaaaaaa-0000-0000-0000-000000000001',
    'answer_sms', 'sms',
    'From Comfort Pro HVAC, here is the information you asked about: {{answer}} Reply STOP to opt out, HELP for help.'
  )
ON CONFLICT (tenant_id, slug, channel) DO NOTHING;

-- ────────────────────────────────────────────────────────────────────────────
-- §10  Workflows
-- ────────────────────────────────────────────────────────────────────────────
-- steps: ordered list of actions the workflow runner schedules as jobs.
--   delay_minutes > 0  → fire N minutes after the trigger event.
--   delay_minutes < 0  → fire N minutes before the anchor event (anchor field).
-- stop_conditions: the workflow runner cancels pending steps on any listed event.

INSERT INTO workflows (id, tenant_id, name, trigger, steps, stop_conditions, is_active)
VALUES
  (
    'ffffffff-0000-0000-0000-000000000001',
    'aaaaaaaa-0000-0000-0000-000000000001',
    'Appointment Confirmation Chain',
    'appointment_booked',
    '[
      {
        "step": 1,
        "type": "send_message",
        "template_slug": "confirmation_sms",
        "channel": "sms",
        "delay_minutes": 0
      },
      {
        "step": 2,
        "type": "send_message",
        "template_slug": "reminder_24h_sms",
        "channel": "sms",
        "delay_minutes": -1440,
        "anchor": "appointment_start"
      },
      {
        "step": 3,
        "type": "send_message",
        "template_slug": "reminder_2h_sms",
        "channel": "sms",
        "delay_minutes": -120,
        "anchor": "appointment_start"
      }
    ]'::jsonb,
    '[
      {"event": "appointment_cancelled"},
      {"event": "appointment_rescheduled"}
    ]'::jsonb,
    true
  ),
  (
    'ffffffff-0000-0000-0000-000000000002',
    'aaaaaaaa-0000-0000-0000-000000000001',
    'Missed Call Follow-up',
    'missed_call',
    '[
      {
        "step": 1,
        "type": "send_message",
        "template_slug": "sms_fallback",
        "channel": "sms",
        "delay_minutes": 5
      },
      {
        "step": 2,
        "type": "send_message",
        "template_slug": "review_request_sms",
        "channel": "sms",
        "delay_minutes": 1440
      }
    ]'::jsonb,
    '[
      {"event": "inbound_call_received"},
      {"event": "appointment_booked"}
    ]'::jsonb,
    true
  )
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- ============================================================================
-- Verification: expected row counts per seeded table
-- ============================================================================
-- Expected: tenants=1, tenant_users=3, tenant_settings=1, business_hours=7,
--           holiday_closures=2, service_areas=5, services=5,
--           message_templates=6, workflows=2

SELECT 'tenants'            AS seeded_table, COUNT(*) AS rows FROM tenants            WHERE id        = 'aaaaaaaa-0000-0000-0000-000000000001'
UNION ALL
SELECT 'tenant_users',      COUNT(*) FROM tenant_users      WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
UNION ALL
SELECT 'tenant_settings',   COUNT(*) FROM tenant_settings   WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
UNION ALL
SELECT 'business_hours',    COUNT(*) FROM business_hours    WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
UNION ALL
SELECT 'holiday_closures',  COUNT(*) FROM holiday_closures  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
UNION ALL
SELECT 'service_areas',     COUNT(*) FROM service_areas     WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
UNION ALL
SELECT 'services',          COUNT(*) FROM services          WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
UNION ALL
SELECT 'message_templates', COUNT(*) FROM message_templates WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
UNION ALL
SELECT 'workflows',         COUNT(*) FROM workflows         WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
ORDER BY seeded_table;
