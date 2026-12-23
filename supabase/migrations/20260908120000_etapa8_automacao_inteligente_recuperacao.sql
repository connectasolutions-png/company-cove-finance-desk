-- ETAPA 8 — Automação inteligente e recuperação financeira
-- Migração aditiva: amplia a régua de cobrança existente (cf_collection_rules,
-- cf_scheduled_messages, cf_messages, cf_negotiations, cf_negotiation_history).
-- Não cria outro motor de cobrança, não altera preços/limites e não envia mensagens.

-- 1. Consentimento e preferências de comunicação no cliente (aditivo, sem alterar dados)
ALTER TABLE public.cf_clients
  ADD COLUMN IF NOT EXISTS whatsapp_opt_out boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_clients
  ADD COLUMN IF NOT EXISTS contact_consent boolean NOT NULL DEFAULT true;
ALTER TABLE public.cf_clients
  ADD COLUMN IF NOT EXISTS preferred_contact_period text NOT NULL DEFAULT '';

-- 2. Estratégias de cobrança por segmento (configuráveis por empresa)
CREATE TABLE IF NOT EXISTS public.cf_collection_strategies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  segment_key text NOT NULL CHECK (segment_key IN ('pontual','ocasionais','recorrentes','divida_elevada','sem_historico')),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  channels text[] NOT NULL DEFAULT ARRAY['whatsapp']::text[],
  allowed_days integer[] NOT NULL DEFAULT ARRAY[1,2,3,4,5]::integer[],
  allowed_start text NOT NULL DEFAULT '09:00',
  allowed_end text NOT NULL DEFAULT '18:00',
  min_interval_hours integer NOT NULL DEFAULT 24 CHECK (min_interval_hours BETWEEN 0 AND 720),
  max_contacts_per_charge integer NOT NULL DEFAULT 4 CHECK (max_contacts_per_charge BETWEEN 0 AND 30),
  max_contacts_per_week integer NOT NULL DEFAULT 3 CHECK (max_contacts_per_week BETWEEN 0 AND 30),
  template_sequence jsonb NOT NULL DEFAULT '[]'::jsonb,
  requires_human_review boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, segment_key)
);
CREATE INDEX IF NOT EXISTS cf_collection_strategies_ws_idx
  ON public.cf_collection_strategies(workspace_id, segment_key);

-- 3. Campanhas de cobrança (exigem revisão e autorização antes de ativar)
CREATE TABLE IF NOT EXISTS public.cf_collection_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  objective text NOT NULL DEFAULT '',
  segment_key text NOT NULL DEFAULT 'recorrentes'
    CHECK (segment_key IN ('pontual','ocasionais','recorrentes','divida_elevada','sem_historico')),
  strategy_id uuid REFERENCES public.cf_collection_strategies(id) ON DELETE SET NULL,
  template_key text NOT NULL DEFAULT 'after_due',
  channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp')),
  period_start date NOT NULL,
  period_end date NOT NULL,
  max_contacts integer NOT NULL DEFAULT 50 CHECK (max_contacts BETWEEN 0 AND 5000),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','pending_review','approved','active','paused','completed','cancelled')),
  notes text NOT NULL DEFAULT '',
  created_by uuid,
  submitted_by uuid,
  submitted_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  activated_by uuid,
  activated_at timestamptz,
  paused_by uuid,
  paused_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_collection_campaigns_ws_idx
  ON public.cf_collection_campaigns(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_collection_campaign_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.cf_collection_campaigns(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','skipped','sent','failed','cancelled')),
  scheduled_for timestamptz,
  sent_at timestamptz,
  skip_reason text NOT NULL DEFAULT '',
  last_error text NOT NULL DEFAULT '',
  dedupe_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS cf_campaign_items_campaign_idx
  ON public.cf_collection_campaign_items(campaign_id, status);

-- 4. Controle operacional das automações (pausar/retomar com responsável)
CREATE TABLE IF NOT EXISTS public.cf_automation_controls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL UNIQUE REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  paused boolean NOT NULL DEFAULT false,
  reason text NOT NULL DEFAULT '',
  paused_by uuid,
  paused_at timestamptz,
  resumed_by uuid,
  resumed_at timestamptz,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Histórico de execuções da automação (monitoramento)
CREATE TABLE IF NOT EXISTS public.cf_automation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  trigger text NOT NULL DEFAULT 'manual' CHECK (trigger IN ('manual','cron','campaign','recovery')),
  actor_user_id uuid,
  processed integer NOT NULL DEFAULT 0,
  sent integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  skipped integer NOT NULL DEFAULT 0,
  duration_ms integer NOT NULL DEFAULT 0,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_automation_runs_ws_idx
  ON public.cf_automation_runs(workspace_id, created_at DESC);

-- 6. Recuperação de pagamentos (fila idempotente de pendências)
CREATE TABLE IF NOT EXISTS public.cf_payment_recovery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN (
    'pending_payment','expired_link','rejected_payment','unidentified_pix',
    'unconfirmed_charge','webhook_failure'
  )),
  charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  transaction_id uuid REFERENCES public.cf_transactions(id) ON DELETE SET NULL,
  delivery_id uuid,
  dedupe_key text NOT NULL,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','in_progress','awaiting_customer','manual_review','resolved','ignored')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text NOT NULL DEFAULT '',
  resolution_note text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_checked_at timestamptz,
  resolved_at timestamptz,
  resolved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS cf_payment_recovery_ws_idx
  ON public.cf_payment_recovery_events(workspace_id, status, kind);

-- 7. Negociação: histórico de propostas, aceite e rastreabilidade da aprovação
ALTER TABLE public.cf_negotiations
  ADD COLUMN IF NOT EXISTS accepted_at timestamptz;
ALTER TABLE public.cf_negotiations
  ADD COLUMN IF NOT EXISTS accepted_by_name text NOT NULL DEFAULT '';
ALTER TABLE public.cf_negotiations
  ADD COLUMN IF NOT EXISTS acceptance_channel text NOT NULL DEFAULT '';
ALTER TABLE public.cf_negotiations
  ADD COLUMN IF NOT EXISTS acceptance_note text NOT NULL DEFAULT '';
ALTER TABLE public.cf_negotiations
  ADD COLUMN IF NOT EXISTS approved_role text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.cf_negotiation_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  negotiation_id uuid NOT NULL REFERENCES public.cf_negotiations(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  discount_pct numeric(5,2) NOT NULL DEFAULT 0,
  discount_cents integer NOT NULL DEFAULT 0,
  installments integer NOT NULL DEFAULT 1 CHECK (installments BETWEEN 1 AND 24),
  installment_cents integer NOT NULL DEFAULT 0,
  negotiated_total_cents integer NOT NULL DEFAULT 0,
  first_due_date date NOT NULL,
  last_due_date date,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','superseded','accepted')),
  requires_approval boolean NOT NULL DEFAULT true,
  created_by uuid,
  decided_by uuid,
  decided_at timestamptz,
  decision_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (negotiation_id, version)
);
CREATE INDEX IF NOT EXISTS cf_negotiation_proposals_neg_idx
  ON public.cf_negotiation_proposals(negotiation_id, version DESC);

-- 8. RLS: dados visíveis apenas para membros da própria empresa (ou admin global)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_collection_strategies','cf_collection_campaigns','cf_collection_campaign_items',
    'cf_automation_controls','cf_automation_runs','cf_payment_recovery_events',
    'cf_negotiation_proposals'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_member_all', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids())) WITH CHECK (workspace_id IN (SELECT public.cf_user_workspace_ids()))',
      t || '_member_all', t
    );
  END LOOP;
END $$;
