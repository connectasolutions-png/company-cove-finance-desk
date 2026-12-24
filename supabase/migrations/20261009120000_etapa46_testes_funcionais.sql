-- ETAPA 46 — Testes funcionais completos do Connect Finance.
-- Migração exclusivamente aditiva e idempotente:
--   1) registra execuções e itens da matriz de testes funcionais (somente administrador global lê);
--   2) cria uma sonda de isolamento somente leitura (RLS, referências cruzadas entre empresas,
--      permissões órfãs, overrides expirados, vitalício com recorrência, lacunas da matriz de planos);
--   3) não altera planos, preços, limites, trial, dados existentes nem executa operações destrutivas.

CREATE TABLE IF NOT EXISTS public.cf_functional_test_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL DEFAULT 'platform',
  overall_status text NOT NULL DEFAULT 'not_tested'
    CHECK (overall_status IN ('approved','reproved','partial','external_pending','not_tested')),
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  executed_by uuid,
  executed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cf_functional_test_runs_executed_idx
  ON public.cf_functional_test_runs(executed_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_functional_test_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.cf_functional_test_runs(id) ON DELETE CASCADE,
  module text NOT NULL,
  scenario text NOT NULL,
  expected text NOT NULL DEFAULT '',
  found text NOT NULL DEFAULT '',
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'not_tested'
    CHECK (status IN ('approved','reproved','partial','external_pending','not_tested')),
  fix text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cf_functional_test_items_run_idx
  ON public.cf_functional_test_items(run_id, sort_order);

ALTER TABLE public.cf_functional_test_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_functional_test_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.cf_functional_test_runs FROM anon, authenticated;
REVOKE ALL ON public.cf_functional_test_items FROM anon, authenticated;
GRANT ALL ON public.cf_functional_test_runs TO service_role;
GRANT ALL ON public.cf_functional_test_items TO service_role;
GRANT SELECT ON public.cf_functional_test_runs TO authenticated;
GRANT SELECT ON public.cf_functional_test_items TO authenticated;

DROP POLICY IF EXISTS cf_functional_test_runs_global_admin_read ON public.cf_functional_test_runs;
CREATE POLICY cf_functional_test_runs_global_admin_read ON public.cf_functional_test_runs
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

DROP POLICY IF EXISTS cf_functional_test_items_global_admin_read ON public.cf_functional_test_items;
CREATE POLICY cf_functional_test_items_global_admin_read ON public.cf_functional_test_items
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

-- Sonda de isolamento: somente leitura, sem expor dados pessoais (apenas contagens).
CREATE OR REPLACE FUNCTION public.cf_functional_isolation_probe()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT jsonb_build_object(
    'generated_at', now(),
    'rls_disabled_tables', COALESCE((
      SELECT jsonb_agg(c.relname ORDER BY c.relname)
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relkind = 'r'
         AND c.relname LIKE 'cf_%'
         AND NOT c.relrowsecurity
    ), '[]'::jsonb),
    'cross_tenant', jsonb_build_object(
      'charges_client_mismatch', (
        SELECT count(*) FROM public.cf_charges c
          JOIN public.cf_clients cl ON cl.id = c.client_id
         WHERE cl.workspace_id <> c.workspace_id
      ),
      'contracts_client_mismatch', (
        SELECT count(*) FROM public.cf_contracts ct
          JOIN public.cf_clients cl ON cl.id = ct.client_id
         WHERE cl.workspace_id <> ct.workspace_id
      ),
      'charge_payments_charge_mismatch', (
        SELECT count(*) FROM public.cf_charge_payments p
          JOIN public.cf_charges c ON c.id = p.charge_id
         WHERE c.workspace_id <> p.workspace_id
      ),
      'portal_requests_client_mismatch', (
        SELECT count(*) FROM public.cf_portal_requests r
          JOIN public.cf_clients cl ON cl.id = r.client_id
         WHERE cl.workspace_id <> r.workspace_id
      ),
      'portal_tokens_client_mismatch', (
        SELECT count(*) FROM public.cf_client_portal_tokens t
          JOIN public.cf_clients cl ON cl.id = t.client_id
         WHERE cl.workspace_id <> t.workspace_id
      ),
      'member_permissions_orphan', (
        SELECT count(*) FROM public.cf_member_feature_permissions p
         WHERE NOT EXISTS (
           SELECT 1 FROM public.cf_workspace_members m
            WHERE m.workspace_id = p.workspace_id AND m.user_id = p.user_id
         )
      ),
      'partner_commissions_outside_portfolio', (
        SELECT count(*) FROM public.cf_partner_commissions pc
         WHERE pc.workspace_id IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM public.cf_partner_workspaces pw
              WHERE pw.partner_id = pc.partner_id AND pw.workspace_id = pc.workspace_id
           )
      )
    ),
    'lifetime_with_recurrence', (
      SELECT count(*) FROM public.cf_workspace_subscriptions s
       WHERE s.billing_type = 'lifetime'
         AND (s.next_due_at IS NOT NULL OR s.ends_at IS NOT NULL)
    ),
    'expired_overrides', (
      SELECT count(*) FROM public.cf_workspace_feature_overrides o
       WHERE o.expires_at IS NOT NULL AND o.expires_at <= now()
    ),
    'active_overrides', (
      SELECT count(*) FROM public.cf_workspace_feature_overrides o
       WHERE o.expires_at IS NULL OR o.expires_at > now()
    ),
    'plan_matrix_gaps', (
      SELECT count(*)
        FROM public.cf_feature_catalog f
        CROSS JOIN public.cf_platform_plans p
       WHERE f.is_active = true
         AND p.slug IN ('gratuito','basico','pro','business','vitalicio')
         AND NOT EXISTS (
           SELECT 1 FROM public.cf_plan_features pf
            WHERE pf.plan_slug = p.slug AND pf.feature_key = f.feature_key
         )
    ),
    'inactive_members', (
      SELECT count(*) FROM public.cf_workspace_members m
       WHERE m.status IN ('inactive','disabled')
    ),
    'suspended_workspaces', (
      SELECT count(*) FROM public.cf_workspaces w WHERE w.admin_status = 'suspended'
    ),
    'denied_member_permissions', (
      SELECT count(*) FROM public.cf_member_feature_permissions p WHERE p.effect = 'deny'
    ),
    'active_portal_tokens', (
      SELECT count(*) FROM public.cf_client_portal_tokens t
       WHERE t.revoked_at IS NULL AND t.expires_at > now()
    ),
    'expired_portal_tokens', (
      SELECT count(*) FROM public.cf_client_portal_tokens t
       WHERE t.revoked_at IS NULL AND t.expires_at <= now()
    ),
    'revoked_portal_tokens', (
      SELECT count(*) FROM public.cf_client_portal_tokens t WHERE t.revoked_at IS NOT NULL
    ),
    'lifetime_subscriptions', (
      SELECT count(*) FROM public.cf_workspace_subscriptions s WHERE s.billing_type = 'lifetime'
    ),
    'monthly_overdue_subscriptions', (
      SELECT count(*) FROM public.cf_workspace_subscriptions s
       WHERE s.status = 'active' AND s.billing_type = 'monthly'
         AND s.ends_at IS NOT NULL AND s.ends_at < now()
    ),
    'trial_subscriptions', (
      SELECT count(*) FROM public.cf_workspace_subscriptions s WHERE s.status = 'trial'
    )
  );
$$;

REVOKE ALL ON FUNCTION public.cf_functional_isolation_probe() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cf_functional_isolation_probe() TO service_role;
