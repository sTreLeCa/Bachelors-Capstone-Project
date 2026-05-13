// ── Status enumerations ────────────────────────────────────────────────────────

export const URGENCY_LEVELS = ['routine', 'urgent', 'emergency'] as const;
export type UrgencyLevel = (typeof URGENCY_LEVELS)[number];

export const LEAD_STATUSES = ['new', 'qualified', 'booked', 'closed'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const APPOINTMENT_STATUSES = ['confirmed', 'cancelled', 'completed', 'no_show'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const SYNC_STATUSES = ['pending', 'synced', 'sync_failed'] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export const MESSAGE_CHANNELS = ['sms', 'email'] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

// ── Entity interfaces ──────────────────────────────────────────────────────────

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  timezone: string; // IANA tz, e.g. "America/Chicago"
  referral_message: string | null;
  created_at: string;
}

export interface Contact {
  id: string;
  tenant_id: string;
  phone_number: string; // E.164
  full_name: string | null;
  address: string | null;
  email: string | null;
  do_not_book: boolean;
  created_at: string;
}

export interface Lead {
  id: string;
  tenant_id: string;
  contact_id: string | null;
  status: LeadStatus;
  problem: string;
  urgency: UrgencyLevel;
  sentiment: string | null;
  intent: string | null;
  created_at: string;
}

export interface Appointment {
  id: string;
  tenant_id: string;
  contact_id: string;
  lead_id: string | null;
  service_id: string;
  start_time: string; // TIMESTAMPTZ as ISO string
  end_time: string;
  status: AppointmentStatus;
  sync_status: SyncStatus;
  notes: string | null;
  created_at: string;
}

export interface Service {
  id: string;
  tenant_id: string;
  name: string;
  duration_minutes: number;
  buffer_minutes: number;
  is_inquiry_only: boolean;
  created_at: string;
}

export interface ServiceArea {
  id: string;
  tenant_id: string;
  zip_code: string;
  created_at: string;
}
