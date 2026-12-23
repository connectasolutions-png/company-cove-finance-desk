-- ETAPA 14 — White label e infraestrutura multi-revenda
-- Migração aditiva: parceiros/revendedores, sub-revendedores, carteira de empresas,
-- domínios próprios com validação, ofertas comerciais, comissões e convites de empresas.
-- Não altera os cinco planos oficiais, preços, limites, assinaturas, Mercado Pago,
-- Evolution API, Portal do Cliente nem dados de empresas existentes.
-- Empresas atuais continuam funcionando sem parceiro e sem white label.

-- ============================================================================
-- 1. Parceiros / revendedores (hierarquia: parceiro -> sub-revendedor)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cf_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_partner_id uuid REFERENCES public.cf_partners(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'partner' CHECK (kind IN ('partner', 'sub_reseller')),
  legal_name text NOT NULL DEFAULT '',
  commercial_name text NOT NULL DEFAULT '',
  slug text NOT NULL UNIQUE,
  contact_email text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'cancelled')),
  -- Condições comerciais definidas exclusivamente pelo administrador global
  license_cost_cents integer NOT NULL DEFAULT 0 CHECK (license_cost_cents >= 0),
  commission_pct numeric(5, 2) NOT NULL DEFAULT 0 CHECK (commission_pct >= 0 AND commission_pct <= 100),
  max_discount_pct numeric(5, 2) NOT NULL DEFAULT 0 CHECK (max_discount_pct >= 0 AND max_discount_pct <= 100),
  can_set_prices boolean NOT NULL DEFAULT false,
  can_create_offers boolean NOT NULL DEFAULT false,
  can_create_sub_resellers boolean NOT NULL DEFAULT false,
  allowed_plan_slugs text[] NOT NULL DEFAULT '{}'::text[],
  max_client_companies integer NOT NULL DEFAULT 0 CHECK (max_client_companies >= 0),
  -- Identidade white label
  logo_url text NOT NULL DEFAULT '',
  favicon_url text NOT NULL DEFAULT '',
  primary_color text NOT NULL DEFAULT '#111827',
  accent_color text NOT NULL DEFAULT '#2563eb',
  surface_color text NOT NULL DEFAULT '#ffffff',
  institutional_headline text NOT NULL DEFAULT '',
  institutional_text text NOT NULL DEFAULT '',
  plans_headline text NOT NULL DEFAULT '',
  email_sender_name text NOT NULL DEFAULT '',
  email_footer text NOT NULL DEFAULT '',
  portal_title text NOT NULL DEFAULT '',
  portal_welcome text NOT NULL DEFAULT '',
  portal_logo_url text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_partners_parent_idx ON public.cf_partners(parent_partner_id);
CREATE INDEX IF NOT EXISTS cf_partners_status_idx ON public.cf_partners(status, kind);

-- Usuários vinculados a um parceiro (owner / manager / viewer)
CREATE TABLE IF NOT EXISTS public.cf_partner_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('owner', 'manager', 'viewer')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id, user_id)
);
CREATE INDEX IF NOT EXISTS cf_partner_members_user_idx ON public.cf_partner_members(user_id, status);

-- Carteira: vínculo entre parceiro e empresa cliente (uma empresa tem no máximo um parceiro)
CREATE TABLE IF NOT EXISTS public.cf_partner_workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL UNIQUE REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  notes text NOT NULL DEFAULT '',
  assigned_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_partner_workspaces_partner_idx
  ON public.cf_partner_workspaces(partner_id, status, created_at DESC);

-- Domínios próprios por parceiro (validação de propriedade + SSL)
CREATE TABLE IF NOT EXISTS public.cf_partner_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  domain text NOT NULL UNIQUE,
  verification_token text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'failed', 'disabled')),
  ssl_status text NOT NULL DEFAULT 'not_configured' CHECK (ssl_status IN ('not_configured', 'pending', 'issued', 'failed')),
  ownership_verified boolean NOT NULL DEFAULT false,
  is_primary boolean NOT NULL DEFAULT false,
  last_checked_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_partner_domains_partner_idx ON public.cf_partner_domains(partner_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cf_partner_domains_primary_uid
  ON public.cf_partner_domains(partner_id) WHERE is_primary = true;

-- Ofertas comerciais próprias do parceiro (separadas dos planos oficiais)
CREATE TABLE IF NOT EXISTS public.cf_partner_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  name text NOT NULL,
  plan_slug text NOT NULL,
  billing_type text NOT NULL DEFAULT 'monthly' CHECK (billing_type IN ('trial', 'monthly', 'lifetime')),
  price_cents integer NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  benefits text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_partner_offers_partner_idx ON public.cf_partner_offers(partner_id, active);

-- Comissões e histórico comercial do parceiro
CREATE TABLE IF NOT EXISTS public.cf_partner_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  reference_type text NOT NULL DEFAULT 'manual' CHECK (reference_type IN ('manual', 'purchase', 'subscription_payment', 'renewal')),
  reference_id text NOT NULL DEFAULT '',
  base_cents integer NOT NULL DEFAULT 0 CHECK (base_cents >= 0),
  pct numeric(5, 2) NOT NULL DEFAULT 0 CHECK (pct >= 0 AND pct <= 100),
  amount_cents integer NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'cancelled')),
  note text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_partner_commissions_partner_idx
  ON public.cf_partner_commissions(partner_id, created_at DESC);

-- Convites de empresas clientes emitidos pelo parceiro
CREATE TABLE IF NOT EXISTS public.cf_partner_company_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  company_name text NOT NULL,
  email text NOT NULL,
  plan_slug text NOT NULL DEFAULT '',
  token_hash text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  invited_by uuid,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_partner_company_invites_partner_idx
  ON public.cf_partner_company_invites(partner_id, created_at DESC);

-- ============================================================================
-- 2. Funções auxiliares de escopo (SECURITY DEFINER, search_path fixo)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cf_user_partner_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT partner_id
    FROM public.cf_partner_members
   WHERE user_id = (select auth.uid())
     AND status = 'active';
$$;

-- Escopo visível: parceiro próprio + sub-revendedores descendentes.
CREATE OR REPLACE FUNCTION public.cf_user_partner_scope()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH RECURSIVE roots AS (
    SELECT partner_id
      FROM public.cf_partner_members
     WHERE user_id = (select auth.uid())
       AND status = 'active'
  ), tree AS (
    SELECT p.id
      FROM public.cf_partners p
     WHERE p.id IN (SELECT partner_id FROM roots)
    UNION
    SELECT c.id
      FROM public.cf_partners c
      JOIN tree t ON c.parent_partner_id = t.id
  )
  SELECT id FROM tree;
$$;

-- Resolução de marca por domínio validado (usada no servidor, nunca por parâmetro de URL).
-- Só retorna marca quando o domínio está verificado, com propriedade confirmada e SSL emitido.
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
   LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.cf_user_partner_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cf_user_partner_ids() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.cf_user_partner_scope() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cf_user_partner_scope() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.cf_resolve_partner_domain(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_resolve_partner_domain(text) TO anon, authenticated, service_role;

-- ============================================================================
-- 3. Grants e RLS
-- ============================================================================
GRANT SELECT ON public.cf_partners, public.cf_partner_members, public.cf_partner_workspaces,
  public.cf_partner_domains, public.cf_partner_offers, public.cf_partner_commissions,
  public.cf_partner_company_invites TO authenticated;
GRANT ALL ON public.cf_partners, public.cf_partner_members, public.cf_partner_workspaces,
  public.cf_partner_domains, public.cf_partner_offers, public.cf_partner_commissions,
  public.cf_partner_company_invites TO service_role;

ALTER TABLE public.cf_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_partner_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_partner_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_partner_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_partner_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_partner_commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_partner_company_invites ENABLE ROW LEVEL SECURITY;

-- Leitura: somente o próprio escopo (parceiro + sub-revendedores) ou administrador global.
-- Escrita direta pelo navegador: bloqueada. Toda alteração passa pelo backend, que valida
-- vínculo, permissão e regras comerciais antes de usar o cliente de serviço.
DROP POLICY IF EXISTS cf_partners_read ON public.cf_partners;
CREATE POLICY cf_partners_read ON public.cf_partners FOR SELECT TO authenticated
  USING (id IN (SELECT public.cf_user_partner_scope()) OR (SELECT public.has_role((select auth.uid()), 'global_admin')));

DROP POLICY IF EXISTS cf_partner_members_read ON public.cf_partner_members;
CREATE POLICY cf_partner_members_read ON public.cf_partner_members FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR partner_id IN (SELECT public.cf_user_partner_scope()) OR (SELECT public.has_role((select auth.uid()), 'global_admin')));

DROP POLICY IF EXISTS cf_partner_workspaces_read ON public.cf_partner_workspaces;
CREATE POLICY cf_partner_workspaces_read ON public.cf_partner_workspaces FOR SELECT TO authenticated
  USING (partner_id IN (SELECT public.cf_user_partner_scope()) OR (SELECT public.has_role((select auth.uid()), 'global_admin')));

DROP POLICY IF EXISTS cf_partner_domains_read ON public.cf_partner_domains;
CREATE POLICY cf_partner_domains_read ON public.cf_partner_domains FOR SELECT TO authenticated
  USING (partner_id IN (SELECT public.cf_user_partner_scope()) OR (SELECT public.has_role((select auth.uid()), 'global_admin')));

DROP POLICY IF EXISTS cf_partner_offers_read ON public.cf_partner_offers;
CREATE POLICY cf_partner_offers_read ON public.cf_partner_offers FOR SELECT TO authenticated
  USING (partner_id IN (SELECT public.cf_user_partner_scope()) OR (SELECT public.has_role((select auth.uid()), 'global_admin')));

DROP POLICY IF EXISTS cf_partner_commissions_read ON public.cf_partner_commissions;
CREATE POLICY cf_partner_commissions_read ON public.cf_partner_commissions FOR SELECT TO authenticated
  USING (partner_id IN (SELECT public.cf_user_partner_scope()) OR (SELECT public.has_role((select auth.uid()), 'global_admin')));

DROP POLICY IF EXISTS cf_partner_company_invites_read ON public.cf_partner_company_invites;
CREATE POLICY cf_partner_company_invites_read ON public.cf_partner_company_invites FOR SELECT TO authenticated
  USING (partner_id IN (SELECT public.cf_user_partner_scope()) OR (SELECT public.has_role((select auth.uid()), 'global_admin')));

-- Índices de apoio para consultas do painel do parceiro
CREATE INDEX IF NOT EXISTS cf_partner_commissions_ws_idx ON public.cf_partner_commissions(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_partner_company_invites_email_idx ON public.cf_partner_company_invites(lower(email), status);
