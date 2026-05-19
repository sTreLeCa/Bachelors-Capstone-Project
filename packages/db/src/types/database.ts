export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      accounts: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          tenant_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          tenant_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'accounts_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      appointments: {
        Row: {
          cancellation_reason: string | null;
          cancelled_at: string | null;
          contact_id: string;
          created_at: string;
          end_time: string;
          id: string;
          job_id: string | null;
          lead_id: string | null;
          notes: string | null;
          service_id: string;
          start_time: string;
          status: string;
          sync_status: string;
          tenant_id: string;
        };
        Insert: {
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          contact_id: string;
          created_at?: string;
          end_time: string;
          id?: string;
          job_id?: string | null;
          lead_id?: string | null;
          notes?: string | null;
          service_id: string;
          start_time: string;
          status?: string;
          sync_status?: string;
          tenant_id: string;
        };
        Update: {
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          contact_id?: string;
          created_at?: string;
          end_time?: string;
          id?: string;
          job_id?: string | null;
          lead_id?: string | null;
          notes?: string | null;
          service_id?: string;
          start_time?: string;
          status?: string;
          sync_status?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'appointments_lead_fk';
            columns: ['tenant_id', 'lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'appointments_tenant_id_contact_id_fkey';
            columns: ['tenant_id', 'contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'appointments_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'appointments_tenant_id_job_id_fkey';
            columns: ['tenant_id', 'job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'appointments_tenant_id_service_id_fkey';
            columns: ['tenant_id', 'service_id'];
            isOneToOne: false;
            referencedRelation: 'services';
            referencedColumns: ['tenant_id', 'id'];
          },
        ];
      };
      audit_events: {
        Row: {
          action: string;
          actor: string;
          call_id: string | null;
          created_at: string;
          entity_id: string | null;
          entity_type: string | null;
          id: string;
          metadata: Json | null;
          tenant_id: string;
          trace_id: string | null;
        };
        Insert: {
          action: string;
          actor: string;
          call_id?: string | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          metadata?: Json | null;
          tenant_id: string;
          trace_id?: string | null;
        };
        Update: {
          action?: string;
          actor?: string;
          call_id?: string | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          metadata?: Json | null;
          tenant_id?: string;
          trace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'audit_events_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      business_hours: {
        Row: {
          close_time: string;
          created_at: string;
          day_of_week: number;
          id: string;
          is_closed: boolean;
          open_time: string;
          tenant_id: string;
        };
        Insert: {
          close_time: string;
          created_at?: string;
          day_of_week: number;
          id?: string;
          is_closed?: boolean;
          open_time: string;
          tenant_id: string;
        };
        Update: {
          close_time?: string;
          created_at?: string;
          day_of_week?: number;
          id?: string;
          is_closed?: boolean;
          open_time?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'business_hours_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      call_transcripts: {
        Row: {
          call_id: string;
          created_at: string;
          id: string;
          intent: string | null;
          sentiment: string | null;
          summary: string | null;
          tenant_id: string;
          transcript: Json | null;
        };
        Insert: {
          call_id: string;
          created_at?: string;
          id?: string;
          intent?: string | null;
          sentiment?: string | null;
          summary?: string | null;
          tenant_id: string;
          transcript?: Json | null;
        };
        Update: {
          call_id?: string;
          created_at?: string;
          id?: string;
          intent?: string | null;
          sentiment?: string | null;
          summary?: string | null;
          tenant_id?: string;
          transcript?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: 'call_transcripts_tenant_id_call_id_fkey';
            columns: ['tenant_id', 'call_id'];
            isOneToOne: true;
            referencedRelation: 'calls';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'call_transcripts_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      calls: {
        Row: {
          contact_id: string | null;
          created_at: string;
          duration_seconds: number | null;
          id: string;
          retell_call_id: string | null;
          status: string;
          tenant_id: string;
        };
        Insert: {
          contact_id?: string | null;
          created_at?: string;
          duration_seconds?: number | null;
          id?: string;
          retell_call_id?: string | null;
          status?: string;
          tenant_id: string;
        };
        Update: {
          contact_id?: string | null;
          created_at?: string;
          duration_seconds?: number | null;
          id?: string;
          retell_call_id?: string | null;
          status?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'calls_tenant_id_contact_id_fkey';
            columns: ['tenant_id', 'contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'calls_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      contacts: {
        Row: {
          account_id: string | null;
          address: string | null;
          created_at: string;
          do_not_book: boolean;
          email: string | null;
          first_name: string | null;
          full_name: string | null;
          id: string;
          last_name: string | null;
          phone_number: string;
          tenant_id: string;
          zip_code: string | null;
        };
        Insert: {
          account_id?: string | null;
          address?: string | null;
          created_at?: string;
          do_not_book?: boolean;
          email?: string | null;
          first_name?: string | null;
          full_name?: string | null;
          id?: string;
          last_name?: string | null;
          phone_number: string;
          tenant_id: string;
          zip_code?: string | null;
        };
        Update: {
          account_id?: string | null;
          address?: string | null;
          created_at?: string;
          do_not_book?: boolean;
          email?: string | null;
          first_name?: string | null;
          full_name?: string | null;
          id?: string;
          last_name?: string | null;
          phone_number?: string;
          tenant_id?: string;
          zip_code?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'contacts_tenant_id_account_id_fkey';
            columns: ['tenant_id', 'account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'contacts_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      entity_tags: {
        Row: {
          created_at: string;
          entity_id: string;
          entity_type: string;
          id: string;
          tag_id: string;
          tenant_id: string;
        };
        Insert: {
          created_at?: string;
          entity_id: string;
          entity_type: string;
          id?: string;
          tag_id: string;
          tenant_id: string;
        };
        Update: {
          created_at?: string;
          entity_id?: string;
          entity_type?: string;
          id?: string;
          tag_id?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'entity_tags_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'entity_tags_tenant_id_tag_id_fkey';
            columns: ['tenant_id', 'tag_id'];
            isOneToOne: false;
            referencedRelation: 'tags';
            referencedColumns: ['tenant_id', 'id'];
          },
        ];
      };
      holiday_closures: {
        Row: {
          created_at: string;
          date: string;
          id: string;
          is_recurring: boolean;
          name: string;
          tenant_id: string;
        };
        Insert: {
          created_at?: string;
          date: string;
          id?: string;
          is_recurring?: boolean;
          name: string;
          tenant_id: string;
        };
        Update: {
          created_at?: string;
          date?: string;
          id?: string;
          is_recurring?: boolean;
          name?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'holiday_closures_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      idempotency_keys: {
        Row: {
          created_at: string;
          expires_at: string;
          key: string;
          response: Json;
          tenant_id: string;
        };
        Insert: {
          created_at?: string;
          expires_at?: string;
          key: string;
          response: Json;
          tenant_id: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          key?: string;
          response?: Json;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'idempotency_keys_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      jobs: {
        Row: {
          contact_id: string;
          created_at: string;
          id: string;
          lead_id: string;
          status: string;
          tenant_id: string;
        };
        Insert: {
          contact_id: string;
          created_at?: string;
          id?: string;
          lead_id: string;
          status?: string;
          tenant_id: string;
        };
        Update: {
          contact_id?: string;
          created_at?: string;
          id?: string;
          lead_id?: string;
          status?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'jobs_tenant_id_contact_id_fkey';
            columns: ['tenant_id', 'contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'jobs_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'jobs_tenant_id_lead_id_fkey';
            columns: ['tenant_id', 'lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['tenant_id', 'id'];
          },
        ];
      };
      kb_chunks: {
        Row: {
          chunk_index: number;
          chunk_text: string;
          created_at: string;
          document_id: string;
          embedding: string;
          id: string;
          metadata: Json;
          tenant_id: string;
        };
        Insert: {
          chunk_index: number;
          chunk_text: string;
          created_at?: string;
          document_id: string;
          embedding: string;
          id?: string;
          metadata?: Json;
          tenant_id: string;
        };
        Update: {
          chunk_index?: number;
          chunk_text?: string;
          created_at?: string;
          document_id?: string;
          embedding?: string;
          id?: string;
          metadata?: Json;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'kb_chunks_tenant_id_document_id_fkey';
            columns: ['tenant_id', 'document_id'];
            isOneToOne: false;
            referencedRelation: 'kb_documents';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'kb_chunks_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      kb_documents: {
        Row: {
          created_at: string;
          id: string;
          metadata: Json;
          status: string;
          storage_path: string;
          tenant_id: string;
          title: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          metadata?: Json;
          status?: string;
          storage_path: string;
          tenant_id: string;
          title: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          metadata?: Json;
          status?: string;
          storage_path?: string;
          tenant_id?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'kb_documents_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      leads: {
        Row: {
          contact_id: string;
          created_at: string;
          id: string;
          intent: string | null;
          problem: string | null;
          sentiment: string | null;
          status: string;
          tenant_id: string;
          urgency: string | null;
        };
        Insert: {
          contact_id: string;
          created_at?: string;
          id?: string;
          intent?: string | null;
          problem?: string | null;
          sentiment?: string | null;
          status?: string;
          tenant_id: string;
          urgency?: string | null;
        };
        Update: {
          contact_id?: string;
          created_at?: string;
          id?: string;
          intent?: string | null;
          problem?: string | null;
          sentiment?: string | null;
          status?: string;
          tenant_id?: string;
          urgency?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'leads_tenant_id_contact_id_fkey';
            columns: ['tenant_id', 'contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'leads_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      message_templates: {
        Row: {
          body: string;
          channel: string;
          created_at: string;
          id: string;
          slug: string;
          tenant_id: string;
        };
        Insert: {
          body: string;
          channel: string;
          created_at?: string;
          id?: string;
          slug: string;
          tenant_id: string;
        };
        Update: {
          body?: string;
          channel?: string;
          created_at?: string;
          id?: string;
          slug?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'message_templates_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      messages: {
        Row: {
          attempts: number;
          body: string;
          channel: string;
          contact_id: string;
          created_at: string;
          id: string;
          provider_response: Json | null;
          status: string;
          template_id: string | null;
          tenant_id: string;
        };
        Insert: {
          attempts?: number;
          body: string;
          channel: string;
          contact_id: string;
          created_at?: string;
          id?: string;
          provider_response?: Json | null;
          status?: string;
          template_id?: string | null;
          tenant_id: string;
        };
        Update: {
          attempts?: number;
          body?: string;
          channel?: string;
          contact_id?: string;
          created_at?: string;
          id?: string;
          provider_response?: Json | null;
          status?: string;
          template_id?: string | null;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'messages_tenant_id_contact_id_fkey';
            columns: ['tenant_id', 'contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'messages_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_tenant_id_template_id_fkey';
            columns: ['tenant_id', 'template_id'];
            isOneToOne: false;
            referencedRelation: 'message_templates';
            referencedColumns: ['tenant_id', 'id'];
          },
        ];
      };
      notes: {
        Row: {
          author_id: string | null;
          body: string;
          created_at: string;
          entity_id: string;
          entity_type: string;
          id: string;
          tenant_id: string;
        };
        Insert: {
          author_id?: string | null;
          body: string;
          created_at?: string;
          entity_id: string;
          entity_type: string;
          id?: string;
          tenant_id: string;
        };
        Update: {
          author_id?: string | null;
          body?: string;
          created_at?: string;
          entity_id?: string;
          entity_type?: string;
          id?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notes_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      scheduled_jobs: {
        Row: {
          attempts: number;
          created_at: string;
          due_at: string;
          id: string;
          job_type: string;
          last_error: string | null;
          max_attempts: number;
          payload: Json;
          status: string;
          tenant_id: string;
          workflow_run_id: string | null;
        };
        Insert: {
          attempts?: number;
          created_at?: string;
          due_at: string;
          id?: string;
          job_type: string;
          last_error?: string | null;
          max_attempts?: number;
          payload?: Json;
          status?: string;
          tenant_id: string;
          workflow_run_id?: string | null;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          due_at?: string;
          id?: string;
          job_type?: string;
          last_error?: string | null;
          max_attempts?: number;
          payload?: Json;
          status?: string;
          tenant_id?: string;
          workflow_run_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'scheduled_jobs_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scheduled_jobs_tenant_id_workflow_run_id_fkey';
            columns: ['tenant_id', 'workflow_run_id'];
            isOneToOne: false;
            referencedRelation: 'workflow_runs';
            referencedColumns: ['tenant_id', 'id'];
          },
        ];
      };
      service_areas: {
        Row: {
          created_at: string;
          id: string;
          tenant_id: string;
          zip_code: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          tenant_id: string;
          zip_code: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          tenant_id?: string;
          zip_code?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'service_areas_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      services: {
        Row: {
          buffer_minutes: number;
          created_at: string;
          duration_minutes: number;
          id: string;
          is_active: boolean;
          is_inquiry_only: boolean;
          name: string;
          tenant_id: string;
        };
        Insert: {
          buffer_minutes?: number;
          created_at?: string;
          duration_minutes: number;
          id?: string;
          is_active?: boolean;
          is_inquiry_only?: boolean;
          name: string;
          tenant_id: string;
        };
        Update: {
          buffer_minutes?: number;
          created_at?: string;
          duration_minutes?: number;
          id?: string;
          is_active?: boolean;
          is_inquiry_only?: boolean;
          name?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'services_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      tags: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          tenant_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          tenant_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tags_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      tasks: {
        Row: {
          assignee_id: string | null;
          created_at: string;
          due_at: string | null;
          entity_id: string | null;
          entity_type: string | null;
          id: string;
          status: string;
          tenant_id: string;
          title: string;
        };
        Insert: {
          assignee_id?: string | null;
          created_at?: string;
          due_at?: string | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          status?: string;
          tenant_id: string;
          title: string;
        };
        Update: {
          assignee_id?: string | null;
          created_at?: string;
          due_at?: string | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          status?: string;
          tenant_id?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tasks_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      tenant_settings: {
        Row: {
          after_hours_policy: string;
          booking_rules: Json;
          calendar_config: Json;
          created_at: string;
          escalation_rules: Json;
          id: string;
          notification_config: Json;
          recording_enabled: boolean;
          referral_message: string | null;
          retell_agent_id: string | null;
          tenant_id: string;
          twilio_phone_number: string | null;
        };
        Insert: {
          after_hours_policy?: string;
          booking_rules?: Json;
          calendar_config?: Json;
          created_at?: string;
          escalation_rules?: Json;
          id?: string;
          notification_config?: Json;
          recording_enabled?: boolean;
          referral_message?: string | null;
          retell_agent_id?: string | null;
          tenant_id: string;
          twilio_phone_number?: string | null;
        };
        Update: {
          after_hours_policy?: string;
          booking_rules?: Json;
          calendar_config?: Json;
          created_at?: string;
          escalation_rules?: Json;
          id?: string;
          notification_config?: Json;
          recording_enabled?: boolean;
          referral_message?: string | null;
          retell_agent_id?: string | null;
          tenant_id?: string;
          twilio_phone_number?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'tenant_settings_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: true;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      tenant_users: {
        Row: {
          created_at: string;
          id: string;
          role: string;
          tenant_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role: string;
          tenant_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: string;
          tenant_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tenant_users_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      tenants: {
        Row: {
          address: string | null;
          created_at: string;
          id: string;
          name: string;
          phone: string | null;
          slug: string;
          timezone: string;
        };
        Insert: {
          address?: string | null;
          created_at?: string;
          id?: string;
          name: string;
          phone?: string | null;
          slug: string;
          timezone?: string;
        };
        Update: {
          address?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
          phone?: string | null;
          slug?: string;
          timezone?: string;
        };
        Relationships: [];
      };
      workflow_runs: {
        Row: {
          created_at: string;
          entity_id: string;
          entity_type: string;
          id: string;
          status: string;
          tenant_id: string;
          workflow_id: string;
        };
        Insert: {
          created_at?: string;
          entity_id: string;
          entity_type: string;
          id?: string;
          status?: string;
          tenant_id: string;
          workflow_id: string;
        };
        Update: {
          created_at?: string;
          entity_id?: string;
          entity_type?: string;
          id?: string;
          status?: string;
          tenant_id?: string;
          workflow_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'workflow_runs_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'workflow_runs_tenant_id_workflow_id_fkey';
            columns: ['tenant_id', 'workflow_id'];
            isOneToOne: false;
            referencedRelation: 'workflows';
            referencedColumns: ['tenant_id', 'id'];
          },
        ];
      };
      workflows: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          steps: Json;
          stop_conditions: Json;
          tenant_id: string;
          trigger: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          steps?: Json;
          stop_conditions?: Json;
          tenant_id: string;
          trigger: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          steps?: Json;
          stop_conditions?: Json;
          tenant_id?: string;
          trigger?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'workflows_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema['Enums']
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
