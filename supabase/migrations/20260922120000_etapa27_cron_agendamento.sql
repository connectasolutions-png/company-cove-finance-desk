-- ETAPA 27 — Configuração e validação do cron automático
-- Migração exclusivamente aditiva:
--   1) trava de concorrência por empresa para o endpoint /api/public/cf-cron-collection
--      (evita que duas execuções simultâneas processem a mesma empresa e dupliquem envios);
--   2) funções de aquisição/liberação da trava, restritas ao service_role (backend);
--   3) índice de apoio ao monitoramento das execuções agendadas em cf_automation_runs.
-- Não altera planos, preços, limites, dados existentes nem remove políticas de outras fases.

-- 1. Trava de execução por empresa (lease com expiração automática)
CREATE TABLE IF NOT EXISTS public.cf_cron_locks (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  locked_by text NOT NULL DEFAULT '',
  locked_until timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cf_cron_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_cron_locks FROM anon, authenticated;
GRANT ALL ON public.cf_cron_locks TO service_role;

-- 2. Aquisição atômica da trava: só retorna true se a trava estiver livre ou expirada.
CREATE OR REPLACE FUNCTION public.cf_cron_try_lock(
  p_workspace_id uuid,
  p_owner text,
  p_ttl_seconds integer DEFAULT 300
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ttl integer := GREATEST(30, LEAST(COALESCE(p_ttl_seconds, 300), 3600));
  v_owner text := COALESCE(NULLIF(p_owner, ''), 'cron');
  v_rows integer := 0;
BEGIN
  INSERT INTO public.cf_cron_locks (workspace_id, locked_by, locked_until, updated_at)
  VALUES (p_workspace_id, v_owner, now() + make_interval(secs => v_ttl), now())
  ON CONFLICT (workspace_id) DO UPDATE
    SET locked_by = EXCLUDED.locked_by,
        locked_until = EXCLUDED.locked_until,
        updated_at = now()
    WHERE public.cf_cron_locks.locked_until < now();
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows > 0;
END;
$$;

-- 3. Liberação da trava pelo próprio dono da execução.
CREATE OR REPLACE FUNCTION public.cf_cron_unlock(
  p_workspace_id uuid,
  p_owner text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.cf_cron_locks
     SET locked_until = now(), updated_at = now()
   WHERE workspace_id = p_workspace_id
     AND locked_by = COALESCE(NULLIF(p_owner, ''), 'cron');
END;
$$;

REVOKE ALL ON FUNCTION public.cf_cron_try_lock(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cf_cron_unlock(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cf_cron_try_lock(uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.cf_cron_unlock(uuid, text) TO service_role;

-- 4. Índice de apoio ao monitoramento das execuções agendadas (trigger = 'cron').
CREATE INDEX IF NOT EXISTS cf_automation_runs_trigger_idx
  ON public.cf_automation_runs(workspace_id, trigger, created_at DESC);
