-- ETAPA 37 — Gestão comercial, parceiros, revendas e comissões.
-- Migração exclusivamente aditiva e idempotente. Não altera planos oficiais, preços,
-- limites, assinaturas, checkout, Mercado Pago, Evolution API nem dados existentes.
-- Consolida: atribuição de vendas, comissões em hierarquia, estornos por tipo,
-- repasses com comprovante/confirmação e aprovação administrativa de White Label.

-- ============================================================================
-- 1. Hierarquia comercial: comissão do parceiro ascendente e limite de sub-revendas
-- ============================================================================
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS parent_commission_pct numeric(5, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS max_sub_resellers integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS white_label_approved boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS white_label_approved_at timestamptz;
ALTER TABLE public.cf_partners ADD COLUMN IF NOT EXISTS white_label_approved_by uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cf_partners_parent_commission_check') THEN
    ALTER TABLE public.cf_partners
      ADD CONSTRAINT cf_partners_parent_commission_check
      CHECK (parent_commission_pct >= 0 AND parent_commission_pct <= 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cf_partners_max_sub_resellers_check') THEN
    ALTER TABLE public.cf_partners
      ADD CONSTRAINT cf_partners_max_sub_resellers_check
      CHECK (max_sub_resellers >= 0 AND max_sub_resellers <= 500);
  END IF;
END $$;

-- ============================================================================
-- 2. Atribuição de vendas: plano, valor, código da oferta e status rastreável
-- ============================================================================
ALTER TABLE public.cf_partner_attributions ADD COLUMN IF NOT EXISTS plan_slug text NOT NULL DEFAULT '';
ALTER TABLE public.cf_partner_attributions ADD COLUMN IF NOT EXISTS amount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_partner_attributions ADD COLUMN IF NOT EXISTS offer_code text NOT NULL DEFAULT '';
ALTER TABLE public.cf_partner_attributions ADD COLUMN IF NOT EXISTS partner_code text NOT NULL DEFAULT '';
ALTER TABLE public.cf_partner_attributions ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'attributed';
ALTER TABLE public.cf_partner_attributions ADD COLUMN IF NOT EXISTS reversed_at timestamptz;
ALTER TABLE public.cf_partner_attributions ADD COLUMN IF NOT EXISTS reversal_reason text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cf_partner_attributions_status_check') THEN
    ALTER TABLE public.cf_partner_attributions
      ADD CONSTRAINT cf_partner_attributions_status_check
      CHECK (status IN ('attributed', 'converted', 'reversed', 'expired'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS cf_partner_attributions_ws_idx
  ON public.cf_partner_attributions (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_partner_attributions_status_idx
  ON public.cf_partner_attributions (partner_id, status, created_at DESC);

-- ============================================================================
-- 3. Comissões: nível hierárquico, origem e tipo de estorno
-- ============================================================================
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS hierarchy_level text NOT NULL DEFAULT 'direct';
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS source_partner_id uuid REFERENCES public.cf_partners(id) ON DELETE SET NULL;
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS parent_partner_id uuid REFERENCES public.cf_partners(id) ON DELETE SET NULL;
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS reversal_kind text NOT NULL DEFAULT '';
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS reversed_by uuid;
ALTER TABLE public.cf_partner_commissions ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cf_partner_commissions_hierarchy_check') THEN
    ALTER TABLE public.cf_partner_commissions
      ADD CONSTRAINT cf_partner_commissions_hierarchy_check
      CHECK (hierarchy_level IN ('direct', 'upline'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cf_partner_commissions_reversal_kind_check') THEN
    ALTER TABLE public.cf_partner_commissions
      ADD CONSTRAINT cf_partner_commissions_reversal_kind_check
      CHECK (reversal_kind IN ('', 'refund', 'cancellation', 'chargeback', 'delinquency', 'manual'));
  END IF;
END $$;

-- Idempotência por nível: índice de apoio para a checagem de comissão duplicada
-- (direta e upline) feita no servidor antes de cada inserção.
CREATE INDEX IF NOT EXISTS cf_partner_commissions_level_idx
  ON public.cf_partner_commissions (partner_id, reference_type, reference_id, hierarchy_level);

CREATE INDEX IF NOT EXISTS cf_partner_commissions_ws_status_idx
  ON public.cf_partner_commissions (workspace_id, status, created_at DESC);

-- Backfill idempotente: atribuições já convertidas passam a refletir o status rastreável.
UPDATE public.cf_partner_attributions
   SET status = 'converted'
 WHERE converted = true AND status = 'attributed';

-- ============================================================================
-- 4. Repasses: separação entre solicitação, aprovação, registro, comprovante e confirmação
-- ============================================================================
ALTER TABLE public.cf_partner_payout_requests ADD COLUMN IF NOT EXISTS approved_by uuid;
ALTER TABLE public.cf_partner_payout_requests ADD COLUMN IF NOT EXISTS approved_at timestamptz;
ALTER TABLE public.cf_partner_payout_requests ADD COLUMN IF NOT EXISTS receipt_confirmed_by uuid;
ALTER TABLE public.cf_partner_payout_requests ADD COLUMN IF NOT EXISTS receipt_confirmed_at timestamptz;
ALTER TABLE public.cf_partner_payout_requests ADD COLUMN IF NOT EXISTS transfer_reference text NOT NULL DEFAULT '';

-- ============================================================================
-- 5. White Label: requisitos reais de DNS/SSL e aprovação administrativa
-- ============================================================================
ALTER TABLE public.cf_partner_domains ADD COLUMN IF NOT EXISTS dns_checked_at timestamptz;
ALTER TABLE public.cf_partner_domains ADD COLUMN IF NOT EXISTS ssl_checked_at timestamptz;
ALTER TABLE public.cf_partner_domains ADD COLUMN IF NOT EXISTS ssl_expires_at timestamptz;
ALTER TABLE public.cf_partner_domains ADD COLUMN IF NOT EXISTS dns_records jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.cf_partner_white_label_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'revoked')),
  requirements jsonb NOT NULL DEFAULT '{}'::jsonb,
  note text NOT NULL DEFAULT '',
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id)
);
CREATE INDEX IF NOT EXISTS cf_partner_wl_approvals_status_idx
  ON public.cf_partner_white_label_approvals (status, updated_at DESC);

GRANT SELECT ON public.cf_partner_white_label_approvals TO authenticated;
GRANT ALL ON public.cf_partner_white_label_approvals TO service_role;
ALTER TABLE public.cf_partner_white_label_approvals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cf_partner_wl_approvals_read ON public.cf_partner_white_label_approvals;
CREATE POLICY cf_partner_wl_approvals_read ON public.cf_partner_white_label_approvals FOR SELECT TO authenticated
  USING (partner_id IN (SELECT public.cf_user_partner_scope()) OR (SELECT public.has_role((select auth.uid()), 'global_admin')));

-- ============================================================================
-- 6. Resolução de marca por domínio: exige também aprovação de White Label
--    (mantém a função anterior intacta; cria versão estrita usada pelo backend)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cf_resolve_partner_domain_strict(p_domain text)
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
     AND p.white_label_approved = true
   LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.cf_resolve_partner_domain_strict(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_resolve_partner_domain_strict(text) TO anon, authenticated, service_role;
