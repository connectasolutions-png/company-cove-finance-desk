-- ETAPA 7 — Planejamento e gestão financeira avançada
-- Migração aditiva: reutiliza cf_transactions, cf_payables, cf_cost_centers e cf_charges.
-- Não altera preços, limites comerciais, integrações nem dados históricos.

-- 0. Centro de custo no lançamento financeiro existente (aditivo, sem alterar dados)
ALTER TABLE public.cf_transactions
  ADD COLUMN IF NOT EXISTS cost_center_id uuid REFERENCES public.cf_cost_centers(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS cf_transactions_cost_center_idx ON public.cf_transactions(cost_center_id);

-- 1. Plano gerencial de contas (categorias e subcategorias por empresa)
CREATE TABLE IF NOT EXISTS public.cf_account_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'expense' CHECK (kind IN ('income','expense')),
  name text NOT NULL,
  parent_id uuid REFERENCES public.cf_account_categories(id) ON DELETE SET NULL,
  color text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_account_categories_ws_idx
  ON public.cf_account_categories(workspace_id, kind, name);

-- Regras de classificação (aplicadas manualmente ou em lote controlado; nunca retroativas automáticas)
CREATE TABLE IF NOT EXISTS public.cf_classification_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'expense' CHECK (kind IN ('income','expense')),
  match_field text NOT NULL DEFAULT 'description' CHECK (match_field IN ('description','category','notes')),
  match_text text NOT NULL,
  category_id uuid REFERENCES public.cf_account_categories(id) ON DELETE SET NULL,
  cost_center_id uuid REFERENCES public.cf_cost_centers(id) ON DELETE SET NULL,
  priority integer NOT NULL DEFAULT 100,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_classification_rules_ws_idx
  ON public.cf_classification_rules(workspace_id, kind, priority);

-- Histórico de alterações de classificação (categoria, subcategoria, centro de custo)
CREATE TABLE IF NOT EXISTS public.cf_classification_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  entity text NOT NULL DEFAULT 'transaction',
  entity_id uuid,
  actor_user_id uuid,
  action text NOT NULL,
  changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_classification_history_ws_idx
  ON public.cf_classification_history(workspace_id, created_at DESC);

-- 2. Rateio de lançamentos entre centros de custo (soma sempre 100% do lançamento)
CREATE TABLE IF NOT EXISTS public.cf_transaction_cost_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  transaction_id uuid NOT NULL REFERENCES public.cf_transactions(id) ON DELETE CASCADE,
  cost_center_id uuid NOT NULL REFERENCES public.cf_cost_centers(id) ON DELETE CASCADE,
  share_pct numeric(5,2) NOT NULL CHECK (share_pct > 0 AND share_pct <= 100),
  amount_cents integer NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (transaction_id, cost_center_id)
);
CREATE INDEX IF NOT EXISTS cf_tx_cost_alloc_ws_idx
  ON public.cf_transaction_cost_allocations(workspace_id, cost_center_id);

-- 3. Orçamento empresarial (mensal/anual) com versões
CREATE TABLE IF NOT EXISTS public.cf_budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  period_type text NOT NULL DEFAULT 'monthly' CHECK (period_type IN ('monthly','annual')),
  period_start date NOT NULL,
  period_end date NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','closed')),
  version integer NOT NULL DEFAULT 1,
  parent_budget_id uuid REFERENCES public.cf_budgets(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  created_by uuid,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_budgets_ws_idx ON public.cf_budgets(workspace_id, period_start DESC);

CREATE TABLE IF NOT EXISTS public.cf_budget_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  budget_id uuid NOT NULL REFERENCES public.cf_budgets(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'expense' CHECK (kind IN ('income','expense')),
  category text NOT NULL DEFAULT '',
  cost_center_id uuid REFERENCES public.cf_cost_centers(id) ON DELETE SET NULL,
  planned_cents integer NOT NULL DEFAULT 0 CHECK (planned_cents >= 0),
  alert_pct integer NOT NULL DEFAULT 90 CHECK (alert_pct BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_budget_lines_budget_idx ON public.cf_budget_lines(budget_id);

CREATE TABLE IF NOT EXISTS public.cf_budget_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  budget_id uuid NOT NULL REFERENCES public.cf_budgets(id) ON DELETE CASCADE,
  actor_user_id uuid,
  action text NOT NULL,
  changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_budget_history_idx ON public.cf_budget_history(budget_id, created_at DESC);

-- 4. Metas financeiras
CREATE TABLE IF NOT EXISTS public.cf_financial_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('revenue','receipts','delinquency_reduction','expense_reduction','operating_result','reserve')),
  title text NOT NULL DEFAULT '',
  target_cents integer NOT NULL DEFAULT 0 CHECK (target_cents >= 0),
  target_pct numeric(6,2) NOT NULL DEFAULT 0,
  period_start date NOT NULL,
  period_end date NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','achieved','cancelled')),
  notes text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_financial_goals_ws_idx ON public.cf_financial_goals(workspace_id, period_end DESC);

-- 5. Cenários de planejamento (simulações isoladas — nunca alteram o caixa real)
CREATE TABLE IF NOT EXISTS public.cf_financial_scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  horizon_months integer NOT NULL DEFAULT 6 CHECK (horizon_months BETWEEN 1 AND 24),
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_financial_scenarios_ws_idx ON public.cf_financial_scenarios(workspace_id, created_at DESC);

-- 6. RLS: dados financeiros de planejamento visíveis aos membros da própria empresa
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_account_categories','cf_classification_rules','cf_classification_history',
    'cf_transaction_cost_allocations','cf_budgets','cf_budget_lines','cf_budget_history',
    'cf_financial_goals','cf_financial_scenarios'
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
END $$;
