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
      cf_access_audit_logs: {
        Row: {
          action: string
          actor_id: string
          actor_type: string
          created_at: string
          id: string
          ip_hash: string
          metadata: NonNullable<Json>
          outcome: string
          resource: string
          resource_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string
          actor_id?: string
          actor_type?: string
          created_at?: string
          id?: string
          ip_hash?: string
          metadata?: NonNullable<Json>
          outcome?: string
          resource?: string
          resource_id?: string
          workspace_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          actor_type?: string
          created_at?: string
          id?: string
          ip_hash?: string
          metadata?: NonNullable<Json>
          outcome?: string
          resource?: string
          resource_id?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_access_audit_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_account_categories: {
        Row: {
          color: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          kind: string
          name: string
          parent_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name: string
          parent_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          parent_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_account_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "cf_account_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_account_categories_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_activity_log: {
        Row: {
          action: string
          actor_email: string
          actor_name: string
          actor_user_id: string | null
          created_at: string
          entity_id: string
          entity_label: string
          entity_type: string
          id: string
          metadata: NonNullable<Json>
          summary: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string
          actor_name?: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string
          entity_label?: string
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
          summary?: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_email?: string
          actor_name?: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string
          entity_label?: string
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
          summary?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_activity_log_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_admin_access_logs: {
        Row: {
          actor_user_id: string
          created_at: string
          id: string
          justification: string
          scope: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id: string
          created_at?: string
          id?: string
          justification: string
          scope?: string
          workspace_id?: string | null
        }
        Update: {
          actor_user_id?: string
          created_at?: string
          id?: string
          justification?: string
          scope?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_admin_access_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_admin_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          created_at: string
          dedupe_key: string
          detail: string
          id: string
          kind: string
          severity: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string
          dedupe_key: string
          detail?: string
          id?: string
          kind?: string
          severity?: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string
          dedupe_key?: string
          detail?: string
          id?: string
          kind?: string
          severity?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      cf_admin_company_actions: {
        Row: {
          action: string
          actor_user_id: string
          context: NonNullable<Json>
          created_at: string
          id: string
          reason: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id: string
          context?: NonNullable<Json>
          created_at?: string
          id?: string
          reason?: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string
          context?: NonNullable<Json>
          created_at?: string
          id?: string
          reason?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_admin_company_actions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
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
      cf_ai_financial_insights: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          model: string
          payload: NonNullable<Json>
          period_end: string | null
          period_start: string | null
          provider: string
          summary: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          model?: string
          payload?: NonNullable<Json>
          period_end?: string | null
          period_start?: string | null
          provider?: string
          summary?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          model?: string
          payload?: NonNullable<Json>
          period_end?: string | null
          period_start?: string | null
          provider?: string
          summary?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_ai_financial_insights_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_ai_insights: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          created_by: string | null
          criteria: string
          filters: NonNullable<Json>
          id: string
          kind: string
          model: string
          period_end: string | null
          period_start: string | null
          title: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          criteria?: string
          filters?: NonNullable<Json>
          id?: string
          kind: string
          model?: string
          period_end?: string | null
          period_start?: string | null
          title?: string
          workspace_id: string
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          criteria?: string
          filters?: NonNullable<Json>
          id?: string
          kind?: string
          model?: string
          period_end?: string | null
          period_start?: string | null
          title?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_ai_insights_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_ai_provider_config: {
        Row: {
          api_key_ciphertext: string
          api_key_last4: string
          cache_ttl_minutes: number
          consent_granted: boolean
          consent_granted_at: string | null
          consent_granted_by: string | null
          consent_version: string
          enabled: boolean
          fallback_api_key_ciphertext: string
          fallback_api_key_last4: string
          fallback_enabled: boolean
          fallback_model: string
          fallback_provider: string
          feature_limits: NonNullable<Json>
          generative_assistant_enabled: boolean
          input_cost_per_1m_cents: number
          last_verified_at: string | null
          last_verified_message: string
          last_verified_status: string
          model: string
          monthly_limit_cents: number
          monthly_request_limit: number
          output_cost_per_1m_cents: number
          provider: string
          updated_at: string
          updated_by: string | null
          whatsapp_agent_enabled: boolean
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          api_key_ciphertext?: string
          api_key_last4?: string
          cache_ttl_minutes?: number
          consent_granted?: boolean
          consent_granted_at?: string | null
          consent_granted_by?: string | null
          consent_version?: string
          enabled?: boolean
          fallback_api_key_ciphertext?: string
          fallback_api_key_last4?: string
          fallback_enabled?: boolean
          fallback_model?: string
          fallback_provider?: string
          feature_limits?: NonNullable<Json>
          generative_assistant_enabled?: boolean
          input_cost_per_1m_cents?: number
          last_verified_at?: string | null
          last_verified_message?: string
          last_verified_status?: string
          model?: string
          monthly_limit_cents?: number
          monthly_request_limit?: number
          output_cost_per_1m_cents?: number
          provider?: string
          updated_at?: string
          updated_by?: string | null
          whatsapp_agent_enabled?: boolean
          workspace_id: string
        }
        Update: {
          api_key_ciphertext?: string
          api_key_last4?: string
          cache_ttl_minutes?: number
          consent_granted?: boolean
          consent_granted_at?: string | null
          consent_granted_by?: string | null
          consent_version?: string
          enabled?: boolean
          fallback_api_key_ciphertext?: string
          fallback_api_key_last4?: string
          fallback_enabled?: boolean
          fallback_model?: string
          fallback_provider?: string
          feature_limits?: NonNullable<Json>
          generative_assistant_enabled?: boolean
          input_cost_per_1m_cents?: number
          last_verified_at?: string | null
          last_verified_message?: string
          last_verified_status?: string
          model?: string
          monthly_limit_cents?: number
          monthly_request_limit?: number
          output_cost_per_1m_cents?: number
          provider?: string
          updated_at?: string
          updated_by?: string | null
          whatsapp_agent_enabled?: boolean
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_ai_provider_config_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_ai_provider_health: {
        Row: {
          checked_at: string
          http_status: number | null
          id: string
          latency_ms: number | null
          message: string
          model: string
          ok: boolean
          provider: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          http_status?: number | null
          id?: string
          latency_ms?: number | null
          message?: string
          model?: string
          ok?: boolean
          provider: string
          workspace_id: string
        }
        Update: {
          checked_at?: string
          http_status?: number | null
          id?: string
          latency_ms?: number | null
          message?: string
          model?: string
          ok?: boolean
          provider?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_ai_provider_health_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_ai_request_locks: {
        Row: {
          created_at: string
          expires_at: string
          lock_key: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          lock_key: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          lock_key?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_ai_request_locks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_ai_usage_logs: {
        Row: {
          cache_key: string
          completion_tokens: number
          consent_version: string
          created_at: string
          created_by: string | null
          data_sent_summary: NonNullable<Json>
          error_message: string
          estimated_cost_cents: number
          feature: string
          id: string
          latency_ms: number
          model: string
          prompt_tokens: number
          provider: string
          request_hash: string
          status: string
          total_tokens: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          cache_key?: string
          completion_tokens?: number
          consent_version?: string
          created_at?: string
          created_by?: string | null
          data_sent_summary?: NonNullable<Json>
          error_message?: string
          estimated_cost_cents?: number
          feature?: string
          id?: string
          latency_ms?: number
          model?: string
          prompt_tokens?: number
          provider?: string
          request_hash?: string
          status?: string
          total_tokens?: number
          workspace_id: string
        }
        Update: {
          cache_key?: string
          completion_tokens?: number
          consent_version?: string
          created_at?: string
          created_by?: string | null
          data_sent_summary?: NonNullable<Json>
          error_message?: string
          estimated_cost_cents?: number
          feature?: string
          id?: string
          latency_ms?: number
          model?: string
          prompt_tokens?: number
          provider?: string
          request_hash?: string
          status?: string
          total_tokens?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_ai_usage_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_antifraud_alerts: {
        Row: {
          action_taken: string
          charge_id: string | null
          client_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          message: string
          review_note: string
          reviewed_at: string | null
          reviewed_by: string | null
          rule_key: string
          severity: string
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action_taken?: string
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          message?: string
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          rule_key: string
          severity?: string
          status?: string
          workspace_id: string
        }
        Update: {
          action_taken?: string
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          message?: string
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          rule_key?: string
          severity?: string
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_antifraud_alerts_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_antifraud_alerts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_antifraud_alerts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_antifraud_blocks: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_name: string
          id: string
          reason: string
          release_reason: string
          released_at: string | null
          released_by: string | null
          scope: string
          status: string
          target_key: string
          target_label: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string
          id?: string
          reason?: string
          release_reason?: string
          released_at?: string | null
          released_by?: string | null
          scope?: string
          status?: string
          target_key: string
          target_label?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string
          id?: string
          reason?: string
          release_reason?: string
          released_at?: string | null
          released_by?: string | null
          scope?: string
          status?: string
          target_key?: string
          target_label?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_antifraud_blocks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_api_idempotency_keys: {
        Row: {
          api_key_id: string | null
          created_at: string
          id: string
          idempotency_key: string
          method: string
          path: string
          response_body: NonNullable<Json>
          status_code: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          api_key_id?: string | null
          created_at?: string
          id?: string
          idempotency_key: string
          method?: string
          path?: string
          response_body?: NonNullable<Json>
          status_code?: number
          workspace_id: string
        }
        Update: {
          api_key_id?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string
          method?: string
          path?: string
          response_body?: NonNullable<Json>
          status_code?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_api_idempotency_keys_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "cf_api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_api_idempotency_keys_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_api_key_usage: {
        Row: {
          api_key_id: string | null
          created_at: string
          id: string
          method: string
          path: string
          status_code: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          api_key_id?: string | null
          created_at?: string
          id?: string
          method?: string
          path?: string
          status_code?: number
          workspace_id: string
        }
        Update: {
          api_key_id?: string | null
          created_at?: string
          id?: string
          method?: string
          path?: string
          status_code?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_api_key_usage_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "cf_api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_api_key_usage_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_api_keys: {
        Row: {
          api_version: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          rate_limit_per_min: number
          request_count: number
          revoked_at: string | null
          revoked_by: string | null
          scopes: string[]
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          api_version?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          key_hash: string
          key_prefix?: string
          last_used_at?: string | null
          name: string
          rate_limit_per_min?: number
          request_count?: number
          revoked_at?: string | null
          revoked_by?: string | null
          scopes?: string[]
          workspace_id: string
        }
        Update: {
          api_version?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          rate_limit_per_min?: number
          request_count?: number
          revoked_at?: string | null
          revoked_by?: string | null
          scopes?: string[]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_api_keys_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_api_versions: {
        Row: {
          changelog: string
          released_at: string
          status: string
          version: string
        }
        ComputedFields: never
        Insert: {
          changelog?: string
          released_at?: string
          status?: string
          version: string
        }
        Update: {
          changelog?: string
          released_at?: string
          status?: string
          version?: string
        }
        Relationships: []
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
      cf_automation_controls: {
        Row: {
          id: string
          paused: boolean
          paused_at: string | null
          paused_by: string | null
          reason: string
          resumed_at: string | null
          resumed_by: string | null
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          paused?: boolean
          paused_at?: string | null
          paused_by?: string | null
          reason?: string
          resumed_at?: string | null
          resumed_by?: string | null
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          id?: string
          paused?: boolean
          paused_at?: string | null
          paused_by?: string | null
          reason?: string
          resumed_at?: string | null
          resumed_by?: string | null
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_automation_controls_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_automation_runs: {
        Row: {
          actor_user_id: string | null
          created_at: string
          details: NonNullable<Json>
          duration_ms: number
          failed: number
          id: string
          processed: number
          sent: number
          skipped: number
          trigger: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          duration_ms?: number
          failed?: number
          id?: string
          processed?: number
          sent?: number
          skipped?: number
          trigger?: string
          workspace_id: string
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          duration_ms?: number
          failed?: number
          id?: string
          processed?: number
          sent?: number
          skipped?: number
          trigger?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_automation_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_backup_checks: {
        Row: {
          backup_source: string
          check_kind: string
          checked_at: string
          checked_by: string | null
          created_at: string
          evidence: NonNullable<Json>
          frequency: string
          id: string
          next_check_at: string | null
          notes: string
          responsible: string
          retention_days: number | null
          status: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          backup_source?: string
          check_kind: string
          checked_at?: string
          checked_by?: string | null
          created_at?: string
          evidence?: NonNullable<Json>
          frequency?: string
          id?: string
          next_check_at?: string | null
          notes?: string
          responsible?: string
          retention_days?: number | null
          status?: string
          workspace_id?: string | null
        }
        Update: {
          backup_source?: string
          check_kind?: string
          checked_at?: string
          checked_by?: string | null
          created_at?: string
          evidence?: NonNullable<Json>
          frequency?: string
          id?: string
          next_check_at?: string | null
          notes?: string
          responsible?: string
          retention_days?: number | null
          status?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_backup_checks_checked_by_fkey"
            columns: ["checked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_backup_checks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_backup_restore_tests: {
        Row: {
          authorized_by: string
          backup_source: string
          created_at: string
          destination_environment: string
          environment: string
          evidence: NonNullable<Json>
          executed_at: string
          executed_by: string | null
          id: string
          integrity_result: string
          notes: string
          problems: string
          restore_point_at: string | null
          restored_counts: NonNullable<Json>
          rpo_minutes: number | null
          rto_minutes: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          authorized_by?: string
          backup_source?: string
          created_at?: string
          destination_environment?: string
          environment?: string
          evidence?: NonNullable<Json>
          executed_at?: string
          executed_by?: string | null
          id?: string
          integrity_result?: string
          notes?: string
          problems?: string
          restore_point_at?: string | null
          restored_counts?: NonNullable<Json>
          rpo_minutes?: number | null
          rto_minutes?: number | null
          status?: string
        }
        Update: {
          authorized_by?: string
          backup_source?: string
          created_at?: string
          destination_environment?: string
          environment?: string
          evidence?: NonNullable<Json>
          executed_at?: string
          executed_by?: string | null
          id?: string
          integrity_result?: string
          notes?: string
          problems?: string
          restore_point_at?: string | null
          restored_counts?: NonNullable<Json>
          rpo_minutes?: number | null
          rto_minutes?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_backup_restore_tests_executed_by_fkey"
            columns: ["executed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_backup_secret_registry: {
        Row: {
          last_verified_at: string | null
          notes: string
          purpose: string
          recovery_procedure: string
          rotation_owner: string
          secret_name: string
          status: string
          storage_location: string
          updated_at: string
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          last_verified_at?: string | null
          notes?: string
          purpose?: string
          recovery_procedure?: string
          rotation_owner?: string
          secret_name: string
          status?: string
          storage_location?: string
          updated_at?: string
          verified_by?: string | null
        }
        Update: {
          last_verified_at?: string | null
          notes?: string
          purpose?: string
          recovery_procedure?: string
          rotation_owner?: string
          secret_name?: string
          status?: string
          storage_location?: string
          updated_at?: string
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_backup_secret_registry_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_bank_accounts: {
        Row: {
          account_number: string
          account_type: string
          agency: string
          bank_code: string
          bank_name: string
          created_at: string
          created_by: string | null
          currency: string
          id: string
          initial_balance_cents: number
          initial_balance_date: string
          is_active: boolean
          name: string
          notes: string
          open_finance_connection_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_number?: string
          account_type?: string
          agency?: string
          bank_code?: string
          bank_name?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          initial_balance_cents?: number
          initial_balance_date?: string
          is_active?: boolean
          name: string
          notes?: string
          open_finance_connection_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          account_number?: string
          account_type?: string
          agency?: string
          bank_code?: string
          bank_name?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          initial_balance_cents?: number
          initial_balance_date?: string
          is_active?: boolean
          name?: string
          notes?: string
          open_finance_connection_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_bank_accounts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_bank_import_previews: {
        Row: {
          already_reconciled_count: number
          bank_account_id: string | null
          bank_code: string
          bank_name: string
          created_at: string
          created_by: string | null
          duplicate_count: number
          file_hash: string
          filename: string
          format: string
          id: string
          imported_at: string | null
          imported_statement_id: string | null
          layout: string
          line_errors: NonNullable<Json>
          movements: NonNullable<Json>
          purpose: string
          rejected_count: number
          status: string
          total_lines: number
          valid_count: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          already_reconciled_count?: number
          bank_account_id?: string | null
          bank_code?: string
          bank_name?: string
          created_at?: string
          created_by?: string | null
          duplicate_count?: number
          file_hash?: string
          filename?: string
          format?: string
          id?: string
          imported_at?: string | null
          imported_statement_id?: string | null
          layout?: string
          line_errors?: NonNullable<Json>
          movements?: NonNullable<Json>
          purpose?: string
          rejected_count?: number
          status?: string
          total_lines?: number
          valid_count?: number
          workspace_id: string
        }
        Update: {
          already_reconciled_count?: number
          bank_account_id?: string | null
          bank_code?: string
          bank_name?: string
          created_at?: string
          created_by?: string | null
          duplicate_count?: number
          file_hash?: string
          filename?: string
          format?: string
          id?: string
          imported_at?: string | null
          imported_statement_id?: string | null
          layout?: string
          line_errors?: NonNullable<Json>
          movements?: NonNullable<Json>
          purpose?: string
          rejected_count?: number
          status?: string
          total_lines?: number
          valid_count?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_bank_import_previews_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "cf_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_bank_import_previews_imported_statement_id_fkey"
            columns: ["imported_statement_id"]
            isOneToOne: false
            referencedRelation: "cf_bank_statements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_bank_import_previews_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_bank_movements: {
        Row: {
          amount_cents: number
          balance_after_cents: number | null
          bank_account_id: string
          bank_reference: string
          barcode: string
          charge_reference: string
          created_at: string
          description: string
          direction: string
          document: string
          end_to_end_id: string
          external_id: string
          fingerprint: string
          id: string
          kind: string
          match_confidence: number
          match_reason: string
          matched_charge_id: string | null
          matched_transaction_id: string | null
          movement_date: string
          nosso_numero: string
          notes: string
          raw: NonNullable<Json>
          reconciled_at: string | null
          reconciled_by: string | null
          statement_id: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          balance_after_cents?: number | null
          bank_account_id: string
          bank_reference?: string
          barcode?: string
          charge_reference?: string
          created_at?: string
          description?: string
          direction: string
          document?: string
          end_to_end_id?: string
          external_id?: string
          fingerprint: string
          id?: string
          kind?: string
          match_confidence?: number
          match_reason?: string
          matched_charge_id?: string | null
          matched_transaction_id?: string | null
          movement_date: string
          nosso_numero?: string
          notes?: string
          raw?: NonNullable<Json>
          reconciled_at?: string | null
          reconciled_by?: string | null
          statement_id?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          balance_after_cents?: number | null
          bank_account_id?: string
          bank_reference?: string
          barcode?: string
          charge_reference?: string
          created_at?: string
          description?: string
          direction?: string
          document?: string
          end_to_end_id?: string
          external_id?: string
          fingerprint?: string
          id?: string
          kind?: string
          match_confidence?: number
          match_reason?: string
          matched_charge_id?: string | null
          matched_transaction_id?: string | null
          movement_date?: string
          nosso_numero?: string
          notes?: string
          raw?: NonNullable<Json>
          reconciled_at?: string | null
          reconciled_by?: string | null
          statement_id?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_bank_movements_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "cf_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_bank_movements_matched_charge_id_fkey"
            columns: ["matched_charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_bank_movements_matched_transaction_id_fkey"
            columns: ["matched_transaction_id"]
            isOneToOne: false
            referencedRelation: "cf_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_bank_movements_statement_id_fkey"
            columns: ["statement_id"]
            isOneToOne: false
            referencedRelation: "cf_bank_statements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_bank_movements_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_bank_reconciliation_history: {
        Row: {
          action: string
          actor_user_id: string | null
          charge_id: string | null
          created_at: string
          id: string
          movement_id: string | null
          new_status: string
          previous_status: string
          reason: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          charge_id?: string | null
          created_at?: string
          id?: string
          movement_id?: string | null
          new_status?: string
          previous_status?: string
          reason?: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          charge_id?: string | null
          created_at?: string
          id?: string
          movement_id?: string | null
          new_status?: string
          previous_status?: string
          reason?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_bank_reconciliation_history_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_bank_reconciliation_history_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: false
            referencedRelation: "cf_bank_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_bank_reconciliation_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_bank_statements: {
        Row: {
          bank_account_id: string
          bank_code: string
          bank_name: string
          created_at: string
          created_by: string | null
          duplicate_rows: number
          error: string
          error_rows: number
          file_hash: string
          file_name: string
          file_purpose: string
          id: string
          imported_rows: number
          layout: string
          line_errors: NonNullable<Json>
          period_end: string | null
          period_start: string | null
          source: string
          status: string
          total_rows: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          bank_account_id: string
          bank_code?: string
          bank_name?: string
          created_at?: string
          created_by?: string | null
          duplicate_rows?: number
          error?: string
          error_rows?: number
          file_hash?: string
          file_name?: string
          file_purpose?: string
          id?: string
          imported_rows?: number
          layout?: string
          line_errors?: NonNullable<Json>
          period_end?: string | null
          period_start?: string | null
          source: string
          status?: string
          total_rows?: number
          workspace_id: string
        }
        Update: {
          bank_account_id?: string
          bank_code?: string
          bank_name?: string
          created_at?: string
          created_by?: string | null
          duplicate_rows?: number
          error?: string
          error_rows?: number
          file_hash?: string
          file_name?: string
          file_purpose?: string
          id?: string
          imported_rows?: number
          layout?: string
          line_errors?: NonNullable<Json>
          period_end?: string | null
          period_start?: string | null
          source?: string
          status?: string
          total_rows?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_bank_statements_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "cf_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_bank_statements_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_budget_history: {
        Row: {
          action: string
          actor_user_id: string | null
          budget_id: string
          changes: NonNullable<Json>
          created_at: string
          id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          budget_id: string
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          budget_id?: string
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_budget_history_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "cf_budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_budget_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_budget_lines: {
        Row: {
          alert_pct: number
          budget_id: string
          category: string
          cost_center_id: string | null
          created_at: string
          id: string
          kind: string
          planned_cents: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          alert_pct?: number
          budget_id: string
          category?: string
          cost_center_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          planned_cents?: number
          workspace_id: string
        }
        Update: {
          alert_pct?: number
          budget_id?: string
          category?: string
          cost_center_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          planned_cents?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_budget_lines_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "cf_budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_budget_lines_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cf_cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_budget_lines_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_budget_rule_settings: {
        Row: {
          category_overrides: NonNullable<Json>
          created_at: string
          income_target_cents: number
          needs_pct: number
          notes: string
          savings_pct: number
          updated_at: string
          updated_by: string | null
          wants_pct: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category_overrides?: NonNullable<Json>
          created_at?: string
          income_target_cents?: number
          needs_pct?: number
          notes?: string
          savings_pct?: number
          updated_at?: string
          updated_by?: string | null
          wants_pct?: number
          workspace_id: string
        }
        Update: {
          category_overrides?: NonNullable<Json>
          created_at?: string
          income_target_cents?: number
          needs_pct?: number
          notes?: string
          savings_pct?: number
          updated_at?: string
          updated_by?: string | null
          wants_pct?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_budget_rule_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_budgets: {
        Row: {
          closed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          notes: string
          parent_budget_id: string | null
          period_end: string
          period_start: string
          period_type: string
          status: string
          updated_at: string
          version: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          notes?: string
          parent_budget_id?: string | null
          period_end: string
          period_start: string
          period_type?: string
          status?: string
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          notes?: string
          parent_budget_id?: string | null
          period_end?: string
          period_start?: string
          period_type?: string
          status?: string
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_budgets_parent_budget_id_fkey"
            columns: ["parent_budget_id"]
            isOneToOne: false
            referencedRelation: "cf_budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_budgets_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_charge_history: {
        Row: {
          action: string
          actor_user_id: string | null
          changes: NonNullable<Json>
          charge_id: string
          created_at: string
          id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          changes?: NonNullable<Json>
          charge_id: string
          created_at?: string
          id?: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          changes?: NonNullable<Json>
          charge_id?: string
          created_at?: string
          id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_charge_history_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_charge_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_charge_payments: {
        Row: {
          amount_cents: number
          charge_id: string
          client_id: string | null
          confirmed_by: string | null
          created_at: string
          id: string
          method: string
          notes: string
          paid_at: string
          receipt_path: string
          receipt_url: string
          reviewed_at: string | null
          reviewed_by: string | null
          source: string
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          charge_id: string
          client_id?: string | null
          confirmed_by?: string | null
          created_at?: string
          id?: string
          method?: string
          notes?: string
          paid_at?: string
          receipt_path?: string
          receipt_url?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string
          status?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          charge_id?: string
          client_id?: string | null
          confirmed_by?: string | null
          created_at?: string
          id?: string
          method?: string
          notes?: string
          paid_at?: string
          receipt_path?: string
          receipt_url?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_charge_payments_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_charge_payments_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_charge_payments_workspace_id_fkey"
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
          approved_discount_cents: number
          attachment_url: string
          auto_send_whatsapp: boolean
          boleto_barcode: string
          boleto_digitable_line: string
          boleto_pdf_url: string
          cancel_reason: string
          cancelled_at: string | null
          charge_code: string
          client_id: string
          confirmation_date: string | null
          confirmation_method: string
          confirmation_source: string
          confirmed_by: string | null
          confirmed_source: string
          contract_id: string | null
          created_at: string
          decline_reason: string
          description: string
          discount_pct: number
          discount_until: string | null
          due_date: string
          fine_pct: number
          id: string
          installment_number: number
          installment_total: number
          interest_pct_month: number
          mp_external_reference: string | null
          mp_fee_cents: number | null
          mp_fee_source: string
          mp_last_checked_at: string | null
          mp_net_amount_cents: number | null
          mp_payment_id: string | null
          mp_payment_method_detail: string
          mp_settlement_date: string | null
          mp_status_detail: string | null
          next_due_date: string | null
          notes: string
          paid_amount_cents: number
          paid_at: string | null
          payment_confirmed_whatsapp_sent_at: string | null
          payment_method: string
          pix_expires_at: string | null
          pix_last_regenerated_at: string | null
          pix_qr_code: string
          pix_qr_code_base64: string
          pix_regeneration_count: number
          pix_ticket_url: string
          portal_request_id: string | null
          portal_requests_enabled: boolean
          psp_key: string
          receipt_path: string
          receipt_url: string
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
          approved_discount_cents?: number
          attachment_url?: string
          auto_send_whatsapp?: boolean
          boleto_barcode?: string
          boleto_digitable_line?: string
          boleto_pdf_url?: string
          cancel_reason?: string
          cancelled_at?: string | null
          charge_code: string
          client_id: string
          confirmation_date?: string | null
          confirmation_method?: string
          confirmation_source?: string
          confirmed_by?: string | null
          confirmed_source?: string
          contract_id?: string | null
          created_at?: string
          decline_reason?: string
          description?: string
          discount_pct?: number
          discount_until?: string | null
          due_date: string
          fine_pct?: number
          id?: string
          installment_number?: number
          installment_total?: number
          interest_pct_month?: number
          mp_external_reference?: string | null
          mp_fee_cents?: number | null
          mp_fee_source?: string
          mp_last_checked_at?: string | null
          mp_net_amount_cents?: number | null
          mp_payment_id?: string | null
          mp_payment_method_detail?: string
          mp_settlement_date?: string | null
          mp_status_detail?: string | null
          next_due_date?: string | null
          notes?: string
          paid_amount_cents?: number
          paid_at?: string | null
          payment_confirmed_whatsapp_sent_at?: string | null
          payment_method?: string
          pix_expires_at?: string | null
          pix_last_regenerated_at?: string | null
          pix_qr_code?: string
          pix_qr_code_base64?: string
          pix_regeneration_count?: number
          pix_ticket_url?: string
          portal_request_id?: string | null
          portal_requests_enabled?: boolean
          psp_key?: string
          receipt_path?: string
          receipt_url?: string
          status?: string
          title: string
          updated_at?: string
          whatsapp_send_count?: number
          whatsapp_sent_at?: string | null
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          approved_discount_cents?: number
          attachment_url?: string
          auto_send_whatsapp?: boolean
          boleto_barcode?: string
          boleto_digitable_line?: string
          boleto_pdf_url?: string
          cancel_reason?: string
          cancelled_at?: string | null
          charge_code?: string
          client_id?: string
          confirmation_date?: string | null
          confirmation_method?: string
          confirmation_source?: string
          confirmed_by?: string | null
          confirmed_source?: string
          contract_id?: string | null
          created_at?: string
          decline_reason?: string
          description?: string
          discount_pct?: number
          discount_until?: string | null
          due_date?: string
          fine_pct?: number
          id?: string
          installment_number?: number
          installment_total?: number
          interest_pct_month?: number
          mp_external_reference?: string | null
          mp_fee_cents?: number | null
          mp_fee_source?: string
          mp_last_checked_at?: string | null
          mp_net_amount_cents?: number | null
          mp_payment_id?: string | null
          mp_payment_method_detail?: string
          mp_settlement_date?: string | null
          mp_status_detail?: string | null
          next_due_date?: string | null
          notes?: string
          paid_amount_cents?: number
          paid_at?: string | null
          payment_confirmed_whatsapp_sent_at?: string | null
          payment_method?: string
          pix_expires_at?: string | null
          pix_last_regenerated_at?: string | null
          pix_qr_code?: string
          pix_qr_code_base64?: string
          pix_regeneration_count?: number
          pix_ticket_url?: string
          portal_request_id?: string | null
          portal_requests_enabled?: boolean
          psp_key?: string
          receipt_path?: string
          receipt_url?: string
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
      cf_classification_history: {
        Row: {
          action: string
          actor_user_id: string | null
          changes: NonNullable<Json>
          created_at: string
          entity: string
          entity_id: string | null
          id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          changes?: NonNullable<Json>
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          changes?: NonNullable<Json>
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_classification_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_classification_rules: {
        Row: {
          category_id: string | null
          cost_center_id: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          kind: string
          match_field: string
          match_text: string
          priority: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          match_field?: string
          match_text: string
          priority?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          category_id?: string | null
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          match_field?: string
          match_text?: string
          priority?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_classification_rules_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "cf_account_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_classification_rules_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cf_cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_classification_rules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_client_contacts: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          description: string
          follow_up_at: string | null
          id: string
          kind: string
          occurred_at: string
          owner_user_id: string | null
          title: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          description?: string
          follow_up_at?: string | null
          id?: string
          kind?: string
          occurred_at?: string
          owner_user_id?: string | null
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          description?: string
          follow_up_at?: string | null
          id?: string
          kind?: string
          occurred_at?: string
          owner_user_id?: string | null
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_client_contacts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_client_contacts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_client_journey_history: {
        Row: {
          client_id: string
          created_at: string
          from_stage: string
          id: string
          moved_by: string | null
          note: string
          to_stage: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          from_stage?: string
          id?: string
          moved_by?: string | null
          note?: string
          to_stage: string
          workspace_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          from_stage?: string
          id?: string
          moved_by?: string | null
          note?: string
          to_stage?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_client_journey_history_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_client_journey_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_client_portal_access_logs: {
        Row: {
          action: string
          client_id: string
          created_at: string
          id: string
          token_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          client_id: string
          created_at?: string
          id?: string
          token_id?: string | null
          workspace_id: string
        }
        Update: {
          action?: string
          client_id?: string
          created_at?: string
          id?: string
          token_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_client_portal_access_logs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_client_portal_access_logs_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "cf_client_portal_tokens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_client_portal_access_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_client_portal_tokens: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          last_used_at: string | null
          revoked_at: string | null
          revoked_by: string | null
          token_ciphertext: string
          token_hash: string
          token_prefix: string
          use_count: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          token_ciphertext: string
          token_hash: string
          token_prefix?: string
          use_count?: number
          workspace_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          token_ciphertext?: string
          token_hash?: string
          token_prefix?: string
          use_count?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_client_portal_tokens_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_client_portal_tokens_workspace_id_fkey"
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
          churn_reason: string
          churned_at: string | null
          city: string
          cnpj_ciphertext: string | null
          cnpj_digits_hash: string | null
          cnpj_masked: string
          company_name: string
          complement: string
          contact_consent: boolean
          cpf_ciphertext: string | null
          cpf_digits_hash: string | null
          cpf_masked: string
          created_at: string
          document_url: string
          email: string
          id: string
          internal_notes: string
          last_contact_at: string | null
          lifecycle_stage: string
          name: string
          neighborhood: string
          notes: string
          owner_user_id: string | null
          person_type: string
          phone_raw: string
          phone_sanitized: string
          postal_code: string
          preferred_contact_period: string
          relationship_started_at: string | null
          state: string
          status: string
          tags: string[]
          total_billed_cents: number
          total_paid_cents: number
          updated_at: string
          whatsapp_opt_out: boolean
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          avatar_url?: string
          churn_reason?: string
          churned_at?: string | null
          city?: string
          cnpj_ciphertext?: string | null
          cnpj_digits_hash?: string | null
          cnpj_masked?: string
          company_name?: string
          complement?: string
          contact_consent?: boolean
          cpf_ciphertext?: string | null
          cpf_digits_hash?: string | null
          cpf_masked?: string
          created_at?: string
          document_url?: string
          email?: string
          id?: string
          internal_notes?: string
          last_contact_at?: string | null
          lifecycle_stage?: string
          name: string
          neighborhood?: string
          notes?: string
          owner_user_id?: string | null
          person_type?: string
          phone_raw: string
          phone_sanitized: string
          postal_code?: string
          preferred_contact_period?: string
          relationship_started_at?: string | null
          state?: string
          status?: string
          tags?: string[]
          total_billed_cents?: number
          total_paid_cents?: number
          updated_at?: string
          whatsapp_opt_out?: boolean
          workspace_id: string
        }
        Update: {
          address?: string
          avatar_url?: string
          churn_reason?: string
          churned_at?: string | null
          city?: string
          cnpj_ciphertext?: string | null
          cnpj_digits_hash?: string | null
          cnpj_masked?: string
          company_name?: string
          complement?: string
          contact_consent?: boolean
          cpf_ciphertext?: string | null
          cpf_digits_hash?: string | null
          cpf_masked?: string
          created_at?: string
          document_url?: string
          email?: string
          id?: string
          internal_notes?: string
          last_contact_at?: string | null
          lifecycle_stage?: string
          name?: string
          neighborhood?: string
          notes?: string
          owner_user_id?: string | null
          person_type?: string
          phone_raw?: string
          phone_sanitized?: string
          postal_code?: string
          preferred_contact_period?: string
          relationship_started_at?: string | null
          state?: string
          status?: string
          tags?: string[]
          total_billed_cents?: number
          total_paid_cents?: number
          updated_at?: string
          whatsapp_opt_out?: boolean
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
      cf_collection_campaign_items: {
        Row: {
          attempts: number
          campaign_id: string
          charge_id: string | null
          claimed_at: string | null
          client_id: string | null
          created_at: string
          dedupe_key: string
          id: string
          last_error: string
          message_id: string | null
          processed_at: string | null
          scheduled_for: string | null
          sent_at: string | null
          skip_reason: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          campaign_id: string
          charge_id?: string | null
          claimed_at?: string | null
          client_id?: string | null
          created_at?: string
          dedupe_key: string
          id?: string
          last_error?: string
          message_id?: string | null
          processed_at?: string | null
          scheduled_for?: string | null
          sent_at?: string | null
          skip_reason?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          campaign_id?: string
          charge_id?: string | null
          claimed_at?: string | null
          client_id?: string | null
          created_at?: string
          dedupe_key?: string
          id?: string
          last_error?: string
          message_id?: string | null
          processed_at?: string | null
          scheduled_for?: string | null
          sent_at?: string | null
          skip_reason?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_collection_campaign_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "cf_collection_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_collection_campaign_items_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_collection_campaign_items_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_collection_campaign_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_collection_campaigns: {
        Row: {
          activated_at: string | null
          activated_by: string | null
          approved_at: string | null
          approved_by: string | null
          channel: string
          created_at: string
          created_by: string | null
          id: string
          max_contacts: number
          name: string
          notes: string
          objective: string
          paused_at: string | null
          paused_by: string | null
          period_end: string
          period_start: string
          segment_key: string
          status: string
          strategy_id: string | null
          submitted_at: string | null
          submitted_by: string | null
          template_key: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          activated_by?: string | null
          approved_at?: string | null
          approved_by?: string | null
          channel?: string
          created_at?: string
          created_by?: string | null
          id?: string
          max_contacts?: number
          name: string
          notes?: string
          objective?: string
          paused_at?: string | null
          paused_by?: string | null
          period_end: string
          period_start: string
          segment_key?: string
          status?: string
          strategy_id?: string | null
          submitted_at?: string | null
          submitted_by?: string | null
          template_key?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          activated_at?: string | null
          activated_by?: string | null
          approved_at?: string | null
          approved_by?: string | null
          channel?: string
          created_at?: string
          created_by?: string | null
          id?: string
          max_contacts?: number
          name?: string
          notes?: string
          objective?: string
          paused_at?: string | null
          paused_by?: string | null
          period_end?: string
          period_start?: string
          segment_key?: string
          status?: string
          strategy_id?: string | null
          submitted_at?: string | null
          submitted_by?: string | null
          template_key?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_collection_campaigns_strategy_id_fkey"
            columns: ["strategy_id"]
            isOneToOne: false
            referencedRelation: "cf_collection_strategies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_collection_campaigns_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_collection_intel_events: {
        Row: {
          actor_user_id: string | null
          amount_cents: number
          channel: string
          charge_id: string | null
          client_id: string | null
          created_at: string
          event_type: string
          id: string
          metadata: NonNullable<Json>
          negotiation_id: string | null
          outcome: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          amount_cents?: number
          channel?: string
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          negotiation_id?: string | null
          outcome?: string
          workspace_id: string
        }
        Update: {
          actor_user_id?: string | null
          amount_cents?: number
          channel?: string
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          negotiation_id?: string | null
          outcome?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_collection_intel_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_collection_intel_settings: {
        Row: {
          created_at: string
          id: string
          partner_id: string | null
          settings: NonNullable<Json>
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          partner_id?: string | null
          settings?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          partner_id?: string | null
          settings?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_collection_intel_settings_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_collection_intel_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_collection_rules: {
        Row: {
          channel: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          offset_days: number
          send_time: string
          sort_order: number
          template_key: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          offset_days?: number
          send_time?: string
          sort_order?: number
          template_key?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          offset_days?: number
          send_time?: string
          sort_order?: number
          template_key?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_collection_rules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_collection_strategies: {
        Row: {
          allowed_days: number[]
          allowed_end: string
          allowed_start: string
          channels: string[]
          created_at: string
          created_by: string | null
          description: string
          id: string
          is_active: boolean
          max_contacts_per_charge: number
          max_contacts_per_week: number
          min_interval_hours: number
          name: string
          requires_human_review: boolean
          segment_key: string
          template_sequence: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          allowed_days?: number[]
          allowed_end?: string
          allowed_start?: string
          channels?: string[]
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          is_active?: boolean
          max_contacts_per_charge?: number
          max_contacts_per_week?: number
          min_interval_hours?: number
          name: string
          requires_human_review?: boolean
          segment_key: string
          template_sequence?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          allowed_days?: number[]
          allowed_end?: string
          allowed_start?: string
          channels?: string[]
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          is_active?: boolean
          max_contacts_per_charge?: number
          max_contacts_per_week?: number
          min_interval_hours?: number
          name?: string
          requires_human_review?: boolean
          segment_key?: string
          template_sequence?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_collection_strategies_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_comm_consents: {
        Row: {
          channel: string
          client_id: string | null
          created_at: string
          id: string
          ip_address: string
          reason: string
          recipient: string
          source: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          client_id?: string | null
          created_at?: string
          id?: string
          ip_address?: string
          reason?: string
          recipient?: string
          source?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          channel?: string
          client_id?: string | null
          created_at?: string
          id?: string
          ip_address?: string
          reason?: string
          recipient?: string
          source?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_comm_consents_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_comm_consents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_comm_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          message_id: string | null
          payload: NonNullable<Json>
          provider_event_id: string
          provider_key: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type?: string
          id?: string
          message_id?: string | null
          payload?: NonNullable<Json>
          provider_event_id?: string
          provider_key?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          message_id?: string | null
          payload?: NonNullable<Json>
          provider_event_id?: string
          provider_key?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_comm_events_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "cf_comm_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_comm_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_comm_messages: {
        Row: {
          attempts: number
          body: string
          campaign_id: string | null
          channel: string
          charge_id: string | null
          clicked_at: string | null
          client_id: string | null
          cost_cents: number
          created_at: string
          dedupe_key: string
          delivered_at: string | null
          direction: string
          error_detail: string
          event_type: string
          fallback_from: string
          id: string
          metadata: NonNullable<Json>
          opened_at: string | null
          provider_key: string
          provider_message_id: string
          recipient: string
          sent_at: string | null
          status: string
          subject: string
          template_key: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body?: string
          campaign_id?: string | null
          channel: string
          charge_id?: string | null
          clicked_at?: string | null
          client_id?: string | null
          cost_cents?: number
          created_at?: string
          dedupe_key?: string
          delivered_at?: string | null
          direction?: string
          error_detail?: string
          event_type?: string
          fallback_from?: string
          id?: string
          metadata?: NonNullable<Json>
          opened_at?: string | null
          provider_key?: string
          provider_message_id?: string
          recipient?: string
          sent_at?: string | null
          status?: string
          subject?: string
          template_key?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          body?: string
          campaign_id?: string | null
          channel?: string
          charge_id?: string | null
          clicked_at?: string | null
          client_id?: string | null
          cost_cents?: number
          created_at?: string
          dedupe_key?: string
          delivered_at?: string | null
          direction?: string
          error_detail?: string
          event_type?: string
          fallback_from?: string
          id?: string
          metadata?: NonNullable<Json>
          opened_at?: string | null
          provider_key?: string
          provider_message_id?: string
          recipient?: string
          sent_at?: string | null
          status?: string
          subject?: string
          template_key?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_comm_messages_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_comm_messages_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_comm_messages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_comm_providers: {
        Row: {
          channel: string
          config: NonNullable<Json>
          created_at: string
          credentials_ciphertext: string
          credentials_last4: string
          environment: string
          id: string
          is_default: boolean
          is_enabled: boolean
          last_error: string
          last_verified_at: string | null
          last_verified_message: string
          priority: number
          provider_key: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          config?: NonNullable<Json>
          created_at?: string
          credentials_ciphertext?: string
          credentials_last4?: string
          environment?: string
          id?: string
          is_default?: boolean
          is_enabled?: boolean
          last_error?: string
          last_verified_at?: string | null
          last_verified_message?: string
          priority?: number
          provider_key: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          channel?: string
          config?: NonNullable<Json>
          created_at?: string
          credentials_ciphertext?: string
          credentials_last4?: string
          environment?: string
          id?: string
          is_default?: boolean
          is_enabled?: boolean
          last_error?: string
          last_verified_at?: string | null
          last_verified_message?: string
          priority?: number
          provider_key?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_comm_providers_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_comm_templates: {
        Row: {
          body: string
          channel: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          subject: string
          template_key: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          channel?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          subject?: string
          template_key: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          subject?: string
          template_key?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_comm_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_contract_history: {
        Row: {
          action: string
          actor_user_id: string | null
          changes: NonNullable<Json>
          contract_id: string
          created_at: string
          id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          changes?: NonNullable<Json>
          contract_id: string
          created_at?: string
          id?: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          changes?: NonNullable<Json>
          contract_id?: string
          created_at?: string
          id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_contract_history_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "cf_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_contract_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_contract_signatures: {
        Row: {
          contract_id: string
          created_at: string
          evidence: NonNullable<Json>
          external_id: string
          id: string
          note: string
          provider: string
          requested_by: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          created_at?: string
          evidence?: NonNullable<Json>
          external_id?: string
          id?: string
          note?: string
          provider?: string
          requested_by?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          contract_id?: string
          created_at?: string
          evidence?: NonNullable<Json>
          external_id?: string
          id?: string
          note?: string
          provider?: string
          requested_by?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_contract_signatures_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "cf_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_contract_signatures_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_contract_templates: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          description: string
          id: string
          is_active: boolean
          is_default: boolean
          name: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_contract_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_contract_versions: {
        Row: {
          change_note: string
          contract_id: string
          created_at: string
          created_by: string | null
          id: string
          snapshot: NonNullable<Json>
          version: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          change_note?: string
          contract_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          snapshot?: NonNullable<Json>
          version?: number
          workspace_id: string
        }
        Update: {
          change_note?: string
          contract_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          snapshot?: NonNullable<Json>
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_contract_versions_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "cf_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_contract_versions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_contracts: {
        Row: {
          amount_cents: number
          auto_generate: boolean
          billing_periodicity: string
          cancel_reason: string
          cancelled_at: string | null
          client_id: string
          created_at: string
          created_by: string | null
          custom_period_days: number
          description: string
          due_day: number
          end_date: string | null
          generated_count: number
          id: string
          last_generated_at: string | null
          name: string
          next_billing_date: string | null
          payment_method: string
          payment_terms: string
          periodicity: string
          pix_auto_authorization_id: string | null
          psp_key: string
          recovery_attempts: number
          renewal_mode: string
          renewal_notice_days: number
          services: NonNullable<Json>
          signature_evidence: NonNullable<Json>
          signature_external_id: string
          signature_provider: string
          signature_sent_at: string | null
          signature_signed_at: string | null
          signature_status: string
          start_date: string
          status: string
          suspend_reason: string
          suspended_at: string | null
          template_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          auto_generate?: boolean
          billing_periodicity?: string
          cancel_reason?: string
          cancelled_at?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          custom_period_days?: number
          description?: string
          due_day?: number
          end_date?: string | null
          generated_count?: number
          id?: string
          last_generated_at?: string | null
          name: string
          next_billing_date?: string | null
          payment_method?: string
          payment_terms?: string
          periodicity?: string
          pix_auto_authorization_id?: string | null
          psp_key?: string
          recovery_attempts?: number
          renewal_mode?: string
          renewal_notice_days?: number
          services?: NonNullable<Json>
          signature_evidence?: NonNullable<Json>
          signature_external_id?: string
          signature_provider?: string
          signature_sent_at?: string | null
          signature_signed_at?: string | null
          signature_status?: string
          start_date: string
          status?: string
          suspend_reason?: string
          suspended_at?: string | null
          template_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          auto_generate?: boolean
          billing_periodicity?: string
          cancel_reason?: string
          cancelled_at?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          custom_period_days?: number
          description?: string
          due_day?: number
          end_date?: string | null
          generated_count?: number
          id?: string
          last_generated_at?: string | null
          name?: string
          next_billing_date?: string | null
          payment_method?: string
          payment_terms?: string
          periodicity?: string
          pix_auto_authorization_id?: string | null
          psp_key?: string
          recovery_attempts?: number
          renewal_mode?: string
          renewal_notice_days?: number
          services?: NonNullable<Json>
          signature_evidence?: NonNullable<Json>
          signature_external_id?: string
          signature_provider?: string
          signature_sent_at?: string | null
          signature_signed_at?: string | null
          signature_status?: string
          start_date?: string
          status?: string
          suspend_reason?: string
          suspended_at?: string | null
          template_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_contracts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_contracts_pix_auto_authorization_id_fkey"
            columns: ["pix_auto_authorization_id"]
            isOneToOne: false
            referencedRelation: "cf_pix_automatic_authorizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_contracts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_controlled_test_runs: {
        Row: {
          area: string
          detail: string
          evidence: NonNullable<Json>
          executed_at: string
          executed_by: string | null
          id: string
          status: string
          test_key: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          area?: string
          detail?: string
          evidence?: NonNullable<Json>
          executed_at?: string
          executed_by?: string | null
          id?: string
          status?: string
          test_key: string
          workspace_id?: string | null
        }
        Update: {
          area?: string
          detail?: string
          evidence?: NonNullable<Json>
          executed_at?: string
          executed_by?: string | null
          id?: string
          status?: string
          test_key?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_controlled_test_runs_workspace_id_fkey"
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
      cf_cost_centers: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          notes: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string
          workspace_id: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_cost_centers_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_coupon_campaigns: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          ends_at: string | null
          id: string
          is_active: boolean
          name: string
          starts_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          name: string
          starts_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          name?: string
          starts_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      cf_coupon_redemptions: {
        Row: {
          applied_at: string | null
          coupon_code: string
          coupon_id: string
          created_at: string
          discount_cents: number
          final_amount_cents: number
          id: string
          original_amount_cents: number
          payer_email: string
          payment_id: string | null
          purchase_id: string | null
          status: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          coupon_code: string
          coupon_id: string
          created_at?: string
          discount_cents?: number
          final_amount_cents?: number
          id?: string
          original_amount_cents?: number
          payer_email?: string
          payment_id?: string | null
          purchase_id?: string | null
          status?: string
          workspace_id?: string | null
        }
        Update: {
          applied_at?: string | null
          coupon_code?: string
          coupon_id?: string
          created_at?: string
          discount_cents?: number
          final_amount_cents?: number
          id?: string
          original_amount_cents?: number
          payer_email?: string
          payment_id?: string | null
          purchase_id?: string | null
          status?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_coupon_redemptions_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "cf_coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_coupon_redemptions_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "cf_subscription_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_coupon_redemptions_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "cf_plan_purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_coupon_redemptions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_coupons: {
        Row: {
          billing_types: string[]
          campaign_id: string | null
          code: string
          created_at: string
          created_by: string | null
          description: string
          discount_type: string
          discount_value: number
          id: string
          is_active: boolean
          max_uses: number
          max_uses_per_workspace: number
          plan_slugs: string[]
          updated_at: string
          used_count: number
          valid_from: string | null
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          billing_types?: string[]
          campaign_id?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          description?: string
          discount_type?: string
          discount_value?: number
          id?: string
          is_active?: boolean
          max_uses?: number
          max_uses_per_workspace?: number
          plan_slugs?: string[]
          updated_at?: string
          used_count?: number
          valid_from?: string | null
          valid_until?: string | null
        }
        Update: {
          billing_types?: string[]
          campaign_id?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string
          discount_type?: string
          discount_value?: number
          id?: string
          is_active?: boolean
          max_uses?: number
          max_uses_per_workspace?: number
          plan_slugs?: string[]
          updated_at?: string
          used_count?: number
          valid_from?: string | null
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_coupons_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "cf_coupon_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_crm_tags: {
        Row: {
          color: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          workspace_id: string
        }
        Update: {
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_crm_tags_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_cron_locks: {
        Row: {
          locked_by: string
          locked_until: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          locked_by?: string
          locked_until?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          locked_by?: string
          locked_until?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_cron_locks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_dispute_events: {
        Row: {
          actor_name: string
          actor_user_id: string | null
          attachment_name: string
          attachment_url: string
          created_at: string
          dispute_id: string
          event_type: string
          id: string
          message: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_name?: string
          actor_user_id?: string | null
          attachment_name?: string
          attachment_url?: string
          created_at?: string
          dispute_id: string
          event_type?: string
          id?: string
          message?: string
          workspace_id: string
        }
        Update: {
          actor_name?: string
          actor_user_id?: string | null
          attachment_name?: string
          attachment_url?: string
          created_at?: string
          dispute_id?: string
          event_type?: string
          id?: string
          message?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_dispute_events_dispute_id_fkey"
            columns: ["dispute_id"]
            isOneToOne: false
            referencedRelation: "cf_disputes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_dispute_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_disputes: {
        Row: {
          amount_cents: number
          charge_id: string | null
          client_id: string | null
          created_at: string
          due_at: string | null
          id: string
          mp_dispute_id: string
          mp_payment_id: string
          owner_name: string
          owner_user_id: string | null
          reason: string
          resolution_note: string
          source: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          mp_dispute_id?: string
          mp_payment_id?: string
          owner_name?: string
          owner_user_id?: string | null
          reason?: string
          resolution_note?: string
          source?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          mp_dispute_id?: string
          mp_payment_id?: string
          owner_name?: string
          owner_user_id?: string | null
          reason?: string
          resolution_note?: string
          source?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_disputes_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_disputes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_disputes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_domain_verification_logs: {
        Row: {
          check_type: string
          checked_by: string | null
          created_at: string
          detail: string
          domain: string
          id: string
          partner_id: string | null
          scope: string
          success: boolean
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          check_type?: string
          checked_by?: string | null
          created_at?: string
          detail?: string
          domain: string
          id?: string
          partner_id?: string | null
          scope: string
          success?: boolean
          workspace_id?: string | null
        }
        Update: {
          check_type?: string
          checked_by?: string | null
          created_at?: string
          detail?: string
          domain?: string
          id?: string
          partner_id?: string | null
          scope?: string
          success?: boolean
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_domain_verification_logs_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_domain_verification_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_dunning_steps: {
        Row: {
          channel: string
          condition_amount_cents: number
          condition_kind: string
          created_at: string
          fallback_channels: string[]
          id: string
          is_active: boolean
          max_attempts: number
          name: string
          offset_days: number
          priority: number
          send_time: string
          sort_order: number
          template_key: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          condition_amount_cents?: number
          condition_kind?: string
          created_at?: string
          fallback_channels?: string[]
          id?: string
          is_active?: boolean
          max_attempts?: number
          name?: string
          offset_days?: number
          priority?: number
          send_time?: string
          sort_order?: number
          template_key?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          channel?: string
          condition_amount_cents?: number
          condition_kind?: string
          created_at?: string
          fallback_channels?: string[]
          id?: string
          is_active?: boolean
          max_attempts?: number
          name?: string
          offset_days?: number
          priority?: number
          send_time?: string
          sort_order?: number
          template_key?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_dunning_steps_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_email_delivery_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          occurred_at: string
          provider_key: string
          provider_message_id: string
          raw: NonNullable<Json>
          recipient: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type?: string
          id?: string
          occurred_at?: string
          provider_key?: string
          provider_message_id?: string
          raw?: NonNullable<Json>
          recipient?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          occurred_at?: string
          provider_key?: string
          provider_message_id?: string
          raw?: NonNullable<Json>
          recipient?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_email_delivery_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_erp_connections: {
        Row: {
          created_at: string
          created_by: string | null
          credentials_ciphertext: string
          field_mapping: NonNullable<Json>
          id: string
          last_error: string
          last_sync_at: string | null
          name: string
          provider: string
          status: string
          sync_enabled: boolean
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          credentials_ciphertext?: string
          field_mapping?: NonNullable<Json>
          id?: string
          last_error?: string
          last_sync_at?: string | null
          name?: string
          provider: string
          status?: string
          sync_enabled?: boolean
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          credentials_ciphertext?: string
          field_mapping?: NonNullable<Json>
          id?: string
          last_error?: string
          last_sync_at?: string | null
          name?: string
          provider?: string
          status?: string
          sync_enabled?: boolean
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_erp_connections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_erp_entity_links: {
        Row: {
          connection_id: string
          entity: string
          external_id: string
          id: string
          local_id: string
          payload_hash: string
          synced_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          connection_id: string
          entity: string
          external_id?: string
          id?: string
          local_id: string
          payload_hash?: string
          synced_at?: string
          workspace_id: string
        }
        Update: {
          connection_id?: string
          entity?: string
          external_id?: string
          id?: string
          local_id?: string
          payload_hash?: string
          synced_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_erp_entity_links_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "cf_erp_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_erp_entity_links_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_erp_sync_logs: {
        Row: {
          connection_id: string | null
          details: NonNullable<Json>
          direction: string
          entity: string
          error: string
          failed: number
          finished_at: string | null
          id: string
          provider: string
          skipped: number
          started_at: string
          status: string
          synced: number
          total: number
          trigger: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          connection_id?: string | null
          details?: NonNullable<Json>
          direction?: string
          entity?: string
          error?: string
          failed?: number
          finished_at?: string | null
          id?: string
          provider?: string
          skipped?: number
          started_at?: string
          status?: string
          synced?: number
          total?: number
          trigger?: string
          workspace_id: string
        }
        Update: {
          connection_id?: string | null
          details?: NonNullable<Json>
          direction?: string
          entity?: string
          error?: string
          failed?: number
          finished_at?: string | null
          id?: string
          provider?: string
          skipped?: number
          started_at?: string
          status?: string
          synced?: number
          total?: number
          trigger?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_erp_sync_logs_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "cf_erp_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_erp_sync_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_erp_sync_queue: {
        Row: {
          attempts: number
          connection_id: string
          created_at: string
          entity: string
          id: string
          last_error: string
          local_id: string
          max_attempts: number
          next_attempt_at: string
          payload: NonNullable<Json>
          provider: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          connection_id: string
          created_at?: string
          entity?: string
          id?: string
          last_error?: string
          local_id?: string
          max_attempts?: number
          next_attempt_at?: string
          payload?: NonNullable<Json>
          provider?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          connection_id?: string
          created_at?: string
          entity?: string
          id?: string
          last_error?: string
          local_id?: string
          max_attempts?: number
          next_attempt_at?: string
          payload?: NonNullable<Json>
          provider?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_erp_sync_queue_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "cf_erp_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_erp_sync_queue_workspace_id_fkey"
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
          connected_at: string | null
          connection_status: string
          daily_limit: number
          dedup_window_hours: number
          delay_max_sec: number
          delay_min_sec: number
          hourly_limit: number
          id: string
          instance_mode: string
          last_checked_at: string | null
          last_error: string | null
          managed_by_platform: boolean
          partner_id: string | null
          phone_number: string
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
          connected_at?: string | null
          connection_status?: string
          daily_limit?: number
          dedup_window_hours?: number
          delay_max_sec?: number
          delay_min_sec?: number
          hourly_limit?: number
          id?: string
          instance_mode?: string
          last_checked_at?: string | null
          last_error?: string | null
          managed_by_platform?: boolean
          partner_id?: string | null
          phone_number?: string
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
          connected_at?: string | null
          connection_status?: string
          daily_limit?: number
          dedup_window_hours?: number
          delay_max_sec?: number
          delay_min_sec?: number
          hourly_limit?: number
          id?: string
          instance_mode?: string
          last_checked_at?: string | null
          last_error?: string | null
          managed_by_platform?: boolean
          partner_id?: string | null
          phone_number?: string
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
      cf_evolution_connection_events: {
        Row: {
          actor_user_id: string | null
          created_at: string
          detail: string
          event_type: string
          id: string
          instance_name: string
          partner_id: string | null
          status: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          detail?: string
          event_type?: string
          id?: string
          instance_name?: string
          partner_id?: string | null
          status?: string
          workspace_id?: string | null
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          detail?: string
          event_type?: string
          id?: string
          instance_name?: string
          partner_id?: string | null
          status?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_evolution_connection_events_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_evolution_connection_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_evolution_instances: {
        Row: {
          connected_at: string | null
          created_at: string
          created_by: string | null
          id: string
          instance_name: string
          last_error: string
          last_qr_at: string | null
          last_seen_at: string | null
          owner_scope: string
          partner_id: string | null
          phone_number: string
          profile_name: string
          provider: string
          status: string
          suspended: boolean
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          connected_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          instance_name: string
          last_error?: string
          last_qr_at?: string | null
          last_seen_at?: string | null
          owner_scope?: string
          partner_id?: string | null
          phone_number?: string
          profile_name?: string
          provider?: string
          status?: string
          suspended?: boolean
          updated_at?: string
          workspace_id: string
        }
        Update: {
          connected_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          instance_name?: string
          last_error?: string
          last_qr_at?: string | null
          last_seen_at?: string | null
          owner_scope?: string
          partner_id?: string | null
          phone_number?: string
          profile_name?: string
          provider?: string
          status?: string
          suspended?: boolean
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_evolution_instances_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_evolution_instances_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_executive_preferences: {
        Row: {
          created_at: string
          default_period: string
          id: string
          updated_at: string
          user_id: string
          visible_indicators: string[]
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_period?: string
          id?: string
          updated_at?: string
          user_id: string
          visible_indicators?: string[]
          workspace_id: string
        }
        Update: {
          created_at?: string
          default_period?: string
          id?: string
          updated_at?: string
          user_id?: string
          visible_indicators?: string[]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_executive_preferences_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_feature_catalog: {
        Row: {
          category: string
          depends_on: string[]
          description: string
          feature_key: string
          is_active: boolean
          is_special: boolean
          label: string
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          depends_on?: string[]
          description?: string
          feature_key: string
          is_active?: boolean
          is_special?: boolean
          label: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          category?: string
          depends_on?: string[]
          description?: string
          feature_key?: string
          is_active?: boolean
          is_special?: boolean
          label?: string
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cf_feature_change_log: {
        Row: {
          actor_user_id: string | null
          created_at: string
          feature_key: string
          id: string
          justification: string
          new_state: string
          plan_slug: string
          previous_state: string
          scope: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          feature_key?: string
          id?: string
          justification?: string
          new_state?: string
          plan_slug?: string
          previous_state?: string
          scope: string
          workspace_id?: string | null
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          feature_key?: string
          id?: string
          justification?: string
          new_state?: string
          plan_slug?: string
          previous_state?: string
          scope?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      cf_final_audit_runs: {
        Row: {
          executed_at: string
          executed_by: string | null
          id: string
          overall_status: string
          ready_for_production: boolean
          report: NonNullable<Json>
          summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          executed_at?: string
          executed_by?: string | null
          id?: string
          overall_status?: string
          ready_for_production?: boolean
          report?: NonNullable<Json>
          summary?: NonNullable<Json>
        }
        Update: {
          executed_at?: string
          executed_by?: string | null
          id?: string
          overall_status?: string
          ready_for_production?: boolean
          report?: NonNullable<Json>
          summary?: NonNullable<Json>
        }
        Relationships: []
      }
      cf_financial_alerts: {
        Row: {
          archived_at: string | null
          dedupe_key: string
          evidence: NonNullable<Json>
          first_seen_at: string
          id: string
          impact_cents: number
          kind: string
          last_seen_at: string
          period_end: string | null
          period_start: string | null
          read_at: string | null
          reason: string
          recommendation: string
          severity: string
          status: string
          title: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          dedupe_key: string
          evidence?: NonNullable<Json>
          first_seen_at?: string
          id?: string
          impact_cents?: number
          kind: string
          last_seen_at?: string
          period_end?: string | null
          period_start?: string | null
          read_at?: string | null
          reason?: string
          recommendation?: string
          severity?: string
          status?: string
          title: string
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          dedupe_key?: string
          evidence?: NonNullable<Json>
          first_seen_at?: string
          id?: string
          impact_cents?: number
          kind?: string
          last_seen_at?: string
          period_end?: string | null
          period_start?: string | null
          read_at?: string | null
          reason?: string
          recommendation?: string
          severity?: string
          status?: string
          title?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_financial_alerts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_financial_events: {
        Row: {
          actor_user_id: string | null
          amount_cents: number
          charge_id: string | null
          created_at: string
          details: NonNullable<Json>
          event_type: string
          id: string
          mp_payment_id: string
          new_status: string
          previous_status: string
          source: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          amount_cents?: number
          charge_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          event_type: string
          id?: string
          mp_payment_id?: string
          new_status?: string
          previous_status?: string
          source?: string
          workspace_id: string
        }
        Update: {
          actor_user_id?: string | null
          amount_cents?: number
          charge_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          event_type?: string
          id?: string
          mp_payment_id?: string
          new_status?: string
          previous_status?: string
          source?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_financial_events_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_financial_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_financial_goals: {
        Row: {
          alert_enabled: boolean
          alert_threshold_pct: number
          baseline_cents: number
          created_at: string
          created_by: string | null
          id: string
          kind: string
          last_alert_at: string | null
          notes: string
          period_end: string
          period_start: string
          responsible_user_id: string | null
          scope_ref: string
          scope_type: string
          status: string
          target_cents: number
          target_pct: number
          title: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          alert_enabled?: boolean
          alert_threshold_pct?: number
          baseline_cents?: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          last_alert_at?: string | null
          notes?: string
          period_end: string
          period_start: string
          responsible_user_id?: string | null
          scope_ref?: string
          scope_type?: string
          status?: string
          target_cents?: number
          target_pct?: number
          title?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          alert_enabled?: boolean
          alert_threshold_pct?: number
          baseline_cents?: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          last_alert_at?: string | null
          notes?: string
          period_end?: string
          period_start?: string
          responsible_user_id?: string | null
          scope_ref?: string
          scope_type?: string
          status?: string
          target_cents?: number
          target_pct?: number
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_financial_goals_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_financial_scenarios: {
        Row: {
          created_at: string
          created_by: string | null
          horizon_months: number
          id: string
          name: string
          params: NonNullable<Json>
          result: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          horizon_months?: number
          id?: string
          name: string
          params?: NonNullable<Json>
          result?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          horizon_months?: number
          id?: string
          name?: string
          params?: NonNullable<Json>
          result?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_financial_scenarios_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_fiscal_certificates: {
        Row: {
          certificate_ciphertext: string
          cnpj: string
          created_at: string
          created_by: string | null
          filename: string
          format: string
          id: string
          issuer: string
          last_checked_at: string | null
          password_ciphertext: string
          serial_number: string
          status: string
          subject: string
          updated_at: string
          valid_from: string | null
          valid_until: string | null
          validity_checked: boolean
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          certificate_ciphertext?: string
          cnpj?: string
          created_at?: string
          created_by?: string | null
          filename?: string
          format?: string
          id?: string
          issuer?: string
          last_checked_at?: string | null
          password_ciphertext?: string
          serial_number?: string
          status?: string
          subject?: string
          updated_at?: string
          valid_from?: string | null
          valid_until?: string | null
          validity_checked?: boolean
          workspace_id: string
        }
        Update: {
          certificate_ciphertext?: string
          cnpj?: string
          created_at?: string
          created_by?: string | null
          filename?: string
          format?: string
          id?: string
          issuer?: string
          last_checked_at?: string | null
          password_ciphertext?: string
          serial_number?: string
          status?: string
          subject?: string
          updated_at?: string
          valid_from?: string | null
          valid_until?: string | null
          validity_checked?: boolean
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_fiscal_certificates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_fiscal_documents: {
        Row: {
          access_key: string
          amount_cents: number
          attempts: number
          cancel_reason: string
          cancelled_at: string | null
          charge_id: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          doc_type: string
          environment: string
          error: string
          id: string
          idempotency_key: string
          issued_at: string | null
          last_status_check_at: string | null
          number: string
          payment_id: string | null
          pdf_url: string
          protocol: string
          provider: string
          provider_document_id: string
          rejection_code: string
          series: string
          status: string
          updated_at: string
          workspace_id: string
          xml_url: string
        }
        ComputedFields: never
        Insert: {
          access_key?: string
          amount_cents?: number
          attempts?: number
          cancel_reason?: string
          cancelled_at?: string | null
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          doc_type?: string
          environment?: string
          error?: string
          id?: string
          idempotency_key: string
          issued_at?: string | null
          last_status_check_at?: string | null
          number?: string
          payment_id?: string | null
          pdf_url?: string
          protocol?: string
          provider?: string
          provider_document_id?: string
          rejection_code?: string
          series?: string
          status?: string
          updated_at?: string
          workspace_id: string
          xml_url?: string
        }
        Update: {
          access_key?: string
          amount_cents?: number
          attempts?: number
          cancel_reason?: string
          cancelled_at?: string | null
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          doc_type?: string
          environment?: string
          error?: string
          id?: string
          idempotency_key?: string
          issued_at?: string | null
          last_status_check_at?: string | null
          number?: string
          payment_id?: string | null
          pdf_url?: string
          protocol?: string
          provider?: string
          provider_document_id?: string
          rejection_code?: string
          series?: string
          status?: string
          updated_at?: string
          workspace_id?: string
          xml_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_fiscal_documents_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_fiscal_documents_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_fiscal_documents_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "cf_charge_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_fiscal_documents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_fiscal_settings: {
        Row: {
          auto_issue_enabled: boolean
          auto_issue_rules: NonNullable<Json>
          certificate_id: string | null
          cnpj: string
          codigo_servico: string
          credentials_ciphertext: string
          environment: string
          fiscal_services: string[]
          inscricao_estadual: string
          inscricao_municipal: string
          municipality_code: string
          municipality_name: string
          natureza_operacao: string
          production_enabled: boolean
          provider: string
          provider_company_id: string
          razao_social: string
          regime_tributario: string
          serie: string
          uf: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          auto_issue_enabled?: boolean
          auto_issue_rules?: NonNullable<Json>
          certificate_id?: string | null
          cnpj?: string
          codigo_servico?: string
          credentials_ciphertext?: string
          environment?: string
          fiscal_services?: string[]
          inscricao_estadual?: string
          inscricao_municipal?: string
          municipality_code?: string
          municipality_name?: string
          natureza_operacao?: string
          production_enabled?: boolean
          provider?: string
          provider_company_id?: string
          razao_social?: string
          regime_tributario?: string
          serie?: string
          uf?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          auto_issue_enabled?: boolean
          auto_issue_rules?: NonNullable<Json>
          certificate_id?: string | null
          cnpj?: string
          codigo_servico?: string
          credentials_ciphertext?: string
          environment?: string
          fiscal_services?: string[]
          inscricao_estadual?: string
          inscricao_municipal?: string
          municipality_code?: string
          municipality_name?: string
          natureza_operacao?: string
          production_enabled?: boolean
          provider?: string
          provider_company_id?: string
          razao_social?: string
          regime_tributario?: string
          serie?: string
          uf?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_fiscal_settings_certificate_id_fkey"
            columns: ["certificate_id"]
            isOneToOne: false
            referencedRelation: "cf_fiscal_certificates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_fiscal_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_functional_test_items: {
        Row: {
          created_at: string
          evidence: NonNullable<Json>
          expected: string
          fix: string
          found: string
          id: string
          module: string
          run_id: string
          scenario: string
          sort_order: number
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evidence?: NonNullable<Json>
          expected?: string
          fix?: string
          found?: string
          id?: string
          module: string
          run_id: string
          scenario: string
          sort_order?: number
          status?: string
        }
        Update: {
          created_at?: string
          evidence?: NonNullable<Json>
          expected?: string
          fix?: string
          found?: string
          id?: string
          module?: string
          run_id?: string
          scenario?: string
          sort_order?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_functional_test_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "cf_functional_test_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_functional_test_runs: {
        Row: {
          executed_at: string
          executed_by: string | null
          id: string
          overall_status: string
          scope: string
          summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          executed_at?: string
          executed_by?: string | null
          id?: string
          overall_status?: string
          scope?: string
          summary?: NonNullable<Json>
        }
        Update: {
          executed_at?: string
          executed_by?: string | null
          id?: string
          overall_status?: string
          scope?: string
          summary?: NonNullable<Json>
        }
        Relationships: []
      }
      cf_goal_alerts: {
        Row: {
          acknowledged_at: string | null
          alert_type: string
          created_at: string
          goal_id: string
          id: string
          message: string
          metadata: NonNullable<Json>
          severity: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          alert_type: string
          created_at?: string
          goal_id: string
          id?: string
          message?: string
          metadata?: NonNullable<Json>
          severity?: string
          workspace_id: string
        }
        Update: {
          acknowledged_at?: string | null
          alert_type?: string
          created_at?: string
          goal_id?: string
          id?: string
          message?: string
          metadata?: NonNullable<Json>
          severity?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_goal_alerts_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "cf_financial_goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_goal_alerts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_goal_history: {
        Row: {
          created_at: string
          current_value: number
          goal_id: string
          id: string
          progress_pct: number
          snapshot_date: string
          target_value: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_value?: number
          goal_id: string
          id?: string
          progress_pct?: number
          snapshot_date?: string
          target_value?: number
          workspace_id: string
        }
        Update: {
          created_at?: string
          current_value?: number
          goal_id?: string
          id?: string
          progress_pct?: number
          snapshot_date?: string
          target_value?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_goal_history_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "cf_financial_goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_goal_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_health_snapshots: {
        Row: {
          checked_at: string
          checked_by: string | null
          component: string
          detail: string
          evidence: NonNullable<Json>
          id: string
          latency_ms: number | null
          scope: string
          status: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          checked_by?: string | null
          component: string
          detail?: string
          evidence?: NonNullable<Json>
          id?: string
          latency_ms?: number | null
          scope: string
          status: string
          workspace_id?: string | null
        }
        Update: {
          checked_at?: string
          checked_by?: string | null
          component?: string
          detail?: string
          evidence?: NonNullable<Json>
          id?: string
          latency_ms?: number | null
          scope?: string
          status?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_health_snapshots_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_inbound_endpoints: {
        Row: {
          allowed_events: string[]
          connection_id: string | null
          created_at: string
          created_by: string | null
          endpoint_key: string
          id: string
          is_active: boolean
          last_error: string
          last_received_at: string | null
          provider: string
          received_count: number
          secret_ciphertext: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          allowed_events?: string[]
          connection_id?: string | null
          created_at?: string
          created_by?: string | null
          endpoint_key: string
          id?: string
          is_active?: boolean
          last_error?: string
          last_received_at?: string | null
          provider?: string
          received_count?: number
          secret_ciphertext?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          allowed_events?: string[]
          connection_id?: string | null
          created_at?: string
          created_by?: string | null
          endpoint_key?: string
          id?: string
          is_active?: boolean
          last_error?: string
          last_received_at?: string | null
          provider?: string
          received_count?: number
          secret_ciphertext?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_inbound_endpoints_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "cf_integration_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_inbound_endpoints_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_integration_connection_events: {
        Row: {
          actor_user_id: string | null
          created_at: string
          event_type: string
          id: string
          message: string
          metadata: NonNullable<Json>
          ok: boolean | null
          provider: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          message?: string
          metadata?: NonNullable<Json>
          ok?: boolean | null
          provider: string
          workspace_id: string
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          message?: string
          metadata?: NonNullable<Json>
          ok?: boolean | null
          provider?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_integration_connection_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_integration_connections: {
        Row: {
          category: string
          config: NonNullable<Json>
          created_at: string
          created_by: string | null
          credentials_ciphertext: string
          events: string[]
          id: string
          is_active: boolean
          last_error: string
          last_sync_at: string | null
          last_test_at: string | null
          last_test_message: string
          last_test_ok: boolean | null
          name: string
          provider: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          credentials_ciphertext?: string
          events?: string[]
          id?: string
          is_active?: boolean
          last_error?: string
          last_sync_at?: string | null
          last_test_at?: string | null
          last_test_message?: string
          last_test_ok?: boolean | null
          name?: string
          provider: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          category?: string
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          credentials_ciphertext?: string
          events?: string[]
          id?: string
          is_active?: boolean
          last_error?: string
          last_sync_at?: string | null
          last_test_at?: string | null
          last_test_message?: string
          last_test_ok?: boolean | null
          name?: string
          provider?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_integration_connections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_integration_credential_events: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          environment: string
          fields_changed: string[]
          id: string
          message: string
          ok: boolean | null
          provider: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          environment?: string
          fields_changed?: string[]
          id?: string
          message?: string
          ok?: boolean | null
          provider: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          environment?: string
          fields_changed?: string[]
          id?: string
          message?: string
          ok?: boolean | null
          provider?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_integration_credential_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_integration_credentials: {
        Row: {
          category: string
          company_identifier: string
          config: NonNullable<Json>
          created_at: string
          credentials_ciphertext: string
          credentials_last4: NonNullable<Json>
          environment: string
          id: string
          is_enabled: boolean
          last_error: string
          last_sync_at: string | null
          last_test_at: string | null
          last_test_code: string
          last_test_message: string
          last_test_ok: boolean | null
          oauth_authorize_url: string
          oauth_callback_url: string
          provider: string
          status: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          company_identifier?: string
          config?: NonNullable<Json>
          created_at?: string
          credentials_ciphertext?: string
          credentials_last4?: NonNullable<Json>
          environment?: string
          id?: string
          is_enabled?: boolean
          last_error?: string
          last_sync_at?: string | null
          last_test_at?: string | null
          last_test_code?: string
          last_test_message?: string
          last_test_ok?: boolean | null
          oauth_authorize_url?: string
          oauth_callback_url?: string
          provider: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          category?: string
          company_identifier?: string
          config?: NonNullable<Json>
          created_at?: string
          credentials_ciphertext?: string
          credentials_last4?: NonNullable<Json>
          environment?: string
          id?: string
          is_enabled?: boolean
          last_error?: string
          last_sync_at?: string | null
          last_test_at?: string | null
          last_test_code?: string
          last_test_message?: string
          last_test_ok?: boolean | null
          oauth_authorize_url?: string
          oauth_callback_url?: string
          provider?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_integration_credentials_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_integration_events: {
        Row: {
          attempts: number
          connection_id: string | null
          created_at: string
          dedupe_key: string
          direction: string
          duration_ms: number | null
          error: string
          event: string
          id: string
          payload: NonNullable<Json>
          processed_at: string | null
          provider: string
          response: NonNullable<Json>
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          connection_id?: string | null
          created_at?: string
          dedupe_key?: string
          direction?: string
          duration_ms?: number | null
          error?: string
          event: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          provider?: string
          response?: NonNullable<Json>
          status?: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          connection_id?: string | null
          created_at?: string
          dedupe_key?: string
          direction?: string
          duration_ms?: number | null
          error?: string
          event?: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          provider?: string
          response?: NonNullable<Json>
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_integration_events_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "cf_integration_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_integration_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_integration_homologations: {
        Row: {
          category: string
          created_at: string
          environment: string
          evidence: NonNullable<Json>
          external_requirement: string
          functional_homologated: boolean
          id: string
          last_test_at: string | null
          last_test_code: string
          last_test_message: string
          last_test_ok: boolean | null
          limitations: string
          missing_credentials: string[]
          provider: string
          status: string
          technical_connected: boolean
          tested_by: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          environment?: string
          evidence?: NonNullable<Json>
          external_requirement?: string
          functional_homologated?: boolean
          id?: string
          last_test_at?: string | null
          last_test_code?: string
          last_test_message?: string
          last_test_ok?: boolean | null
          limitations?: string
          missing_credentials?: string[]
          provider: string
          status?: string
          technical_connected?: boolean
          tested_by?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          category?: string
          created_at?: string
          environment?: string
          evidence?: NonNullable<Json>
          external_requirement?: string
          functional_homologated?: boolean
          id?: string
          last_test_at?: string | null
          last_test_code?: string
          last_test_message?: string
          last_test_ok?: boolean | null
          limitations?: string
          missing_credentials?: string[]
          provider?: string
          status?: string
          technical_connected?: boolean
          tested_by?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_integration_homologations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_intel_cache: {
        Row: {
          cache_key: string
          created_at: string
          expires_at: string
          id: string
          payload: NonNullable<Json>
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          created_at?: string
          expires_at: string
          id?: string
          payload?: NonNullable<Json>
          workspace_id: string
        }
        Update: {
          cache_key?: string
          created_at?: string
          expires_at?: string
          id?: string
          payload?: NonNullable<Json>
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_intel_cache_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_journey_stages: {
        Row: {
          color: string
          created_at: string
          id: string
          is_active: boolean
          label: string
          sort_order: number
          stage_key: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          is_active?: boolean
          label: string
          sort_order?: number
          stage_key: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string
          sort_order?: number
          stage_key?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_journey_stages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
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
      cf_launch_check_events: {
        Row: {
          actor_user_id: string | null
          check_key: string
          created_at: string
          from_status: string
          id: string
          note: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          check_key: string
          created_at?: string
          from_status?: string
          id?: string
          note?: string
          to_status?: string
        }
        Update: {
          actor_user_id?: string | null
          check_key?: string
          created_at?: string
          from_status?: string
          id?: string
          note?: string
          to_status?: string
        }
        Relationships: []
      }
      cf_launch_checks: {
        Row: {
          area: string
          check_key: string
          checked_at: string | null
          checked_by: string | null
          created_at: string
          evidence: string
          id: string
          label: string
          notes: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          area?: string
          check_key: string
          checked_at?: string | null
          checked_by?: string | null
          created_at?: string
          evidence?: string
          id?: string
          label?: string
          notes?: string
          status?: string
          updated_at?: string
        }
        Update: {
          area?: string
          check_key?: string
          checked_at?: string | null
          checked_by?: string | null
          created_at?: string
          evidence?: string
          id?: string
          label?: string
          notes?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_launch_checks_checked_by_fkey"
            columns: ["checked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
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
      cf_member_feature_permissions: {
        Row: {
          effect: string
          feature_key: string
          id: string
          justification: string
          updated_at: string
          updated_by: string | null
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          effect: string
          feature_key: string
          id?: string
          justification?: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
          workspace_id: string
        }
        Update: {
          effect?: string
          feature_key?: string
          id?: string
          justification?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_member_feature_permissions_feature_key_fkey"
            columns: ["feature_key"]
            isOneToOne: false
            referencedRelation: "cf_feature_catalog"
            referencedColumns: ["feature_key"]
          },
          {
            foreignKeyName: "cf_member_feature_permissions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_message_templates: {
        Row: {
          content: string
          created_at: string
          event_type: string
          id: string
          is_active: boolean
          is_default: boolean
          name: string
          template_key: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          created_at?: string
          event_type?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
          template_key: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          content?: string
          created_at?: string
          event_type?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
          template_key?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_message_templates_workspace_id_fkey"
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
      cf_mp_refunds: {
        Row: {
          amount_cents: number
          charge_id: string | null
          created_at: string
          error_detail: string | null
          id: string
          idempotency_key: string
          mp_payment_id: string
          mp_refund_id: string
          requested_by: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          charge_id?: string | null
          created_at?: string
          error_detail?: string | null
          id?: string
          idempotency_key?: string
          mp_payment_id?: string
          mp_refund_id?: string
          requested_by?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          charge_id?: string | null
          created_at?: string
          error_detail?: string | null
          id?: string
          idempotency_key?: string
          mp_payment_id?: string
          mp_refund_id?: string
          requested_by?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_mp_refunds_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_mp_refunds_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_negotiation_history: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          negotiation_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          negotiation_id: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          negotiation_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_negotiation_history_negotiation_id_fkey"
            columns: ["negotiation_id"]
            isOneToOne: false
            referencedRelation: "cf_negotiations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_negotiation_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_negotiation_proposals: {
        Row: {
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string
          discount_cents: number
          discount_pct: number
          first_due_date: string
          id: string
          installment_cents: number
          installments: number
          last_due_date: string | null
          negotiated_total_cents: number
          negotiation_id: string
          requires_approval: boolean
          status: string
          updated_at: string
          version: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string
          discount_cents?: number
          discount_pct?: number
          first_due_date: string
          id?: string
          installment_cents?: number
          installments?: number
          last_due_date?: string | null
          negotiated_total_cents?: number
          negotiation_id: string
          requires_approval?: boolean
          status?: string
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string
          discount_cents?: number
          discount_pct?: number
          first_due_date?: string
          id?: string
          installment_cents?: number
          installments?: number
          last_due_date?: string | null
          negotiated_total_cents?: number
          negotiation_id?: string
          requires_approval?: boolean
          status?: string
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_negotiation_proposals_negotiation_id_fkey"
            columns: ["negotiation_id"]
            isOneToOne: false
            referencedRelation: "cf_negotiations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_negotiation_proposals_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_negotiations: {
        Row: {
          acceptance_channel: string
          acceptance_note: string
          accepted_at: string | null
          accepted_by_name: string
          approved_at: string | null
          approved_by: string | null
          approved_role: string
          charge_id: string
          client_id: string | null
          created_at: string
          created_by: string | null
          discount_cents: number
          discount_pct: number
          first_due_date: string
          id: string
          installment_cents: number
          installments: number
          kind: string
          last_due_date: string | null
          negotiated_total_cents: number
          notes: string
          open_amount_cents: number
          original_amount_cents: number
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          acceptance_channel?: string
          acceptance_note?: string
          accepted_at?: string | null
          accepted_by_name?: string
          approved_at?: string | null
          approved_by?: string | null
          approved_role?: string
          charge_id: string
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          discount_cents?: number
          discount_pct?: number
          first_due_date: string
          id?: string
          installment_cents?: number
          installments?: number
          kind?: string
          last_due_date?: string | null
          negotiated_total_cents?: number
          notes?: string
          open_amount_cents?: number
          original_amount_cents?: number
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          acceptance_channel?: string
          acceptance_note?: string
          accepted_at?: string | null
          accepted_by_name?: string
          approved_at?: string | null
          approved_by?: string | null
          approved_role?: string
          charge_id?: string
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          discount_cents?: number
          discount_pct?: number
          first_due_date?: string
          id?: string
          installment_cents?: number
          installments?: number
          kind?: string
          last_due_date?: string | null
          negotiated_total_cents?: number
          notes?: string
          open_amount_cents?: number
          original_amount_cents?: number
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_negotiations_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_negotiations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_negotiations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_notification_reads: {
        Row: {
          notification_key: string
          read_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          notification_key: string
          read_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          notification_key?: string
          read_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_notification_reads_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_oauth_refresh_logs: {
        Row: {
          attempt: number
          connection_ref: string
          created_at: string
          expires_at: string | null
          http_status: number | null
          id: string
          message: string
          outcome: string
          provider: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempt?: number
          connection_ref?: string
          created_at?: string
          expires_at?: string | null
          http_status?: number | null
          id?: string
          message?: string
          outcome?: string
          provider: string
          workspace_id: string
        }
        Update: {
          attempt?: number
          connection_ref?: string
          created_at?: string
          expires_at?: string | null
          http_status?: number | null
          id?: string
          message?: string
          outcome?: string
          provider?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_oauth_refresh_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_oauth_tokens: {
        Row: {
          access_token_ciphertext: string
          connection_ref: string
          created_at: string
          expires_at: string | null
          id: string
          last_refresh_at: string | null
          last_refresh_error: string
          needs_reauth: boolean
          next_refresh_at: string | null
          provider: string
          refresh_attempts: number
          refresh_lease_until: string | null
          refresh_token_ciphertext: string
          scope: string
          status: string
          token_type: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          access_token_ciphertext?: string
          connection_ref?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          last_refresh_at?: string | null
          last_refresh_error?: string
          needs_reauth?: boolean
          next_refresh_at?: string | null
          provider: string
          refresh_attempts?: number
          refresh_lease_until?: string | null
          refresh_token_ciphertext?: string
          scope?: string
          status?: string
          token_type?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          access_token_ciphertext?: string
          connection_ref?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          last_refresh_at?: string | null
          last_refresh_error?: string
          needs_reauth?: boolean
          next_refresh_at?: string | null
          provider?: string
          refresh_attempts?: number
          refresh_lease_until?: string | null
          refresh_token_ciphertext?: string
          scope?: string
          status?: string
          token_type?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_oauth_tokens_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_onboarding_progress: {
        Row: {
          completed_at: string | null
          completed_steps: string[]
          created_at: string
          current_step: number
          data: NonNullable<Json>
          dismissed: boolean
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          completed_steps?: string[]
          created_at?: string
          current_step?: number
          data?: NonNullable<Json>
          dismissed?: boolean
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          completed_at?: string | null
          completed_steps?: string[]
          created_at?: string
          current_step?: number
          data?: NonNullable<Json>
          dismissed?: boolean
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_onboarding_progress_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_open_finance_connections: {
        Row: {
          consent_expires_at: string | null
          consent_id: string
          consent_renewed_at: string | null
          consent_url: string
          created_at: string
          created_by: string | null
          credentials_ciphertext: string
          id: string
          institution_code: string
          institution_name: string
          item_id: string
          last_error: string
          last_sync_at: string | null
          last_transaction_sync_at: string | null
          provider: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          consent_expires_at?: string | null
          consent_id?: string
          consent_renewed_at?: string | null
          consent_url?: string
          created_at?: string
          created_by?: string | null
          credentials_ciphertext?: string
          id?: string
          institution_code?: string
          institution_name?: string
          item_id?: string
          last_error?: string
          last_sync_at?: string | null
          last_transaction_sync_at?: string | null
          provider: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          consent_expires_at?: string | null
          consent_id?: string
          consent_renewed_at?: string | null
          consent_url?: string
          created_at?: string
          created_by?: string | null
          credentials_ciphertext?: string
          id?: string
          institution_code?: string
          institution_name?: string
          item_id?: string
          last_error?: string
          last_sync_at?: string | null
          last_transaction_sync_at?: string | null
          provider?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_open_finance_connections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_open_finance_consents: {
        Row: {
          authorized_at: string | null
          connection_id: string
          consent_id: string
          created_at: string
          expires_at: string | null
          id: string
          last_error: string
          provider: string
          renewed_at: string | null
          revoked_at: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          authorized_at?: string | null
          connection_id: string
          consent_id?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          last_error?: string
          provider: string
          renewed_at?: string | null
          revoked_at?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          authorized_at?: string | null
          connection_id?: string
          consent_id?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          last_error?: string
          provider?: string
          renewed_at?: string | null
          revoked_at?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_open_finance_consents_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "cf_open_finance_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_open_finance_consents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_open_finance_sync_logs: {
        Row: {
          accounts: number
          connection_id: string | null
          error: string
          finished_at: string | null
          id: string
          provider: string
          started_at: string
          status: string
          transactions: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          accounts?: number
          connection_id?: string | null
          error?: string
          finished_at?: string | null
          id?: string
          provider?: string
          started_at?: string
          status?: string
          transactions?: number
          workspace_id: string
        }
        Update: {
          accounts?: number
          connection_id?: string | null
          error?: string
          finished_at?: string | null
          id?: string
          provider?: string
          started_at?: string
          status?: string
          transactions?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_open_finance_sync_logs_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "cf_open_finance_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_open_finance_sync_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_ops_events: {
        Row: {
          category: string
          context: NonNullable<Json>
          created_at: string
          dedupe_key: string
          duration_ms: number
          id: string
          message: string
          resolved_at: string | null
          severity: string
          source: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          context?: NonNullable<Json>
          created_at?: string
          dedupe_key?: string
          duration_ms?: number
          id?: string
          message?: string
          resolved_at?: string | null
          severity?: string
          source?: string
          workspace_id?: string | null
        }
        Update: {
          category?: string
          context?: NonNullable<Json>
          created_at?: string
          dedupe_key?: string
          duration_ms?: number
          id?: string
          message?: string
          resolved_at?: string | null
          severity?: string
          source?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_ops_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_attributions: {
        Row: {
          amount_cents: number
          code: string
          converted: boolean
          converted_at: string | null
          created_at: string
          id: string
          offer_code: string
          offer_id: string | null
          partner_code: string
          partner_id: string
          plan_slug: string
          purchase_id: string | null
          reversal_reason: string
          reversed_at: string | null
          source: string
          status: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          code?: string
          converted?: boolean
          converted_at?: string | null
          created_at?: string
          id?: string
          offer_code?: string
          offer_id?: string | null
          partner_code?: string
          partner_id: string
          plan_slug?: string
          purchase_id?: string | null
          reversal_reason?: string
          reversed_at?: string | null
          source?: string
          status?: string
          workspace_id?: string | null
        }
        Update: {
          amount_cents?: number
          code?: string
          converted?: boolean
          converted_at?: string | null
          created_at?: string
          id?: string
          offer_code?: string
          offer_id?: string | null
          partner_code?: string
          partner_id?: string
          plan_slug?: string
          purchase_id?: string | null
          reversal_reason?: string
          reversed_at?: string | null
          source?: string
          status?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_attributions_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "cf_partner_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_partner_attributions_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_partner_attributions_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "cf_plan_purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_partner_attributions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_commission_audit: {
        Row: {
          action: string
          actor_user_id: string | null
          commission_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          partner_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          commission_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          partner_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          commission_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          partner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_commission_audit_commission_id_fkey"
            columns: ["commission_id"]
            isOneToOne: false
            referencedRelation: "cf_partner_commissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_partner_commission_audit_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_commissions: {
        Row: {
          amount_cents: number
          available_at: string | null
          base_cents: number
          confirmed_at: string | null
          created_at: string
          created_by: string | null
          gross_cents: number
          hierarchy_level: string
          id: string
          note: string
          paid_at: string | null
          parent_partner_id: string | null
          partner_id: string
          payout_id: string | null
          payout_request_id: string | null
          pct: number
          reference_id: string
          reference_type: string
          reversal_kind: string
          reversal_reason: string
          reversed_at: string | null
          reversed_by: string | null
          rule: string
          source_partner_id: string | null
          status: string
          transaction_ref: string
          updated_at: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          available_at?: string | null
          base_cents?: number
          confirmed_at?: string | null
          created_at?: string
          created_by?: string | null
          gross_cents?: number
          hierarchy_level?: string
          id?: string
          note?: string
          paid_at?: string | null
          parent_partner_id?: string | null
          partner_id: string
          payout_id?: string | null
          payout_request_id?: string | null
          pct?: number
          reference_id?: string
          reference_type?: string
          reversal_kind?: string
          reversal_reason?: string
          reversed_at?: string | null
          reversed_by?: string | null
          rule?: string
          source_partner_id?: string | null
          status?: string
          transaction_ref?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          amount_cents?: number
          available_at?: string | null
          base_cents?: number
          confirmed_at?: string | null
          created_at?: string
          created_by?: string | null
          gross_cents?: number
          hierarchy_level?: string
          id?: string
          note?: string
          paid_at?: string | null
          parent_partner_id?: string | null
          partner_id?: string
          payout_id?: string | null
          payout_request_id?: string | null
          pct?: number
          reference_id?: string
          reference_type?: string
          reversal_kind?: string
          reversal_reason?: string
          reversed_at?: string | null
          reversed_by?: string | null
          rule?: string
          source_partner_id?: string | null
          status?: string
          transaction_ref?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_commissions_parent_partner_id_fkey"
            columns: ["parent_partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_partner_commissions_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_partner_commissions_payout_request_fk"
            columns: ["payout_request_id"]
            isOneToOne: false
            referencedRelation: "cf_partner_payout_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_partner_commissions_source_partner_id_fkey"
            columns: ["source_partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_partner_commissions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_company_invites: {
        Row: {
          accepted_at: string | null
          company_name: string
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          partner_id: string
          plan_slug: string
          status: string
          token_hash: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          company_name: string
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invited_by?: string | null
          partner_id: string
          plan_slug?: string
          status?: string
          token_hash: string
          workspace_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          company_name?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          partner_id?: string
          plan_slug?: string
          status?: string
          token_hash?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_company_invites_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_partner_company_invites_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_domains: {
        Row: {
          created_at: string
          dns_checked_at: string | null
          dns_records: NonNullable<Json>
          domain: string
          id: string
          is_primary: boolean
          last_checked_at: string | null
          last_error: string
          ownership_verified: boolean
          partner_id: string
          ssl_checked_at: string | null
          ssl_expires_at: string | null
          ssl_status: string
          status: string
          updated_at: string
          verification_token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dns_checked_at?: string | null
          dns_records?: NonNullable<Json>
          domain: string
          id?: string
          is_primary?: boolean
          last_checked_at?: string | null
          last_error?: string
          ownership_verified?: boolean
          partner_id: string
          ssl_checked_at?: string | null
          ssl_expires_at?: string | null
          ssl_status?: string
          status?: string
          updated_at?: string
          verification_token: string
        }
        Update: {
          created_at?: string
          dns_checked_at?: string | null
          dns_records?: NonNullable<Json>
          domain?: string
          id?: string
          is_primary?: boolean
          last_checked_at?: string | null
          last_error?: string
          ownership_verified?: boolean
          partner_id?: string
          ssl_checked_at?: string | null
          ssl_expires_at?: string | null
          ssl_status?: string
          status?: string
          updated_at?: string
          verification_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_domains_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_evolution_config: {
        Row: {
          active: boolean
          allow_client_own_number: boolean
          api_key_ciphertext: string
          base_url: string
          connection_status: string
          created_at: string
          id: string
          last_checked_at: string | null
          last_error: string
          max_instances: number
          max_messages_month: number
          mode: string
          partner_id: string
          revision: number
          updated_at: string
          updated_by: string | null
          webhook_url: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          allow_client_own_number?: boolean
          api_key_ciphertext?: string
          base_url?: string
          connection_status?: string
          created_at?: string
          id?: string
          last_checked_at?: string | null
          last_error?: string
          max_instances?: number
          max_messages_month?: number
          mode?: string
          partner_id: string
          revision?: number
          updated_at?: string
          updated_by?: string | null
          webhook_url?: string
        }
        Update: {
          active?: boolean
          allow_client_own_number?: boolean
          api_key_ciphertext?: string
          base_url?: string
          connection_status?: string
          created_at?: string
          id?: string
          last_checked_at?: string | null
          last_error?: string
          max_instances?: number
          max_messages_month?: number
          mode?: string
          partner_id?: string
          revision?: number
          updated_at?: string
          updated_by?: string | null
          webhook_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_evolution_config_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: true
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_members: {
        Row: {
          created_at: string
          id: string
          partner_id: string
          role: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          partner_id: string
          role?: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          partner_id?: string
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_members_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_partner_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_offers: {
        Row: {
          active: boolean
          benefits: string
          billing_type: string
          commission_pct_override: number | null
          created_at: string
          expires_at: string | null
          id: string
          max_redemptions: number
          name: string
          offer_code: string
          partner_id: string
          plan_slug: string
          price_cents: number
          redemptions_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          benefits?: string
          billing_type?: string
          commission_pct_override?: number | null
          created_at?: string
          expires_at?: string | null
          id?: string
          max_redemptions?: number
          name: string
          offer_code?: string
          partner_id: string
          plan_slug: string
          price_cents?: number
          redemptions_count?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          benefits?: string
          billing_type?: string
          commission_pct_override?: number | null
          created_at?: string
          expires_at?: string | null
          id?: string
          max_redemptions?: number
          name?: string
          offer_code?: string
          partner_id?: string
          plan_slug?: string
          price_cents?: number
          redemptions_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_offers_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_payout_requests: {
        Row: {
          amount_cents: number
          approved_at: string | null
          approved_by: string | null
          created_at: string
          external_reference: string
          id: string
          method: string
          note: string
          paid_at: string | null
          partner_id: string
          receipt_confirmed_at: string | null
          receipt_confirmed_by: string | null
          receipt_url: string
          requested_by: string | null
          review_note: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          transfer_reference: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          external_reference?: string
          id?: string
          method?: string
          note?: string
          paid_at?: string | null
          partner_id: string
          receipt_confirmed_at?: string | null
          receipt_confirmed_by?: string | null
          receipt_url?: string
          requested_by?: string | null
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          transfer_reference?: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          external_reference?: string
          id?: string
          method?: string
          note?: string
          paid_at?: string | null
          partner_id?: string
          receipt_confirmed_at?: string | null
          receipt_confirmed_by?: string | null
          receipt_url?: string
          requested_by?: string | null
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          transfer_reference?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_payout_requests_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_payouts: {
        Row: {
          amount_cents: number
          commissions_count: number
          created_at: string
          id: string
          method: string
          note: string
          paid_at: string
          paid_by: string | null
          partner_id: string
          reference: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          commissions_count?: number
          created_at?: string
          id?: string
          method?: string
          note?: string
          paid_at?: string
          paid_by?: string | null
          partner_id: string
          reference?: string
          status?: string
        }
        Update: {
          amount_cents?: number
          commissions_count?: number
          created_at?: string
          id?: string
          method?: string
          note?: string
          paid_at?: string
          paid_by?: string | null
          partner_id?: string
          reference?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_payouts_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_white_label_approvals: {
        Row: {
          created_at: string
          id: string
          note: string
          partner_id: string
          requirements: NonNullable<Json>
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string
          partner_id: string
          requirements?: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string
          partner_id?: string
          requirements?: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_white_label_approvals_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: true
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partner_workspaces: {
        Row: {
          assigned_by: string | null
          created_at: string
          id: string
          notes: string
          partner_id: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          notes?: string
          partner_id: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          notes?: string
          partner_id?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_partner_workspaces_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_partner_workspaces_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_partners: {
        Row: {
          accent_color: string
          allowed_plan_slugs: string[]
          approval_note: string
          approval_status: string
          approved_at: string | null
          approved_by: string | null
          can_create_offers: boolean
          can_create_sub_resellers: boolean
          can_set_prices: boolean
          commercial_name: string
          commission_pct: number
          contact_email: string
          created_at: string
          created_by: string | null
          email_footer: string
          email_sender_name: string
          favicon_url: string
          id: string
          institutional_headline: string
          institutional_text: string
          kind: string
          legal_name: string
          license_cost_cents: number
          logo_url: string
          max_client_companies: number
          max_discount_pct: number
          max_sub_resellers: number
          min_payout_cents: number
          parent_commission_pct: number
          parent_partner_id: string | null
          partner_model: string
          payout_hold_days: number
          plans_headline: string
          portal_logo_url: string
          portal_title: string
          portal_welcome: string
          primary_color: string
          slug: string
          status: string
          surface_color: string
          updated_at: string
          white_label_approved: boolean
          white_label_approved_at: string | null
          white_label_approved_by: string | null
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          allowed_plan_slugs?: string[]
          approval_note?: string
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          can_create_offers?: boolean
          can_create_sub_resellers?: boolean
          can_set_prices?: boolean
          commercial_name?: string
          commission_pct?: number
          contact_email?: string
          created_at?: string
          created_by?: string | null
          email_footer?: string
          email_sender_name?: string
          favicon_url?: string
          id?: string
          institutional_headline?: string
          institutional_text?: string
          kind?: string
          legal_name?: string
          license_cost_cents?: number
          logo_url?: string
          max_client_companies?: number
          max_discount_pct?: number
          max_sub_resellers?: number
          min_payout_cents?: number
          parent_commission_pct?: number
          parent_partner_id?: string | null
          partner_model?: string
          payout_hold_days?: number
          plans_headline?: string
          portal_logo_url?: string
          portal_title?: string
          portal_welcome?: string
          primary_color?: string
          slug: string
          status?: string
          surface_color?: string
          updated_at?: string
          white_label_approved?: boolean
          white_label_approved_at?: string | null
          white_label_approved_by?: string | null
        }
        Update: {
          accent_color?: string
          allowed_plan_slugs?: string[]
          approval_note?: string
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          can_create_offers?: boolean
          can_create_sub_resellers?: boolean
          can_set_prices?: boolean
          commercial_name?: string
          commission_pct?: number
          contact_email?: string
          created_at?: string
          created_by?: string | null
          email_footer?: string
          email_sender_name?: string
          favicon_url?: string
          id?: string
          institutional_headline?: string
          institutional_text?: string
          kind?: string
          legal_name?: string
          license_cost_cents?: number
          logo_url?: string
          max_client_companies?: number
          max_discount_pct?: number
          max_sub_resellers?: number
          min_payout_cents?: number
          parent_commission_pct?: number
          parent_partner_id?: string | null
          partner_model?: string
          payout_hold_days?: number
          plans_headline?: string
          portal_logo_url?: string
          portal_title?: string
          portal_welcome?: string
          primary_color?: string
          slug?: string
          status?: string
          surface_color?: string
          updated_at?: string
          white_label_approved?: boolean
          white_label_approved_at?: string | null
          white_label_approved_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_partners_parent_partner_id_fkey"
            columns: ["parent_partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_payable_history: {
        Row: {
          action: string
          actor_user_id: string | null
          changes: NonNullable<Json>
          created_at: string
          id: string
          payable_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          payable_id: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          payable_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_payable_history_payable_id_fkey"
            columns: ["payable_id"]
            isOneToOne: false
            referencedRelation: "cf_payables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_payable_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_payables: {
        Row: {
          amount_cents: number
          category: string
          cost_center_id: string | null
          created_at: string
          created_by: string | null
          description: string
          due_date: string
          id: string
          notes: string
          paid_at: string | null
          parent_payable_id: string | null
          payment_method: string
          receipt_path: string
          receipt_url: string
          recurrence: string
          recurrence_end_date: string | null
          status: string
          supplier_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          category?: string
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          due_date: string
          id?: string
          notes?: string
          paid_at?: string | null
          parent_payable_id?: string | null
          payment_method?: string
          receipt_path?: string
          receipt_url?: string
          recurrence?: string
          recurrence_end_date?: string | null
          status?: string
          supplier_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          category?: string
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string
          id?: string
          notes?: string
          paid_at?: string | null
          parent_payable_id?: string | null
          payment_method?: string
          receipt_path?: string
          receipt_url?: string
          recurrence?: string
          recurrence_end_date?: string | null
          status?: string
          supplier_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_payables_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cf_cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_payables_parent_payable_id_fkey"
            columns: ["parent_payable_id"]
            isOneToOne: false
            referencedRelation: "cf_payables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_payables_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "cf_suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_payables_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_payment_homologation_runs: {
        Row: {
          code: string
          evidence: NonNullable<Json>
          executed_at: string
          executed_by: string | null
          id: string
          message: string
          ok: boolean
          provider: string
          resource: string
          status: string
          test_key: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          code?: string
          evidence?: NonNullable<Json>
          executed_at?: string
          executed_by?: string | null
          id?: string
          message?: string
          ok?: boolean
          provider: string
          resource: string
          status?: string
          test_key: string
          workspace_id: string
        }
        Update: {
          code?: string
          evidence?: NonNullable<Json>
          executed_at?: string
          executed_by?: string | null
          id?: string
          message?: string
          ok?: boolean
          provider?: string
          resource?: string
          status?: string
          test_key?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_payment_homologation_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_payment_recovery_events: {
        Row: {
          attempts: number
          charge_id: string | null
          client_id: string | null
          created_at: string
          dedupe_key: string
          delivery_id: string | null
          id: string
          kind: string
          last_checked_at: string | null
          last_error: string
          payload: NonNullable<Json>
          resolution_note: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          transaction_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          dedupe_key: string
          delivery_id?: string | null
          id?: string
          kind: string
          last_checked_at?: string | null
          last_error?: string
          payload?: NonNullable<Json>
          resolution_note?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          transaction_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          charge_id?: string | null
          client_id?: string | null
          created_at?: string
          dedupe_key?: string
          delivery_id?: string | null
          id?: string
          kind?: string
          last_checked_at?: string | null
          last_error?: string
          payload?: NonNullable<Json>
          resolution_note?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          transaction_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_payment_recovery_events_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_payment_recovery_events_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_payment_recovery_events_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "cf_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_payment_recovery_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_pix_automatic_authorizations: {
        Row: {
          amount_cents: number
          cancel_reason: string
          cancelled_at: string | null
          client_id: string | null
          consent_granted_at: string | null
          consent_reference: string
          contract_id: string | null
          created_at: string
          custom_days: number
          id: string
          last_charge_at: string | null
          max_amount_cents: number
          next_charge_date: string | null
          periodicity: string
          psp_authorization_id: string
          psp_key: string
          raw_response: NonNullable<Json>
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          cancel_reason?: string
          cancelled_at?: string | null
          client_id?: string | null
          consent_granted_at?: string | null
          consent_reference?: string
          contract_id?: string | null
          created_at?: string
          custom_days?: number
          id?: string
          last_charge_at?: string | null
          max_amount_cents?: number
          next_charge_date?: string | null
          periodicity?: string
          psp_authorization_id?: string
          psp_key?: string
          raw_response?: NonNullable<Json>
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          cancel_reason?: string
          cancelled_at?: string | null
          client_id?: string | null
          consent_granted_at?: string | null
          consent_reference?: string
          contract_id?: string | null
          created_at?: string
          custom_days?: number
          id?: string
          last_charge_at?: string | null
          max_amount_cents?: number
          next_charge_date?: string | null
          periodicity?: string
          psp_authorization_id?: string
          psp_key?: string
          raw_response?: NonNullable<Json>
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_pix_automatic_authorizations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_pix_automatic_authorizations_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "cf_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_pix_automatic_authorizations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_pix_automatic_recurrences: {
        Row: {
          amount_cents: number
          authorization_id: string
          charges_created: number
          client_id: string | null
          contract_id: string | null
          created_at: string
          created_by: string | null
          custom_days: number
          description: string
          id: string
          last_charge_date: string | null
          max_amount_cents: number
          next_charge_date: string | null
          periodicity: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          authorization_id: string
          charges_created?: number
          client_id?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          custom_days?: number
          description?: string
          id?: string
          last_charge_date?: string | null
          max_amount_cents?: number
          next_charge_date?: string | null
          periodicity?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          authorization_id?: string
          charges_created?: number
          client_id?: string | null
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          custom_days?: number
          description?: string
          id?: string
          last_charge_date?: string | null
          max_amount_cents?: number
          next_charge_date?: string | null
          periodicity?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_pix_automatic_recurrences_authorization_id_fkey"
            columns: ["authorization_id"]
            isOneToOne: false
            referencedRelation: "cf_pix_automatic_authorizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_pix_automatic_recurrences_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_pix_automatic_recurrences_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "cf_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_pix_automatic_recurrences_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_pix_codes: {
        Row: {
          amount_cents: number
          charge_id: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          mp_external_reference: string
          mp_payment_id: string
          qr_code: string
          qr_code_base64: string
          replaced_by: string | null
          status: string
          ticket_url: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          charge_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          mp_external_reference?: string
          mp_payment_id?: string
          qr_code?: string
          qr_code_base64?: string
          replaced_by?: string | null
          status?: string
          ticket_url?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          charge_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          mp_external_reference?: string
          mp_payment_id?: string
          qr_code?: string
          qr_code_base64?: string
          replaced_by?: string | null
          status?: string
          ticket_url?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_pix_codes_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_pix_codes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_pix_reconciliation: {
        Row: {
          attempts: number
          charge_id: string
          confirmed_at: string | null
          confirmed_source: string
          created_at: string
          divergence_detail: string
          divergence_kind: string
          id: string
          last_checked_at: string | null
          last_error: string
          last_mp_status: string
          last_mp_status_detail: string
          locked_by: string
          locked_until: string | null
          mp_payment_id: string
          next_check_at: string
          recovered: boolean
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          charge_id: string
          confirmed_at?: string | null
          confirmed_source?: string
          created_at?: string
          divergence_detail?: string
          divergence_kind?: string
          id?: string
          last_checked_at?: string | null
          last_error?: string
          last_mp_status?: string
          last_mp_status_detail?: string
          locked_by?: string
          locked_until?: string | null
          mp_payment_id?: string
          next_check_at?: string
          recovered?: boolean
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          charge_id?: string
          confirmed_at?: string | null
          confirmed_source?: string
          created_at?: string
          divergence_detail?: string
          divergence_kind?: string
          id?: string
          last_checked_at?: string | null
          last_error?: string
          last_mp_status?: string
          last_mp_status_detail?: string
          locked_by?: string
          locked_until?: string | null
          mp_payment_id?: string
          next_check_at?: string
          recovered?: boolean
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_pix_reconciliation_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: true
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_pix_reconciliation_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_pix_settings: {
        Row: {
          allow_regeneration: boolean
          antifraud_enabled: boolean
          auto_reconcile_enabled: boolean
          expiration_minutes: number
          max_amount_cents_per_client_day: number
          max_charges_per_client_day: number
          max_pix_attempts_per_hour: number
          max_regenerations: number
          reconcile_interval_minutes: number
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          allow_regeneration?: boolean
          antifraud_enabled?: boolean
          auto_reconcile_enabled?: boolean
          expiration_minutes?: number
          max_amount_cents_per_client_day?: number
          max_charges_per_client_day?: number
          max_pix_attempts_per_hour?: number
          max_regenerations?: number
          reconcile_interval_minutes?: number
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          allow_regeneration?: boolean
          antifraud_enabled?: boolean
          auto_reconcile_enabled?: boolean
          expiration_minutes?: number
          max_amount_cents_per_client_day?: number
          max_charges_per_client_day?: number
          max_pix_attempts_per_hour?: number
          max_regenerations?: number
          reconcile_interval_minutes?: number
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_pix_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_plan_features: {
        Row: {
          feature_key: string
          id: string
          plan_slug: string
          state: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          feature_key: string
          id?: string
          plan_slug: string
          state?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          feature_key?: string
          id?: string
          plan_slug?: string
          state?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_plan_features_feature_key_fkey"
            columns: ["feature_key"]
            isOneToOne: false
            referencedRelation: "cf_feature_catalog"
            referencedColumns: ["feature_key"]
          },
        ]
      }
      cf_plan_purchases: {
        Row: {
          access_token_hash: string
          amount_cents: number
          attribution_source: string
          benefit_label: string
          benefit_type: string
          billing_type: string
          campaign_id: string | null
          claimed_at: string | null
          coupon_code: string
          coupon_id: string | null
          created_at: string
          discount_cents: number
          id: string
          mp_external_reference: string
          mp_payment_id: string | null
          mp_status_detail: string
          original_amount_cents: number
          paid_at: string | null
          partner_code: string
          partner_commission_pct: number | null
          partner_id: string | null
          partner_offer_id: string | null
          payer_cpf: string
          payer_email: string
          payer_name: string
          pix_expires_at: string | null
          pix_qr_code: string
          pix_qr_code_base64: string
          pix_ticket_url: string
          plan_id: string | null
          plan_name: string
          plan_slug: string
          referral_code: string
          referral_id: string | null
          status: string
          updated_at: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          access_token_hash?: string
          amount_cents?: number
          attribution_source?: string
          benefit_label?: string
          benefit_type?: string
          billing_type?: string
          campaign_id?: string | null
          claimed_at?: string | null
          coupon_code?: string
          coupon_id?: string | null
          created_at?: string
          discount_cents?: number
          id?: string
          mp_external_reference?: string
          mp_payment_id?: string | null
          mp_status_detail?: string
          original_amount_cents?: number
          paid_at?: string | null
          partner_code?: string
          partner_commission_pct?: number | null
          partner_id?: string | null
          partner_offer_id?: string | null
          payer_cpf?: string
          payer_email?: string
          payer_name?: string
          pix_expires_at?: string | null
          pix_qr_code?: string
          pix_qr_code_base64?: string
          pix_ticket_url?: string
          plan_id?: string | null
          plan_name?: string
          plan_slug?: string
          referral_code?: string
          referral_id?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          access_token_hash?: string
          amount_cents?: number
          attribution_source?: string
          benefit_label?: string
          benefit_type?: string
          billing_type?: string
          campaign_id?: string | null
          claimed_at?: string | null
          coupon_code?: string
          coupon_id?: string | null
          created_at?: string
          discount_cents?: number
          id?: string
          mp_external_reference?: string
          mp_payment_id?: string | null
          mp_status_detail?: string
          original_amount_cents?: number
          paid_at?: string | null
          partner_code?: string
          partner_commission_pct?: number | null
          partner_id?: string | null
          partner_offer_id?: string | null
          payer_cpf?: string
          payer_email?: string
          payer_name?: string
          pix_expires_at?: string | null
          pix_qr_code?: string
          pix_qr_code_base64?: string
          pix_ticket_url?: string
          plan_id?: string | null
          plan_name?: string
          plan_slug?: string
          referral_code?: string
          referral_id?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_plan_purchases_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "cf_promo_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_plan_purchases_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_plan_purchases_partner_offer_id_fkey"
            columns: ["partner_offer_id"]
            isOneToOne: false
            referencedRelation: "cf_partner_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_plan_purchases_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "cf_platform_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_plan_purchases_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "cf_referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_plan_purchases_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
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
      cf_platform_commercial_settings: {
        Row: {
          coupons_enabled: boolean
          id: string
          referral_benefit_cents: number
          referral_benefit_days: number
          referral_commission_pct: number
          referral_program_enabled: boolean
          referral_rules: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          coupons_enabled?: boolean
          id?: string
          referral_benefit_cents?: number
          referral_benefit_days?: number
          referral_commission_pct?: number
          referral_program_enabled?: boolean
          referral_rules?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          coupons_enabled?: boolean
          id?: string
          referral_benefit_cents?: number
          referral_benefit_days?: number
          referral_commission_pct?: number
          referral_program_enabled?: boolean
          referral_rules?: string
          updated_at?: string
          updated_by?: string | null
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
          default_mode: string
          id: string
          institutional_enabled: boolean
          institutional_number: string
          last_checked_at: string | null
          last_error: string | null
          max_instances_per_partner: number
          max_messages_month: number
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
          default_mode?: string
          id?: string
          institutional_enabled?: boolean
          institutional_number?: string
          last_checked_at?: string | null
          last_error?: string | null
          max_instances_per_partner?: number
          max_messages_month?: number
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
          default_mode?: string
          id?: string
          institutional_enabled?: boolean
          institutional_number?: string
          last_checked_at?: string | null
          last_error?: string | null
          max_instances_per_partner?: number
          max_messages_month?: number
          revision?: number
          selected_instance?: string
          updated_at?: string
          updated_by?: string | null
          webhook_url?: string
        }
        Relationships: []
      }
      cf_platform_message_templates: {
        Row: {
          body: string
          channel: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          scope: string
          subject: string
          template_key: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string
          channel?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          scope?: string
          subject?: string
          template_key: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          scope?: string
          subject?: string
          template_key?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cf_platform_mp_credentials: {
        Row: {
          access_token_ciphertext: string
          access_token_last4: string
          environment: string
          id: string
          mp_user_id: string
          public_key: string
          updated_at: string
          webhook_secret_ciphertext: string | null
          webhook_secret_last4: string | null
        }
        ComputedFields: never
        Insert: {
          access_token_ciphertext?: string
          access_token_last4?: string
          environment?: string
          id?: string
          mp_user_id?: string
          public_key?: string
          updated_at?: string
          webhook_secret_ciphertext?: string | null
          webhook_secret_last4?: string | null
        }
        Update: {
          access_token_ciphertext?: string
          access_token_last4?: string
          environment?: string
          id?: string
          mp_user_id?: string
          public_key?: string
          updated_at?: string
          webhook_secret_ciphertext?: string | null
          webhook_secret_last4?: string | null
        }
        Relationships: []
      }
      cf_platform_plans: {
        Row: {
          active: boolean
          ai_limit_month: number
          allow_custom_domain: boolean
          allow_own_evolution: boolean
          allow_white_label: boolean
          billing_type: string
          charge_limit: number | null
          client_limit: number | null
          created_at: string
          description: string
          id: string
          is_unlimited: boolean
          max_whatsapp_instances: number
          member_limit: number | null
          monthly_message_limit: number | null
          monthly_price_cents: number
          name: string
          slug: string | null
          sort_order: number
          trial_days: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          ai_limit_month?: number
          allow_custom_domain?: boolean
          allow_own_evolution?: boolean
          allow_white_label?: boolean
          billing_type?: string
          charge_limit?: number | null
          client_limit?: number | null
          created_at?: string
          description?: string
          id?: string
          is_unlimited?: boolean
          max_whatsapp_instances?: number
          member_limit?: number | null
          monthly_message_limit?: number | null
          monthly_price_cents?: number
          name: string
          slug?: string | null
          sort_order?: number
          trial_days?: number
        }
        Update: {
          active?: boolean
          ai_limit_month?: number
          allow_custom_domain?: boolean
          allow_own_evolution?: boolean
          allow_white_label?: boolean
          billing_type?: string
          charge_limit?: number | null
          client_limit?: number | null
          created_at?: string
          description?: string
          id?: string
          is_unlimited?: boolean
          max_whatsapp_instances?: number
          member_limit?: number | null
          monthly_message_limit?: number | null
          monthly_price_cents?: number
          name?: string
          slug?: string | null
          sort_order?: number
          trial_days?: number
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
      cf_portal_rate_events: {
        Row: {
          bucket_key: string
          created_at: string
          id: string
          scope: string
        }
        ComputedFields: never
        Insert: {
          bucket_key: string
          created_at?: string
          id?: string
          scope: string
        }
        Update: {
          bucket_key?: string
          created_at?: string
          id?: string
          scope?: string
        }
        Relationships: []
      }
      cf_portal_request_history: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string
          actor_type: string
          created_at: string
          details: NonNullable<Json>
          id: string
          request_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string
          actor_type?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          request_id: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string
          actor_type?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          request_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_portal_request_history_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "cf_portal_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_portal_request_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_portal_request_notifications: {
        Row: {
          channel: string
          client_id: string
          created_at: string
          event: string
          id: string
          message: string
          request_id: string | null
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          client_id: string
          created_at?: string
          event: string
          id?: string
          message?: string
          request_id?: string | null
          status?: string
          workspace_id: string
        }
        Update: {
          channel?: string
          client_id?: string
          created_at?: string
          event?: string
          id?: string
          message?: string
          request_id?: string | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_portal_request_notifications_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_portal_request_notifications_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "cf_portal_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_portal_request_notifications_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_portal_requests: {
        Row: {
          attachment_name: string
          attachment_path: string
          charge_id: string
          client_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decided_discount_cents: number
          decided_final_cents: number
          decided_first_due_date: string | null
          decided_installments: number
          decision_reason: string
          id: string
          info_request: string
          justification: string
          kind: string
          open_amount_cents: number
          original_amount_cents: number
          payment_proposal: string
          requested_discount_cents: number
          requested_due_date: string | null
          requested_installments: number
          requested_total_cents: number
          status: string
          token_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_name?: string
          attachment_path?: string
          charge_id: string
          client_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decided_discount_cents?: number
          decided_final_cents?: number
          decided_first_due_date?: string | null
          decided_installments?: number
          decision_reason?: string
          id?: string
          info_request?: string
          justification?: string
          kind: string
          open_amount_cents?: number
          original_amount_cents?: number
          payment_proposal?: string
          requested_discount_cents?: number
          requested_due_date?: string | null
          requested_installments?: number
          requested_total_cents?: number
          status?: string
          token_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attachment_name?: string
          attachment_path?: string
          charge_id?: string
          client_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decided_discount_cents?: number
          decided_final_cents?: number
          decided_first_due_date?: string | null
          decided_installments?: number
          decision_reason?: string
          id?: string
          info_request?: string
          justification?: string
          kind?: string
          open_amount_cents?: number
          original_amount_cents?: number
          payment_proposal?: string
          requested_discount_cents?: number
          requested_due_date?: string | null
          requested_installments?: number
          requested_total_cents?: number
          status?: string
          token_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_portal_requests_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_portal_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_portal_requests_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "cf_client_portal_tokens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_portal_requests_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_portal_settings: {
        Row: {
          allow_agreement: boolean
          allow_attachment: boolean
          allow_discount_requests: boolean
          allow_due_date_change: boolean
          allow_installments: boolean
          created_at: string
          max_discount_pct: number
          max_installments: number
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          allow_agreement?: boolean
          allow_attachment?: boolean
          allow_discount_requests?: boolean
          allow_due_date_change?: boolean
          allow_installments?: boolean
          created_at?: string
          max_discount_pct?: number
          max_installments?: number
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          allow_agreement?: boolean
          allow_attachment?: boolean
          allow_discount_requests?: boolean
          allow_due_date_change?: boolean
          allow_installments?: boolean
          created_at?: string
          max_discount_pct?: number
          max_installments?: number
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_portal_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_privacy_documents: {
        Row: {
          content: string
          created_at: string
          doc_key: string
          id: string
          published_at: string | null
          requires_legal_review: boolean
          status: string
          title: string
          updated_at: string
          updated_by: string | null
          version: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string
          created_at?: string
          doc_key: string
          id?: string
          published_at?: string | null
          requires_legal_review?: boolean
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          version?: string
          workspace_id?: string | null
        }
        Update: {
          content?: string
          created_at?: string
          doc_key?: string
          id?: string
          published_at?: string | null
          requires_legal_review?: boolean
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          version?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_privacy_documents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_privacy_request_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: string
          id: string
          note: string
          request_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          note?: string
          request_id: string
          workspace_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          note?: string
          request_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_privacy_request_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "cf_privacy_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_privacy_request_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_privacy_requests: {
        Row: {
          client_id: string | null
          created_at: string
          details: string
          due_at: string | null
          handled_at: string | null
          handled_by: string | null
          id: string
          identity_verified: boolean
          legal_basis: string
          legal_hold: boolean
          legal_hold_reason: string
          protocol: string
          request_type: string
          requester_email: string
          requester_name: string
          resolution_note: string
          retention_until: string | null
          source: string
          status: string
          subject: string
          updated_at: string
          updated_by: string | null
          verified_at: string | null
          verified_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          created_at?: string
          details?: string
          due_at?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          identity_verified?: boolean
          legal_basis?: string
          legal_hold?: boolean
          legal_hold_reason?: string
          protocol?: string
          request_type: string
          requester_email?: string
          requester_name?: string
          resolution_note?: string
          retention_until?: string | null
          source?: string
          status?: string
          subject?: string
          updated_at?: string
          updated_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
          workspace_id: string
        }
        Update: {
          client_id?: string | null
          created_at?: string
          details?: string
          due_at?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          identity_verified?: boolean
          legal_basis?: string
          legal_hold?: boolean
          legal_hold_reason?: string
          protocol?: string
          request_type?: string
          requester_email?: string
          requester_name?: string
          resolution_note?: string
          retention_until?: string | null
          source?: string
          status?: string
          subject?: string
          updated_at?: string
          updated_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_privacy_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_privacy_requests_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_privacy_settings: {
        Row: {
          contact_channel: string
          dpo_email: string
          dpo_name: string
          legal_hold_default: boolean
          response_days: number
          retention_years: number
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          contact_channel?: string
          dpo_email?: string
          dpo_name?: string
          legal_hold_default?: boolean
          response_days?: number
          retention_years?: number
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          contact_channel?: string
          dpo_email?: string
          dpo_name?: string
          legal_hold_default?: boolean
          response_days?: number
          retention_years?: number
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_privacy_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_prod_validation_items: {
        Row: {
          area: string
          blocking: boolean
          created_at: string
          detail: string
          evidence: NonNullable<Json>
          id: string
          item_key: string
          label: string
          run_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          area?: string
          blocking?: boolean
          created_at?: string
          detail?: string
          evidence?: NonNullable<Json>
          id?: string
          item_key: string
          label?: string
          run_id: string
          status?: string
        }
        Update: {
          area?: string
          blocking?: boolean
          created_at?: string
          detail?: string
          evidence?: NonNullable<Json>
          id?: string
          item_key?: string
          label?: string
          run_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_prod_validation_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "cf_prod_validation_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_prod_validation_runs: {
        Row: {
          environment: string
          executed_at: string
          executed_by: string | null
          id: string
          overall_status: string
          scope: string
          summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          environment?: string
          executed_at?: string
          executed_by?: string | null
          id?: string
          overall_status?: string
          scope?: string
          summary?: NonNullable<Json>
        }
        Update: {
          environment?: string
          executed_at?: string
          executed_by?: string | null
          id?: string
          overall_status?: string
          scope?: string
          summary?: NonNullable<Json>
        }
        Relationships: []
      }
      cf_production_readiness_runs: {
        Row: {
          executed_at: string
          executed_by: string | null
          id: string
          overall_status: string
          ready_for_production: boolean
          report: NonNullable<Json>
          scope: string
          summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          executed_at?: string
          executed_by?: string | null
          id?: string
          overall_status?: string
          ready_for_production?: boolean
          report?: NonNullable<Json>
          scope?: string
          summary?: NonNullable<Json>
        }
        Update: {
          executed_at?: string
          executed_by?: string | null
          id?: string
          overall_status?: string
          ready_for_production?: boolean
          report?: NonNullable<Json>
          scope?: string
          summary?: NonNullable<Json>
        }
        Relationships: []
      }
      cf_promo_benefit_uses: {
        Row: {
          benefit_label: string
          benefit_type: string
          campaign_id: string | null
          created_at: string
          discount_cents: number
          final_amount_cents: number
          id: string
          original_amount_cents: number
          payment_id: string | null
          plan_slug: string
          purchase_id: string | null
          referral_id: string | null
          status: string
          updated_at: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          benefit_label?: string
          benefit_type?: string
          campaign_id?: string | null
          created_at?: string
          discount_cents?: number
          final_amount_cents?: number
          id?: string
          original_amount_cents?: number
          payment_id?: string | null
          plan_slug?: string
          purchase_id?: string | null
          referral_id?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          benefit_label?: string
          benefit_type?: string
          campaign_id?: string | null
          created_at?: string
          discount_cents?: number
          final_amount_cents?: number
          id?: string
          original_amount_cents?: number
          payment_id?: string | null
          plan_slug?: string
          purchase_id?: string | null
          referral_id?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_promo_benefit_uses_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "cf_promo_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_promo_benefit_uses_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "cf_plan_purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_promo_benefit_uses_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "cf_referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_promo_benefit_uses_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_promo_campaign_plans: {
        Row: {
          campaign_id: string
          created_at: string
          discount_type: string
          discount_value: number
          id: string
          participates: boolean
          plan_slug: string
          promo_text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          discount_type?: string
          discount_value?: number
          id?: string
          participates?: boolean
          plan_slug: string
          promo_text?: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          discount_type?: string
          discount_value?: number
          id?: string
          participates?: boolean
          plan_slug?: string
          promo_text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_promo_campaign_plans_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "cf_promo_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_promo_campaigns: {
        Row: {
          accent_color: string
          allow_stacking: boolean
          banner_position: string
          banner_title: string
          button_label: string
          button_url: string
          created_at: string
          created_by: string | null
          description: string
          ends_at: string | null
          id: string
          image_url: string
          max_uses: number
          name: string
          priority: number
          promo_text: string
          show_home: boolean
          show_plan_cards: boolean
          show_plans: boolean
          starts_at: string | null
          status: string
          updated_at: string
          used_count: number
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          allow_stacking?: boolean
          banner_position?: string
          banner_title?: string
          button_label?: string
          button_url?: string
          created_at?: string
          created_by?: string | null
          description?: string
          ends_at?: string | null
          id?: string
          image_url?: string
          max_uses?: number
          name: string
          priority?: number
          promo_text?: string
          show_home?: boolean
          show_plan_cards?: boolean
          show_plans?: boolean
          starts_at?: string | null
          status?: string
          updated_at?: string
          used_count?: number
        }
        Update: {
          accent_color?: string
          allow_stacking?: boolean
          banner_position?: string
          banner_title?: string
          button_label?: string
          button_url?: string
          created_at?: string
          created_by?: string | null
          description?: string
          ends_at?: string | null
          id?: string
          image_url?: string
          max_uses?: number
          name?: string
          priority?: number
          promo_text?: string
          show_home?: boolean
          show_plan_cards?: boolean
          show_plans?: boolean
          starts_at?: string | null
          status?: string
          updated_at?: string
          used_count?: number
        }
        Relationships: []
      }
      cf_promo_notices: {
        Row: {
          accent_color: string
          audience: string
          body: string
          button_label: string
          button_url: string
          campaign_id: string | null
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          image_url: string
          is_active: boolean
          pages: string[]
          referral_program: boolean
          starts_at: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          audience?: string
          body?: string
          button_label?: string
          button_url?: string
          campaign_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          image_url?: string
          is_active?: boolean
          pages?: string[]
          referral_program?: boolean
          starts_at?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          accent_color?: string
          audience?: string
          body?: string
          button_label?: string
          button_url?: string
          campaign_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          image_url?: string
          is_active?: boolean
          pages?: string[]
          referral_program?: boolean
          starts_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_promo_notices_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "cf_promo_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_psp_charges: {
        Row: {
          amount_cents: number
          attempt_number: number
          authorization_code: string
          barcode: string
          card_brand: string
          card_last4: string
          charge_id: string
          checkout_url: string
          created_at: string
          decline_reason: string
          digitable_line: string
          expires_at: string | null
          fee_cents: number | null
          fee_source: string
          id: string
          installments: number
          method: string
          net_amount_cents: number | null
          paid_at: string | null
          pdf_url: string
          psp_charge_id: string
          psp_external_reference: string
          psp_key: string
          qr_code: string
          qr_code_base64: string
          raw_response: NonNullable<Json>
          routing_reason: string
          settled_at: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          attempt_number?: number
          authorization_code?: string
          barcode?: string
          card_brand?: string
          card_last4?: string
          charge_id: string
          checkout_url?: string
          created_at?: string
          decline_reason?: string
          digitable_line?: string
          expires_at?: string | null
          fee_cents?: number | null
          fee_source?: string
          id?: string
          installments?: number
          method?: string
          net_amount_cents?: number | null
          paid_at?: string | null
          pdf_url?: string
          psp_charge_id?: string
          psp_external_reference?: string
          psp_key: string
          qr_code?: string
          qr_code_base64?: string
          raw_response?: NonNullable<Json>
          routing_reason?: string
          settled_at?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          attempt_number?: number
          authorization_code?: string
          barcode?: string
          card_brand?: string
          card_last4?: string
          charge_id?: string
          checkout_url?: string
          created_at?: string
          decline_reason?: string
          digitable_line?: string
          expires_at?: string | null
          fee_cents?: number | null
          fee_source?: string
          id?: string
          installments?: number
          method?: string
          net_amount_cents?: number | null
          paid_at?: string | null
          pdf_url?: string
          psp_charge_id?: string
          psp_external_reference?: string
          psp_key?: string
          qr_code?: string
          qr_code_base64?: string
          raw_response?: NonNullable<Json>
          routing_reason?: string
          settled_at?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_psp_charges_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_psp_charges_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_psp_providers: {
        Row: {
          created_at: string
          credentials_ciphertext: string
          credentials_last4: string
          environment: string
          id: string
          is_enabled: boolean
          is_primary: boolean
          is_secondary: boolean
          last_error: string
          last_verified_at: string | null
          last_verified_message: string
          priority: number
          psp_key: string
          status: string
          supported_methods: string[]
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credentials_ciphertext?: string
          credentials_last4?: string
          environment?: string
          id?: string
          is_enabled?: boolean
          is_primary?: boolean
          is_secondary?: boolean
          last_error?: string
          last_verified_at?: string | null
          last_verified_message?: string
          priority?: number
          psp_key: string
          status?: string
          supported_methods?: string[]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          credentials_ciphertext?: string
          credentials_last4?: string
          environment?: string
          id?: string
          is_enabled?: boolean
          is_primary?: boolean
          is_secondary?: boolean
          last_error?: string
          last_verified_at?: string | null
          last_verified_message?: string
          priority?: number
          psp_key?: string
          status?: string
          supported_methods?: string[]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_psp_providers_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_psp_webhook_events: {
        Row: {
          event_id: string
          event_type: string
          id: string
          payload: NonNullable<Json>
          process_error: string
          processed: boolean
          processed_at: string | null
          psp_key: string
          received_at: string
          signature_valid: boolean
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          event_id?: string
          event_type?: string
          id?: string
          payload?: NonNullable<Json>
          process_error?: string
          processed?: boolean
          processed_at?: string | null
          psp_key: string
          received_at?: string
          signature_valid?: boolean
          workspace_id?: string | null
        }
        Update: {
          event_id?: string
          event_type?: string
          id?: string
          payload?: NonNullable<Json>
          process_error?: string
          processed?: boolean
          processed_at?: string | null
          psp_key?: string
          received_at?: string
          signature_valid?: boolean
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_psp_webhook_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_push_sent: {
        Row: {
          id: number
          notification_key: string
          sent_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          notification_key: string
          sent_at?: string
          workspace_id: string
        }
        Update: {
          id?: number
          notification_key?: string
          sent_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_push_sent_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_push_subscriptions: {
        Row: {
          active: boolean
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_seen_at: string
          p256dh: string
          user_agent: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_seen_at?: string
          p256dh: string
          user_agent?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          active?: boolean
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_seen_at?: string
          p256dh?: string
          user_agent?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_push_subscriptions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_rate_limit_hits: {
        Row: {
          bucket_key: string
          hit_at: string
          id: number
        }
        ComputedFields: never
        Insert: {
          bucket_key: string
          hit_at?: string
          id?: number
        }
        Update: {
          bucket_key?: string
          hit_at?: string
          id?: number
        }
        Relationships: []
      }
      cf_reconciliation_events: {
        Row: {
          action: string
          actor_user_id: string | null
          amount_cents: number
          charge_id: string | null
          created_at: string
          details: NonNullable<Json>
          divergence_cents: number
          id: string
          status: string
          transaction_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          amount_cents?: number
          charge_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          divergence_cents?: number
          id?: string
          status?: string
          transaction_id?: string | null
          workspace_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          amount_cents?: number
          charge_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          divergence_cents?: number
          id?: string
          status?: string
          transaction_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_reconciliation_events_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_reconciliation_events_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "cf_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_reconciliation_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_recovery_campaign_items: {
        Row: {
          amount_cents: number
          campaign_id: string
          charge_id: string
          client_id: string | null
          created_at: string
          days_overdue: number
          error_detail: string
          id: string
          message_id: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          campaign_id: string
          charge_id: string
          client_id?: string | null
          created_at?: string
          days_overdue?: number
          error_detail?: string
          id?: string
          message_id?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          campaign_id?: string
          charge_id?: string
          client_id?: string | null
          created_at?: string
          days_overdue?: number
          error_detail?: string
          id?: string
          message_id?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_recovery_campaign_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "cf_recovery_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_recovery_campaign_items_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_recovery_campaign_items_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_recovery_campaign_items_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "cf_comm_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_recovery_campaign_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_recovery_campaigns: {
        Row: {
          channel: string
          created_at: string
          created_by: string | null
          failed_count: number
          fallback_channels: string[]
          id: string
          name: string
          recovered_cents: number
          recovered_count: number
          review_note: string
          reviewed_at: string | null
          reviewed_by: string | null
          scheduled_for: string | null
          segment_max_amount_cents: number
          segment_max_days_overdue: number
          segment_min_amount_cents: number
          segment_min_days_overdue: number
          sent_count: number
          status: string
          template_key: string
          total_targets: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          created_at?: string
          created_by?: string | null
          failed_count?: number
          fallback_channels?: string[]
          id?: string
          name: string
          recovered_cents?: number
          recovered_count?: number
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          scheduled_for?: string | null
          segment_max_amount_cents?: number
          segment_max_days_overdue?: number
          segment_min_amount_cents?: number
          segment_min_days_overdue?: number
          sent_count?: number
          status?: string
          template_key?: string
          total_targets?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          created_by?: string | null
          failed_count?: number
          fallback_channels?: string[]
          id?: string
          name?: string
          recovered_cents?: number
          recovered_count?: number
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          scheduled_for?: string | null
          segment_max_amount_cents?: number
          segment_max_days_overdue?: number
          segment_min_amount_cents?: number
          segment_min_days_overdue?: number
          sent_count?: number
          status?: string
          template_key?: string
          total_targets?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_recovery_campaigns_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_referral_benefits: {
        Row: {
          amount_cents: number
          applied_at: string | null
          created_at: string
          created_by: string | null
          days: number
          id: string
          kind: string
          note: string
          referral_id: string | null
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          applied_at?: string | null
          created_at?: string
          created_by?: string | null
          days?: number
          id?: string
          kind?: string
          note?: string
          referral_id?: string | null
          status?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          applied_at?: string | null
          created_at?: string
          created_by?: string | null
          days?: number
          id?: string
          kind?: string
          note?: string
          referral_id?: string | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_referral_benefits_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "cf_referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_referral_benefits_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_referral_codes: {
        Row: {
          code: string
          created_at: string
          is_active: boolean
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          is_active?: boolean
          workspace_id: string
        }
        Update: {
          code?: string
          created_at?: string
          is_active?: boolean
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_referral_codes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_referral_events: {
        Row: {
          created_at: string
          detail: string
          event: string
          id: string
          metadata: NonNullable<Json>
          referral_code: string
          referral_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: string
          event?: string
          id?: string
          metadata?: NonNullable<Json>
          referral_code?: string
          referral_id?: string | null
        }
        Update: {
          created_at?: string
          detail?: string
          event?: string
          id?: string
          metadata?: NonNullable<Json>
          referral_code?: string
          referral_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_referral_events_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "cf_referrals"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_referral_program_settings: {
        Row: {
          allow_stacking: boolean
          client_area_enabled: boolean
          enabled: boolean
          id: string
          max_referrals_per_campaign: number
          priority_order: string[]
          progressive_tiers: NonNullable<Json>
          referred_auto_apply: boolean
          referred_discount_type: string
          referred_discount_value: number
          referred_first_purchase_only: boolean
          referred_max_uses: number
          referred_new_companies_only: boolean
          referred_plan_slugs: string[]
          referred_promo_code: string
          referred_used_count: number
          referred_valid_until: string | null
          reward_duration_days: number
          reward_fixed_cents: number
          reward_max_discount_pct: number
          reward_model: string
          reward_on_trial: boolean
          reward_percent: number
          reward_plan_slugs: string[]
          reward_validity_days: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          allow_stacking?: boolean
          client_area_enabled?: boolean
          enabled?: boolean
          id?: string
          max_referrals_per_campaign?: number
          priority_order?: string[]
          progressive_tiers?: NonNullable<Json>
          referred_auto_apply?: boolean
          referred_discount_type?: string
          referred_discount_value?: number
          referred_first_purchase_only?: boolean
          referred_max_uses?: number
          referred_new_companies_only?: boolean
          referred_plan_slugs?: string[]
          referred_promo_code?: string
          referred_used_count?: number
          referred_valid_until?: string | null
          reward_duration_days?: number
          reward_fixed_cents?: number
          reward_max_discount_pct?: number
          reward_model?: string
          reward_on_trial?: boolean
          reward_percent?: number
          reward_plan_slugs?: string[]
          reward_validity_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allow_stacking?: boolean
          client_area_enabled?: boolean
          enabled?: boolean
          id?: string
          max_referrals_per_campaign?: number
          priority_order?: string[]
          progressive_tiers?: NonNullable<Json>
          referred_auto_apply?: boolean
          referred_discount_type?: string
          referred_discount_value?: number
          referred_first_purchase_only?: boolean
          referred_max_uses?: number
          referred_new_companies_only?: boolean
          referred_plan_slugs?: string[]
          referred_promo_code?: string
          referred_used_count?: number
          referred_valid_until?: string | null
          reward_duration_days?: number
          reward_fixed_cents?: number
          reward_max_discount_pct?: number
          reward_model?: string
          reward_on_trial?: boolean
          reward_percent?: number
          reward_plan_slugs?: string[]
          reward_validity_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cf_referral_reward_applications: {
        Row: {
          applied_at: string
          created_at: string
          discount_cents: number
          final_amount_cents: number
          id: string
          note: string
          original_amount_cents: number
          payment_id: string | null
          percent: number
          plan_slug: string
          reversed_at: string | null
          reward_id: string
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          created_at?: string
          discount_cents?: number
          final_amount_cents?: number
          id?: string
          note?: string
          original_amount_cents?: number
          payment_id?: string | null
          percent?: number
          plan_slug?: string
          reversed_at?: string | null
          reward_id: string
          status?: string
          workspace_id: string
        }
        Update: {
          applied_at?: string
          created_at?: string
          discount_cents?: number
          final_amount_cents?: number
          id?: string
          note?: string
          original_amount_cents?: number
          payment_id?: string | null
          percent?: number
          plan_slug?: string
          reversed_at?: string | null
          reward_id?: string
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_referral_reward_applications_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "cf_subscription_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_referral_reward_applications_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "cf_referral_rewards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_referral_reward_applications_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_referral_rewards: {
        Row: {
          amount_cents: number
          applications_count: number
          applied_at: string | null
          applied_payment_id: string | null
          applied_plan_slug: string
          campaign_id: string | null
          created_at: string
          duration_days: number
          expired_at: string | null
          expires_at: string | null
          id: string
          kind: string
          last_applied_at: string | null
          note: string
          percent: number
          period_ends_at: string | null
          referral_id: string | null
          status: string
          updated_at: string
          uses_remaining: number
          uses_total: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          applications_count?: number
          applied_at?: string | null
          applied_payment_id?: string | null
          applied_plan_slug?: string
          campaign_id?: string | null
          created_at?: string
          duration_days?: number
          expired_at?: string | null
          expires_at?: string | null
          id?: string
          kind?: string
          last_applied_at?: string | null
          note?: string
          percent?: number
          period_ends_at?: string | null
          referral_id?: string | null
          status?: string
          updated_at?: string
          uses_remaining?: number
          uses_total?: number
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          applications_count?: number
          applied_at?: string | null
          applied_payment_id?: string | null
          applied_plan_slug?: string
          campaign_id?: string | null
          created_at?: string
          duration_days?: number
          expired_at?: string | null
          expires_at?: string | null
          id?: string
          kind?: string
          last_applied_at?: string | null
          note?: string
          percent?: number
          period_ends_at?: string | null
          referral_id?: string | null
          status?: string
          updated_at?: string
          uses_remaining?: number
          uses_total?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_referral_rewards_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "cf_promo_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_referral_rewards_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "cf_referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_referral_rewards_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_referrals: {
        Row: {
          approved_at: string | null
          campaign_id: string | null
          cancelled_at: string | null
          converted_at: string | null
          created_at: string
          fraud_flag: boolean
          fraud_reason: string
          id: string
          lifecycle_status: string
          referral_code: string
          referred_discount_cents: number
          referred_discount_type: string
          referred_discount_value: number
          referred_document: string
          referred_email: string
          referred_plan_slug: string
          referred_purchase_id: string | null
          referred_subscription_payment_id: string | null
          referred_workspace_id: string | null
          referrer_workspace_id: string
          refunded_at: string | null
          review_note: string
          reward_released_at: string | null
          signup_started_at: string | null
          status: string
          updated_at: string
          visitor_identified_at: string | null
          visitor_token: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          campaign_id?: string | null
          cancelled_at?: string | null
          converted_at?: string | null
          created_at?: string
          fraud_flag?: boolean
          fraud_reason?: string
          id?: string
          lifecycle_status?: string
          referral_code: string
          referred_discount_cents?: number
          referred_discount_type?: string
          referred_discount_value?: number
          referred_document?: string
          referred_email?: string
          referred_plan_slug?: string
          referred_purchase_id?: string | null
          referred_subscription_payment_id?: string | null
          referred_workspace_id?: string | null
          referrer_workspace_id: string
          refunded_at?: string | null
          review_note?: string
          reward_released_at?: string | null
          signup_started_at?: string | null
          status?: string
          updated_at?: string
          visitor_identified_at?: string | null
          visitor_token?: string
        }
        Update: {
          approved_at?: string | null
          campaign_id?: string | null
          cancelled_at?: string | null
          converted_at?: string | null
          created_at?: string
          fraud_flag?: boolean
          fraud_reason?: string
          id?: string
          lifecycle_status?: string
          referral_code?: string
          referred_discount_cents?: number
          referred_discount_type?: string
          referred_discount_value?: number
          referred_document?: string
          referred_email?: string
          referred_plan_slug?: string
          referred_purchase_id?: string | null
          referred_subscription_payment_id?: string | null
          referred_workspace_id?: string | null
          referrer_workspace_id?: string
          refunded_at?: string | null
          review_note?: string
          reward_released_at?: string | null
          signup_started_at?: string | null
          status?: string
          updated_at?: string
          visitor_identified_at?: string | null
          visitor_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_referrals_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "cf_promo_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_referrals_referred_purchase_id_fkey"
            columns: ["referred_purchase_id"]
            isOneToOne: false
            referencedRelation: "cf_plan_purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_referrals_referred_subscription_payment_id_fkey"
            columns: ["referred_subscription_payment_id"]
            isOneToOne: false
            referencedRelation: "cf_subscription_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_referrals_referred_workspace_id_fkey"
            columns: ["referred_workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_referrals_referrer_workspace_id_fkey"
            columns: ["referrer_workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_release_diagnostics: {
        Row: {
          app_url: string
          checks: NonNullable<Json>
          created_at: string
          environment: string
          executed_at: string
          executed_by: string | null
          id: string
          notes: string
          release_ref: string
          status: string
          summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          app_url?: string
          checks?: NonNullable<Json>
          created_at?: string
          environment?: string
          executed_at?: string
          executed_by?: string | null
          id?: string
          notes?: string
          release_ref?: string
          status?: string
          summary?: NonNullable<Json>
        }
        Update: {
          app_url?: string
          checks?: NonNullable<Json>
          created_at?: string
          environment?: string
          executed_at?: string
          executed_by?: string | null
          id?: string
          notes?: string
          release_ref?: string
          status?: string
          summary?: NonNullable<Json>
        }
        Relationships: []
      }
      cf_report_artifacts: {
        Row: {
          access_token: string
          content_text: string
          created_at: string
          expires_at: string
          filename: string
          id: string
          mime_type: string
          run_id: string | null
          size_bytes: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          content_text?: string
          created_at?: string
          expires_at?: string
          filename: string
          id?: string
          mime_type?: string
          run_id?: string | null
          size_bytes?: number
          workspace_id: string
        }
        Update: {
          access_token?: string
          content_text?: string
          created_at?: string
          expires_at?: string
          filename?: string
          id?: string
          mime_type?: string
          run_id?: string | null
          size_bytes?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_report_artifacts_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "cf_report_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_report_artifacts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_report_deliveries: {
        Row: {
          attempts: number
          comm_message_id: string
          created_at: string
          id: string
          last_error: string
          recipient_email: string
          recipient_name: string
          run_id: string
          sent_at: string | null
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          comm_message_id?: string
          created_at?: string
          id?: string
          last_error?: string
          recipient_email: string
          recipient_name?: string
          run_id: string
          sent_at?: string | null
          status?: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          comm_message_id?: string
          created_at?: string
          id?: string
          last_error?: string
          recipient_email?: string
          recipient_name?: string
          run_id?: string
          sent_at?: string | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_report_deliveries_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "cf_report_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_report_deliveries_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_report_runs: {
        Row: {
          artifact_id: string | null
          created_at: string
          created_by: string | null
          error: string
          finished_at: string | null
          format: string
          id: string
          period_from: string
          period_to: string
          recipients_failed: number
          recipients_sent: number
          recipients_total: number
          report_kind: string
          schedule_id: string | null
          status: string
          template_id: string | null
          triggered_by: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          artifact_id?: string | null
          created_at?: string
          created_by?: string | null
          error?: string
          finished_at?: string | null
          format?: string
          id?: string
          period_from: string
          period_to: string
          recipients_failed?: number
          recipients_sent?: number
          recipients_total?: number
          report_kind?: string
          schedule_id?: string | null
          status?: string
          template_id?: string | null
          triggered_by?: string
          workspace_id: string
        }
        Update: {
          artifact_id?: string | null
          created_at?: string
          created_by?: string | null
          error?: string
          finished_at?: string | null
          format?: string
          id?: string
          period_from?: string
          period_to?: string
          recipients_failed?: number
          recipients_sent?: number
          recipients_total?: number
          report_kind?: string
          schedule_id?: string | null
          status?: string
          template_id?: string | null
          triggered_by?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_report_runs_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "cf_report_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_report_runs_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "cf_report_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_report_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_report_schedules: {
        Row: {
          created_at: string
          created_by: string | null
          day_of_month: number
          enabled: boolean
          format: string
          frequency: string
          id: string
          indicators: string[]
          last_error: string
          last_run_at: string | null
          last_status: string
          name: string
          next_run_at: string | null
          period_mode: string
          recipients: NonNullable<Json>
          report_kind: string
          send_time: string
          template_id: string | null
          timezone: string
          updated_at: string
          weekday: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          day_of_month?: number
          enabled?: boolean
          format?: string
          frequency?: string
          id?: string
          indicators?: string[]
          last_error?: string
          last_run_at?: string | null
          last_status?: string
          name: string
          next_run_at?: string | null
          period_mode?: string
          recipients?: NonNullable<Json>
          report_kind?: string
          send_time?: string
          template_id?: string | null
          timezone?: string
          updated_at?: string
          weekday?: number
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          day_of_month?: number
          enabled?: boolean
          format?: string
          frequency?: string
          id?: string
          indicators?: string[]
          last_error?: string
          last_run_at?: string | null
          last_status?: string
          name?: string
          next_run_at?: string | null
          period_mode?: string
          recipients?: NonNullable<Json>
          report_kind?: string
          send_time?: string
          template_id?: string | null
          timezone?: string
          updated_at?: string
          weekday?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_report_schedules_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "cf_report_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_report_schedules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_report_templates: {
        Row: {
          branding: NonNullable<Json>
          created_at: string
          created_by: string | null
          format: string
          id: string
          indicators: string[]
          is_active: boolean
          name: string
          partner_id: string | null
          report_kind: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          branding?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          format?: string
          id?: string
          indicators?: string[]
          is_active?: boolean
          name: string
          partner_id?: string | null
          report_kind?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          branding?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          format?: string
          id?: string
          indicators?: string[]
          is_active?: boolean
          name?: string
          partner_id?: string | null
          report_kind?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_report_templates_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_report_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_reward_notifications: {
        Row: {
          channel: string
          created_at: string
          dedupe_key: string
          detail: string
          id: string
          kind: string
          reward_id: string | null
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          created_at?: string
          dedupe_key?: string
          detail?: string
          id?: string
          kind?: string
          reward_id?: string | null
          status?: string
          workspace_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          dedupe_key?: string
          detail?: string
          id?: string
          kind?: string
          reward_id?: string | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_reward_notifications_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "cf_referral_rewards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_reward_notifications_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_risk_settings: {
        Row: {
          attention_score: number
          high_score: number
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attention_score?: number
          high_score?: number
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          attention_score?: number
          high_score?: number
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_risk_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_scheduled_messages: {
        Row: {
          attempts: number
          charge_id: string
          client_id: string | null
          created_at: string
          dedupe_key: string
          id: string
          last_error: string | null
          message_id: string | null
          rule_id: string | null
          scheduled_for: string
          sent_at: string | null
          status: string
          template_key: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          charge_id: string
          client_id?: string | null
          created_at?: string
          dedupe_key: string
          id?: string
          last_error?: string | null
          message_id?: string | null
          rule_id?: string | null
          scheduled_for: string
          sent_at?: string | null
          status?: string
          template_key?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          charge_id?: string
          client_id?: string | null
          created_at?: string
          dedupe_key?: string
          id?: string
          last_error?: string | null
          message_id?: string | null
          rule_id?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          template_key?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_scheduled_messages_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_scheduled_messages_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_scheduled_messages_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "cf_collection_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_scheduled_messages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_seo_events: {
        Row: {
          campaign: string
          created_at: string
          event_name: string
          id: string
          medium: string
          meta: NonNullable<Json>
          path: string
          referrer_host: string
          session_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          campaign?: string
          created_at?: string
          event_name: string
          id?: string
          medium?: string
          meta?: NonNullable<Json>
          path?: string
          referrer_host?: string
          session_id?: string
          source?: string
        }
        Update: {
          campaign?: string
          created_at?: string
          event_name?: string
          id?: string
          medium?: string
          meta?: NonNullable<Json>
          path?: string
          referrer_host?: string
          session_id?: string
          source?: string
        }
        Relationships: []
      }
      cf_split_recipients: {
        Row: {
          created_at: string
          document: string
          email: string
          id: string
          is_active: boolean
          kind: string
          name: string
          psp_key: string
          psp_recipient_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document?: string
          email?: string
          id?: string
          is_active?: boolean
          kind?: string
          name: string
          psp_key?: string
          psp_recipient_id?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          document?: string
          email?: string
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          psp_key?: string
          psp_recipient_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_split_recipients_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_split_rules: {
        Row: {
          applies_to: string
          created_at: string
          fixed_cents: number
          id: string
          is_active: boolean
          name: string
          percentage: number
          recipient_id: string
          split_type: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          applies_to?: string
          created_at?: string
          fixed_cents?: number
          id?: string
          is_active?: boolean
          name?: string
          percentage?: number
          recipient_id: string
          split_type?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          applies_to?: string
          created_at?: string
          fixed_cents?: number
          id?: string
          is_active?: boolean
          name?: string
          percentage?: number
          recipient_id?: string
          split_type?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_split_rules_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "cf_split_recipients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_split_rules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_split_transfers: {
        Row: {
          amount_cents: number
          charge_id: string | null
          created_at: string
          fee_cents: number
          id: string
          is_native: boolean
          note: string
          psp_charge_id: string | null
          psp_key: string
          psp_transfer_id: string
          recipient_id: string | null
          refund_reason: string
          refunded_cents: number
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          charge_id?: string | null
          created_at?: string
          fee_cents?: number
          id?: string
          is_native?: boolean
          note?: string
          psp_charge_id?: string | null
          psp_key?: string
          psp_transfer_id?: string
          recipient_id?: string | null
          refund_reason?: string
          refunded_cents?: number
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          charge_id?: string | null
          created_at?: string
          fee_cents?: number
          id?: string
          is_native?: boolean
          note?: string
          psp_charge_id?: string | null
          psp_key?: string
          psp_transfer_id?: string
          recipient_id?: string | null
          refund_reason?: string
          refunded_cents?: number
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_split_transfers_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_split_transfers_psp_charge_id_fkey"
            columns: ["psp_charge_id"]
            isOneToOne: false
            referencedRelation: "cf_psp_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_split_transfers_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "cf_split_recipients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_split_transfers_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_subscription_events: {
        Row: {
          actor_user_id: string | null
          amount_cents: number
          created_at: string
          event_type: string
          from_plan_slug: string
          id: string
          metadata: NonNullable<Json>
          to_plan_slug: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          amount_cents?: number
          created_at?: string
          event_type: string
          from_plan_slug?: string
          id?: string
          metadata?: NonNullable<Json>
          to_plan_slug?: string
          workspace_id: string
        }
        Update: {
          actor_user_id?: string | null
          amount_cents?: number
          created_at?: string
          event_type?: string
          from_plan_slug?: string
          id?: string
          metadata?: NonNullable<Json>
          to_plan_slug?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_subscription_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_subscription_payments: {
        Row: {
          amount_cents: number
          benefit_label: string
          benefit_type: string
          billing_type: string
          coupon_code: string
          coupon_id: string | null
          created_at: string
          created_by: string | null
          discount_cents: number
          id: string
          mp_external_reference: string
          mp_payment_id: string | null
          mp_status_detail: string
          original_amount_cents: number
          paid_at: string | null
          partner_id: string | null
          partner_offer_id: string | null
          payer_email: string
          pix_expires_at: string | null
          pix_qr_code: string
          pix_qr_code_base64: string
          pix_ticket_url: string
          plan_id: string | null
          plan_name: string
          plan_slug: string
          referral_id: string | null
          reward_id: string | null
          status: string
          subscription_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          benefit_label?: string
          benefit_type?: string
          billing_type?: string
          coupon_code?: string
          coupon_id?: string | null
          created_at?: string
          created_by?: string | null
          discount_cents?: number
          id?: string
          mp_external_reference?: string
          mp_payment_id?: string | null
          mp_status_detail?: string
          original_amount_cents?: number
          paid_at?: string | null
          partner_id?: string | null
          partner_offer_id?: string | null
          payer_email?: string
          pix_expires_at?: string | null
          pix_qr_code?: string
          pix_qr_code_base64?: string
          pix_ticket_url?: string
          plan_id?: string | null
          plan_name?: string
          plan_slug?: string
          referral_id?: string | null
          reward_id?: string | null
          status?: string
          subscription_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          benefit_label?: string
          benefit_type?: string
          billing_type?: string
          coupon_code?: string
          coupon_id?: string | null
          created_at?: string
          created_by?: string | null
          discount_cents?: number
          id?: string
          mp_external_reference?: string
          mp_payment_id?: string | null
          mp_status_detail?: string
          original_amount_cents?: number
          paid_at?: string | null
          partner_id?: string | null
          partner_offer_id?: string | null
          payer_email?: string
          pix_expires_at?: string | null
          pix_qr_code?: string
          pix_qr_code_base64?: string
          pix_ticket_url?: string
          plan_id?: string | null
          plan_name?: string
          plan_slug?: string
          referral_id?: string | null
          reward_id?: string | null
          status?: string
          subscription_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_subscription_payments_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_subscription_payments_partner_offer_id_fkey"
            columns: ["partner_offer_id"]
            isOneToOne: false
            referencedRelation: "cf_partner_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_subscription_payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "cf_platform_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_subscription_payments_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "cf_referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_subscription_payments_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "cf_referral_rewards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_subscription_payments_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "cf_workspace_subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_subscription_payments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_suppliers: {
        Row: {
          created_at: string
          document: string
          email: string
          id: string
          name: string
          notes: string
          phone: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document?: string
          email?: string
          id?: string
          name: string
          notes?: string
          phone?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          document?: string
          email?: string
          id?: string
          name?: string
          notes?: string
          phone?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_suppliers_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_support_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          file_size: number
          file_url: string
          id: string
          reply_id: string | null
          request_id: string
          uploaded_by: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number
          file_url?: string
          id?: string
          reply_id?: string | null
          request_id: string
          uploaded_by?: string | null
          workspace_id?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number
          file_url?: string
          id?: string
          reply_id?: string | null
          request_id?: string
          uploaded_by?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_support_attachments_reply_id_fkey"
            columns: ["reply_id"]
            isOneToOne: false
            referencedRelation: "cf_support_replies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_support_attachments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "cf_support_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_support_attachments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_support_replies: {
        Row: {
          author_name: string
          author_user_id: string | null
          created_at: string
          id: string
          is_internal: boolean
          message: string
          request_id: string
          status_after: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          author_name?: string
          author_user_id?: string | null
          created_at?: string
          id?: string
          is_internal?: boolean
          message: string
          request_id: string
          status_after?: string
          workspace_id?: string | null
        }
        Update: {
          author_name?: string
          author_user_id?: string | null
          created_at?: string
          id?: string
          is_internal?: boolean
          message?: string
          request_id?: string
          status_after?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_support_replies_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "cf_support_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_support_requests: {
        Row: {
          assignee_user_id: string | null
          attachment_path: string
          attachment_url: string
          charge_id: string | null
          client_id: string | null
          contract_id: string | null
          created_at: string
          description: string
          due_at: string | null
          email_error: string
          email_notified: boolean
          first_response_at: string | null
          id: string
          priority: string
          protocol: string
          request_type: string
          requester_email: string
          requester_name: string
          resolved_at: string | null
          status: string
          subject: string
          updated_at: string
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          assignee_user_id?: string | null
          attachment_path?: string
          attachment_url?: string
          charge_id?: string | null
          client_id?: string | null
          contract_id?: string | null
          created_at?: string
          description: string
          due_at?: string | null
          email_error?: string
          email_notified?: boolean
          first_response_at?: string | null
          id?: string
          priority?: string
          protocol: string
          request_type?: string
          requester_email?: string
          requester_name?: string
          resolved_at?: string | null
          status?: string
          subject: string
          updated_at?: string
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          assignee_user_id?: string | null
          attachment_path?: string
          attachment_url?: string
          charge_id?: string | null
          client_id?: string | null
          contract_id?: string | null
          created_at?: string
          description?: string
          due_at?: string | null
          email_error?: string
          email_notified?: boolean
          first_response_at?: string | null
          id?: string
          priority?: string
          protocol?: string
          request_type?: string
          requester_email?: string
          requester_name?: string
          resolved_at?: string | null
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_support_requests_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "cf_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_support_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "cf_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_support_requests_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "cf_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_support_requests_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_team_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          job_role: string
          permissions: NonNullable<Json>
          status: string
          token_ciphertext: string
          token_hash: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invited_by?: string | null
          job_role?: string
          permissions?: NonNullable<Json>
          status?: string
          token_ciphertext?: string
          token_hash: string
          workspace_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          job_role?: string
          permissions?: NonNullable<Json>
          status?: string
          token_ciphertext?: string
          token_hash?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_team_invites_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_test_recipients: {
        Row: {
          active: boolean
          authorized_by: string | null
          consent_confirmed: boolean
          created_at: string
          id: string
          label: string
          phone: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          authorized_by?: string | null
          consent_confirmed?: boolean
          created_at?: string
          id?: string
          label?: string
          phone: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          active?: boolean
          authorized_by?: string | null
          consent_confirmed?: boolean
          created_at?: string
          id?: string
          label?: string
          phone?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_test_recipients_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_transaction_cost_allocations: {
        Row: {
          amount_cents: number
          cost_center_id: string
          created_at: string
          id: string
          share_pct: number
          transaction_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          cost_center_id: string
          created_at?: string
          id?: string
          share_pct: number
          transaction_id: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          cost_center_id?: string
          created_at?: string
          id?: string
          share_pct?: number
          transaction_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_transaction_cost_allocations_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cf_cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_transaction_cost_allocations_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "cf_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_transaction_cost_allocations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_transactions: {
        Row: {
          amount_cents: number
          attachment_url: string
          category: string
          charge_id: string | null
          client_id: string | null
          cost_center_id: string | null
          created_at: string
          description: string
          id: string
          notes: string
          occurred_at: string
          payable_id: string | null
          payment_method: string
          reconciled_at: string | null
          reconciliation_note: string
          source: string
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
          cost_center_id?: string | null
          created_at?: string
          description: string
          id?: string
          notes?: string
          occurred_at?: string
          payable_id?: string | null
          payment_method?: string
          reconciled_at?: string | null
          reconciliation_note?: string
          source?: string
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
          cost_center_id?: string | null
          created_at?: string
          description?: string
          id?: string
          notes?: string
          occurred_at?: string
          payable_id?: string | null
          payment_method?: string
          reconciled_at?: string | null
          reconciliation_note?: string
          source?: string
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
            foreignKeyName: "cf_transactions_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cf_cost_centers"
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
      cf_webhook_deliveries: {
        Row: {
          attempts: number
          created_at: string
          dedupe_key: string
          delivered_at: string | null
          duration_ms: number | null
          event: string
          id: string
          last_error: string
          last_status_code: number | null
          next_attempt_at: string | null
          payload: NonNullable<Json>
          response_body: string
          status: string
          updated_at: string
          webhook_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          dedupe_key: string
          delivered_at?: string | null
          duration_ms?: number | null
          event: string
          id?: string
          last_error?: string
          last_status_code?: number | null
          next_attempt_at?: string | null
          payload?: NonNullable<Json>
          response_body?: string
          status?: string
          updated_at?: string
          webhook_id: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          dedupe_key?: string
          delivered_at?: string | null
          duration_ms?: number | null
          event?: string
          id?: string
          last_error?: string
          last_status_code?: number | null
          next_attempt_at?: string | null
          payload?: NonNullable<Json>
          response_body?: string
          status?: string
          updated_at?: string
          webhook_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_webhook_deliveries_webhook_id_fkey"
            columns: ["webhook_id"]
            isOneToOne: false
            referencedRelation: "cf_webhooks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_webhook_deliveries_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_webhook_inbound_events: {
        Row: {
          attempts: number
          event_id: string
          event_type: string
          id: string
          last_error: string
          payload: NonNullable<Json>
          processed_at: string | null
          provider: string
          received_at: string
          signature_valid: boolean | null
          status: string
          updated_at: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          event_id?: string
          event_type?: string
          id?: string
          last_error?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          provider?: string
          received_at?: string
          signature_valid?: boolean | null
          status?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          attempts?: number
          event_id?: string
          event_type?: string
          id?: string
          last_error?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          provider?: string
          received_at?: string
          signature_valid?: boolean | null
          status?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_webhook_inbound_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_webhooks: {
        Row: {
          created_at: string
          created_by: string | null
          events: string[]
          id: string
          is_active: boolean
          name: string
          secret_ciphertext: string
          updated_at: string
          url: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          events?: string[]
          id?: string
          is_active?: boolean
          name?: string
          secret_ciphertext?: string
          updated_at?: string
          url: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          events?: string[]
          id?: string
          is_active?: boolean
          name?: string
          secret_ciphertext?: string
          updated_at?: string
          url?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_webhooks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_whatsapp_template_bindings: {
        Row: {
          channel: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          rule_key: string
          template_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          rule_key: string
          template_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          rule_key?: string
          template_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_whatsapp_template_bindings_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "cf_whatsapp_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_whatsapp_template_bindings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_whatsapp_templates: {
        Row: {
          approved_at: string | null
          body_text: string
          category: string
          created_at: string
          created_by: string | null
          footer_text: string
          header_text: string
          id: string
          language: string
          last_status_check_at: string | null
          meta_template_id: string
          name: string
          rejection_reason: string
          sample_values: NonNullable<Json>
          status: string
          submitted_at: string | null
          updated_at: string
          variables: string[]
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          body_text: string
          category?: string
          created_at?: string
          created_by?: string | null
          footer_text?: string
          header_text?: string
          id?: string
          language?: string
          last_status_check_at?: string | null
          meta_template_id?: string
          name: string
          rejection_reason?: string
          sample_values?: NonNullable<Json>
          status?: string
          submitted_at?: string | null
          updated_at?: string
          variables?: string[]
          workspace_id: string
        }
        Update: {
          approved_at?: string | null
          body_text?: string
          category?: string
          created_at?: string
          created_by?: string | null
          footer_text?: string
          header_text?: string
          id?: string
          language?: string
          last_status_check_at?: string | null
          meta_template_id?: string
          name?: string
          rejection_reason?: string
          sample_values?: NonNullable<Json>
          status?: string
          submitted_at?: string | null
          updated_at?: string
          variables?: string[]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_whatsapp_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_wl_addons: {
        Row: {
          active: boolean
          code: string
          created_at: string
          description: string
          extra_ai_requests_month: number
          extra_companies: number
          extra_module_grants: NonNullable<Json>
          extra_users: number
          id: string
          module_key: string
          name: string
          periodicity: string
          price_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          description?: string
          extra_ai_requests_month?: number
          extra_companies?: number
          extra_module_grants?: NonNullable<Json>
          extra_users?: number
          id?: string
          module_key?: string
          name: string
          periodicity?: string
          price_cents?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          description?: string
          extra_ai_requests_month?: number
          extra_companies?: number
          extra_module_grants?: NonNullable<Json>
          extra_users?: number
          id?: string
          module_key?: string
          name?: string
          periodicity?: string
          price_cents?: number
          updated_at?: string
        }
        Relationships: []
      }
      cf_wl_license_addons: {
        Row: {
          addon_id: string
          cancelled_at: string | null
          contracted_at: string
          contracted_by: string | null
          created_at: string
          id: string
          partner_id: string
          price_cents: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          addon_id: string
          cancelled_at?: string | null
          contracted_at?: string
          contracted_by?: string | null
          created_at?: string
          id?: string
          partner_id: string
          price_cents?: number
          status?: string
          updated_at?: string
        }
        Update: {
          addon_id?: string
          cancelled_at?: string | null
          contracted_at?: string
          contracted_by?: string | null
          created_at?: string
          id?: string
          partner_id?: string
          price_cents?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_wl_license_addons_addon_id_fkey"
            columns: ["addon_id"]
            isOneToOne: false
            referencedRelation: "cf_wl_addons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_wl_license_addons_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_wl_license_events: {
        Row: {
          actor_user_id: string | null
          created_at: string
          event_type: string
          id: string
          new_state: NonNullable<Json>
          partner_id: string
          previous_state: NonNullable<Json>
          reason: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          new_state?: NonNullable<Json>
          partner_id: string
          previous_state?: NonNullable<Json>
          reason?: string
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          new_state?: NonNullable<Json>
          partner_id?: string
          previous_state?: NonNullable<Json>
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_wl_license_events_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_wl_licenses: {
        Row: {
          activated_at: string
          allowed_modules: string[]
          created_at: string
          expires_at: string | null
          features: NonNullable<Json>
          id: string
          license_code: string
          limits: NonNullable<Json>
          max_ai_requests_month: number
          max_companies: number
          max_users: number
          notes: string
          partner_id: string
          periodicity: string
          plan_id: string | null
          plan_name: string
          price_cents: number
          status: string
          suspended_at: string | null
          trial_ends_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string
          allowed_modules?: string[]
          created_at?: string
          expires_at?: string | null
          features?: NonNullable<Json>
          id?: string
          license_code?: string
          limits?: NonNullable<Json>
          max_ai_requests_month?: number
          max_companies?: number
          max_users?: number
          notes?: string
          partner_id: string
          periodicity?: string
          plan_id?: string | null
          plan_name?: string
          price_cents?: number
          status?: string
          suspended_at?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          activated_at?: string
          allowed_modules?: string[]
          created_at?: string
          expires_at?: string | null
          features?: NonNullable<Json>
          id?: string
          license_code?: string
          limits?: NonNullable<Json>
          max_ai_requests_month?: number
          max_companies?: number
          max_users?: number
          notes?: string
          partner_id?: string
          periodicity?: string
          plan_id?: string | null
          plan_name?: string
          price_cents?: number
          status?: string
          suspended_at?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_wl_licenses_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: true
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_wl_module_catalog: {
        Row: {
          category: string
          commercially_available: boolean
          created_at: string
          dependencies: string[]
          description: string
          id: string
          is_active: boolean
          is_addon: boolean
          label: string
          module_key: string
          requirements: string[]
          sort_order: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          commercially_available?: boolean
          created_at?: string
          dependencies?: string[]
          description?: string
          id?: string
          is_active?: boolean
          is_addon?: boolean
          label: string
          module_key: string
          requirements?: string[]
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          category?: string
          commercially_available?: boolean
          created_at?: string
          dependencies?: string[]
          description?: string
          id?: string
          is_active?: boolean
          is_addon?: boolean
          label?: string
          module_key?: string
          requirements?: string[]
          sort_order?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cf_wl_module_settings: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          limits: NonNullable<Json>
          module_key: string
          partner_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          limits?: NonNullable<Json>
          module_key: string
          partner_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          limits?: NonNullable<Json>
          module_key?: string
          partner_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cf_wl_module_settings_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_wl_plans: {
        Row: {
          active: boolean
          ai_limit_month: number
          allow_custom_domain: boolean
          allow_own_evolution: boolean
          allow_white_label: boolean
          code: string
          created_at: string
          description: string
          id: string
          included_modules: string[]
          limits: NonNullable<Json>
          max_messages_month: number
          max_whatsapp_instances: number
          name: string
          periodicity: string
          price_cents: number
          sort_order: number
          trial_days: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          ai_limit_month?: number
          allow_custom_domain?: boolean
          allow_own_evolution?: boolean
          allow_white_label?: boolean
          code: string
          created_at?: string
          description?: string
          id?: string
          included_modules?: string[]
          limits?: NonNullable<Json>
          max_messages_month?: number
          max_whatsapp_instances?: number
          name: string
          periodicity?: string
          price_cents?: number
          sort_order?: number
          trial_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          ai_limit_month?: number
          allow_custom_domain?: boolean
          allow_own_evolution?: boolean
          allow_white_label?: boolean
          code?: string
          created_at?: string
          description?: string
          id?: string
          included_modules?: string[]
          limits?: NonNullable<Json>
          max_messages_month?: number
          max_whatsapp_instances?: number
          name?: string
          periodicity?: string
          price_cents?: number
          sort_order?: number
          trial_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cf_wl_workspace_modules: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          limits: NonNullable<Json>
          module_key: string
          partner_id: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          limits?: NonNullable<Json>
          module_key: string
          partner_id: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          limits?: NonNullable<Json>
          module_key?: string
          partner_id?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_wl_workspace_modules_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "cf_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cf_wl_workspace_modules_workspace_id_fkey"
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
      cf_workspace_branding: {
        Row: {
          accent_color: string
          commercial_name: string
          created_at: string
          document_footer: string
          logo_url: string
          message_signature: string
          portal_title: string
          portal_welcome: string
          primary_color: string
          receipt_header: string
          surface_color: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          commercial_name?: string
          created_at?: string
          document_footer?: string
          logo_url?: string
          message_signature?: string
          portal_title?: string
          portal_welcome?: string
          primary_color?: string
          receipt_header?: string
          surface_color?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          accent_color?: string
          commercial_name?: string
          created_at?: string
          document_footer?: string
          logo_url?: string
          message_signature?: string
          portal_title?: string
          portal_welcome?: string
          primary_color?: string
          receipt_header?: string
          surface_color?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_workspace_branding_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_workspace_domains: {
        Row: {
          created_at: string
          created_by: string | null
          domain: string
          id: string
          last_checked_at: string | null
          last_error: string
          ownership_verified: boolean
          ssl_status: string
          status: string
          updated_at: string
          verification_token: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          domain: string
          id?: string
          last_checked_at?: string | null
          last_error?: string
          ownership_verified?: boolean
          ssl_status?: string
          status?: string
          updated_at?: string
          verification_token?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          domain?: string
          id?: string
          last_checked_at?: string | null
          last_error?: string
          ownership_verified?: boolean
          ssl_status?: string
          status?: string
          updated_at?: string
          verification_token?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_workspace_domains_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_workspace_feature_overrides: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          feature_key: string
          granted_by: string | null
          id: string
          justification: string
          state: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          feature_key: string
          granted_by?: string | null
          id?: string
          justification?: string
          state: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          feature_key?: string
          granted_by?: string | null
          id?: string
          justification?: string
          state?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_workspace_feature_overrides_feature_key_fkey"
            columns: ["feature_key"]
            isOneToOne: false
            referencedRelation: "cf_feature_catalog"
            referencedColumns: ["feature_key"]
          },
          {
            foreignKeyName: "cf_workspace_feature_overrides_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "cf_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_workspace_limit_overrides: {
        Row: {
          charge_limit: number | null
          client_limit: number | null
          justification: string
          member_limit: number | null
          message_limit: number | null
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          charge_limit?: number | null
          client_limit?: number | null
          justification?: string
          member_limit?: number | null
          message_limit?: number | null
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          charge_limit?: number | null
          client_limit?: number | null
          justification?: string
          member_limit?: number | null
          message_limit?: number | null
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_workspace_limit_overrides_workspace_id_fkey"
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
          email: string
          id: string
          job_role: string
          permissions: NonNullable<Json>
          role: string
          status: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          email?: string
          id?: string
          job_role?: string
          permissions?: NonNullable<Json>
          role?: string
          status?: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          email?: string
          id?: string
          job_role?: string
          permissions?: NonNullable<Json>
          role?: string
          status?: string
          updated_at?: string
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
          billing_type: string
          cancelled_at: string | null
          ends_at: string | null
          id: string
          last_payment_id: string | null
          mp_external_reference: string | null
          mp_payment_id: string | null
          mp_status_detail: string | null
          next_due_at: string | null
          plan_id: string
          price_cents: number
          starts_at: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          billing_type?: string
          cancelled_at?: string | null
          ends_at?: string | null
          id?: string
          last_payment_id?: string | null
          mp_external_reference?: string | null
          mp_payment_id?: string | null
          mp_status_detail?: string | null
          next_due_at?: string | null
          plan_id: string
          price_cents?: number
          starts_at?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          billing_type?: string
          cancelled_at?: string | null
          ends_at?: string | null
          id?: string
          last_payment_id?: string | null
          mp_external_reference?: string | null
          mp_payment_id?: string | null
          mp_status_detail?: string | null
          next_due_at?: string | null
          plan_id?: string
          price_cents?: number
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
          admin_status: string
          auto_remind_days_after: number
          auto_remind_days_before: number
          auto_remind_on_due: boolean
          auto_send_enabled: boolean
          collection_timezone: string
          created_at: string
          document_cnpj: string
          email: string
          id: string
          logo_url: string
          name: string
          owner_user_id: string
          phone: string
          pix_key_label: string
          portal_base_url: string
          slug: string
          suspended_at: string | null
          suspended_by: string | null
          suspended_reason: string
          updated_at: string
          webhook_secret: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          admin_status?: string
          auto_remind_days_after?: number
          auto_remind_days_before?: number
          auto_remind_on_due?: boolean
          auto_send_enabled?: boolean
          collection_timezone?: string
          created_at?: string
          document_cnpj?: string
          email?: string
          id?: string
          logo_url?: string
          name: string
          owner_user_id: string
          phone?: string
          pix_key_label?: string
          portal_base_url?: string
          slug: string
          suspended_at?: string | null
          suspended_by?: string | null
          suspended_reason?: string
          updated_at?: string
          webhook_secret?: string
        }
        Update: {
          address?: string
          admin_status?: string
          auto_remind_days_after?: number
          auto_remind_days_before?: number
          auto_remind_on_due?: boolean
          auto_send_enabled?: boolean
          collection_timezone?: string
          created_at?: string
          document_cnpj?: string
          email?: string
          id?: string
          logo_url?: string
          name?: string
          owner_user_id?: string
          phone?: string
          pix_key_label?: string
          portal_base_url?: string
          slug?: string
          suspended_at?: string | null
          suspended_by?: string | null
          suspended_reason?: string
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
          approved_discount_cents: number
          attachment_url: string
          auto_send_whatsapp: boolean
          boleto_barcode: string
          boleto_digitable_line: string
          boleto_pdf_url: string
          cancel_reason: string
          cancelled_at: string | null
          charge_code: string
          client_id: string
          confirmation_date: string | null
          confirmation_method: string
          confirmation_source: string
          confirmed_by: string | null
          confirmed_source: string
          contract_id: string | null
          created_at: string
          decline_reason: string
          description: string
          discount_pct: number
          discount_until: string | null
          due_date: string
          fine_pct: number
          id: string
          installment_number: number
          installment_total: number
          interest_pct_month: number
          mp_external_reference: string | null
          mp_fee_cents: number | null
          mp_fee_source: string
          mp_last_checked_at: string | null
          mp_net_amount_cents: number | null
          mp_payment_id: string | null
          mp_payment_method_detail: string
          mp_settlement_date: string | null
          mp_status_detail: string | null
          next_due_date: string | null
          notes: string
          paid_amount_cents: number
          paid_at: string | null
          payment_confirmed_whatsapp_sent_at: string | null
          payment_method: string
          pix_expires_at: string | null
          pix_last_regenerated_at: string | null
          pix_qr_code: string
          pix_qr_code_base64: string
          pix_regeneration_count: number
          pix_ticket_url: string
          portal_request_id: string | null
          portal_requests_enabled: boolean
          psp_key: string
          receipt_path: string
          receipt_url: string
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
      cf_apply_mp_payment_status_v2: {
        Args: {
          p_amount_cents?: number
          p_charge_id: string
          p_fee_cents?: number
          p_fee_source?: string
          p_mp_payment_id?: string
          p_mp_status: string
          p_mp_status_detail?: string
          p_net_amount_cents?: number
          p_next_status: string
          p_payment_method_detail?: string
          p_settlement_date?: string
          p_source?: string
        }
        Returns: {
          amount_cents: number
          approved_discount_cents: number
          attachment_url: string
          auto_send_whatsapp: boolean
          boleto_barcode: string
          boleto_digitable_line: string
          boleto_pdf_url: string
          cancel_reason: string
          cancelled_at: string | null
          charge_code: string
          client_id: string
          confirmation_date: string | null
          confirmation_method: string
          confirmation_source: string
          confirmed_by: string | null
          confirmed_source: string
          contract_id: string | null
          created_at: string
          decline_reason: string
          description: string
          discount_pct: number
          discount_until: string | null
          due_date: string
          fine_pct: number
          id: string
          installment_number: number
          installment_total: number
          interest_pct_month: number
          mp_external_reference: string | null
          mp_fee_cents: number | null
          mp_fee_source: string
          mp_last_checked_at: string | null
          mp_net_amount_cents: number | null
          mp_payment_id: string | null
          mp_payment_method_detail: string
          mp_settlement_date: string | null
          mp_status_detail: string | null
          next_due_date: string | null
          notes: string
          paid_amount_cents: number
          paid_at: string | null
          payment_confirmed_whatsapp_sent_at: string | null
          payment_method: string
          pix_expires_at: string | null
          pix_last_regenerated_at: string | null
          pix_qr_code: string
          pix_qr_code_base64: string
          pix_regeneration_count: number
          pix_ticket_url: string
          portal_request_id: string | null
          portal_requests_enabled: boolean
          psp_key: string
          receipt_path: string
          receipt_url: string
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
      cf_backup_health: { Args: { p_workspace_id?: string }; Returns: Json }
      cf_backup_integrity_checks: {
        Args: Record<PropertyKey, never>
        Returns: {
          check_name: string
          mismatch_count: number
        }[]
      }
      cf_backup_readiness: { Args: Record<PropertyKey, never>; Returns: Json }
      cf_backup_reference_integrity: {
        Args: Record<PropertyKey, never>
        Returns: {
          check_name: string
          missing_count: number
        }[]
      }
      cf_bootstrap_workspace: {
        Args: { display_name: string; workspace_name: string }
        Returns: Json
      }
      cf_claim_payment_confirmed_whatsapp: {
        Args: { p_charge_id: string }
        Returns: boolean
      }
      cf_cron_try_lock: {
        Args: {
          p_owner: string
          p_ttl_seconds?: number
          p_workspace_id: string
        }
        Returns: boolean
      }
      cf_cron_unlock: {
        Args: { p_owner: string; p_workspace_id: string }
        Returns: undefined
      }
      cf_domain_health: { Args: Record<PropertyKey, never>; Returns: Json }
      cf_ensure_admin_workspace: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cf_final_audit_consolidated: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cf_final_audit_probe: { Args: Record<PropertyKey, never>; Returns: Json }
      cf_finance_workspace_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      cf_functional_isolation_probe: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cf_grant_global_admin: { Args: { target: string }; Returns: undefined }
      cf_pix_recon_claim: {
        Args: {
          p_lease_seconds?: number
          p_limit?: number
          p_owner: string
          p_workspace_id: string
        }
        Returns: {
          attempts: number
          charge_id: string
          confirmed_at: string | null
          confirmed_source: string
          created_at: string
          divergence_detail: string
          divergence_kind: string
          id: string
          last_checked_at: string | null
          last_error: string
          last_mp_status: string
          last_mp_status_detail: string
          locked_by: string
          locked_until: string | null
          mp_payment_id: string
          next_check_at: string
          recovered: boolean
          status: string
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "cf_pix_reconciliation"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      cf_privacy_export_client: {
        Args: { p_client_id: string; p_workspace_id: string }
        Returns: Json
      }
      cf_privacy_retention_candidates: {
        Args: { p_workspace_id: string; p_years?: number }
        Returns: Json
      }
      cf_rate_limit_cleanup: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cf_rate_limit_hit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: Json
      }
      cf_recovery_campaign_claim: {
        Args: {
          p_campaign_id: string
          p_limit?: number
          p_workspace_id: string
        }
        Returns: {
          amount_cents: number
          campaign_id: string
          charge_id: string
          client_id: string | null
          created_at: string
          days_overdue: number
          error_detail: string
          id: string
          message_id: string | null
          status: string
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "cf_recovery_campaign_items"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      cf_resolve_brand_for_host: { Args: { p_domain: string }; Returns: Json }
      cf_resolve_partner_domain: {
        Args: { p_domain: string }
        Returns: {
          accent_color: string
          commercial_name: string
          email_footer: string
          email_sender_name: string
          favicon_url: string
          institutional_headline: string
          institutional_text: string
          logo_url: string
          partner_id: string
          plans_headline: string
          portal_logo_url: string
          portal_title: string
          portal_welcome: string
          primary_color: string
          surface_color: string
        }[]
      }
      cf_resolve_partner_domain_strict: {
        Args: { p_domain: string }
        Returns: {
          accent_color: string
          commercial_name: string
          email_footer: string
          email_sender_name: string
          favicon_url: string
          institutional_headline: string
          institutional_text: string
          logo_url: string
          partner_id: string
          plans_headline: string
          portal_logo_url: string
          portal_title: string
          portal_welcome: string
          primary_color: string
          surface_color: string
        }[]
      }
      cf_resolve_workspace_domain: {
        Args: { p_domain: string }
        Returns: {
          accent_color: string
          commercial_name: string
          document_footer: string
          logo_url: string
          portal_title: string
          portal_welcome: string
          primary_color: string
          receipt_header: string
          surface_color: string
          workspace_id: string
        }[]
      }
      cf_seo_events_prune: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cf_storage_inventory: { Args: Record<PropertyKey, never>; Returns: Json }
      cf_user_partner_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      cf_user_partner_scope: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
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
