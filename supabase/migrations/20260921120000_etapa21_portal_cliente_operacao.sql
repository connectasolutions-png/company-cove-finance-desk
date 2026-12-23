-- ETAPA 21 — Finalização do Portal do Cliente e operação de cobrança (aditiva)
-- 1) Rate limiting do portal público (por token/escopo e por IP em token inválido)
CREATE TABLE IF NOT EXISTS public.cf_portal_rate_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_key text NOT NULL,
  scope text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_portal_rate_events_idx
  ON public.cf_portal_rate_events(bucket_key, scope, created_at DESC);

ALTER TABLE public.cf_portal_rate_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_portal_rate_events FROM anon, authenticated;
GRANT ALL ON public.cf_portal_rate_events TO service_role;

-- 2) Índice de apoio para localizar pagamentos pendentes de conferência por cobrança
CREATE INDEX IF NOT EXISTS cf_charge_payments_charge_status_idx
  ON public.cf_charge_payments(charge_id, status, created_at DESC);

-- 3) Índice para notificações do portal por cliente/evento
CREATE INDEX IF NOT EXISTS cf_portal_request_notifications_event_idx
  ON public.cf_portal_request_notifications(workspace_id, client_id, event, created_at DESC);

-- 4) Nenhum dado existente é alterado ou removido.
