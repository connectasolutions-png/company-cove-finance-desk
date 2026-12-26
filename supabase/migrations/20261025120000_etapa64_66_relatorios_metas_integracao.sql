-- Etapas 64, 65 e 66 — Relatórios automáticos, metas/indicadores empresariais e integração geral da inteligência financeira.
-- Migração aditiva e idempotente: não altera dados, lançamentos, planos ou permissões existentes.

-- 1) Modelos de relatório (identidade visual e indicadores incluídos)
CREATE TABLE IF NOT EXISTS public.cf_report_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  partner_id uuid REFERENCES public.cf_partners(id) ON DELETE SET NULL,
  name text NOT NULL,
  report_kind text NOT NULL DEFAULT 'daily_summary',
  format text NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf','csv','xlsx')),
  indicators text[] NOT NULL DEFAULT '{}'::text[],
  branding jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_report_templates_ws_idx ON public.cf_report_templates(workspace_id, created_at DESC);

-- 2) Agendamentos de relatório
CREATE TABLE IF NOT EXISTS public.cf_report_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  template_id uuid REFERENCES public.cf_report_templates(id) ON DELETE SET NULL,
  name text NOT NULL,
  report_kind text NOT NULL DEFAULT 'daily_summary',
  frequency text NOT NULL DEFAULT 'daily' CHECK (frequency IN ('daily','weekly','monthly')),
  weekday integer NOT NULL DEFAULT 1 CHECK (weekday BETWEEN 0 AND 6),
  day_of_month integer NOT NULL DEFAULT 1 CHECK (day_of_month BETWEEN 1 AND 28),
  send_time text NOT NULL DEFAULT '08:00',
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  period_mode text NOT NULL DEFAULT 'auto' CHECK (period_mode IN ('auto','last_7_days','last_30_days','current_month','previous_month')),
  format text NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf','csv','xlsx')),
  recipients jsonb NOT NULL DEFAULT '[]'::jsonb,
  indicators text[] NOT NULL DEFAULT '{}'::text[],
  enabled boolean NOT NULL DEFAULT true,
  next_run_at timestamptz,
  last_run_at timestamptz,
  last_status text NOT NULL DEFAULT '',
  last_error text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_report_schedules_due_idx ON public.cf_report_schedules(enabled, next_run_at);
CREATE INDEX IF NOT EXISTS cf_report_schedules_ws_idx ON public.cf_report_schedules(workspace_id, created_at DESC);

-- 3) Execuções (histórico de envio, falhas e retentativas)
CREATE TABLE IF NOT EXISTS public.cf_report_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  schedule_id uuid REFERENCES public.cf_report_schedules(id) ON DELETE SET NULL,
  template_id uuid REFERENCES public.cf_report_templates(id) ON DELETE SET NULL,
  report_kind text NOT NULL DEFAULT 'daily_summary',
  format text NOT NULL DEFAULT 'pdf' CHECK (format IN ('pdf','csv','xlsx')),
  period_from date NOT NULL,
  period_to date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','partial','failed')),
  recipients_total integer NOT NULL DEFAULT 0,
  recipients_sent integer NOT NULL DEFAULT 0,
  recipients_failed integer NOT NULL DEFAULT 0,
  error text NOT NULL DEFAULT '',
  artifact_id uuid,
  triggered_by text NOT NULL DEFAULT 'schedule' CHECK (triggered_by IN ('schedule','manual','retry')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS cf_report_runs_ws_idx ON public.cf_report_runs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_report_runs_schedule_idx ON public.cf_report_runs(schedule_id, created_at DESC);

-- 4) Arquivos gerados (protegidos por token de acesso com validade)
CREATE TABLE IF NOT EXISTS public.cf_report_artifacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  run_id uuid REFERENCES public.cf_report_runs(id) ON DELETE CASCADE,
  filename text NOT NULL,
  mime_type text NOT NULL DEFAULT 'application/pdf',
  content_text text NOT NULL DEFAULT '',
  size_bytes integer NOT NULL DEFAULT 0,
  access_token text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_report_artifacts_ws_idx ON public.cf_report_artifacts(workspace_id, created_at DESC);

-- 5) Entregas por destinatário
CREATE TABLE IF NOT EXISTS public.cf_report_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES public.cf_report_runs(id) ON DELETE CASCADE,
  recipient_email text NOT NULL,
  recipient_name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','skipped')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text NOT NULL DEFAULT '',
  comm_message_id text NOT NULL DEFAULT '',
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_report_deliveries_run_idx ON public.cf_report_deliveries(run_id, created_at DESC);

-- 6) Etapa 65 — Metas empresariais: escopo, responsável, alertas e histórico
ALTER TABLE public.cf_financial_goals ADD COLUMN IF NOT EXISTS scope_type text NOT NULL DEFAULT 'company';
ALTER TABLE public.cf_financial_goals ADD COLUMN IF NOT EXISTS scope_ref text NOT NULL DEFAULT '';
ALTER TABLE public.cf_financial_goals ADD COLUMN IF NOT EXISTS responsible_user_id uuid;
ALTER TABLE public.cf_financial_goals ADD COLUMN IF NOT EXISTS alert_threshold_pct numeric(6,2) NOT NULL DEFAULT 70;
ALTER TABLE public.cf_financial_goals ADD COLUMN IF NOT EXISTS alert_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.cf_financial_goals ADD COLUMN IF NOT EXISTS baseline_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_financial_goals ADD COLUMN IF NOT EXISTS last_alert_at timestamptz;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cf_financial_goals_kind_check'
      AND conrelid = 'public.cf_financial_goals'::regclass
  ) THEN
    ALTER TABLE public.cf_financial_goals DROP CONSTRAINT cf_financial_goals_kind_check;
  END IF;
  ALTER TABLE public.cf_financial_goals
    ADD CONSTRAINT cf_financial_goals_kind_check CHECK (
      kind IN (
        'revenue','receipts','delinquency_reduction','expense_reduction','operating_result','reserve',
        'receivable_recovery','recurring_revenue_growth','profitability','cashflow'
      )
    );
END $$;

CREATE TABLE IF NOT EXISTS public.cf_goal_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  goal_id uuid NOT NULL REFERENCES public.cf_financial_goals(id) ON DELETE CASCADE,
  alert_type text NOT NULL CHECK (alert_type IN ('at_risk','achieved','performance_drop','below_expected')),
  severity text NOT NULL DEFAULT 'warn' CHECK (severity IN ('info','warn','critical')),
  message text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  acknowledged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_goal_alerts_ws_idx ON public.cf_goal_alerts(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_goal_alerts_goal_idx ON public.cf_goal_alerts(goal_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_goal_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  goal_id uuid NOT NULL REFERENCES public.cf_financial_goals(id) ON DELETE CASCADE,
  snapshot_date date NOT NULL DEFAULT CURRENT_DATE,
  current_value numeric(16,2) NOT NULL DEFAULT 0,
  target_value numeric(16,2) NOT NULL DEFAULT 0,
  progress_pct numeric(8,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (goal_id, snapshot_date)
);
CREATE INDEX IF NOT EXISTS cf_goal_history_ws_idx ON public.cf_goal_history(workspace_id, snapshot_date DESC);

-- 7) RLS e permissões (somente membros ativos da empresa ou administrador principal)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_report_templates','cf_report_schedules','cf_report_runs','cf_report_artifacts',
    'cf_report_deliveries','cf_goal_alerts','cf_goal_history'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_member_all', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),''global_admin''))) WITH CHECK (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),''global_admin'')))',
      t || '_member_all', t
    );
  END LOOP;
END $$;

-- 8) Índices de apoio para agregações dos relatórios e metas
CREATE INDEX IF NOT EXISTS cf_charges_ws_due_idx ON public.cf_charges(workspace_id, due_date);
CREATE INDEX IF NOT EXISTS cf_transactions_ws_occurred_idx ON public.cf_transactions(workspace_id, occurred_at);
CREATE INDEX IF NOT EXISTS cf_payables_ws_due_idx ON public.cf_payables(workspace_id, due_date);
