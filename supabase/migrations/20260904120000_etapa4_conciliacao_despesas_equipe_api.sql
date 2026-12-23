-- ETAPA 4 — Conciliação financeira, recuperação de inadimplência, contas a pagar,
-- fluxo de caixa/DRE, relatórios, equipe e permissões, API/webhooks e IA consultiva.
-- Migração aditiva: preserva dados e funcionalidades das etapas anteriores.

-- ============================================================================
-- 1. Conciliação financeira
-- ============================================================================
ALTER TABLE public.cf_transactions ADD COLUMN IF NOT EXISTS reconciled_at timestamptz;
ALTER TABLE public.cf_transactions ADD COLUMN IF NOT EXISTS reconciliation_note text NOT NULL DEFAULT '';
ALTER TABLE public.cf_transactions ADD COLUMN IF NOT EXISTS payable_id uuid;
ALTER TABLE public.cf_transactions ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';

CREATE TABLE IF NOT EXISTS public.cf_reconciliation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  transaction_id uuid REFERENCES public.cf_transactions(id) ON DELETE SET NULL,
  charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  actor_user_id uuid,
  action text NOT NULL,
  status text NOT NULL DEFAULT 'info',
  amount_cents integer NOT NULL DEFAULT 0,
  divergence_cents integer NOT NULL DEFAULT 0,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_reconciliation_events_ws_idx
  ON public.cf_reconciliation_events(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_transactions_payable_idx ON public.cf_transactions(payable_id);

-- ============================================================================
-- 2. Recuperação de inadimplência (negociações e acordos)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cf_negotiations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid NOT NULL REFERENCES public.cf_charges(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'installment'
    CHECK (kind IN ('discount','installment','discount_installment')),
  original_amount_cents integer NOT NULL DEFAULT 0,
  open_amount_cents integer NOT NULL DEFAULT 0,
  discount_pct numeric(5,2) NOT NULL DEFAULT 0,
  discount_cents integer NOT NULL DEFAULT 0,
  negotiated_total_cents integer NOT NULL DEFAULT 0,
  installments integer NOT NULL DEFAULT 1 CHECK (installments BETWEEN 1 AND 24),
  installment_cents integer NOT NULL DEFAULT 0,
  first_due_date date NOT NULL,
  last_due_date date,
  status text NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN ('pending_approval','approved','rejected','cancelled','settled')),
  notes text NOT NULL DEFAULT '',
  created_by uuid,
  approved_by uuid,
  approved_at timestamptz,
  rejected_by uuid,
  rejected_at timestamptz,
  rejection_reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_negotiations_ws_idx ON public.cf_negotiations(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_negotiations_charge_idx ON public.cf_negotiations(charge_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_negotiation_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  negotiation_id uuid NOT NULL REFERENCES public.cf_negotiations(id) ON DELETE CASCADE,
  actor_user_id uuid,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_negotiation_history_idx
  ON public.cf_negotiation_history(negotiation_id, created_at DESC);

-- ============================================================================
-- 3. Contas a pagar (fornecedores, centros de custo, despesas)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cf_suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  document text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_suppliers_ws_idx ON public.cf_suppliers(workspace_id, name);

CREATE TABLE IF NOT EXISTS public.cf_cost_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_cost_centers_ws_idx ON public.cf_cost_centers(workspace_id, name);

CREATE TABLE IF NOT EXISTS public.cf_payables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  supplier_id uuid REFERENCES public.cf_suppliers(id) ON DELETE SET NULL,
  cost_center_id uuid REFERENCES public.cf_cost_centers(id) ON DELETE SET NULL,
  description text NOT NULL,
  category text NOT NULL DEFAULT 'Operacional',
  amount_cents integer NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  due_date date NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','paid','overdue','cancelled')),
  recurrence text NOT NULL DEFAULT 'none'
    CHECK (recurrence IN ('none','monthly','bimonthly','quarterly','semiannual','annual')),
  recurrence_end_date date,
  paid_at date,
  payment_method text NOT NULL DEFAULT '',
  receipt_url text NOT NULL DEFAULT '',
  receipt_path text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  parent_payable_id uuid REFERENCES public.cf_payables(id) ON DELETE SET NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_payables_ws_due_idx ON public.cf_payables(workspace_id, due_date DESC);
CREATE INDEX IF NOT EXISTS cf_payables_ws_status_idx ON public.cf_payables(workspace_id, status);

CREATE TABLE IF NOT EXISTS public.cf_payable_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  payable_id uuid NOT NULL REFERENCES public.cf_payables(id) ON DELETE CASCADE,
  actor_user_id uuid,
  action text NOT NULL,
  changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_payable_history_idx ON public.cf_payable_history(payable_id, created_at DESC);

-- ============================================================================
-- 4. Equipe, perfis e permissões
-- ============================================================================
ALTER TABLE public.cf_workspace_members ADD COLUMN IF NOT EXISTS job_role text NOT NULL DEFAULT '';
ALTER TABLE public.cf_workspace_members ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.cf_workspace_members ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE public.cf_workspace_members ADD COLUMN IF NOT EXISTS email text NOT NULL DEFAULT '';
ALTER TABLE public.cf_workspace_members ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.cf_team_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  email text NOT NULL,
  job_role text NOT NULL DEFAULT 'leitura',
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  token_hash text NOT NULL UNIQUE,
  token_ciphertext text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','revoked','expired')),
  invited_by uuid,
  expires_at timestamptz NOT NULL,
  accepted_by uuid,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_team_invites_ws_idx ON public.cf_team_invites(workspace_id, created_at DESC);

-- ============================================================================
-- 5. API versionada, chaves e webhooks
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cf_api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  key_prefix text NOT NULL DEFAULT '',
  key_hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT ARRAY['read']::text[],
  rate_limit_per_min integer NOT NULL DEFAULT 60,
  is_active boolean NOT NULL DEFAULT true,
  revoked_at timestamptz,
  revoked_by uuid,
  last_used_at timestamptz,
  request_count integer NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_api_keys_ws_idx ON public.cf_api_keys(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_api_key_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  api_key_id uuid REFERENCES public.cf_api_keys(id) ON DELETE CASCADE,
  method text NOT NULL DEFAULT 'GET',
  path text NOT NULL DEFAULT '',
  status_code integer NOT NULL DEFAULT 200,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_api_key_usage_key_idx ON public.cf_api_key_usage(api_key_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  url text NOT NULL,
  secret_ciphertext text NOT NULL DEFAULT '',
  events text[] NOT NULL DEFAULT ARRAY['charge.paid']::text[],
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_webhooks_ws_idx ON public.cf_webhooks(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_webhook_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  webhook_id uuid NOT NULL REFERENCES public.cf_webhooks(id) ON DELETE CASCADE,
  event text NOT NULL,
  dedupe_key text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','delivered','failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_status_code integer,
  last_error text NOT NULL DEFAULT '',
  next_attempt_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (webhook_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS cf_webhook_deliveries_ws_idx
  ON public.cf_webhook_deliveries(workspace_id, created_at DESC);

-- ============================================================================
-- 6. IA consultiva (histórico de análises)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cf_ai_insights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL DEFAULT '',
  period_start date,
  period_end date,
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  criteria text NOT NULL DEFAULT '',
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  model text NOT NULL DEFAULT 'deterministic',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_ai_insights_ws_idx ON public.cf_ai_insights(workspace_id, created_at DESC);

-- ============================================================================
-- 7. RLS e permissões
-- ============================================================================
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_reconciliation_events','cf_negotiations','cf_negotiation_history',
    'cf_suppliers','cf_cost_centers','cf_payables','cf_payable_history','cf_ai_insights'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_member_all', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),''global_admin''))) WITH CHECK (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),''global_admin'')))',
      t || '_member_all', t
    );
  END LOOP;

  -- Tabelas sensíveis: acesso exclusivo do backend (service_role). Sem grants para authenticated.
  FOREACH t IN ARRAY ARRAY[
    'cf_team_invites','cf_api_keys','cf_api_key_usage','cf_webhooks','cf_webhook_deliveries'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;
