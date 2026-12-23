-- ETAPA 11 — Escalabilidade, segurança e auditoria evolutiva
-- Migração aditiva: índices de desempenho, observabilidade operacional,
-- registro de solicitações LGPD e trilha de auditoria de acessos.
-- Não altera preços, limites, planos oficiais nem dados existentes.

-- 1. Índices de desempenho para consultas frequentes (idempotente)
CREATE INDEX IF NOT EXISTS cf_charges_ws_status_due_idx
  ON public.cf_charges(workspace_id, status, due_date DESC);
CREATE INDEX IF NOT EXISTS cf_charges_ws_created_idx
  ON public.cf_charges(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_charges_ws_client_due_idx
  ON public.cf_charges(workspace_id, client_id, due_date DESC);
CREATE INDEX IF NOT EXISTS cf_charge_payments_ws_client_idx
  ON public.cf_charge_payments(workspace_id, client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_messages_ws_client_created_idx
  ON public.cf_messages(workspace_id, client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_messages_ws_status_created_idx
  ON public.cf_messages(workspace_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_scheduled_messages_ws_status_idx
  ON public.cf_scheduled_messages(workspace_id, status, scheduled_for);
CREATE INDEX IF NOT EXISTS cf_contracts_ws_client_idx
  ON public.cf_contracts(workspace_id, client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_clients_ws_created_idx
  ON public.cf_clients(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_webhook_deliveries_ws_status_idx
  ON public.cf_webhook_deliveries(workspace_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_api_key_usage_key_created_idx
  ON public.cf_api_key_usage(api_key_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_ai_usage_logs_ws_created_idx
  ON public.cf_ai_usage_logs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_platform_audit_logs_created_idx
  ON public.cf_platform_audit_logs(created_at DESC);

-- 2. Observabilidade operacional (erros, integrações, filas, IA, desempenho)
CREATE TABLE IF NOT EXISTS public.cf_ops_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'system'
    CHECK (category IN ('system','integration','webhook','queue','schedule','ai','performance','availability','security')),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warn','error','critical')),
  source text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  duration_ms integer NOT NULL DEFAULT 0,
  dedupe_key text NOT NULL DEFAULT '',
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_ops_events_ws_created_idx
  ON public.cf_ops_events(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_ops_events_category_severity_idx
  ON public.cf_ops_events(category, severity, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cf_ops_events_dedupe_idx
  ON public.cf_ops_events(workspace_id, dedupe_key)
  WHERE dedupe_key <> '';

-- 3. Alertas administrativos (visíveis apenas para administradores globais)
CREATE TABLE IF NOT EXISTS public.cf_admin_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'operational',
  severity text NOT NULL DEFAULT 'warn' CHECK (severity IN ('info','warn','error','critical')),
  title text NOT NULL,
  detail text NOT NULL DEFAULT '',
  dedupe_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','acknowledged','resolved')),
  acknowledged_by uuid,
  acknowledged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_admin_alerts_status_idx
  ON public.cf_admin_alerts(status, severity, created_at DESC);

-- 4. LGPD — registro de solicitações do titular (exportação, correção, exclusão)
CREATE TABLE IF NOT EXISTS public.cf_privacy_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  request_type text NOT NULL CHECK (request_type IN ('export','correction','deletion','consent','info')),
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received','in_review','completed','rejected')),
  requester_name text NOT NULL DEFAULT '',
  requester_email text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  details text NOT NULL DEFAULT '',
  legal_basis text NOT NULL DEFAULT '',
  resolution_note text NOT NULL DEFAULT '',
  handled_by uuid,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_privacy_requests_ws_created_idx
  ON public.cf_privacy_requests(workspace_id, created_at DESC);

-- 5. Trilha de auditoria de acessos sensíveis (portal, API, admin)
CREATE TABLE IF NOT EXISTS public.cf_access_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  actor_type text NOT NULL DEFAULT 'user' CHECK (actor_type IN ('user','portal','api','admin','system')),
  actor_id text NOT NULL DEFAULT '',
  action text NOT NULL DEFAULT '',
  resource text NOT NULL DEFAULT '',
  resource_id text NOT NULL DEFAULT '',
  ip_hash text NOT NULL DEFAULT '',
  outcome text NOT NULL DEFAULT 'ok' CHECK (outcome IN ('ok','denied','error')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_access_audit_ws_created_idx
  ON public.cf_access_audit_logs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_access_audit_action_idx
  ON public.cf_access_audit_logs(action, created_at DESC);

-- 6. RLS: tabelas por empresa seguem o padrão de membros; tabelas globais só admin global
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cf_ops_events','cf_privacy_requests','cf_access_audit_logs']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_member_all', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),''global_admin''))) WITH CHECK (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),''global_admin'')))',
      t || '_member_all', t
    );
  END LOOP;

  ALTER TABLE public.cf_admin_alerts ENABLE ROW LEVEL SECURITY;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.cf_admin_alerts TO authenticated;
  GRANT ALL ON public.cf_admin_alerts TO service_role;
  DROP POLICY IF EXISTS cf_admin_alerts_global_admin ON public.cf_admin_alerts;
  CREATE POLICY cf_admin_alerts_global_admin ON public.cf_admin_alerts FOR ALL TO authenticated
    USING ((SELECT public.has_role((select auth.uid()),'global_admin')))
    WITH CHECK ((SELECT public.has_role((select auth.uid()),'global_admin')));
END $$;
