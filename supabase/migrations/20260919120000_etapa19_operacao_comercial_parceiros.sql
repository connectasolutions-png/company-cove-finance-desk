-- ETAPA 19 — Operação comercial de parceiros, revenda e White Label
-- Migração exclusivamente aditiva: modelos comerciais, atribuição de vendas,
-- comissões automatizadas com trilha de auditoria, solicitações de repasse e
-- carteira do parceiro. Não altera planos oficiais, preços, limites, assinaturas,
-- dados existentes, Mercado Pago, Evolution API nem o Portal do Cliente.

-- ============================================================================
-- 1. Modelo comercial do parceiro (definido apenas pelo administrador global)
-- ============================================================================
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS partner_model text NOT NULL DEFAULT 'referral';
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS min_payout_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS payout_hold_days integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cf_partners_partner_model_check') THEN
    ALTER TABLE public.cf_partners
      ADD CONSTRAINT cf_partners_partner_model_check
      CHECK (partner_model IN ('referral', 'reseller', 'white_label', 'sub_reseller'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cf_partners_payout_limits_check') THEN
    ALTER TABLE public.cf_partners
      ADD CONSTRAINT cf_partners_payout_limits_check
      CHECK (min_payout_cents >= 0 AND payout_hold_days >= 0 AND payout_hold_days <= 180);
  END IF;
END $$;

-- ============================================================================
-- 2. Ofertas comerciais: código público, validade e limite de utilizações
-- ============================================================================
ALTER TABLE public.cf_partner_offers ADD COLUMN IF NOT EXISTS offer_code text NOT NULL DEFAULT '';
ALTER TABLE public.cf_partner_offers ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE public.cf_partner_offers ADD COLUMN IF NOT EXISTS max_redemptions integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_partner_offers ADD COLUMN IF NOT EXISTS redemptions_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_partner_offers ADD COLUMN IF NOT EXISTS commission_pct_override numeric(5, 2);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cf_partner_offers_limits_check') THEN
    ALTER TABLE public.cf_partner_offers
      ADD CONSTRAINT cf_partner_offers_limits_check
      CHECK (max_redemptions >= 0 AND redemptions_count >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cf_partner_offers_commission_check') THEN
    ALTER TABLE public.cf_partner_offers
      ADD CONSTRAINT cf_partner_offers_commission_check
      CHECK (commission_pct_override IS NULL OR (commission_pct_override >= 0 AND commission_pct_override <= 100));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS cf_partner_offers_code_uid
  ON public.cf_partner_offers (lower(offer_code)) WHERE offer_code <> '';

-- ============================================================================
-- 3. Atribuição de vendas (registrada no servidor, nunca só no navegador)
-- ============================================================================
ALTER TABLE public.cf_plan_purchases ADD COLUMN IF NOT EXISTS partner_id uuid REFERENCES public.cf_partners(id) ON DELETE SET NULL;
ALTER TABLE public.cf_plan_purchases ADD COLUMN IF NOT EXISTS partner_offer_id uuid REFERENCES public.cf_partner_offers(id) ON DELETE SET NULL;
ALTER TABLE public.cf_plan_purchases ADD COLUMN IF NOT EXISTS partner_code text NOT NULL DEFAULT '';
ALTER TABLE public.cf_plan_purchases ADD COLUMN IF NOT EXISTS attribution_source text NOT NULL DEFAULT '';
ALTER TABLE public.cf_plan_purchases ADD COLUMN IF NOT EXISTS partner_commission_pct numeric(5, 2);

ALTER TABLE public.cf_subscription_payments ADD COLUMN IF NOT EXISTS partner_id uuid REFERENCES public.cf_partners(id) ON DELETE SET NULL;
ALTER TABLE public.cf_subscription_payments ADD COLUMN IF NOT EXISTS partner_offer_id uuid REFERENCES public.cf_partner_offers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS cf_plan_purchases_partner_idx
  ON public.cf_plan_purchases (partner_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_sub_payments_partner_idx
  ON public.cf_subscription_payments (partner_id, status, created_at DESC);

-- Registro de atribuições (origem da contratação e taxa de conversão da carteira)
CREATE TABLE IF NOT EXISTS public.cf_partner_attributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  offer_id uuid REFERENCES public.cf_partner_offers(id) ON DELETE SET NULL,
  code text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'link' CHECK (source IN ('link', 'offer', 'invite', 'manual')),
  purchase_id uuid REFERENCES public.cf_plan_purchases(id) ON DELETE SET NULL,
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  converted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  converted_at timestamptz
);
CREATE INDEX IF NOT EXISTS cf_partner_attributions_partner_idx
  ON public.cf_partner_attributions (partner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_partner_attributions_purchase_idx
  ON public.cf_partner_attributions (purchase_id);

-- ============================================================================
-- 4. Comissões: regra comercial, transação, liquidação e estorno
-- ============================================================================
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS gross_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS rule text NOT NULL DEFAULT '';
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS transaction_ref text NOT NULL DEFAULT '';
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS available_at timestamptz;
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS reversed_at timestamptz;
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS reversal_reason text NOT NULL DEFAULT '';
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS payout_request_id uuid;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cf_partner_commissions_status_check') THEN
    ALTER TABLE public.cf_partner_commissions DROP CONSTRAINT cf_partner_commissions_status_check;
  END IF;
  ALTER TABLE public.cf_partner_commissions
    ADD CONSTRAINT cf_partner_commissions_status_check
    CHECK (status IN ('pending', 'approved', 'paid', 'cancelled', 'reversed'));
END $$;

-- Idempotência: uma única comissão automática por transação de origem.
CREATE UNIQUE INDEX IF NOT EXISTS cf_partner_commissions_ref_uid
  ON public.cf_partner_commissions (partner_id, reference_type, reference_id)
  WHERE reference_type IN ('purchase', 'subscription_payment', 'renewal') AND reference_id <> '';

-- Trilha de auditoria imutável das alterações de comissão.
CREATE TABLE IF NOT EXISTS public.cf_partner_commission_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commission_id uuid NOT NULL REFERENCES public.cf_partner_commissions(id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  action text NOT NULL,
  actor_user_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_partner_commission_audit_commission_idx
  ON public.cf_partner_commission_audit (commission_id, created_at DESC);

-- ============================================================================
-- 5. Solicitações de repasse (registro administrativo, sem transferência real)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cf_partner_payout_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  requested_by uuid,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'approved', 'rejected', 'paid', 'cancelled')),
  method text NOT NULL DEFAULT 'manual' CHECK (method IN ('manual', 'pix', 'transferencia', 'credito')),
  external_reference text NOT NULL DEFAULT '',
  receipt_url text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  review_note text NOT NULL DEFAULT '',
  reviewed_by uuid,
  reviewed_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_partner_payout_requests_partner_idx
  ON public.cf_partner_payout_requests (partner_id, status, created_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cf_partner_commissions_payout_request_fk') THEN
    ALTER TABLE public.cf_partner_commissions
      ADD CONSTRAINT cf_partner_commissions_payout_request_fk
      FOREIGN KEY (payout_request_id) REFERENCES public.cf_partner_payout_requests(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ============================================================================
-- 6. Resolução de marca por domínio: exige parceiro aprovado e ativo
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cf_resolve_partner_domain(p_domain text)
RETURNS TABLE (
  partner_id uuid,
  commercial_name text,
  logo_url text,
  favicon_url text,
  primary_color text,
  accent_color text,
  surface_color text,
  institutional_headline text,
  institutional_text text,
  plans_headline text,
  portal_title text,
  portal_welcome text,
  portal_logo_url text,
  email_sender_name text,
  email_footer text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id,
         p.commercial_name,
         p.logo_url,
         p.favicon_url,
         p.primary_color,
         p.accent_color,
         p.surface_color,
         p.institutional_headline,
         p.institutional_text,
         p.plans_headline,
         p.portal_title,
         p.portal_welcome,
         p.portal_logo_url,
         p.email_sender_name,
         p.email_footer
    FROM public.cf_partner_domains d
    JOIN public.cf_partners p ON p.id = d.partner_id
   WHERE lower(d.domain) = lower(trim(p_domain))
     AND d.status = 'verified'
     AND d.ownership_verified = true
     AND d.ssl_status = 'issued'
     AND p.status = 'active'
     AND p.approval_status = 'approved'
   LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.cf_resolve_partner_domain(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_resolve_partner_domain(text) TO anon, authenticated, service_role;

-- ============================================================================
-- 7. Grants e RLS das novas tabelas
-- ============================================================================
GRANT SELECT ON public.cf_partner_attributions, public.cf_partner_commission_audit,
  public.cf_partner_payout_requests TO authenticated;
GRANT ALL ON public.cf_partner_attributions, public.cf_partner_commission_audit,
  public.cf_partner_payout_requests TO service_role;

ALTER TABLE public.cf_partner_attributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_partner_commission_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_partner_payout_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cf_partner_attributions_read ON public.cf_partner_attributions;
CREATE POLICY cf_partner_attributions_read ON public.cf_partner_attributions FOR SELECT TO authenticated
  USING (partner_id IN (SELECT public.cf_user_partner_scope()) OR (SELECT public.has_role((select auth.uid()), 'global_admin')));

DROP POLICY IF EXISTS cf_partner_commission_audit_read ON public.cf_partner_commission_audit;
CREATE POLICY cf_partner_commission_audit_read ON public.cf_partner_commission_audit FOR SELECT TO authenticated
  USING (partner_id IN (SELECT public.cf_user_partner_scope()) OR (SELECT public.has_role((select auth.uid()), 'global_admin')));

DROP POLICY IF EXISTS cf_partner_payout_requests_read ON public.cf_partner_payout_requests;
CREATE POLICY cf_partner_payout_requests_read ON public.cf_partner_payout_requests FOR SELECT TO authenticated
  USING (partner_id IN (SELECT public.cf_user_partner_scope()) OR (SELECT public.has_role((select auth.uid()), 'global_admin')));

-- Escrita direta pelo navegador bloqueada: toda alteração passa pelo backend,
-- que valida vínculo, permissão, saldo disponível e regras comerciais.
