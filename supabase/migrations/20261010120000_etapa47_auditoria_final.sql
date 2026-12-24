-- ETAPA 47 — Auditoria final, segurança e prontidão para produção.
-- Migração exclusivamente aditiva, idempotente e SOMENTE LEITURA:
--   1) cria a função cf_final_audit_probe() que devolve, em jsonb, evidências reais do banco
--      (RLS, policies, índices, triggers, funções SECURITY DEFINER sem search_path, chaves
--      primárias ausentes, integridade financeira em centavos, vínculos órfãos e logs de auditoria);
--   2) restringe a execução ao backend (service_role). Nenhum dado é alterado, excluído ou criado.
-- Não altera planos, preços, limites, permissões, dados financeiros nem migrações históricas.

CREATE OR REPLACE FUNCTION public.cf_final_audit_probe()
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

  -- 2) Tabelas cf_* com RLS habilitada, porém sem nenhuma policy (bloqueio total ou falso positivo)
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

  -- 3) Tabelas cf_* sem chave primária (risco de duplicidade e de update em massa)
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

  -- 4) Inventário geral de objetos de banco
  SELECT count(*) INTO v_count FROM pg_policies WHERE schemaname = 'public';
  result := result || jsonb_build_object('policies_total', v_count);

  SELECT count(*) INTO v_count
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public';
  result := result || jsonb_build_object('functions_total', v_count);

  SELECT count(*) INTO v_count FROM pg_indexes WHERE schemaname = 'public';
  result := result || jsonb_build_object('indexes_total', v_count);

  SELECT count(*) INTO v_count
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND NOT t.tgisinternal;
  result := result || jsonb_build_object('triggers_total', v_count);

  -- 5) Funções SECURITY DEFINER sem search_path fixo (risco de escalonamento de privilégio)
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

  -- 6) Integridade financeira: valores em centavos (inteiros, não negativos)
  IF to_regclass('public.cf_charges') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charges WHERE amount_cents IS NULL OR amount_cents < 0'
        INTO v_count;
      result := result || jsonb_build_object('charges_invalid_amount', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('charges_invalid_amount', NULL);
    END;
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charges WHERE status = ''paid'' AND COALESCE(paid_amount_cents, 0) > amount_cents'
        INTO v_count;
      result := result || jsonb_build_object('charges_overpaid', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('charges_overpaid', NULL);
    END;
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charges c WHERE c.client_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cf_clients cl WHERE cl.id = c.client_id AND cl.workspace_id = c.workspace_id)'
        INTO v_count;
      result := result || jsonb_build_object('charges_orphan_client', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('charges_orphan_client', NULL);
    END;
  END IF;

  -- 7) Integridade financeira: pagamentos registrados
  IF to_regclass('public.cf_charge_payments') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charge_payments WHERE amount_cents IS NULL OR amount_cents <= 0'
        INTO v_count;
      result := result || jsonb_build_object('payments_invalid_amount', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('payments_invalid_amount', NULL);
    END;
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_charge_payments p WHERE NOT EXISTS (SELECT 1 FROM public.cf_charges c WHERE c.id = p.charge_id AND c.workspace_id = p.workspace_id)'
        INTO v_count;
      result := result || jsonb_build_object('payments_orphan_charge', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('payments_orphan_charge', NULL);
    END;
  END IF;

  -- 8) Isolamento multi-tenant: vínculos de equipe e assinaturas órfãos
  IF to_regclass('public.cf_workspace_members') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_workspace_members m WHERE NOT EXISTS (SELECT 1 FROM public.cf_workspaces w WHERE w.id = m.workspace_id)'
        INTO v_count;
      result := result || jsonb_build_object('members_orphan_workspace', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('members_orphan_workspace', NULL);
    END;
  END IF;

  IF to_regclass('public.cf_workspace_subscriptions') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_workspace_subscriptions s WHERE NOT EXISTS (SELECT 1 FROM public.cf_workspaces w WHERE w.id = s.workspace_id)'
        INTO v_count;
      result := result || jsonb_build_object('subscriptions_orphan_workspace', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('subscriptions_orphan_workspace', NULL);
    END;
  END IF;

  -- 9) Planos oficiais e matriz de recursos (contagens, sem expor dados sensíveis)
  IF to_regclass('public.cf_platform_plans') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_platform_plans WHERE active = true'
        INTO v_count;
      result := result || jsonb_build_object('active_plans', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('active_plans', NULL);
    END;
  END IF;

  IF to_regclass('public.cf_plan_features') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_plan_features'
        INTO v_count;
      result := result || jsonb_build_object('plan_feature_rows', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('plan_feature_rows', NULL);
    END;
  END IF;

  -- 10) Logs de auditoria (existência e volume)
  IF to_regclass('public.cf_audit_logs') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_audit_logs'
        INTO v_count;
      result := result || jsonb_build_object('workspace_audit_logs', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('workspace_audit_logs', NULL);
    END;
  END IF;

  IF to_regclass('public.cf_platform_audit_logs') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_platform_audit_logs'
        INTO v_count;
      result := result || jsonb_build_object('platform_audit_logs', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('platform_audit_logs', NULL);
    END;
  END IF;

  -- 11) Webhooks recebidos: rejeitados por assinatura inválida (últimos 30 dias)
  IF to_regclass('public.cf_webhook_inbound_events') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT count(*) FROM public.cf_webhook_inbound_events WHERE signature_valid = false AND created_at >= now() - interval ''30 days'''
        INTO v_count;
      result := result || jsonb_build_object('webhooks_invalid_signature_30d', v_count);
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('webhooks_invalid_signature_30d', NULL);
    END;
  END IF;

  result := result || jsonb_build_object('generated_at', now());
  RETURN result;
END;
$$;

-- Execução restrita ao backend (service_role). Nunca exposta a anon/authenticated.
REVOKE ALL ON FUNCTION public.cf_final_audit_probe() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.cf_final_audit_probe() FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.cf_final_audit_probe() FROM authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.cf_final_audit_probe() TO service_role';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.cf_final_audit_probe() IS
  'Etapa 47 — Sonda somente leitura da auditoria final (RLS, policies, índices, integridade financeira em centavos, vínculos órfãos e logs). Uso exclusivo do backend.';
