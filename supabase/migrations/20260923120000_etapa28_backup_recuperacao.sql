-- ETAPA 28 — Backup, recuperação e continuidade
-- Migração exclusivamente aditiva:
--   1) registro das conferências de backup (banco, PITR, Storage, segredos, teste de restauração);
--   2) registro dos testes de restauração em ambiente separado (RTO/RPO);
--   3) função de inventário (cf_backup_health) para comparar origem x ambiente restaurado;
--   4) função de integridade (cf_backup_integrity_checks) para validar vínculos e isolamento por empresa.
-- Não altera dados existentes, planos, preços, políticas de outras fases nem executa restauração.
-- Acesso restrito ao backend (service_role) e leitura pelo administrador global.

-- 1. Conferências de backup
CREATE TABLE IF NOT EXISTS public.cf_backup_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  check_kind text NOT NULL CHECK (check_kind IN ('database','pitr','storage','secrets','retention','restore_test','cron')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ok','failed','not_confirmed')),
  notes text NOT NULL DEFAULT '',
  checked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_backup_checks_kind_idx ON public.cf_backup_checks(check_kind, checked_at DESC);
CREATE INDEX IF NOT EXISTS cf_backup_checks_ws_idx ON public.cf_backup_checks(workspace_id, checked_at DESC);

ALTER TABLE public.cf_backup_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_backup_checks FROM anon, authenticated;
GRANT ALL ON public.cf_backup_checks TO service_role;
GRANT SELECT ON public.cf_backup_checks TO authenticated;

DROP POLICY IF EXISTS cf_backup_checks_global_admin_read ON public.cf_backup_checks;
CREATE POLICY cf_backup_checks_global_admin_read ON public.cf_backup_checks
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

-- 2. Testes de restauração (sempre em ambiente separado antes de produção)
CREATE TABLE IF NOT EXISTS public.cf_backup_restore_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  environment text NOT NULL DEFAULT 'separate' CHECK (environment IN ('separate','production')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','passed','failed')),
  restore_point_at timestamptz,
  rto_minutes integer CHECK (rto_minutes IS NULL OR rto_minutes >= 0),
  rpo_minutes integer CHECK (rpo_minutes IS NULL OR rpo_minutes >= 0),
  notes text NOT NULL DEFAULT '',
  executed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  executed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_backup_restore_tests_env_idx ON public.cf_backup_restore_tests(environment, executed_at DESC);

ALTER TABLE public.cf_backup_restore_tests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_backup_restore_tests FROM anon, authenticated;
GRANT ALL ON public.cf_backup_restore_tests TO service_role;
GRANT SELECT ON public.cf_backup_restore_tests TO authenticated;

DROP POLICY IF EXISTS cf_backup_restore_tests_global_admin_read ON public.cf_backup_restore_tests;
CREATE POLICY cf_backup_restore_tests_global_admin_read ON public.cf_backup_restore_tests
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

-- 3. Inventário de dados para comparar origem x ambiente restaurado.
--    Retorna contagens por tabela (e por empresa quando p_workspace_id é informado).
CREATE OR REPLACE FUNCTION public.cf_backup_health(p_workspace_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ws uuid := p_workspace_id;
  v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'generated_at', now(),
    'workspace_id', v_ws,
    'tables', jsonb_build_object(
      'cf_workspaces', (SELECT count(*) FROM public.cf_workspaces w WHERE v_ws IS NULL OR w.id = v_ws),
      'cf_workspace_members', (SELECT count(*) FROM public.cf_workspace_members m WHERE v_ws IS NULL OR m.workspace_id = v_ws),
      'cf_clients', (SELECT count(*) FROM public.cf_clients c WHERE v_ws IS NULL OR c.workspace_id = v_ws),
      'cf_charges', (SELECT count(*) FROM public.cf_charges c WHERE v_ws IS NULL OR c.workspace_id = v_ws),
      'cf_charge_payments', (SELECT count(*) FROM public.cf_charge_payments p WHERE v_ws IS NULL OR p.workspace_id = v_ws),
      'cf_transactions', (SELECT count(*) FROM public.cf_transactions t WHERE v_ws IS NULL OR t.workspace_id = v_ws),
      'cf_workspace_subscriptions', (SELECT count(*) FROM public.cf_workspace_subscriptions s WHERE v_ws IS NULL OR s.workspace_id = v_ws),
      'cf_client_portal_tokens', (SELECT count(*) FROM public.cf_client_portal_tokens t WHERE v_ws IS NULL OR t.workspace_id = v_ws),
      'cf_scheduled_messages', (SELECT count(*) FROM public.cf_scheduled_messages m WHERE v_ws IS NULL OR m.workspace_id = v_ws),
      'cf_collection_campaign_items', (SELECT count(*) FROM public.cf_collection_campaign_items i WHERE v_ws IS NULL OR i.workspace_id = v_ws),
      'cf_automation_runs', (SELECT count(*) FROM public.cf_automation_runs r WHERE v_ws IS NULL OR r.workspace_id = v_ws),
      'cf_ops_events', (SELECT count(*) FROM public.cf_ops_events e WHERE v_ws IS NULL OR e.workspace_id = v_ws)
    ),
    'storage_cf_media_objects', (
      SELECT count(*) FROM storage.objects o WHERE o.bucket_id = 'cf-media'
    ),
    'storage_cf_media_public', (
      SELECT COALESCE(bool_or(b.public), false) FROM storage.buckets b WHERE b.id = 'cf-media'
    )
  ) INTO v_result;
  RETURN v_result;
EXCEPTION WHEN undefined_table THEN
  -- Ambiente sem alguma tabela opcional: devolve o que for possível sem falhar.
  RETURN jsonb_build_object('generated_at', now(), 'workspace_id', v_ws, 'error', 'missing_table');
END;
$$;

-- 4. Verificações de integridade e isolamento multiempresa (esperado: todas com 0 divergências).
CREATE OR REPLACE FUNCTION public.cf_backup_integrity_checks()
RETURNS TABLE(check_name text, mismatch_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 'payments_charge_workspace_mismatch'::text,
         count(*)::bigint
    FROM public.cf_charge_payments p
    JOIN public.cf_charges c ON c.id = p.charge_id
   WHERE p.workspace_id <> c.workspace_id
  UNION ALL
  SELECT 'payments_client_workspace_mismatch'::text,
         count(*)::bigint
    FROM public.cf_charge_payments p
    JOIN public.cf_clients cl ON cl.id = p.client_id
   WHERE p.client_id IS NOT NULL AND p.workspace_id <> cl.workspace_id
  UNION ALL
  SELECT 'transactions_charge_workspace_mismatch'::text,
         count(*)::bigint
    FROM public.cf_transactions t
    JOIN public.cf_charges c ON c.id = t.charge_id
   WHERE t.charge_id IS NOT NULL AND t.workspace_id <> c.workspace_id
  UNION ALL
  SELECT 'transactions_client_workspace_mismatch'::text,
         count(*)::bigint
    FROM public.cf_transactions t
    JOIN public.cf_clients cl ON cl.id = t.client_id
   WHERE t.client_id IS NOT NULL AND t.workspace_id <> cl.workspace_id
  UNION ALL
  SELECT 'portal_tokens_client_workspace_mismatch'::text,
         count(*)::bigint
    FROM public.cf_client_portal_tokens t
    JOIN public.cf_clients cl ON cl.id = t.client_id
   WHERE t.workspace_id <> cl.workspace_id
  UNION ALL
  SELECT 'charges_client_workspace_mismatch'::text,
         count(*)::bigint
    FROM public.cf_charges c
    JOIN public.cf_clients cl ON cl.id = c.client_id
   WHERE c.workspace_id <> cl.workspace_id
  UNION ALL
  SELECT 'workspaces_without_owner_member'::text,
         count(*)::bigint
    FROM public.cf_workspaces w
   WHERE NOT EXISTS (
     SELECT 1 FROM public.cf_workspace_members m
      WHERE m.workspace_id = w.id AND m.user_id = w.owner_user_id
   );
$$;

-- 5. Permissões: apenas backend (service_role) executa; administrador global pode ler o inventário.
REVOKE ALL ON FUNCTION public.cf_backup_health(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cf_backup_integrity_checks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cf_backup_health(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.cf_backup_integrity_checks() TO service_role;
