-- ETAPA 6 — Inteligência financeira, IA e Business Intelligence
-- Migração aditiva: não altera preços, limites comerciais nem dados existentes.

-- 1. Configuração centralizada do provedor de IA por empresa (credencial criptografada no backend).
CREATE TABLE IF NOT EXISTS public.cf_ai_provider_config (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  provider text NOT NULL DEFAULT 'openai' CHECK (provider IN ('openai','gemini','anthropic')),
  model text NOT NULL DEFAULT 'gpt-4o-mini',
  api_key_ciphertext text NOT NULL DEFAULT '',
  api_key_last4 text NOT NULL DEFAULT '',
  monthly_request_limit integer NOT NULL DEFAULT 300 CHECK (monthly_request_limit BETWEEN 0 AND 100000),
  cache_ttl_minutes integer NOT NULL DEFAULT 30 CHECK (cache_ttl_minutes BETWEEN 0 AND 1440),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Registro de consumo, erros e cache (controle de custos e prevenção de consultas repetidas).
CREATE TABLE IF NOT EXISTS public.cf_ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  feature text NOT NULL DEFAULT 'assistant',
  provider text NOT NULL DEFAULT 'deterministic',
  model text NOT NULL DEFAULT 'deterministic',
  status text NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','cached','error','blocked','disabled')),
  prompt_tokens integer NOT NULL DEFAULT 0,
  completion_tokens integer NOT NULL DEFAULT 0,
  latency_ms integer NOT NULL DEFAULT 0,
  cache_key text NOT NULL DEFAULT '',
  error_message text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_ai_usage_logs_ws_idx ON public.cf_ai_usage_logs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_ai_usage_logs_cache_idx ON public.cf_ai_usage_logs(workspace_id, cache_key, created_at DESC);

-- 3. Central de alertas inteligentes (com estado lido/arquivado e histórico).
CREATE TABLE IF NOT EXISTS public.cf_financial_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  dedupe_key text NOT NULL,
  kind text NOT NULL,
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warn','critical','good')),
  title text NOT NULL,
  reason text NOT NULL DEFAULT '',
  impact_cents bigint NOT NULL DEFAULT 0,
  period_start date,
  period_end date,
  recommendation text NOT NULL DEFAULT '',
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','read','archived')),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  archived_at timestamptz,
  UNIQUE (workspace_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS cf_financial_alerts_ws_idx ON public.cf_financial_alerts(workspace_id, status, last_seen_at DESC);

-- 4. Classificações de risco de inadimplência configuráveis por empresa (limiares explicáveis).
CREATE TABLE IF NOT EXISTS public.cf_risk_settings (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  attention_score integer NOT NULL DEFAULT 25 CHECK (attention_score BETWEEN 1 AND 99),
  high_score integer NOT NULL DEFAULT 55 CHECK (high_score BETWEEN 2 AND 100),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (high_score > attention_score)
);

-- 5. RLS: tabelas de configuração/uso são exclusivas do backend (service_role).
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cf_ai_provider_config','cf_ai_usage_logs','cf_risk_settings']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;

  -- Alertas: leitura/atualização de estado pelos membros da própria empresa.
  ALTER TABLE public.cf_financial_alerts ENABLE ROW LEVEL SECURITY;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.cf_financial_alerts TO authenticated;
  GRANT ALL ON public.cf_financial_alerts TO service_role;
  DROP POLICY IF EXISTS cf_financial_alerts_member_all ON public.cf_financial_alerts;
  CREATE POLICY cf_financial_alerts_member_all ON public.cf_financial_alerts
    FOR ALL TO authenticated
    USING (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),'global_admin')))
    WITH CHECK (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),'global_admin')));
END $$;
