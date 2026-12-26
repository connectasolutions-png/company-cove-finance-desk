-- ETAPA 69 — Web Push real, fila offline do PWA e rate limit persistente por plano.
-- Migração aditiva e idempotente. Não altera dados existentes.

-- 1) Assinaturas Web Push (uma por navegador/dispositivo do usuário).
CREATE TABLE IF NOT EXISTS public.cf_push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (endpoint)
);
CREATE INDEX IF NOT EXISTS cf_push_subscriptions_ws_idx
  ON public.cf_push_subscriptions (workspace_id, active);
CREATE INDEX IF NOT EXISTS cf_push_subscriptions_user_idx
  ON public.cf_push_subscriptions (user_id, active);
ALTER TABLE public.cf_push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cf_push_subscriptions_own ON public.cf_push_subscriptions;
CREATE POLICY cf_push_subscriptions_own ON public.cf_push_subscriptions
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 2) Controle de notificações já enviadas por push (evita reenvio a cada execução).
CREATE TABLE IF NOT EXISTS public.cf_push_sent (
  id bigserial PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  notification_key text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, notification_key)
);
CREATE INDEX IF NOT EXISTS cf_push_sent_ws_idx ON public.cf_push_sent (workspace_id, sent_at DESC);
ALTER TABLE public.cf_push_sent ENABLE ROW LEVEL SECURITY;

-- 3) Rate limit persistente (janela deslizante compartilhada entre instâncias).
CREATE TABLE IF NOT EXISTS public.cf_rate_limit_hits (
  id bigserial PRIMARY KEY,
  bucket_key text NOT NULL,
  hit_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_rate_limit_hits_key_idx
  ON public.cf_rate_limit_hits (bucket_key, hit_at);
ALTER TABLE public.cf_rate_limit_hits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.cf_rate_limit_hit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_window integer := GREATEST(1, COALESCE(p_window_seconds, 60));
  v_limit integer := GREATEST(1, COALESCE(p_limit, 60));
  v_cutoff timestamptz := v_now - make_interval(secs => v_window);
  v_count integer;
  v_oldest timestamptz;
BEGIN
  DELETE FROM public.cf_rate_limit_hits
   WHERE bucket_key = p_key AND hit_at < v_cutoff;

  SELECT count(*), min(hit_at)
    INTO v_count, v_oldest
    FROM public.cf_rate_limit_hits
   WHERE bucket_key = p_key;

  IF v_count >= v_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'count', v_count,
      'retry_after', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_oldest + make_interval(secs => v_window) - v_now)))),
      'reset_at', v_oldest + make_interval(secs => v_window)
    );
  END IF;

  INSERT INTO public.cf_rate_limit_hits (bucket_key) VALUES (p_key);

  RETURN jsonb_build_object(
    'allowed', true,
    'count', v_count + 1,
    'retry_after', 0,
    'reset_at', v_now + make_interval(secs => v_window)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cf_rate_limit_hit(text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_rate_limit_hit(text, integer, integer) TO service_role;

-- 4) Limpeza periódica opcional (mantém a tabela pequena).
CREATE OR REPLACE FUNCTION public.cf_rate_limit_cleanup()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_deleted integer;
BEGIN
  DELETE FROM public.cf_rate_limit_hits WHERE hit_at < now() - interval '1 hour';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.cf_rate_limit_cleanup() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_rate_limit_cleanup() TO service_role;

-- 5) Novos recursos no catálogo de planos (Etapa 69): push, modo offline, 2FA e API v2.
INSERT INTO public.cf_feature_catalog (feature_key, category, label, description, is_special, depends_on, sort_order)
VALUES
  ('pwa_push', 'Comunicação', 'Notificações push (PWA)', 'Avisos de cobrança, vencimento e mensagens no aplicativo instalado, mesmo com o app fechado.', false, '{}', 700),
  ('pwa_offline', 'Cobranças e automação', 'Modo offline (PWA)', 'Registro de ações sem internet com sincronização automática ao reconectar.', false, '{}', 710),
  ('sec_2fa', 'Administração', 'Autenticação em dois fatores (2FA)', 'Proteção adicional por código TOTP para administradores e donos de empresa.', false, '{}', 720),
  ('int_api_v2', 'Integrações', 'API pública v2', 'Acesso programático à API pública v2 com chaves e limites por plano.', false, '{}', 730)
ON CONFLICT (feature_key) DO NOTHING;

-- Libera os novos recursos em todos os planos oficiais (o administrador pode ajustar depois).
INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT p.plan_slug, f.feature_key, 'included'
FROM (VALUES ('gratuito'), ('basico'), ('pro'), ('business'), ('vitalicio')) AS p(plan_slug)
CROSS JOIN (VALUES ('pwa_push'), ('pwa_offline'), ('sec_2fa'), ('int_api_v2')) AS f(feature_key)
ON CONFLICT (plan_slug, feature_key) DO NOTHING;
