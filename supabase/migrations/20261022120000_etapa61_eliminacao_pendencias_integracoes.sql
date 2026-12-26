-- Etapa 61 — Eliminação de pendências técnicas das integrações.
-- Migração aditiva e idempotente: não altera dados, permissões ou planos existentes.

-- 1) Tokens OAuth: validade, renovação automática, trava de concorrência e histórico
CREATE TABLE IF NOT EXISTS public.cf_oauth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL,
  connection_ref text NOT NULL DEFAULT '',
  access_token_ciphertext text NOT NULL DEFAULT '',
  refresh_token_ciphertext text NOT NULL DEFAULT '',
  token_type text NOT NULL DEFAULT 'Bearer',
  scope text NOT NULL DEFAULT '',
  expires_at timestamptz,
  refresh_lease_until timestamptz,
  refresh_attempts integer NOT NULL DEFAULT 0,
  next_refresh_at timestamptz,
  last_refresh_at timestamptz,
  last_refresh_error text NOT NULL DEFAULT '',
  needs_reauth boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','revoked','needs_reauth')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider, connection_ref)
);
CREATE INDEX IF NOT EXISTS cf_oauth_tokens_due_idx ON public.cf_oauth_tokens(next_refresh_at) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS public.cf_oauth_refresh_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL,
  connection_ref text NOT NULL DEFAULT '',
  outcome text NOT NULL DEFAULT 'success' CHECK (outcome IN ('success','failed','skipped','reauth_required')),
  attempt integer NOT NULL DEFAULT 1,
  http_status integer,
  message text NOT NULL DEFAULT '',
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_oauth_refresh_logs_ws_idx ON public.cf_oauth_refresh_logs(workspace_id, created_at DESC);

-- 2) WhatsApp Cloud: templates, categorias, variáveis, aprovação e vínculo com réguas
CREATE TABLE IF NOT EXISTS public.cf_whatsapp_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  language text NOT NULL DEFAULT 'pt_BR',
  category text NOT NULL DEFAULT 'UTILITY' CHECK (category IN ('UTILITY','MARKETING','AUTHENTICATION')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','approved','rejected','paused','disabled')),
  header_text text NOT NULL DEFAULT '',
  body_text text NOT NULL,
  footer_text text NOT NULL DEFAULT '',
  variables text[] NOT NULL DEFAULT '{}'::text[],
  sample_values jsonb NOT NULL DEFAULT '{}'::jsonb,
  meta_template_id text NOT NULL DEFAULT '',
  rejection_reason text NOT NULL DEFAULT '',
  submitted_at timestamptz,
  approved_at timestamptz,
  last_status_check_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name, language)
);
CREATE INDEX IF NOT EXISTS cf_whatsapp_templates_ws_idx ON public.cf_whatsapp_templates(workspace_id, status);

CREATE TABLE IF NOT EXISTS public.cf_whatsapp_template_bindings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  template_id uuid NOT NULL REFERENCES public.cf_whatsapp_templates(id) ON DELETE CASCADE,
  rule_key text NOT NULL,
  channel text NOT NULL DEFAULT 'whatsapp',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, rule_key, template_id)
);
CREATE INDEX IF NOT EXISTS cf_whatsapp_template_bindings_ws_idx ON public.cf_whatsapp_template_bindings(workspace_id, rule_key);

-- 3) Fiscal: certificado digital A1, dados da empresa, município/UF e serviços habilitados
CREATE TABLE IF NOT EXISTS public.cf_fiscal_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  filename text NOT NULL DEFAULT '',
  format text NOT NULL DEFAULT 'p12' CHECK (format IN ('p12','pem')),
  certificate_ciphertext text NOT NULL DEFAULT '',
  password_ciphertext text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  issuer text NOT NULL DEFAULT '',
  serial_number text NOT NULL DEFAULT '',
  cnpj text NOT NULL DEFAULT '',
  valid_from timestamptz,
  valid_until timestamptz,
  validity_checked boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'unverified' CHECK (status IN ('valid','expiring','expired','unverified','revoked')),
  last_checked_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_fiscal_certificates_ws_idx ON public.cf_fiscal_certificates(workspace_id, created_at DESC);

ALTER TABLE public.cf_fiscal_settings ADD COLUMN IF NOT EXISTS municipality_code text NOT NULL DEFAULT '';
ALTER TABLE public.cf_fiscal_settings ADD COLUMN IF NOT EXISTS municipality_name text NOT NULL DEFAULT '';
ALTER TABLE public.cf_fiscal_settings ADD COLUMN IF NOT EXISTS uf text NOT NULL DEFAULT '';
ALTER TABLE public.cf_fiscal_settings ADD COLUMN IF NOT EXISTS fiscal_services text[] NOT NULL DEFAULT '{}'::text[];
ALTER TABLE public.cf_fiscal_settings ADD COLUMN IF NOT EXISTS certificate_id uuid REFERENCES public.cf_fiscal_certificates(id) ON DELETE SET NULL;
ALTER TABLE public.cf_fiscal_settings ADD COLUMN IF NOT EXISTS provider_company_id text NOT NULL DEFAULT '';
ALTER TABLE public.cf_fiscal_settings ADD COLUMN IF NOT EXISTS production_enabled boolean NOT NULL DEFAULT false;

-- 4) CNAB: pré-visualização antes da importação e histórico de arquivos
CREATE TABLE IF NOT EXISTS public.cf_bank_import_previews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  bank_account_id uuid REFERENCES public.cf_bank_accounts(id) ON DELETE SET NULL,
  filename text NOT NULL DEFAULT '',
  file_hash text NOT NULL DEFAULT '',
  format text NOT NULL DEFAULT 'cnab',
  layout text NOT NULL DEFAULT '',
  bank_code text NOT NULL DEFAULT '',
  bank_name text NOT NULL DEFAULT '',
  purpose text NOT NULL DEFAULT 'desconhecido',
  total_lines integer NOT NULL DEFAULT 0,
  valid_count integer NOT NULL DEFAULT 0,
  rejected_count integer NOT NULL DEFAULT 0,
  duplicate_count integer NOT NULL DEFAULT 0,
  already_reconciled_count integer NOT NULL DEFAULT 0,
  movements jsonb NOT NULL DEFAULT '[]'::jsonb,
  line_errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'preview' CHECK (status IN ('preview','imported','discarded','failed')),
  imported_statement_id uuid REFERENCES public.cf_bank_statements(id) ON DELETE SET NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  imported_at timestamptz
);
CREATE INDEX IF NOT EXISTS cf_bank_import_previews_ws_idx ON public.cf_bank_import_previews(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_bank_import_previews_hash_idx ON public.cf_bank_import_previews(workspace_id, file_hash);

-- 5) PIX Automático: recorrências vinculadas à autorização
CREATE TABLE IF NOT EXISTS public.cf_pix_automatic_recurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  authorization_id uuid NOT NULL REFERENCES public.cf_pix_automatic_authorizations(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  contract_id uuid REFERENCES public.cf_contracts(id) ON DELETE SET NULL,
  description text NOT NULL DEFAULT '',
  amount_cents integer NOT NULL DEFAULT 0,
  max_amount_cents integer NOT NULL DEFAULT 0,
  periodicity text NOT NULL DEFAULT 'monthly',
  custom_days integer NOT NULL DEFAULT 0,
  next_charge_date date,
  last_charge_date date,
  charges_created integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','cancelled','expired')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_pix_auto_recurrences_ws_idx ON public.cf_pix_automatic_recurrences(workspace_id, status, next_charge_date);

-- 6) Split: taxas e estornos por transferência
ALTER TABLE public.cf_split_transfers ADD COLUMN IF NOT EXISTS fee_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_split_transfers ADD COLUMN IF NOT EXISTS refunded_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_split_transfers ADD COLUMN IF NOT EXISTS refund_reason text NOT NULL DEFAULT '';
ALTER TABLE public.cf_split_transfers ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- 7) Open Finance: consentimentos com validade, renovação e revogação
CREATE TABLE IF NOT EXISTS public.cf_open_finance_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES public.cf_open_finance_connections(id) ON DELETE CASCADE,
  provider text NOT NULL,
  consent_id text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','authorized','expired','revoked','rejected')),
  expires_at timestamptz,
  authorized_at timestamptz,
  renewed_at timestamptz,
  revoked_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_open_finance_consents_ws_idx ON public.cf_open_finance_consents(workspace_id, status, expires_at);

-- 8) IA: provedor alternativo, fallback e monitoramento de disponibilidade
ALTER TABLE public.cf_ai_provider_config ADD COLUMN IF NOT EXISTS fallback_provider text NOT NULL DEFAULT '';
ALTER TABLE public.cf_ai_provider_config ADD COLUMN IF NOT EXISTS fallback_model text NOT NULL DEFAULT '';
ALTER TABLE public.cf_ai_provider_config ADD COLUMN IF NOT EXISTS fallback_api_key_ciphertext text NOT NULL DEFAULT '';
ALTER TABLE public.cf_ai_provider_config ADD COLUMN IF NOT EXISTS fallback_api_key_last4 text NOT NULL DEFAULT '';
ALTER TABLE public.cf_ai_provider_config ADD COLUMN IF NOT EXISTS monthly_limit_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_ai_provider_config ADD COLUMN IF NOT EXISTS fallback_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.cf_ai_provider_health (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL,
  model text NOT NULL DEFAULT '',
  ok boolean NOT NULL DEFAULT false,
  http_status integer,
  latency_ms integer,
  message text NOT NULL DEFAULT '',
  checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_ai_provider_health_ws_idx ON public.cf_ai_provider_health(workspace_id, provider, checked_at DESC);

-- 9) E-mail: eventos de entrega reportados pelo provedor
CREATE TABLE IF NOT EXISTS public.cf_email_delivery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider_key text NOT NULL DEFAULT '',
  provider_message_id text NOT NULL DEFAULT '',
  event_type text NOT NULL DEFAULT 'unknown',
  recipient text NOT NULL DEFAULT '',
  occurred_at timestamptz NOT NULL DEFAULT now(),
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_email_delivery_events_ws_idx ON public.cf_email_delivery_events(workspace_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS cf_email_delivery_events_msg_idx ON public.cf_email_delivery_events(provider_message_id);

-- 10) Central de conexões: histórico de erros e reconexão por integração
CREATE TABLE IF NOT EXISTS public.cf_integration_connection_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL,
  event_type text NOT NULL DEFAULT 'error' CHECK (event_type IN ('error','test','reconnect','disable','enable','sync','auth')),
  ok boolean,
  message text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_integration_connection_events_ws_idx ON public.cf_integration_connection_events(workspace_id, provider, created_at DESC);

-- 11) RLS: todas as tabelas novas acessíveis apenas pelo backend (service_role)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_oauth_tokens',
    'cf_oauth_refresh_logs',
    'cf_whatsapp_templates',
    'cf_whatsapp_template_bindings',
    'cf_fiscal_certificates',
    'cf_bank_import_previews',
    'cf_pix_automatic_recurrences',
    'cf_open_finance_consents',
    'cf_ai_provider_health',
    'cf_email_delivery_events',
    'cf_integration_connection_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;
