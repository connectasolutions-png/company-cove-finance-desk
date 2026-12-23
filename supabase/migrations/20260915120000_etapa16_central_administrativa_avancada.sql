-- ETAPA 16 — Central Administrativa Avançada do Connect Finance
-- Migração aditiva: situação administrativa da empresa (suspensão/reativação),
-- aprovação de parceiros, repasses de comissões, log de acesso justificado a dados
-- financeiros de clientes e histórico de ações administrativas por empresa.
-- Não altera os cinco planos oficiais, preços, limites, assinaturas existentes,
-- Mercado Pago, Evolution API, Portal do Cliente nem dados de empresas existentes.

-- ============================================================================
-- 1. Situação administrativa da empresa (não confundir com assinatura)
-- ============================================================================
ALTER TABLE public.cf_workspaces ADD COLUMN IF NOT EXISTS admin_status text NOT NULL DEFAULT 'active';
ALTER TABLE public.cf_workspaces ADD COLUMN IF NOT EXISTS suspended_at timestamptz;
ALTER TABLE public.cf_workspaces ADD COLUMN IF NOT EXISTS suspended_reason text NOT NULL DEFAULT '';
ALTER TABLE public.cf_workspaces ADD COLUMN IF NOT EXISTS suspended_by uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cf_workspaces_admin_status_check'
  ) THEN
    ALTER TABLE public.cf_workspaces
      ADD CONSTRAINT cf_workspaces_admin_status_check CHECK (admin_status IN ('active', 'suspended'));
  END IF;
END $$;

-- ============================================================================
-- 2. Aprovação de parceiros (cadastro -> aprovação -> operação)
-- ============================================================================
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'approved';
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS approved_at timestamptz;
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS approved_by uuid;
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS approval_note text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cf_partners_approval_status_check'
  ) THEN
    ALTER TABLE public.cf_partners
      ADD CONSTRAINT cf_partners_approval_status_check CHECK (approval_status IN ('pending', 'approved', 'rejected'));
  END IF;
END $$;

-- ============================================================================
-- 3. Repasses de comissões (registro administrativo, sem transferência real)
-- ============================================================================
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS payout_id uuid;
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS paid_at timestamptz;

CREATE TABLE IF NOT EXISTS public.cf_partner_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  amount_cents integer NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  commissions_count integer NOT NULL DEFAULT 0 CHECK (commissions_count >= 0),
  method text NOT NULL DEFAULT 'manual' CHECK (method IN ('manual', 'pix', 'transferencia', 'credito')),
  reference text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'confirmed', 'cancelled')),
  paid_by uuid,
  paid_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_partner_payouts_partner_idx
  ON public.cf_partner_payouts(partner_id, paid_at DESC);

-- ============================================================================
-- 4. Acesso justificado a dados financeiros de empresas clientes
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cf_admin_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL,
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  scope text NOT NULL DEFAULT 'company_detail',
  justification text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_admin_access_logs_ws_idx
  ON public.cf_admin_access_logs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_admin_access_logs_actor_idx
  ON public.cf_admin_access_logs(actor_user_id, created_at DESC);

-- ============================================================================
-- 5. Histórico de ações administrativas por empresa
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cf_admin_company_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL,
  action text NOT NULL,
  reason text NOT NULL DEFAULT '',
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_admin_company_actions_ws_idx
  ON public.cf_admin_company_actions(workspace_id, created_at DESC);

-- ============================================================================
-- 6. Grants e RLS — leitura apenas para administrador global; escrita só backend
-- ============================================================================
GRANT SELECT ON public.cf_partner_payouts, public.cf_admin_access_logs,
  public.cf_admin_company_actions TO authenticated;
GRANT ALL ON public.cf_partner_payouts, public.cf_admin_access_logs,
  public.cf_admin_company_actions TO service_role;

ALTER TABLE public.cf_partner_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_admin_access_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_admin_company_actions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cf_partner_payouts_admin_read ON public.cf_partner_payouts;
CREATE POLICY cf_partner_payouts_admin_read ON public.cf_partner_payouts FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

DROP POLICY IF EXISTS cf_admin_access_logs_admin_read ON public.cf_admin_access_logs;
CREATE POLICY cf_admin_access_logs_admin_read ON public.cf_admin_access_logs FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

DROP POLICY IF EXISTS cf_admin_company_actions_admin_read ON public.cf_admin_company_actions;
CREATE POLICY cf_admin_company_actions_admin_read ON public.cf_admin_company_actions FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));
