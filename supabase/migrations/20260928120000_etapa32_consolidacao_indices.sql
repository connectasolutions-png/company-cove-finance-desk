-- ETAPA 32 — Consolidação técnica: índices ausentes nas tabelas da matriz de recursos (Etapa 33).
-- Migração exclusivamente aditiva e idempotente. Não altera dados, preços, limites,
-- policies existentes nem regras comerciais. Apenas cria índices de apoio para as
-- consultas já feitas por feature-access.server.ts, admin-features.server.ts e
-- /api/public/cf-plans.

-- Consulta por recurso em overrides individuais (usada ao montar o contexto da empresa).
CREATE INDEX IF NOT EXISTS cf_ws_feature_overrides_feature_idx
  ON public.cf_workspace_feature_overrides(feature_key);

-- Consulta por usuário nas permissões individuais de recurso.
CREATE INDEX IF NOT EXISTS cf_member_feature_perm_user_idx
  ON public.cf_member_feature_permissions(user_id, feature_key);

-- Histórico: filtros por plano e recurso na Central de Planos e Permissões.
-- (o índice por empresa já existe na migração da Etapa 33 e não é duplicado aqui)
CREATE INDEX IF NOT EXISTS cf_feature_change_log_plan_idx
  ON public.cf_feature_change_log(plan_slug, feature_key);

-- Matriz por plano: leitura pública ordenada por plano.
CREATE INDEX IF NOT EXISTS cf_plan_features_state_idx
  ON public.cf_plan_features(plan_slug, state);

-- Reafirma (idempotente) que as seis tabelas da Etapa 33 seguem com RLS habilitada.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_feature_catalog','cf_plan_features','cf_workspace_feature_overrides',
    'cf_workspace_limit_overrides','cf_member_feature_permissions','cf_feature_change_log'
  ] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    END IF;
  END LOOP;
END $$;
