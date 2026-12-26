-- Etapa 60 — Automações empresariais, webhooks de saída/entrada e prontidão de produção.
-- Migração aditiva e idempotente: não altera dados, permissões ou planos existentes.

-- 1) Central de Integrações: resultado do último teste e eventos assinados por conexão
ALTER TABLE public.cf_integration_connections ADD COLUMN IF NOT EXISTS last_test_at timestamptz;
ALTER TABLE public.cf_integration_connections ADD COLUMN IF NOT EXISTS last_test_ok boolean;
ALTER TABLE public.cf_integration_connections ADD COLUMN IF NOT EXISTS last_test_message text NOT NULL DEFAULT '';
ALTER TABLE public.cf_integration_connections ADD COLUMN IF NOT EXISTS events text[] NOT NULL DEFAULT '{}'::text[];

-- 2) Endpoints de webhook de entrada: contador e último erro de processamento
ALTER TABLE public.cf_inbound_endpoints ADD COLUMN IF NOT EXISTS last_error text NOT NULL DEFAULT '';
ALTER TABLE public.cf_inbound_endpoints ADD COLUMN IF NOT EXISTS received_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_inbound_endpoints ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- 3) Histórico de entrega dos webhooks de saída: duração e corpo resumido da resposta
ALTER TABLE public.cf_webhook_deliveries ADD COLUMN IF NOT EXISTS duration_ms integer;
ALTER TABLE public.cf_webhook_deliveries ADD COLUMN IF NOT EXISTS response_body text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS cf_webhook_deliveries_due_idx
  ON public.cf_webhook_deliveries(status, next_attempt_at);

-- 4) Relatórios de prontidão para produção (validação final objetiva)
CREATE TABLE IF NOT EXISTS public.cf_production_readiness_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL DEFAULT 'platform',
  overall_status text NOT NULL DEFAULT 'not_ready'
    CHECK (overall_status IN ('ready','ready_with_pending','not_ready')),
  ready_for_production boolean NOT NULL DEFAULT false,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  report jsonb NOT NULL DEFAULT '{}'::jsonb,
  executed_by uuid,
  executed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_production_readiness_runs_exec_idx
  ON public.cf_production_readiness_runs(executed_at DESC);

-- 5) RLS: relatório global acessível apenas pelo backend (service_role)
ALTER TABLE public.cf_production_readiness_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_production_readiness_runs FROM anon, authenticated;
GRANT ALL ON public.cf_production_readiness_runs TO service_role;
