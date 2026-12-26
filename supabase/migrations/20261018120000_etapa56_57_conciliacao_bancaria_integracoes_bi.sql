-- Fases 55, 56 e 57 — Conciliação bancária, Open Finance, emissão fiscal, ERP,
-- Central de Integrações (n8n/Make/Zapier/CRM/Sheets/Calendário), API v2 e BI executivo.
-- Migração aditiva e idempotente: não altera tabelas, dados, permissões ou planos existentes.

-- 1) Contas bancárias por empresa
CREATE TABLE IF NOT EXISTS public.cf_bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  bank_name text NOT NULL DEFAULT '',
  bank_code text NOT NULL DEFAULT '',
  agency text NOT NULL DEFAULT '',
  account_number text NOT NULL DEFAULT '',
  account_type text NOT NULL DEFAULT 'checking' CHECK (account_type IN ('checking','savings','payment','digital')),
  initial_balance_cents bigint NOT NULL DEFAULT 0,
  initial_balance_date date NOT NULL DEFAULT CURRENT_DATE,
  currency text NOT NULL DEFAULT 'BRL',
  open_finance_connection_id uuid,
  is_active boolean NOT NULL DEFAULT true,
  notes text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_bank_accounts_ws_idx ON public.cf_bank_accounts(workspace_id, is_active);

-- 2) Lotes de importação de extrato (CSV, OFX, CNAB, API bancária, PSP)
CREATE TABLE IF NOT EXISTS public.cf_bank_statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  bank_account_id uuid NOT NULL REFERENCES public.cf_bank_accounts(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('csv','ofx','cnab','api','psp','open_finance')),
  file_name text NOT NULL DEFAULT '',
  period_start date,
  period_end date,
  total_rows integer NOT NULL DEFAULT 0,
  imported_rows integer NOT NULL DEFAULT 0,
  duplicate_rows integer NOT NULL DEFAULT 0,
  error_rows integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'processed' CHECK (status IN ('processed','partial','failed')),
  error text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_bank_statements_ws_idx ON public.cf_bank_statements(workspace_id, created_at DESC);

-- 3) Movimentações bancárias normalizadas
CREATE TABLE IF NOT EXISTS public.cf_bank_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  bank_account_id uuid NOT NULL REFERENCES public.cf_bank_accounts(id) ON DELETE CASCADE,
  statement_id uuid REFERENCES public.cf_bank_statements(id) ON DELETE SET NULL,
  fingerprint text NOT NULL,
  external_id text NOT NULL DEFAULT '',
  movement_date date NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  direction text NOT NULL CHECK (direction IN ('credit','debit')),
  kind text NOT NULL DEFAULT 'other' CHECK (kind IN ('pix','ted','doc','boleto','card','fee','transfer','refund','interest','other')),
  description text NOT NULL DEFAULT '',
  document text NOT NULL DEFAULT '',
  bank_reference text NOT NULL DEFAULT '',
  balance_after_cents bigint,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','auto_matched','manual_matched','divergent','duplicate','unidentified','ignored')),
  matched_transaction_id uuid REFERENCES public.cf_transactions(id) ON DELETE SET NULL,
  matched_charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  match_confidence integer NOT NULL DEFAULT 0,
  match_reason text NOT NULL DEFAULT '',
  reconciled_at timestamptz,
  reconciled_by uuid,
  notes text NOT NULL DEFAULT '',
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, bank_account_id, fingerprint)
);
CREATE INDEX IF NOT EXISTS cf_bank_movements_ws_date_idx ON public.cf_bank_movements(workspace_id, movement_date DESC);
CREATE INDEX IF NOT EXISTS cf_bank_movements_status_idx ON public.cf_bank_movements(workspace_id, status);

-- 4) Conexões Open Finance (Pluggy, Belvo, Quanto) — nunca armazena senha bancária
CREATE TABLE IF NOT EXISTS public.cf_open_finance_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('pluggy','belvo','quanto')),
  item_id text NOT NULL DEFAULT '',
  institution_name text NOT NULL DEFAULT '',
  institution_code text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','awaiting_consent','connected','expired','revoked','error')),
  consent_id text NOT NULL DEFAULT '',
  consent_url text NOT NULL DEFAULT '',
  consent_expires_at timestamptz,
  last_sync_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  credentials_ciphertext text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider, item_id)
);
CREATE INDEX IF NOT EXISTS cf_open_finance_ws_idx ON public.cf_open_finance_connections(workspace_id, status);

-- 5) Configuração fiscal por empresa
CREATE TABLE IF NOT EXISTS public.cf_fiscal_settings (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'focus_nfe' CHECK (provider IN ('focus_nfe','plugnotas','enotas')),
  environment text NOT NULL DEFAULT 'homologation' CHECK (environment IN ('homologation','production')),
  cnpj text NOT NULL DEFAULT '',
  razao_social text NOT NULL DEFAULT '',
  inscricao_municipal text NOT NULL DEFAULT '',
  inscricao_estadual text NOT NULL DEFAULT '',
  regime_tributario text NOT NULL DEFAULT 'simples_nacional' CHECK (regime_tributario IN ('mei','simples_nacional','lucro_presumido','lucro_real')),
  codigo_servico text NOT NULL DEFAULT '',
  natureza_operacao text NOT NULL DEFAULT '',
  serie text NOT NULL DEFAULT '1',
  auto_issue_enabled boolean NOT NULL DEFAULT false,
  auto_issue_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  credentials_ciphertext text NOT NULL DEFAULT '',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6) Documentos fiscais (NFS-e, NF-e) com idempotência
CREATE TABLE IF NOT EXISTS public.cf_fiscal_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  payment_id uuid REFERENCES public.cf_charge_payments(id) ON DELETE SET NULL,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  doc_type text NOT NULL DEFAULT 'nfse' CHECK (doc_type IN ('nfse','nfe','nfce')),
  provider text NOT NULL DEFAULT 'focus_nfe',
  environment text NOT NULL DEFAULT 'homologation',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','authorized','rejected','cancelled','denied')),
  amount_cents bigint NOT NULL DEFAULT 0,
  number text NOT NULL DEFAULT '',
  series text NOT NULL DEFAULT '',
  access_key text NOT NULL DEFAULT '',
  protocol text NOT NULL DEFAULT '',
  pdf_url text NOT NULL DEFAULT '',
  xml_url text NOT NULL DEFAULT '',
  provider_document_id text NOT NULL DEFAULT '',
  idempotency_key text NOT NULL,
  error text NOT NULL DEFAULT '',
  attempts integer NOT NULL DEFAULT 0,
  issued_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS cf_fiscal_documents_ws_idx ON public.cf_fiscal_documents(workspace_id, created_at DESC);

-- 7) Conexões ERP (Omie, Conta Azul, Bling, Tiny, Sankhya)
CREATE TABLE IF NOT EXISTS public.cf_erp_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('omie','conta_azul','bling','tiny','sankhya')),
  name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'disconnected' CHECK (status IN ('disconnected','connected','error')),
  credentials_ciphertext text NOT NULL DEFAULT '',
  field_mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
  sync_enabled boolean NOT NULL DEFAULT false,
  last_sync_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider)
);

-- 8) Vínculo local ↔ externo (prevenção de duplicidade na sincronização ERP)
CREATE TABLE IF NOT EXISTS public.cf_erp_entity_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES public.cf_erp_connections(id) ON DELETE CASCADE,
  entity text NOT NULL,
  local_id text NOT NULL,
  external_id text NOT NULL DEFAULT '',
  payload_hash text NOT NULL DEFAULT '',
  synced_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connection_id, entity, local_id)
);

-- 9) Logs de sincronização ERP
CREATE TABLE IF NOT EXISTS public.cf_erp_sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES public.cf_erp_connections(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT '',
  entity text NOT NULL DEFAULT '',
  direction text NOT NULL DEFAULT 'push' CHECK (direction IN ('push','pull')),
  trigger text NOT NULL DEFAULT 'manual' CHECK (trigger IN ('manual','auto')),
  status text NOT NULL DEFAULT 'success' CHECK (status IN ('success','partial','failed')),
  total integer NOT NULL DEFAULT 0,
  synced integer NOT NULL DEFAULT 0,
  skipped integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  error text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS cf_erp_sync_logs_ws_idx ON public.cf_erp_sync_logs(workspace_id, started_at DESC);

-- 10) Central de Integrações (n8n, Make, Zapier, CRM, Slack, Telegram, Calendar, Sheets)
CREATE TABLE IF NOT EXISTS public.cf_integration_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL,
  category text NOT NULL DEFAULT 'automacao',
  name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'disconnected' CHECK (status IN ('disconnected','connected','error')),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  credentials_ciphertext text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  last_sync_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider)
);

-- 11) Eventos de integração (fila, retry, idempotência)
CREATE TABLE IF NOT EXISTS public.cf_integration_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES public.cf_integration_connections(id) ON DELETE SET NULL,
  provider text NOT NULL DEFAULT '',
  event text NOT NULL,
  direction text NOT NULL DEFAULT 'out' CHECK (direction IN ('in','out')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processed','failed','ignored')),
  dedupe_key text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  response jsonb NOT NULL DEFAULT '{}'::jsonb,
  attempts integer NOT NULL DEFAULT 0,
  error text NOT NULL DEFAULT '',
  duration_ms integer,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_integration_events_ws_idx ON public.cf_integration_events(workspace_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cf_integration_events_dedupe_idx
  ON public.cf_integration_events(workspace_id, provider, dedupe_key) WHERE dedupe_key <> '';

-- 12) Endpoints de webhook de entrada (HMAC-SHA256, timestamp, replay, rate limit)
CREATE TABLE IF NOT EXISTS public.cf_inbound_endpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES public.cf_integration_connections(id) ON DELETE SET NULL,
  provider text NOT NULL DEFAULT 'generic',
  endpoint_key text NOT NULL UNIQUE,
  secret_ciphertext text NOT NULL DEFAULT '',
  allowed_events text[] NOT NULL DEFAULT '{}'::text[],
  is_active boolean NOT NULL DEFAULT true,
  last_received_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 13) Insights financeiros gerados por IA (somente leitura sobre dados autorizados)
CREATE TABLE IF NOT EXISTS public.cf_ai_financial_insights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'executive_summary',
  period_start date,
  period_end date,
  summary text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  provider text NOT NULL DEFAULT '',
  model text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_ai_financial_insights_ws_idx ON public.cf_ai_financial_insights(workspace_id, created_at DESC);

-- 14) Versão v2 da API pública (v1 permanece ativa)
INSERT INTO public.cf_api_versions (version, status, changelog)
VALUES ('v2', 'active', 'API v2: paginação por cursor, filtros por período, endpoints de conciliação, contas bancárias, documentos fiscais, integrações e indicadores. v1 continua ativa.')
ON CONFLICT (version) DO NOTHING;

-- 15) RLS: isolamento por empresa (membro ativo) + service_role para o backend.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_bank_accounts','cf_bank_statements','cf_bank_movements','cf_open_finance_connections',
    'cf_fiscal_settings','cf_fiscal_documents','cf_erp_connections','cf_erp_entity_links',
    'cf_erp_sync_logs','cf_integration_connections','cf_integration_events','cf_inbound_endpoints',
    'cf_ai_financial_insights'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_workspace_isolation', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids())) WITH CHECK (workspace_id IN (SELECT public.cf_user_workspace_ids()))',
      t || '_workspace_isolation', t
    );
  END LOOP;
END $$;
