-- ETAPA 35 — Onboarding guiado, central de notificações e histórico de atividades.
-- Migração aditiva e idempotente. Não altera planos, preços, limites ou regras comerciais.

-- 1) Progresso do assistente de configuração por empresa
CREATE TABLE IF NOT EXISTS public.cf_onboarding_progress (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  current_step integer NOT NULL DEFAULT 1 CHECK (current_step BETWEEN 1 AND 8),
  completed_steps text[] NOT NULL DEFAULT '{}',
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  dismissed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2) Estado de leitura das notificações (por usuário e por empresa)
-- As notificações são derivadas de dados reais (cobranças, pagamentos, portal, integrações),
-- portanto não há duplicação de eventos: guarda-se apenas o que cada usuário já leu.
CREATE TABLE IF NOT EXISTS public.cf_notification_reads (
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  notification_key text NOT NULL,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id, notification_key)
);
CREATE INDEX IF NOT EXISTS cf_notification_reads_user_idx
  ON public.cf_notification_reads(workspace_id, user_id, read_at DESC);

-- 3) Histórico de atividades da empresa (autor, data, ação e entidade relacionada)
CREATE TABLE IF NOT EXISTS public.cf_activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  actor_user_id uuid,
  actor_name text NOT NULL DEFAULT '',
  actor_email text NOT NULL DEFAULT '',
  action text NOT NULL,
  entity_type text NOT NULL DEFAULT '',
  entity_id text NOT NULL DEFAULT '',
  entity_label text NOT NULL DEFAULT '',
  summary text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_activity_log_ws_created_idx
  ON public.cf_activity_log(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_activity_log_ws_entity_idx
  ON public.cf_activity_log(workspace_id, entity_type, created_at DESC);

-- 4) RLS: leitura apenas para membros ativos da própria empresa; escrita exclusiva do backend (service_role).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cf_onboarding_progress','cf_notification_reads','cf_activity_log'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS cf_onboarding_progress_member_read ON public.cf_onboarding_progress;
CREATE POLICY cf_onboarding_progress_member_read ON public.cf_onboarding_progress
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cf_workspace_members m
      WHERE m.workspace_id = cf_onboarding_progress.workspace_id
        AND m.user_id = (select auth.uid())
        AND COALESCE(m.status, 'active') = 'active'
    )
  );

DROP POLICY IF EXISTS cf_notification_reads_self_read ON public.cf_notification_reads;
CREATE POLICY cf_notification_reads_self_read ON public.cf_notification_reads
  FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.cf_workspace_members m
      WHERE m.workspace_id = cf_notification_reads.workspace_id
        AND m.user_id = (select auth.uid())
        AND COALESCE(m.status, 'active') = 'active'
    )
  );

DROP POLICY IF EXISTS cf_activity_log_member_read ON public.cf_activity_log;
CREATE POLICY cf_activity_log_member_read ON public.cf_activity_log
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cf_workspace_members m
      WHERE m.workspace_id = cf_activity_log.workspace_id
        AND m.user_id = (select auth.uid())
        AND COALESCE(m.status, 'active') = 'active'
    )
  );
