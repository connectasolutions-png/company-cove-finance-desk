-- ETAPA 71 — Auditoria final consolidada do Connect Finance.
-- Migração aditiva, idempotente e SOMENTE LEITURA sobre os dados existentes:
--   1) cria a função cf_final_audit_consolidated() que devolve, em jsonb, todas as evidências
--      reais do banco (estrutura/RLS, integridade financeira, isolamento multi-tenant,
--      planos e recursos, PWA/push, rate limit, integrações, backup, privacidade e auditoria);
--   2) cria a tabela cf_final_audit_runs para guardar o histórico das auditorias executadas;
--   3) restringe a execução da função e o acesso à tabela ao backend (service_role).
-- Nenhum dado existente é alterado, excluído ou criado por esta migração.

CREATE OR REPLACE FUNCTION public.cf_final_audit_consolidated()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
  v_count bigint;
  v_list jsonb;
BEGIN
  -- 1) Estrutura: tabelas cf_* sem Row Level Security
  SELECT COALESCE(jsonb_agg(c.relname ORDER BY c.relname), '[]'::jsonb)
    INTO v_list
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relname LIKE 'cf\_%'
    AND c.relrowsecurity = false;
  result := result || jsonb_build_object('rls_disabled_tables', v_list);

  -- 2) Tabelas cf_* com RLS habilitada, porém sem nenhuma policy
  SELECT COALESCE(jsonb_agg(c.relname ORDER BY c.relname), '[]'::jsonb)
    INTO v_list
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relname LIKE 'cf\_%'
    AND c.relrowsecurity = true
    AND NOT EXISTS (
      SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname
    );
  result := result || jsonb_build_object('rls_without_policy', v_list);

  -- 3) Tabelas cf_* sem chave primária
  SELECT COALESCE(jsonb_agg(c.relname ORDER BY c.relname), '[]'::jsonb)
    INTO v_list
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relname LIKE 'cf\_%'
    AND NOT EXISTS (
      SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND i.indisprimary
    );
  result := result || jsonb_build_object('tables_without_primary_key', v_list);

  -- 4) Funções SECURITY DEFINER sem search_path fixo
  SELECT COALESCE(jsonb_agg(p.proname ORDER BY p.proname), '[]'::jsonb)
    INTO v_list
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef = true
    AND NOT EXISTS (
      SELECT 1 FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) cfg
      WHERE cfg LIKE 'search_path=%'
    );
  result := result || jsonb_build_object('security_definer_without_search_path', v_list);

  -- 5) Inventário de objetos
  SELECT count(*) INTO v_count FROM pg_policies WHERE schemaname = 'public';
  result := result || jsonb_build_object('policies_total', v_count);
  SELECT count(*) INTO v_count FROM pg_indexes WHERE schemaname = 'public';
  result := result || jsonb_build_object('indexes_total', v_count);
  SELECT count(*) INTO v_count
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public';
  result := result || jsonb_build_object('functions_total', v_count);

  -- 6) Integridade financeira (centavos e vínculos)
  IF to_regclass('public.cf_charges') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charges WHERE amount_cents IS NULL OR amount_cents < 0' INTO v_count;
      result := result || jsonb_build_object('charges_invalid_amount', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('charges_invalid_amount', NULL);
    END;
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charges WHERE status = ''paid'' AND COALESCE(paid_amount_cents, 0) > amount_cents' INTO v_count;
      result := result || jsonb_build_object('charges_overpaid', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('charges_overpaid', NULL);
    END;
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charges c WHERE c.client_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cf_clients cl WHERE cl.id = c.client_id AND cl.workspace_id = c.workspace_id)' INTO v_count;
      result := result || jsonb_build_object('charges_orphan_client', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('charges_orphan_client', NULL);
    END;
  END IF;

  IF to_regclass('public.cf_charge_payments') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charge_payments WHERE amount_cents IS NULL OR amount_cents <= 0' INTO v_count;
      result := result || jsonb_build_object('payments_invalid_amount', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('payments_invalid_amount', NULL);
    END;
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charge_payments p WHERE NOT EXISTS (SELECT 1 FROM public.cf_charges c WHERE c.id = p.charge_id AND c.workspace_id = p.workspace_id)' INTO v_count;
      result := result || jsonb_build_object('payments_orphan_charge', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('payments_orphan_charge', NULL);
    END;
  END IF;

  -- 7) Isolamento multi-tenant
  IF to_regclass('public.cf_workspace_members') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_workspace_members m WHERE NOT EXISTS (SELECT 1 FROM public.cf_workspaces w WHERE w.id = m.workspace_id)' INTO v_count;
      result := result || jsonb_build_object('members_orphan_workspace', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('members_orphan_workspace', NULL);
    END;
  END IF;

  IF to_regclass('public.cf_workspace_subscriptions') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_workspace_subscriptions s WHERE NOT EXISTS (SELECT 1 FROM public.cf_workspaces w WHERE w.id = s.workspace_id)' INTO v_count;
      result := result || jsonb_build_object('subscriptions_orphan_workspace', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('subscriptions_orphan_workspace', NULL);
    END;
  END IF;

  -- 8) Contagens operacionais (sem expor dados sensíveis)
  IF to_regclass('public.cf_workspaces') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_workspaces' INTO v_count;
      result := result || jsonb_build_object('workspaces', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('workspaces', NULL); END;
  END IF;
  IF to_regclass('public.cf_workspace_members') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_workspace_members' INTO v_count;
      result := result || jsonb_build_object('members', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('members', NULL); END;
  END IF;
  IF to_regclass('public.cf_clients') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_clients' INTO v_count;
      result := result || jsonb_build_object('clients', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('clients', NULL); END;
  END IF;
  IF to_regclass('public.cf_charges') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charges' INTO v_count;
      result := result || jsonb_build_object('charges', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('charges', NULL); END;
  END IF;
  IF to_regclass('public.cf_charge_payments') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charge_payments' INTO v_count;
      result := result || jsonb_build_object('payments', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('payments', NULL); END;
  END IF;

  -- 9) Planos, catálogo e matriz de recursos
  IF to_regclass('public.cf_platform_plans') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_platform_plans WHERE active = true' INTO v_count;
      result := result || jsonb_build_object('active_plans', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('active_plans', NULL); END;
  END IF;
  IF to_regclass('public.cf_feature_catalog') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_feature_catalog' INTO v_count;
      result := result || jsonb_build_object('feature_catalog_rows', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('feature_catalog_rows', NULL); END;
  END IF;
  IF to_regclass('public.cf_plan_features') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_plan_features' INTO v_count;
      result := result || jsonb_build_object('plan_feature_rows', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('plan_feature_rows', NULL); END;
  END IF;
  IF to_regclass('public.cf_workspace_subscriptions') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_workspace_subscriptions WHERE status IN (''active'',''trial'')' INTO v_count;
      result := result || jsonb_build_object('active_subscriptions', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('active_subscriptions', NULL); END;
  END IF;
  IF to_regclass('public.cf_plan_purchases') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_plan_purchases' INTO v_count;
      result := result || jsonb_build_object('plan_purchases', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('plan_purchases', NULL); END;
  END IF;

  -- 10) PWA, push e rate limit (Etapa 69)
  IF to_regclass('public.cf_push_subscriptions') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_push_subscriptions WHERE active = true' INTO v_count;
      result := result || jsonb_build_object('push_subscriptions_active', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('push_subscriptions_active', NULL); END;
  END IF;
  IF to_regclass('public.cf_push_sent') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_push_sent' INTO v_count;
      result := result || jsonb_build_object('push_sent', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('push_sent', NULL); END;
  END IF;
  IF to_regclass('public.cf_rate_limit_hits') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_rate_limit_hits' INTO v_count;
      result := result || jsonb_build_object('rate_limit_hits', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('rate_limit_hits', NULL); END;
  END IF;

  -- 11) Integrações e webhooks
  IF to_regclass('public.cf_integration_homologations') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_integration_homologations WHERE functional_homologated = true' INTO v_count;
      result := result || jsonb_build_object('integrations_homologated', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('integrations_homologated', NULL); END;
  END IF;
  IF to_regclass('public.cf_webhook_deliveries') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_webhook_deliveries WHERE status = ''delivered''' INTO v_count;
      result := result || jsonb_build_object('webhook_delivered', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('webhook_delivered', NULL); END;
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_webhook_deliveries WHERE status = ''failed''' INTO v_count;
      result := result || jsonb_build_object('webhook_failed', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('webhook_failed', NULL); END;
  END IF;
  IF to_regclass('public.cf_inbound_endpoints') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_inbound_endpoints' INTO v_count;
      result := result || jsonb_build_object('inbound_endpoints', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('inbound_endpoints', NULL); END;
  END IF;
  IF to_regclass('public.cf_webhook_inbound_events') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_webhook_inbound_events WHERE signature_valid = false AND created_at >= now() - interval ''30 days''' INTO v_count;
      result := result || jsonb_build_object('webhooks_invalid_signature_30d', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('webhooks_invalid_signature_30d', NULL); END;
  END IF;

  -- 12) Backup, privacidade e auditoria
  IF to_regclass('public.cf_backup_checks') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_backup_checks WHERE status = ''ok''' INTO v_count;
      result := result || jsonb_build_object('backup_ok', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('backup_ok', NULL); END;
  END IF;
  IF to_regclass('public.cf_backup_restore_tests') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_backup_restore_tests WHERE status = ''passed''' INTO v_count;
      result := result || jsonb_build_object('restore_passed', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('restore_passed', NULL); END;
  END IF;
  IF to_regclass('public.cf_privacy_documents') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_privacy_documents WHERE status = ''published''' INTO v_count;
      result := result || jsonb_build_object('privacy_docs_published', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('privacy_docs_published', NULL); END;
  END IF;
  IF to_regclass('public.cf_privacy_settings') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_privacy_settings WHERE dpo_email <> '''' ' INTO v_count;
      result := result || jsonb_build_object('privacy_settings_configured', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('privacy_settings_configured', NULL); END;
  END IF;
  IF to_regclass('public.cf_launch_checks') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_launch_checks WHERE status = ''ok''' INTO v_count;
      result := result || jsonb_build_object('launch_checks_ok', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('launch_checks_ok', NULL); END;
  END IF;
  IF to_regclass('public.cf_production_readiness_runs') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_production_readiness_runs' INTO v_count;
      result := result || jsonb_build_object('readiness_runs', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('readiness_runs', NULL); END;
  END IF;
  IF to_regclass('public.cf_controlled_test_runs') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_controlled_test_runs' INTO v_count;
      result := result || jsonb_build_object('controlled_test_runs', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('controlled_test_runs', NULL); END;
  END IF;
  IF to_regclass('public.cf_platform_audit_logs') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_platform_audit_logs' INTO v_count;
      result := result || jsonb_build_object('platform_audit_logs', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('platform_audit_logs', NULL); END;
  END IF;
  IF to_regclass('public.cf_audit_logs') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_audit_logs' INTO v_count;
      result := result || jsonb_build_object('workspace_audit_logs', v_count);
    EXCEPTION WHEN others THEN result := result || jsonb_build_object('workspace_audit_logs', NULL); END;
  END IF;

  result := result || jsonb_build_object('generated_at', now());
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.cf_final_audit_consolidated() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.cf_final_audit_consolidated() FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.cf_final_audit_consolidated() FROM authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.cf_final_audit_consolidated() TO service_role';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.cf_final_audit_consolidated() IS
  'Etapa 71 — Sonda somente leitura da auditoria final consolidada (estrutura/RLS, integridade financeira, isolamento, planos, PWA/push, rate limit, integrações, backup, privacidade e auditoria). Uso exclusivo do backend.';

-- Histórico das auditorias finais executadas pelo administrador global.
CREATE TABLE IF NOT EXISTS public.cf_final_audit_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  overall_status text NOT NULL DEFAULT 'reproved'
    CHECK (overall_status IN ('approved', 'approved_with_pending', 'reproved')),
  ready_for_production boolean NOT NULL DEFAULT false,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  report jsonb NOT NULL DEFAULT '{}'::jsonb,
  executed_by uuid,
  executed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_final_audit_runs_exec_idx
  ON public.cf_final_audit_runs (executed_at DESC);

ALTER TABLE public.cf_final_audit_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_final_audit_runs FROM anon, authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT ALL ON public.cf_final_audit_runs TO service_role';
  END IF;
END;
$$;

COMMENT ON TABLE public.cf_final_audit_runs IS
  'Etapa 71 — Histórico das execuções da auditoria final consolidada (acesso exclusivo do backend).';
