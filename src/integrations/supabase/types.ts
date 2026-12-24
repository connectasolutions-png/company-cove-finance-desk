export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      cf_ai_agent_config: {
        Row: {
          agent_name: string
          auto_create_leads: boolean
          auto_send_pix_copy: boolean
          auto_sync_context: boolean
          enabled: boolean
          fallback_human_message: string
          greeting_message: string
          id: string
          model: string
          openai_key_ciphertext: string
          openai_key_last4: string
          system_prompt: string
          temperature: number
          tone: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          agent_name?: string
          auto_create_leads?: boolean
          auto_send_pix_copy?: boolean
          auto_sync_context?: boolean
          enabled?: boolean
          fallback_human_message?: string
          greeting_message?: string
          id?: string
          model?: string
          openai_key_ciphertext?: string
          openai_key_last4?: string
          system_prompt?: string
          temperature?: number
          tone?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          agent_name?: string
          auto_create_leads?: boolean
          auto_send_pix_copy?: boolean
          auto_sync_context?: boolean
          enabled?: boolean
          fallback_human_message?: string
          greeting_message?: string
          id?: string
          model?: string
          openai_key_ciphertext?: string
          openai_key_last4?: string
          system_prompt?: string
          temperature?: number
          tone?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_ai_agent_config_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_appointments: {
        Row: {
          client_id: string | null
          created_at: string
          description: string
          duration_minutes: number
          id: string
          lead_id: string | null
          location: string
          reminder_sent_at: string | null
          reminder_whatsapp: boolean
          scheduled_at: string
          status: string
          title: string
          type: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          created_at?: string
          description?: string
          duration_minutes?: number
          id?: string
          lead_id?: string | null
          location?: string
          reminder_sent_at?: string | null
          reminder_whatsapp?: boolean
          scheduled_at: string
          status?: string
          title: string
          type?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          client_id?: string | null
          created_at?: string
          description?: string
          duration_minutes?: number
          id?: string
          lead_id?: string | null
          location?: string
          reminder_sent_at?: string | null
          reminder_whatsapp?: boolean
          scheduled_at?: string
          status?: string
          title?: string
          type?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_appointments_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_appointments_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "cf_leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_appointments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_audit_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          metadata: NonNullable<Json>
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type: string
          id?: string
          metadata?: NonNullable<Json>
          workspace_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_audit_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_charges: {
        Row: {
          amount_cents: number
          attachment_url: string
          auto_send_whatsapp: boolean
          charge_code: string
          client_id: string
          created_at: string
          description: string
          due_date: string
          id: string
          installment_number: number
          installment_total: number
          mp_external_reference: string | null
          mp_last_checked_at: string | null
          mp_payment_id: string | null
          mp_status_detail: string | null
          notes: string
          paid_at: string | null
          payment_confirmed_whatsapp_sent_at: string | null
          payment_method: string
          pix_expires_at: string | null
          pix_qr_code: string
          pix_qr_code_base64: string
          pix_ticket_url: string
          status: string
          title: string
          updated_at: string
          whatsapp_send_count: number
          whatsapp_sent_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          attachment_url?: string
          auto_send_whatsapp?: boolean
          charge_code: string
          client_id: string
          created_at?: string
          description?: string
          due_date: string
          id?: string
          installment_number?: number
          installment_total?: number
          mp_external_reference?: string | null
          mp_last_checked_at?: string | null
          mp_payment_id?: string | null
          mp_status_detail?: string | null
          notes?: string
          paid_at?: string | null
          payment_confirmed_whatsapp_sent_at?: string | null
          payment_method?: string
          pix_expires_at?: string | null
          pix_qr_code?: string
          pix_qr_code_base64?: string
          pix_ticket_url?: string
          status?: string
          title: string
          updated_at?: string
          whatsapp_send_count?: number
          whatsapp_sent_at?: string | null
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          attachment_url?: string
          auto_send_whatsapp?: boolean
          charge_code?: string
          client_id?: string
          created_at?: string
          description?: string
          due_date?: string
          id?: string
          installment_number?: number
          installment_total?: number
          mp_external_reference?: string | null
          mp_last_checked_at?: string | null
          mp_payment_id?: string | null
          mp_status_detail?: string | null
          notes?: string
          paid_at?: string | null
          payment_confirmed_whatsapp_sent_at?: string | null
          payment_method?: string
          pix_expires_at?: string | null
          pix_qr_code?: string
          pix_qr_code_base64?: string
          pix_ticket_url?: string
          status?: string
          title?: string
          updated_at?: string
          whatsapp_send_count?: number
          whatsapp_sent_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_charges_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_charges_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_clients: {
        Row: {
          address: string
          avatar_url: string
          city: string
          company_name: string
          cpf_ciphertext: string | null
          cpf_digits_hash: string | null
          cpf_masked: string
          created_at: string
          document_url: string
          email: string
          id: string
          name: string
          notes: string
          phone_raw: string
          phone_sanitized: string
          status: string
          tags: string[]
          total_billed_cents: number
          total_paid_cents: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          avatar_url?: string
          city?: string
          company_name?: string
          cpf_ciphertext?: string | null
          cpf_digits_hash?: string | null
          cpf_masked?: string
          created_at?: string
          document_url?: string
          email?: string
          id?: string
          name: string
          notes?: string
          phone_raw: string
          phone_sanitized: string
          status?: string
          tags?: string[]
          total_billed_cents?: number
          total_paid_cents?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          address?: string
          avatar_url?: string
          city?: string
          company_name?: string
          cpf_ciphertext?: string | null
          cpf_digits_hash?: string | null
          cpf_masked?: string
          created_at?: string
          document_url?: string
          email?: string
          id?: string
          name?: string
          notes?: string
          phone_raw?: string
          phone_sanitized?: string
          status?: string
          tags?: string[]
          total_billed_cents?: number
          total_paid_cents?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_clients_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_conversation_sessions: {
        Row: {
          handoff_to_human: boolean
          id: string
          messages: NonNullable<Json>
          phone_sanitized: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          handoff_to_human?: boolean
          id?: string
          messages?: NonNullable<Json>
          phone_sanitized: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          handoff_to_human?: boolean
          id?: string
          messages?: NonNullable<Json>
          phone_sanitized?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_conversation_sessions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_evolution_config: {
        Row: {
          antiban_enabled: boolean
          api_key_ciphertext: string
          api_key_last4: string
          api_version: string
          auth_token_ciphertext: string
          auto_on_appointment_reminder: boolean
          auto_on_charge_created: boolean
          auto_on_due_reminder: boolean
          auto_on_overdue: boolean
          auto_on_payment_confirmed: boolean
          base_url: string
          batch_pause_sec: number
          batch_size: number
          connection_status: string
          daily_limit: number
          dedup_window_hours: number
          delay_max_sec: number
          delay_min_sec: number
          hourly_limit: number
          id: string
          last_checked_at: string | null
          last_error: string | null
          quiet_end_hour: number
          quiet_hours_enabled: boolean
          quiet_start_hour: number
          revision: number
          selected_instance: string
          simulate_typing: boolean
          spintax_enabled: boolean
          tpl_appointment_reminder: string
          tpl_charge_pix: string
          tpl_due_reminder: string
          tpl_overdue_notice: string
          tpl_payment_confirmed: string
          updated_at: string
          updated_by: string | null
          webhook_url: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          antiban_enabled?: boolean
          api_key_ciphertext?: string
          api_key_last4?: string
          api_version?: string
          auth_token_ciphertext?: string
          auto_on_appointment_reminder?: boolean
          auto_on_charge_created?: boolean
          auto_on_due_reminder?: boolean
          auto_on_overdue?: boolean
          auto_on_payment_confirmed?: boolean
          base_url?: string
          batch_pause_sec?: number
          batch_size?: number
          connection_status?: string
          daily_limit?: number
          dedup_window_hours?: number
          delay_max_sec?: number
          delay_min_sec?: number
          hourly_limit?: number
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          quiet_end_hour?: number
          quiet_hours_enabled?: boolean
          quiet_start_hour?: number
          revision?: number
          selected_instance?: string
          simulate_typing?: boolean
          spintax_enabled?: boolean
          tpl_appointment_reminder?: string
          tpl_charge_pix?: string
          tpl_due_reminder?: string
          tpl_overdue_notice?: string
          tpl_payment_confirmed?: string
          updated_at?: string
          updated_by?: string | null
          webhook_url?: string
          workspace_id: string
        }
        Update: {
          antiban_enabled?: boolean
          api_key_ciphertext?: string
          api_key_last4?: string
          api_version?: string
          auth_token_ciphertext?: string
          auto_on_appointment_reminder?: boolean
          auto_on_charge_created?: boolean
          auto_on_due_reminder?: boolean
          auto_on_overdue?: boolean
          auto_on_payment_confirmed?: boolean
          base_url?: string
          batch_pause_sec?: number
          batch_size?: number
          connection_status?: string
          daily_limit?: number
          dedup_window_hours?: number
          delay_max_sec?: number
          delay_min_sec?: number
          hourly_limit?: number
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          quiet_end_hour?: number
          quiet_hours_enabled?: boolean
          quiet_start_hour?: number
          revision?: number
          selected_instance?: string
          simulate_typing?: boolean
          spintax_enabled?: boolean
          tpl_appointment_reminder?: string
          tpl_charge_pix?: string
          tpl_due_reminder?: string
          tpl_overdue_notice?: string
          tpl_payment_confirmed?: string
          updated_at?: string
          updated_by?: string | null
          webhook_url?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_evolution_config_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_knowledge_base: {
        Row: {
          category: string
          content: string
          created_at: string
          id: string
          is_active: boolean
          title: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          content: string
          created_at?: string
          id?: string
          is_active?: boolean
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          category?: string
          content?: string
          created_at?: string
          id?: string
          is_active?: boolean
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_knowledge_base_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_leads: {
        Row: {
          client_id: string | null
          company: string
          created_at: string
          email: string
          estimated_value_cents: number
          id: string
          name: string
          next_follow_up: string | null
          notes: string
          phone_raw: string
          phone_sanitized: string
          source: string
          stage: string
          temperature: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          company?: string
          created_at?: string
          email?: string
          estimated_value_cents?: number
          id?: string
          name: string
          next_follow_up?: string | null
          notes?: string
          phone_raw?: string
          phone_sanitized?: string
          source?: string
          stage?: string
          temperature?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          client_id?: string | null
          company?: string
          created_at?: string
          email?: string
          estimated_value_cents?: number
          id?: string
          name?: string
          next_follow_up?: string | null
          notes?: string
          phone_raw?: string
          phone_sanitized?: string
          source?: string
          stage?: string
          temperature?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_leads_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_leads_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_messages: {
        Row: {
          antiban_reason: string | null
          attempts: number
          charge_id: string | null
          client_id: string | null
          created_at: string
          delay_applied_ms: number
          direction: string
          error_detail: string | null
          event_type: string
          id: string
          instance_name: string
          media_sent: boolean
          message: string
          phone_sanitized: string
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          antiban_reason?: string | null
          attempts?: number
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          delay_applied_ms?: number
          direction?: string
          error_detail?: string | null
          event_type?: string
          id?: string
          instance_name?: string
          media_sent?: boolean
          message: string
          phone_sanitized: string
          status?: string
          workspace_id: string
        }
        Update: {
          antiban_reason?: string | null
          attempts?: number
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          delay_applied_ms?: number
          direction?: string
          error_detail?: string | null
          event_type?: string
          id?: string
          instance_name?: string
          media_sent?: boolean
          message?: string
          phone_sanitized?: string
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_messages_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_messages_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_messages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_mp_credentials: {
        Row: {
          access_token_ciphertext: string
          access_token_last4: string
          created_at: string
          environment: string
          id: string
          mp_user_id: string
          pix_enabled: boolean
          public_key: string
          updated_at: string
          updated_by: string | null
          webhook_secret_ciphertext: string | null
          webhook_secret_last4: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          access_token_ciphertext?: string
          access_token_last4?: string
          created_at?: string
          environment?: string
          id?: string
          mp_user_id?: string
          pix_enabled?: boolean
          public_key?: string
          updated_at?: string
          updated_by?: string | null
          webhook_secret_ciphertext?: string | null
          webhook_secret_last4?: string | null
          workspace_id: string
        }
        Update: {
          access_token_ciphertext?: string
          access_token_last4?: string
          created_at?: string
          environment?: string
          id?: string
          mp_user_id?: string
          pix_enabled?: boolean
          public_key?: string
          updated_at?: string
          updated_by?: string | null
          webhook_secret_ciphertext?: string | null
          webhook_secret_last4?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_mp_credentials_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_mp_credentials_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_platform_audit_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_user_id?: string | null
        }
        Relationships: []
      }
      cf_platform_evolution_config: {
        Row: {
          api_key_ciphertext: string
          api_version: string
          auth_token_ciphertext: string
          base_url: string
          connection_status: string
          id: string
          last_checked_at: string | null
          last_error: string | null
          revision: number
          selected_instance: string
          updated_at: string
          updated_by: string | null
          webhook_url: string
        }
        ComputedFields: never
        Insert: {
          api_key_ciphertext?: string
          api_version?: string
          auth_token_ciphertext?: string
          base_url?: string
          connection_status?: string
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          revision?: number
          selected_instance?: string
          updated_at?: string
          updated_by?: string | null
          webhook_url?: string
        }
        Update: {
          api_key_ciphertext?: string
          api_version?: string
          auth_token_ciphertext?: string
          base_url?: string
          connection_status?: string
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          revision?: number
          selected_instance?: string
          updated_at?: string
          updated_by?: string | null
          webhook_url?: string
        }
        Relationships: []
      }
      cf_platform_plans: {
        Row: {
          active: boolean
          client_limit: number | null
          created_at: string
          id: string
          member_limit: number | null
          monthly_message_limit: number | null
          monthly_price_cents: number
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          client_limit?: number | null
          created_at?: string
          id?: string
          member_limit?: number | null
          monthly_message_limit?: number | null
          monthly_price_cents?: number
          name: string
        }
        Update: {
          active?: boolean
          client_limit?: number | null
          created_at?: string
          id?: string
          member_limit?: number | null
          monthly_message_limit?: number | null
          monthly_price_cents?: number
          name?: string
        }
        Relationships: []
      }
      cf_platform_settings: {
        Row: {
          id: string
          platform_notice: string
          support_email: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          platform_notice?: string
          support_email?: string
          updated_at?: string
        }
        Update: {
          id?: string
          platform_notice?: string
          support_email?: string
          updated_at?: string
        }
        Relationships: []
      }
      cf_transactions: {
        Row: {
          amount_cents: number
          attachment_url: string
          category: string
          charge_id: string | null
          client_id: string | null
          created_at: string
          description: string
          id: string
          notes: string
          occurred_at: string
          payment_method: string
          status: string
          type: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          attachment_url?: string
          category?: string
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          description: string
          id?: string
          notes?: string
          occurred_at?: string
          payment_method?: string
          status?: string
          type: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          attachment_url?: string
          category?: string
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          description?: string
          id?: string
          notes?: string
          occurred_at?: string
          payment_method?: string
          status?: string
          type?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_transactions_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_transactions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_transactions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_workflows: {
        Row: {
          edges: NonNullable<Json>
          id: string
          is_active: boolean
          name: string
          nodes: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          edges?: NonNullable<Json>
          id?: string
          is_active?: boolean
          name?: string
          nodes?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          edges?: NonNullable<Json>
          id?: string
          is_active?: boolean
          name?: string
          nodes?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_workflows_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_workspace_members: {
        Row: {
          created_at: string
          display_name: string
          id: string
          role: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          id?: string
          role?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          role?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_workspace_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_workspace_subscriptions: {
        Row: {
          ends_at: string | null
          id: string
          plan_id: string
          starts_at: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          ends_at?: string | null
          id?: string
          plan_id: string
          starts_at?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          ends_at?: string | null
          id?: string
          plan_id?: string
          starts_at?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_workspace_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "cf_platform_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_workspace_subscriptions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_workspaces: {
        Row: {
          address: string
          auto_remind_days_after: number
          auto_remind_days_before: number
          auto_remind_on_due: boolean
          created_at: string
          document_cnpj: string
          email: string
          id: string
          logo_url: string
          name: string
          owner_user_id: string
          phone: string
          pix_key_label: string
          slug: string
          updated_at: string
          webhook_secret: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          auto_remind_days_after?: number
          auto_remind_days_before?: number
          auto_remind_on_due?: boolean
          created_at?: string
          document_cnpj?: string
          email?: string
          id?: string
          logo_url?: string
          name: string
          owner_user_id: string
          phone?: string
          pix_key_label?: string
          slug: string
          updated_at?: string
          webhook_secret?: string
        }
        Update: {
          address?: string
          auto_remind_days_after?: number
          auto_remind_days_before?: number
          auto_remind_on_due?: boolean
          created_at?: string
          document_cnpj?: string
          email?: string
          id?: string
          logo_url?: string
          name?: string
          owner_user_id?: string
          phone?: string
          pix_key_label?: string
          slug?: string
          updated_at?: string
          webhook_secret?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_workspaces_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string
          created_at: string
          display_name: string
          id: string
          preferences: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string
          created_at?: string
          display_name?: string
          id: string
          preferences?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          avatar_url?: string
          created_at?: string
          display_name?: string
          id?: string
          preferences?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cf_admin_company_usage: { Args: { company: string }; Returns: Json }
      cf_admin_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      cf_apply_mp_payment_status: {
        Args: {
          p_amount_cents?: number
          p_charge_id: string
          p_mp_payment_id?: string
          p_mp_status: string
          p_mp_status_detail?: string
          p_next_status: string
          p_source?: string
        }
        Returns: {
          amount_cents: number
          attachment_url: string
          auto_send_whatsapp: boolean
          charge_code: string
          client_id: string
          created_at: string
          description: string
          due_date: string
          id: string
          installment_number: number
          installment_total: number
          mp_external_reference: string | null
          mp_last_checked_at: string | null
          mp_payment_id: string | null
          mp_status_detail: string | null
          notes: string
          paid_at: string | null
          payment_confirmed_whatsapp_sent_at: string | null
          payment_method: string
          pix_expires_at: string | null
          pix_qr_code: string
          pix_qr_code_base64: string
          pix_ticket_url: string
          status: string
          title: string
          updated_at: string
          whatsapp_send_count: number
          whatsapp_sent_at: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "cf_charges"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cf_bootstrap_workspace: {
        Args: { display_name: string; workspace_name: string }
        Returns: Json
      }
      cf_claim_payment_confirmed_whatsapp: {
        Args: { p_charge_id: string }
        Returns: boolean
      }
      cf_grant_global_admin: { Args: { target: string }; Returns: undefined }
      cf_user_workspace_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "global_admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["global_admin"],
    },
  },
} as const
