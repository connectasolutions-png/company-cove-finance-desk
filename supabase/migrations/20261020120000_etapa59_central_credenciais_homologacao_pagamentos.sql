-- Etapa 59 — Central de credenciais e integrações, homologação de meios de pagamento,
-- conciliação CNAB ampliada, Open Finance/Fiscal/ERP com fila de sincronização.
-- Migração aditiva e idempotente: não altera dados, permissões ou planos existentes.

-- 1) Cofre unificado de credenciais por empresa/provedor (segredos sempre cifrados no backend)
CREATE TABLE IF NOT EXISTS public.cf_integration_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL,
  category text NOT NULL DEFAULT 'financeiro',
  environment text NOT NULL DEFAULT 'production' CHECK (environment IN ('sandbox','homologation','production')),
  credentials_ciphertext text NOT NULL DEFAULT '',
  credentials_last4 jsonb NOT NULL DEFAULT '{}'::jsonb,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  oauth_authorize_url text NOT NULL DEFAULT '',
  oauth_callback_url text NOT NULL DEFAULT '',
  company_identifier text NOT NULL DEFAULT '',
  is_enabled boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'not_configured'
    CHECK (status IN ('not_configured','incomplete','awaiting_authorization','connected','pending_homologation','homologated','auth_error','unavailable','disabled')),
  last_test_at timestamptz,
  last_test_ok boolean,
  last_test_message text NOT NULL DEFAULT '',
  last_test_code text NOT NULL DEFAULT '',
  last_sync_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider)
);
CREATE INDEX IF NOT EXISTS cf_integration_credentials_ws_idx
  ON public.cf_integration_credentials(workspace_id, category, status);

-- 2) Histórico de alterações de credenciais (nunca guarda valores, apenas campos alterados)
CREATE TABLE IF NOT EXISTS public.cf_integration_credential_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL,
  action text NOT NULL CHECK (action IN ('save','clear','test','disable','enable')),
  fields_changed text[] NOT NULL DEFAULT '{}'::text[],
  environment text NOT NULL DEFAULT '',
  ok boolean,
  message text NOT NULL DEFAULT '',
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_integration_credential_events_ws_idx
  ON public.cf_integration_credential_events(workspace_id, provider, created_at DESC);

-- 3) Execuções de homologação dos meios de pagamento (evidência real por recurso/provedor)
CREATE TABLE IF NOT EXISTS public.cf_payment_homologation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL,
  resource text NOT NULL,
  test_key text NOT NULL,
  ok boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending_homologation',
  message text NOT NULL DEFAULT '',
  code text NOT NULL DEFAULT '',
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  executed_by uuid,
  executed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_payment_homologation_runs_ws_idx
  ON public.cf_payment_homologation_runs(workspace_id, provider, resource, executed_at DESC);

-- 4) Histórico de sincronização Open Finance
CREATE TABLE IF NOT EXISTS public.cf_open_finance_sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES public.cf_open_finance_connections(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','success','partial','failed')),
  accounts integer NOT NULL DEFAULT 0,
  transactions integer NOT NULL DEFAULT 0,
  error text NOT NULL DEFAULT '',
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS cf_open_finance_sync_logs_ws_idx
  ON public.cf_open_finance_sync_logs(workspace_id, started_at DESC);

-- 5) Fila de sincronização ERP com tentativas e backoff progressivo
CREATE TABLE IF NOT EXISTS public.cf_erp_sync_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES public.cf_erp_connections(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT '',
  entity text NOT NULL DEFAULT 'clients',
  local_id text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','done','failed','cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_erp_sync_queue_due_idx
  ON public.cf_erp_sync_queue(status, next_attempt_at);

-- 6) Conciliação bancária: identificadores de transação e histórico de alterações
ALTER TABLE public.cf_bank_statements ADD COLUMN IF NOT EXISTS file_hash text NOT NULL DEFAULT '';
ALTER TABLE public.cf_bank_movements ADD COLUMN IF NOT EXISTS end_to_end_id text NOT NULL DEFAULT '';
ALTER TABLE public.cf_bank_movements ADD COLUMN IF NOT EXISTS nosso_numero text NOT NULL DEFAULT '';
ALTER TABLE public.cf_bank_movements ADD COLUMN IF NOT EXISTS barcode text NOT NULL DEFAULT '';
ALTER TABLE public.cf_bank_movements ADD COLUMN IF NOT EXISTS charge_reference text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.cf_bank_reconciliation_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  movement_id uuid REFERENCES public.cf_bank_movements(id) ON DELETE CASCADE,
  charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  action text NOT NULL,
  previous_status text NOT NULL DEFAULT '',
  new_status text NOT NULL DEFAULT '',
  reason text NOT NULL DEFAULT '',
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_bank_reconciliation_history_ws_idx
  ON public.cf_bank_reconciliation_history(workspace_id, created_at DESC);

-- 7) Fiscal: controle de consulta de situação e rejeição
ALTER TABLE public.cf_fiscal_documents ADD COLUMN IF NOT EXISTS last_status_check_at timestamptz;
ALTER TABLE public.cf_fiscal_documents ADD COLUMN IF NOT EXISTS rejection_code text NOT NULL DEFAULT '';

-- 8) Open Finance: controle de sincronização de transações e renovação de consentimento
ALTER TABLE public.cf_open_finance_connections ADD COLUMN IF NOT EXISTS last_transaction_sync_at timestamptz;
ALTER TABLE public.cf_open_finance_connections ADD COLUMN IF NOT EXISTS consent_renewed_at timestamptz;

-- 9) RLS por empresa em todas as tabelas novas (isolamento multiempresa)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_integration_credentials',
    'cf_integration_credential_events',
    'cf_payment_homologation_runs',
    'cf_open_finance_sync_logs',
    'cf_erp_sync_queue',
    'cf_bank_reconciliation_history'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = t || '_workspace_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids())) WITH CHECK (workspace_id IN (SELECT public.cf_user_workspace_ids()))',
        t || '_workspace_isolation',
        t
      );
    END IF;
  END LOOP;
END $$;
