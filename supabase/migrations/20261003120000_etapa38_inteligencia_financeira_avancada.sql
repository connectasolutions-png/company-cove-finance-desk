-- ETAPA 38 — Inteligência financeira e análises avançadas
-- Migração aditiva e idempotente: não altera preços, planos, limites comerciais nem dados existentes.

-- 1. Configuração do provedor: uso generativo opcional do assistente + último teste de conexão.
ALTER TABLE public.cf_ai_provider_config
  ADD COLUMN IF NOT EXISTS generative_assistant_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_verified_status text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS last_verified_message text NOT NULL DEFAULT '';

-- 2. Registro de consumo: resumo dos dados agregados enviados ao provedor e hash da requisição (cache/auditoria).
ALTER TABLE public.cf_ai_usage_logs
  ADD COLUMN IF NOT EXISTS data_sent_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS request_hash text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS cf_ai_usage_logs_rate_idx
  ON public.cf_ai_usage_logs(workspace_id, feature, created_at DESC);

-- 3. Cache de indicadores e análises determinísticas por empresa (evita recálculo repetido).
CREATE TABLE IF NOT EXISTS public.cf_intel_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  cache_key text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, cache_key)
);
CREATE INDEX IF NOT EXISTS cf_intel_cache_ws_idx ON public.cf_intel_cache(workspace_id, expires_at);

-- 4. RLS: cache é exclusivo do backend (service_role). Nenhum acesso direto do navegador.
ALTER TABLE public.cf_intel_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_intel_cache FROM anon, authenticated;
GRANT ALL ON public.cf_intel_cache TO service_role;
