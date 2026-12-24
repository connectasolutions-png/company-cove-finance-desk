-- ETAPA 43 — Revisão completa da matriz de planos e permissões.
-- Migração aditiva e idempotente. Não altera preços, limites oficiais, trial ou regras comerciais.
-- 1) Completa a matriz cf_plan_features para todos os planos oficiais x recursos do catálogo
--    (o que não foi definido pelo administrador entra como 'blocked' — nunca liberado por suposição).
-- 2) Garante que o plano Vitalício (billing_type = 'lifetime') nunca tenha cobrança recorrente.
-- 3) Valida no banco que permissões individuais só existam para membros da própria empresa.
-- 4) Reafirma RLS nas seis tabelas da matriz.

-- 1) Matriz completa: todos os planos oficiais x todos os recursos ativos do catálogo.
INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT p.plan_slug, c.feature_key, 'blocked'
FROM (VALUES ('gratuito'),('basico'),('pro'),('business'),('vitalicio')) AS p(plan_slug)
CROSS JOIN public.cf_feature_catalog c
WHERE c.is_active = true
ON CONFLICT (plan_slug, feature_key) DO NOTHING;

-- 2) Vitalício nunca recebe cobrança recorrente: normaliza assinaturas lifetime existentes
--    (apenas campos de recorrência; não altera preço, plano, status ou datas de início).
UPDATE public.cf_workspace_subscriptions
SET next_due_at = NULL,
    ends_at = NULL,
    updated_at = now()
WHERE billing_type = 'lifetime'
  AND (next_due_at IS NOT NULL OR ends_at IS NOT NULL);

-- Trigger: qualquer gravação de assinatura lifetime com recorrência é normalizada.
CREATE OR REPLACE FUNCTION public.cf_enforce_lifetime_no_recurrence()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.billing_type = 'lifetime' THEN
    NEW.next_due_at := NULL;
    NEW.ends_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cf_workspace_subscriptions_lifetime_guard ON public.cf_workspace_subscriptions;
CREATE TRIGGER cf_workspace_subscriptions_lifetime_guard
  BEFORE INSERT OR UPDATE ON public.cf_workspace_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.cf_enforce_lifetime_no_recurrence();

-- 3) Permissão individual só é aceita para usuário vinculado à mesma empresa.
CREATE OR REPLACE FUNCTION public.cf_validate_member_feature_permission()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.cf_workspace_members m
    WHERE m.workspace_id = NEW.workspace_id
      AND m.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'Usuário não pertence à empresa informada.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cf_member_feature_permissions_member_guard ON public.cf_member_feature_permissions;
CREATE TRIGGER cf_member_feature_permissions_member_guard
  BEFORE INSERT OR UPDATE ON public.cf_member_feature_permissions
  FOR EACH ROW
  EXECUTE FUNCTION public.cf_validate_member_feature_permission();

-- 4) Índice de apoio para consulta de overrides vigentes por empresa.
CREATE INDEX IF NOT EXISTS cf_ws_feature_overrides_ws_expires_idx
  ON public.cf_workspace_feature_overrides(workspace_id, expires_at);

-- 5) Marca de parceiro por domínio: exige autorização expressa de White Label
--    (white_label_approved = true), além de domínio verificado, propriedade confirmada e SSL emitido.
--    Sem isso, nenhuma marca de parceiro é servida por suposição.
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
         AND p.white_label_approved = true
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

-- 6) Reafirma RLS habilitada nas seis tabelas da matriz (idempotente).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_feature_catalog','cf_plan_features','cf_workspace_feature_overrides',
    'cf_workspace_limit_overrides','cf_member_feature_permissions','cf_feature_change_log'
  ] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    END IF;
  END LOOP;
END $$;
