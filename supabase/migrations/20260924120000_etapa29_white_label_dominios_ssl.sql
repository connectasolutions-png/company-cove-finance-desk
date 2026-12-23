-- ============================================================================
-- ETAPA 29 — WHITE LABEL, DOMÍNIOS, SSL E CONFIGURAÇÃO DE PRODUÇÃO
-- Migração aditiva e idempotente. Não altera dados existentes.
--
-- 1. Resolução unificada de marca por domínio (parceiro primeiro, empresa depois),
--    sempre exigindo: domínio verificado + propriedade confirmada + SSL emitido.
-- 2. Registro de conferências de domínio (DNS/SSL) para auditoria e monitoramento.
-- 3. Inventário de saúde dos domínios (somente service_role).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Histórico de verificações de domínio (parceiro e empresa)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cf_domain_verification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('partner', 'workspace')),
  domain text NOT NULL,
  partner_id uuid REFERENCES public.cf_partners(id) ON DELETE SET NULL,
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  check_type text NOT NULL DEFAULT 'dns_txt' CHECK (check_type IN ('dns_txt', 'ssl', 'manual')),
  success boolean NOT NULL DEFAULT false,
  detail text NOT NULL DEFAULT '',
  checked_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_domain_verification_logs_domain_idx
  ON public.cf_domain_verification_logs(domain, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_domain_verification_logs_ws_idx
  ON public.cf_domain_verification_logs(workspace_id, created_at DESC);

ALTER TABLE public.cf_domain_verification_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cf_domain_verification_logs_deny_all ON public.cf_domain_verification_logs;
CREATE POLICY cf_domain_verification_logs_deny_all ON public.cf_domain_verification_logs
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS cf_domain_verification_logs_global_admin_read ON public.cf_domain_verification_logs;
CREATE POLICY cf_domain_verification_logs_global_admin_read ON public.cf_domain_verification_logs
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.user_roles ur
     WHERE ur.user_id = auth.uid() AND ur.role = 'global_admin'
  ));

GRANT SELECT ON public.cf_domain_verification_logs TO authenticated;
GRANT ALL ON public.cf_domain_verification_logs TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Resolução de marca da EMPRESA por domínio próprio
--    Só devolve marca quando o domínio está verificado, com propriedade
--    confirmada, SSL emitido e a empresa não está suspensa.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cf_resolve_workspace_domain(p_domain text)
RETURNS TABLE (
  workspace_id uuid,
  commercial_name text,
  logo_url text,
  primary_color text,
  accent_color text,
  surface_color text,
  portal_title text,
  portal_welcome text,
  document_footer text,
  receipt_header text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT w.id,
         coalesce(nullif(b.commercial_name, ''), w.name) AS commercial_name,
         coalesce(b.logo_url, '') AS logo_url,
         coalesce(nullif(b.primary_color, ''), '#111827') AS primary_color,
         coalesce(nullif(b.accent_color, ''), '#2563eb') AS accent_color,
         coalesce(nullif(b.surface_color, ''), '#ffffff') AS surface_color,
         coalesce(b.portal_title, '') AS portal_title,
         coalesce(b.portal_welcome, '') AS portal_welcome,
         coalesce(b.document_footer, '') AS document_footer,
         coalesce(b.receipt_header, '') AS receipt_header
    FROM public.cf_workspace_domains d
    JOIN public.cf_workspaces w ON w.id = d.workspace_id
    LEFT JOIN public.cf_workspace_branding b ON b.workspace_id = w.id
   WHERE lower(d.domain) = lower(trim(coalesce(p_domain, '')))
     AND d.status = 'verified'
     AND d.ownership_verified = true
     AND d.ssl_status = 'issued'
     AND coalesce(w.admin_status, 'active') = 'active'
   LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.cf_resolve_workspace_domain(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_resolve_workspace_domain(text) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Resolução unificada de marca pelo Host
--    Ordem: parceiro/revendedor aprovado e ativo -> empresa cliente ativa.
--    Retorna jsonb com "scope" = 'partner' | 'workspace'.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cf_resolve_brand_for_host(p_domain text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_domain text := lower(trim(coalesce(p_domain, '')));
  v_partner jsonb;
  v_workspace jsonb;
BEGIN
  IF v_domain = '' THEN
    RETURN NULL;
  END IF;

  SELECT to_jsonb(x) INTO v_partner
    FROM (
      SELECT 'partner'::text AS scope,
             p.id AS partner_id,
             NULL::uuid AS workspace_id,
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
       WHERE lower(d.domain) = v_domain
         AND d.status = 'verified'
         AND d.ownership_verified = true
         AND d.ssl_status = 'issued'
         AND p.status = 'active'
         AND p.approval_status = 'approved'
       LIMIT 1
    ) x;

  IF v_partner IS NOT NULL THEN
    RETURN v_partner;
  END IF;

  SELECT to_jsonb(y) INTO v_workspace
    FROM (
      SELECT 'workspace'::text AS scope,
             NULL::uuid AS partner_id,
             w.id AS workspace_id,
             coalesce(nullif(b.commercial_name, ''), w.name) AS commercial_name,
             coalesce(b.logo_url, '') AS logo_url,
             ''::text AS favicon_url,
             coalesce(nullif(b.primary_color, ''), '#111827') AS primary_color,
             coalesce(nullif(b.accent_color, ''), '#2563eb') AS accent_color,
             coalesce(nullif(b.surface_color, ''), '#ffffff') AS surface_color,
             ''::text AS institutional_headline,
             ''::text AS institutional_text,
             ''::text AS plans_headline,
             coalesce(b.portal_title, '') AS portal_title,
             coalesce(b.portal_welcome, '') AS portal_welcome,
             coalesce(b.logo_url, '') AS portal_logo_url,
             ''::text AS email_sender_name,
             coalesce(b.document_footer, '') AS email_footer
        FROM public.cf_workspace_domains d
        JOIN public.cf_workspaces w ON w.id = d.workspace_id
        LEFT JOIN public.cf_workspace_branding b ON b.workspace_id = w.id
       WHERE lower(d.domain) = v_domain
         AND d.status = 'verified'
         AND d.ownership_verified = true
         AND d.ssl_status = 'issued'
         AND coalesce(w.admin_status, 'active') = 'active'
       LIMIT 1
    ) y;

  RETURN v_workspace;
END;
$$;

REVOKE ALL ON FUNCTION public.cf_resolve_brand_for_host(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_resolve_brand_for_host(text) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Inventário de saúde dos domínios (monitoramento / administração global)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cf_domain_health()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'partner_domains_total', (SELECT count(*) FROM public.cf_partner_domains),
    'partner_domains_live', (
      SELECT count(*) FROM public.cf_partner_domains
       WHERE status = 'verified' AND ownership_verified = true AND ssl_status = 'issued'
    ),
    'partner_domains_pending_ssl', (
      SELECT count(*) FROM public.cf_partner_domains
       WHERE ownership_verified = true AND ssl_status <> 'issued'
    ),
    'partner_domains_pending_dns', (
      SELECT count(*) FROM public.cf_partner_domains
       WHERE ownership_verified = false
    ),
    'workspace_domains_total', (SELECT count(*) FROM public.cf_workspace_domains),
    'workspace_domains_live', (
      SELECT count(*) FROM public.cf_workspace_domains
       WHERE status = 'verified' AND ownership_verified = true AND ssl_status = 'issued'
    ),
    'workspace_domains_pending_ssl', (
      SELECT count(*) FROM public.cf_workspace_domains
       WHERE ownership_verified = true AND ssl_status <> 'issued'
    ),
    'workspace_domains_pending_dns', (
      SELECT count(*) FROM public.cf_workspace_domains
       WHERE ownership_verified = false
    ),
    'checked_at', now()
  );
$$;

REVOKE ALL ON FUNCTION public.cf_domain_health() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cf_domain_health() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cf_domain_health() TO service_role;
