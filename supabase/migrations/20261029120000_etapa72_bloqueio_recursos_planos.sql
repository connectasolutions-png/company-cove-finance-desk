-- ETAPA 72 — Bloqueio efetivo dos novos recursos por plano e higiene do rate limit.
-- Migração aditiva e idempotente. Não altera dados existentes das empresas.

-- 1) API pública v2 (int_api_v2): recurso avançado, incluído apenas em Business e Vitalício.
--    Nos planos inferiores fica explicitamente bloqueado (mesma regra da API pública v1).
UPDATE public.cf_plan_features
   SET state = 'blocked'
 WHERE feature_key = 'int_api_v2'
   AND plan_slug IN ('gratuito', 'basico', 'pro');

INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
VALUES
  ('business', 'int_api_v2', 'included'),
  ('vitalicio', 'int_api_v2', 'included')
ON CONFLICT (plan_slug, feature_key) DO UPDATE SET state = EXCLUDED.state;

-- 2) Notificações push, modo offline e 2FA permanecem incluídos em todos os planos oficiais.
INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT p.plan_slug, f.feature_key, 'included'
FROM (VALUES ('gratuito'), ('basico'), ('pro'), ('business'), ('vitalicio')) AS p(plan_slug)
CROSS JOIN (VALUES ('pwa_push'), ('pwa_offline'), ('sec_2fa')) AS f(feature_key)
ON CONFLICT (plan_slug, feature_key) DO UPDATE SET state = EXCLUDED.state;

-- 3) Garante que os quatro recursos existam no catálogo (idempotente).
INSERT INTO public.cf_feature_catalog (feature_key, category, label, description, is_special, depends_on, sort_order)
VALUES
  ('pwa_push', 'Comunicação', 'Notificações push (PWA)', 'Avisos de cobrança, vencimento e mensagens no aplicativo instalado, mesmo com o app fechado.', false, '{}', 700),
  ('pwa_offline', 'Cobranças e automação', 'Modo offline (PWA)', 'Registro de ações sem internet com sincronização automática ao reconectar.', false, '{}', 710),
  ('sec_2fa', 'Administração', 'Autenticação em dois fatores (2FA)', 'Proteção adicional por código TOTP para administradores e donos de empresa.', false, '{}', 720),
  ('int_api_v2', 'Integrações', 'API pública v2', 'Acesso programático à API pública v2 com chaves e limites por plano.', false, '{}', 730)
ON CONFLICT (feature_key) DO NOTHING;

-- 4) Limpeza automática dos contadores de rate limit com mais de 1 hora (mantém a tabela pequena).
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
