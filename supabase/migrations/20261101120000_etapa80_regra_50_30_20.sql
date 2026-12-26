-- Etapa 80 — Regra 50/30/20 (necessidades / desejos / reserva) e ajuda para economizar.
-- Guarda a configuração da regra por empresa: percentuais, renda de referência,
-- reclassificação de categorias e observações. O cálculo é sempre gerencial e
-- baseado nos lançamentos reais do workspace.

CREATE TABLE IF NOT EXISTS public.cf_budget_rule_settings (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  needs_pct numeric(5,2) NOT NULL DEFAULT 50 CHECK (needs_pct >= 0 AND needs_pct <= 100),
  wants_pct numeric(5,2) NOT NULL DEFAULT 30 CHECK (wants_pct >= 0 AND wants_pct <= 100),
  savings_pct numeric(5,2) NOT NULL DEFAULT 20 CHECK (savings_pct >= 0 AND savings_pct <= 100),
  income_target_cents integer NOT NULL DEFAULT 0 CHECK (income_target_cents >= 0),
  category_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text NOT NULL DEFAULT '',
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cf_budget_rule_settings_ws_idx ON public.cf_budget_rule_settings(workspace_id);

ALTER TABLE public.cf_budget_rule_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cf_budget_rule_settings TO authenticated;
GRANT ALL ON public.cf_budget_rule_settings TO service_role;

DROP POLICY IF EXISTS cf_budget_rule_settings_member_all ON public.cf_budget_rule_settings;
CREATE POLICY cf_budget_rule_settings_member_all ON public.cf_budget_rule_settings
  FOR ALL TO authenticated
  USING (
    workspace_id IN (SELECT public.cf_user_workspace_ids())
    OR (SELECT public.has_role((select auth.uid()), 'global_admin'))
  )
  WITH CHECK (
    workspace_id IN (SELECT public.cf_user_workspace_ids())
    OR (SELECT public.has_role((select auth.uid()), 'global_admin'))
  );

COMMENT ON TABLE public.cf_budget_rule_settings IS 'Etapa 80 — configuração da regra 50/30/20 por empresa (percentuais, renda de referência e reclassificação de categorias).';
