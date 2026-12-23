-- ETAPA 39 — Validação de produção e testes controlados do Connect Finance.
-- Migração aditiva e idempotente. Não altera preços, planos, limites, dados ou políticas existentes.
-- Registra execuções do checklist de prontidão, resultados de testes controlados (sandbox / número autorizado)
-- e a lista de destinatários de teste autorizados (nunca clientes reais).

-- 1) Execuções do checklist de validação de produção
CREATE TABLE IF NOT EXISTS public.cf_prod_validation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL DEFAULT 'platform',
  environment text NOT NULL DEFAULT 'unknown',
  overall_status text NOT NULL DEFAULT 'not_tested'
    CHECK (overall_status IN ('approved','reproved','partial','external_pending','not_tested')),
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  executed_by uuid,
  executed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cf_prod_validation_runs_executed_idx
  ON public.cf_prod_validation_runs(executed_at DESC);

-- 2) Itens avaliados em cada execução (com evidência)
CREATE TABLE IF NOT EXISTS public.cf_prod_validation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.cf_prod_validation_runs(id) ON DELETE CASCADE,
  item_key text NOT NULL,
  area text NOT NULL DEFAULT 'geral',
  label text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'not_tested'
    CHECK (status IN ('approved','reproved','partial','external_pending','not_tested')),
  blocking boolean NOT NULL DEFAULT false,
  detail text NOT NULL DEFAULT '',
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cf_prod_validation_items_run_idx
  ON public.cf_prod_validation_items(run_id, area);

-- 3) Resultados de testes controlados (Mercado Pago sandbox, Evolution número autorizado, cron, rotas, etc.)
CREATE TABLE IF NOT EXISTS public.cf_controlled_test_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_key text NOT NULL,
  area text NOT NULL DEFAULT 'geral',
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'not_tested'
    CHECK (status IN ('approved','reproved','partial','external_pending','not_tested')),
  detail text NOT NULL DEFAULT '',
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  executed_by uuid,
  executed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cf_controlled_test_runs_key_idx
  ON public.cf_controlled_test_runs(test_key, executed_at DESC);

-- 4) Destinatários de teste autorizados (somente números cadastrados aqui podem receber teste da Evolution)
CREATE TABLE IF NOT EXISTS public.cf_test_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  phone text NOT NULL,
  label text NOT NULL DEFAULT '',
  consent_confirmed boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  authorized_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, phone)
);

CREATE INDEX IF NOT EXISTS cf_test_recipients_ws_idx
  ON public.cf_test_recipients(workspace_id, active);

-- RLS: leitura apenas para administrador global; escrita exclusiva do backend (service_role).
ALTER TABLE public.cf_prod_validation_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_prod_validation_runs FROM anon, authenticated;
GRANT ALL ON public.cf_prod_validation_runs TO service_role;
GRANT SELECT ON public.cf_prod_validation_runs TO authenticated;
DROP POLICY IF EXISTS cf_prod_validation_runs_admin_read ON public.cf_prod_validation_runs;
CREATE POLICY cf_prod_validation_runs_admin_read ON public.cf_prod_validation_runs
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

ALTER TABLE public.cf_prod_validation_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_prod_validation_items FROM anon, authenticated;
GRANT ALL ON public.cf_prod_validation_items TO service_role;
GRANT SELECT ON public.cf_prod_validation_items TO authenticated;
DROP POLICY IF EXISTS cf_prod_validation_items_admin_read ON public.cf_prod_validation_items;
CREATE POLICY cf_prod_validation_items_admin_read ON public.cf_prod_validation_items
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

ALTER TABLE public.cf_controlled_test_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_controlled_test_runs FROM anon, authenticated;
GRANT ALL ON public.cf_controlled_test_runs TO service_role;
GRANT SELECT ON public.cf_controlled_test_runs TO authenticated;
DROP POLICY IF EXISTS cf_controlled_test_runs_admin_read ON public.cf_controlled_test_runs;
CREATE POLICY cf_controlled_test_runs_admin_read ON public.cf_controlled_test_runs
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

ALTER TABLE public.cf_test_recipients ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_test_recipients FROM anon, authenticated;
GRANT ALL ON public.cf_test_recipients TO service_role;
GRANT SELECT ON public.cf_test_recipients TO authenticated;
DROP POLICY IF EXISTS cf_test_recipients_admin_read ON public.cf_test_recipients;
CREATE POLICY cf_test_recipients_admin_read ON public.cf_test_recipients
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));
