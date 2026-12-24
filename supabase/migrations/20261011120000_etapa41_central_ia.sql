-- ETAPA 41 — Centralização e segurança da Inteligência Artificial
-- Migração aditiva e idempotente: não altera preços, planos, limites comerciais nem dados existentes.

-- 1. Consentimento, limites por funcionalidade e custo estimado na configuração central de IA.
ALTER TABLE public.cf_ai_provider_config
  ADD COLUMN IF NOT EXISTS consent_granted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS consent_granted_at timestamptz,
  ADD COLUMN IF NOT EXISTS consent_granted_by uuid,
  ADD COLUMN IF NOT EXISTS consent_version text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS whatsapp_agent_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS feature_limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS input_cost_per_1m_cents numeric(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS output_cost_per_1m_cents numeric(12,4) NOT NULL DEFAULT 0;

-- 2. Registro de consumo: tokens totais, custo estimado, hash da requisição e versão do consentimento.
ALTER TABLE public.cf_ai_usage_logs
  ADD COLUMN IF NOT EXISTS total_tokens integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS estimated_cost_cents numeric(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS request_hash text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS consent_version text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS cf_ai_usage_logs_ws_status_idx
  ON public.cf_ai_usage_logs(workspace_id, status, created_at DESC);

-- 3. Trava de concorrência por empresa/funcionalidade (evita chamadas simultâneas duplicadas).
CREATE TABLE IF NOT EXISTS public.cf_ai_request_locks (
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  lock_key text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, lock_key)
);
CREATE INDEX IF NOT EXISTS cf_ai_request_locks_expires_idx ON public.cf_ai_request_locks(expires_at);

-- 4. RLS: trava de concorrência é exclusiva do backend (service_role).
ALTER TABLE public.cf_ai_request_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_ai_request_locks FROM anon, authenticated;
GRANT ALL ON public.cf_ai_request_locks TO service_role;

-- 5. Compatibilidade: empresas que já configuraram o agente de WhatsApp com chave própria
--    passam a ter registro central com consentimento registrado (uso já existente e autorizado).
INSERT INTO public.cf_ai_provider_config (
  workspace_id, enabled, provider, model,
  consent_granted, consent_granted_at, consent_version, whatsapp_agent_enabled
)
SELECT
  a.workspace_id,
  true,
  'openai',
  COALESCE(NULLIF(a.model, ''), 'gpt-4o-mini'),
  true,
  now(),
  '1.0',
  true
FROM public.cf_ai_agent_config a
WHERE COALESCE(a.openai_key_ciphertext, '') <> ''
ON CONFLICT (workspace_id) DO NOTHING;

UPDATE public.cf_ai_provider_config c
SET
  consent_granted = true,
  consent_granted_at = COALESCE(c.consent_granted_at, now()),
  consent_version = CASE WHEN c.consent_version = '' THEN '1.0' ELSE c.consent_version END,
  whatsapp_agent_enabled = true
WHERE c.consent_granted = false
  AND EXISTS (
    SELECT 1 FROM public.cf_ai_agent_config a
    WHERE a.workspace_id = c.workspace_id
      AND COALESCE(a.openai_key_ciphertext, '') <> ''
  );
