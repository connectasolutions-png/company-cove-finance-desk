-- ETAPA 36 — Central de saúde das integrações e inteligência operacional.
-- Migração aditiva e idempotente. Não altera preços, limites, regras comerciais nem dados existentes.
-- 1) cf_health_snapshots: histórico de verificações de saúde (plataforma e empresa).
-- 2) cf_webhook_inbound_events: registro dos webhooks RECEBIDOS (Mercado Pago, Evolution etc.)
--    com detecção de duplicidade, assinatura inválida, rejeição e tentativas de reprocessamento.
-- Acesso de leitura apenas para administrador global; escrita exclusiva do backend (service_role).

-- 1) Histórico de verificações de saúde
CREATE TABLE IF NOT EXISTS public.cf_health_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('platform', 'workspace')),
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  component text NOT NULL,
  status text NOT NULL CHECK (status IN ('operational', 'attention', 'failure', 'not_configured', 'unverified')),
  detail text NOT NULL DEFAULT '',
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  latency_ms integer,
  checked_by uuid,
  checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_health_snapshots_scope_idx
  ON public.cf_health_snapshots(scope, checked_at DESC);
CREATE INDEX IF NOT EXISTS cf_health_snapshots_ws_idx
  ON public.cf_health_snapshots(workspace_id, component, checked_at DESC);

ALTER TABLE public.cf_health_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_health_snapshots FROM anon, authenticated;
GRANT ALL ON public.cf_health_snapshots TO service_role;
GRANT SELECT ON public.cf_health_snapshots TO authenticated;

DROP POLICY IF EXISTS cf_health_snapshots_global_admin_read ON public.cf_health_snapshots;
CREATE POLICY cf_health_snapshots_global_admin_read ON public.cf_health_snapshots
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

-- 2) Webhooks recebidos (entrada) — monitoramento de eventos, duplicidade e assinatura
CREATE TABLE IF NOT EXISTS public.cf_webhook_inbound_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'unknown',
  event_id text NOT NULL DEFAULT '',
  event_type text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'processed', 'rejected', 'duplicate', 'failed')),
  signature_valid boolean,
  attempts integer NOT NULL DEFAULT 0,
  last_error text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_webhook_inbound_ws_idx
  ON public.cf_webhook_inbound_events(workspace_id, received_at DESC);
CREATE INDEX IF NOT EXISTS cf_webhook_inbound_provider_idx
  ON public.cf_webhook_inbound_events(provider, received_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cf_webhook_inbound_dedupe_idx
  ON public.cf_webhook_inbound_events(provider, event_id)
  WHERE event_id <> '';

ALTER TABLE public.cf_webhook_inbound_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_webhook_inbound_events FROM anon, authenticated;
GRANT ALL ON public.cf_webhook_inbound_events TO service_role;
GRANT SELECT ON public.cf_webhook_inbound_events TO authenticated;

DROP POLICY IF EXISTS cf_webhook_inbound_global_admin_read ON public.cf_webhook_inbound_events;
CREATE POLICY cf_webhook_inbound_global_admin_read ON public.cf_webhook_inbound_events
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));
