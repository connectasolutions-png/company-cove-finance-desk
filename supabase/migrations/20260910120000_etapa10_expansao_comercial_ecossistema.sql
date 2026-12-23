-- ETAPA 10 — Expansão comercial e ecossistema Connect Finance
-- Migração aditiva: programa de indicação, cupons e campanhas, histórico de
-- assinaturas, white label (identidade + domínio próprio) e idempotência/versão da API.
-- Não altera preços, limites ou planos oficiais e não realiza cobranças.

-- 1. Configurações comerciais da plataforma (benefícios desativados por padrão)
CREATE TABLE IF NOT EXISTS public.cf_platform_commercial_settings (
  id text PRIMARY KEY DEFAULT 'commercial',
  referral_program_enabled boolean NOT NULL DEFAULT false,
  referral_commission_pct numeric(5,2) NOT NULL DEFAULT 0,
  referral_benefit_days integer NOT NULL DEFAULT 0,
  referral_benefit_cents integer NOT NULL DEFAULT 0,
  referral_rules text NOT NULL DEFAULT '',
  coupons_enabled boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.cf_platform_commercial_settings (id) VALUES ('commercial')
  ON CONFLICT (id) DO NOTHING;

-- 2. Código de indicação por empresa
CREATE TABLE IF NOT EXISTS public.cf_referral_codes (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Registro de indicados e conversão
CREATE TABLE IF NOT EXISTS public.cf_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  referral_code text NOT NULL,
  referred_email text NOT NULL DEFAULT '',
  referred_workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  referred_purchase_id uuid REFERENCES public.cf_plan_purchases(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'registered'
    CHECK (status IN ('registered','checkout_started','converted','expired','blocked')),
  fraud_flag boolean NOT NULL DEFAULT false,
  fraud_reason text NOT NULL DEFAULT '',
  converted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cf_referrals_purchase_uid
  ON public.cf_referrals(referred_purchase_id) WHERE referred_purchase_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS cf_referrals_referrer_idx
  ON public.cf_referrals(referrer_workspace_id, created_at DESC);

-- 4. Histórico de benefícios de indicação
CREATE TABLE IF NOT EXISTS public.cf_referral_benefits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  referral_id uuid REFERENCES public.cf_referrals(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'credit'
    CHECK (kind IN ('credit','commission','discount_days','manual')),
  amount_cents integer NOT NULL DEFAULT 0,
  days integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','applied','cancelled')),
  note text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz
);
CREATE INDEX IF NOT EXISTS cf_referral_benefits_ws_idx
  ON public.cf_referral_benefits(workspace_id, created_at DESC);

-- 5. Campanhas promocionais e cupons
CREATE TABLE IF NOT EXISTS public.cf_coupon_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cf_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid REFERENCES public.cf_coupon_campaigns(id) ON DELETE SET NULL,
  code text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  discount_type text NOT NULL DEFAULT 'percent'
    CHECK (discount_type IN ('percent','fixed')),
  discount_value integer NOT NULL DEFAULT 0,
  plan_slugs text[] NOT NULL DEFAULT '{}',
  billing_types text[] NOT NULL DEFAULT '{}',
  max_uses integer NOT NULL DEFAULT 0,
  max_uses_per_workspace integer NOT NULL DEFAULT 1,
  used_count integer NOT NULL DEFAULT 0,
  valid_from timestamptz,
  valid_until timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_coupons_active_idx ON public.cf_coupons(is_active, valid_until);

CREATE TABLE IF NOT EXISTS public.cf_coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.cf_coupons(id) ON DELETE CASCADE,
  coupon_code text NOT NULL,
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  purchase_id uuid REFERENCES public.cf_plan_purchases(id) ON DELETE SET NULL,
  payment_id uuid REFERENCES public.cf_subscription_payments(id) ON DELETE SET NULL,
  payer_email text NOT NULL DEFAULT '',
  original_amount_cents integer NOT NULL DEFAULT 0,
  discount_cents integer NOT NULL DEFAULT 0,
  final_amount_cents integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved','applied','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS cf_coupon_redemptions_purchase_uid
  ON public.cf_coupon_redemptions(purchase_id) WHERE purchase_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS cf_coupon_redemptions_payment_uid
  ON public.cf_coupon_redemptions(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS cf_coupon_redemptions_coupon_idx
  ON public.cf_coupon_redemptions(coupon_id, created_at DESC);

-- 6. Campos de cupom/indicação nas compras e pagamentos existentes
ALTER TABLE public.cf_plan_purchases ADD COLUMN IF NOT EXISTS coupon_id uuid;
ALTER TABLE public.cf_plan_purchases ADD COLUMN IF NOT EXISTS coupon_code text NOT NULL DEFAULT '';
ALTER TABLE public.cf_plan_purchases ADD COLUMN IF NOT EXISTS discount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_plan_purchases ADD COLUMN IF NOT EXISTS referral_code text NOT NULL DEFAULT '';
ALTER TABLE public.cf_subscription_payments ADD COLUMN IF NOT EXISTS coupon_id uuid;
ALTER TABLE public.cf_subscription_payments ADD COLUMN IF NOT EXISTS coupon_code text NOT NULL DEFAULT '';
ALTER TABLE public.cf_subscription_payments ADD COLUMN IF NOT EXISTS discount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_subscription_payments ADD COLUMN IF NOT EXISTS original_amount_cents integer NOT NULL DEFAULT 0;

-- 7. Histórico comercial da assinatura (compra, upgrade, downgrade, renovação, cancelamento)
CREATE TABLE IF NOT EXISTS public.cf_subscription_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  event_type text NOT NULL
    CHECK (event_type IN ('purchase','upgrade','downgrade','renewal','cancellation','reactivation','checkout_abandoned','checkout_recovered','payment_failed','payment_approved','limit_warning')),
  from_plan_slug text NOT NULL DEFAULT '',
  to_plan_slug text NOT NULL DEFAULT '',
  amount_cents integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_subscription_events_ws_idx
  ON public.cf_subscription_events(workspace_id, created_at DESC);

-- 8. White label: identidade visual por empresa
CREATE TABLE IF NOT EXISTS public.cf_workspace_branding (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  commercial_name text NOT NULL DEFAULT '',
  logo_url text NOT NULL DEFAULT '',
  primary_color text NOT NULL DEFAULT '#111827',
  accent_color text NOT NULL DEFAULT '#2563eb',
  surface_color text NOT NULL DEFAULT '#ffffff',
  portal_title text NOT NULL DEFAULT '',
  portal_welcome text NOT NULL DEFAULT '',
  document_footer text NOT NULL DEFAULT '',
  message_signature text NOT NULL DEFAULT '',
  receipt_header text NOT NULL DEFAULT '',
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 9. Domínio próprio (validação DNS, SSL e propriedade)
CREATE TABLE IF NOT EXISTS public.cf_workspace_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  domain text NOT NULL,
  verification_token text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','verified','failed','disabled')),
  ssl_status text NOT NULL DEFAULT 'not_configured'
    CHECK (ssl_status IN ('not_configured','pending','issued','failed')),
  ownership_verified boolean NOT NULL DEFAULT false,
  last_checked_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (domain)
);
CREATE INDEX IF NOT EXISTS cf_workspace_domains_ws_idx
  ON public.cf_workspace_domains(workspace_id, created_at DESC);

-- 10. API: versão por chave e idempotência de requisições
ALTER TABLE public.cf_api_keys ADD COLUMN IF NOT EXISTS api_version text NOT NULL DEFAULT 'v1';

CREATE TABLE IF NOT EXISTS public.cf_api_idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  api_key_id uuid REFERENCES public.cf_api_keys(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  method text NOT NULL DEFAULT '',
  path text NOT NULL DEFAULT '',
  status_code integer NOT NULL DEFAULT 0,
  response_body jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.cf_api_versions (
  version text PRIMARY KEY,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','deprecated','sunset')),
  changelog text NOT NULL DEFAULT '',
  released_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.cf_api_versions (version, status, changelog) VALUES
  ('v1', 'active', 'Versão estável: clientes, cobranças, lançamentos, resumo, webhooks assinados, rate limit e idempotência.')
  ON CONFLICT (version) DO NOTHING;

-- 11. RLS
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_referral_codes','cf_referral_benefits','cf_coupon_redemptions',
    'cf_subscription_events','cf_workspace_branding','cf_workspace_domains','cf_api_idempotency_keys'
  ]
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

  -- cf_referrals usa referrer_workspace_id (não workspace_id)
  ALTER TABLE public.cf_referrals ENABLE ROW LEVEL SECURITY;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.cf_referrals TO authenticated;
  GRANT ALL ON public.cf_referrals TO service_role;
  DROP POLICY IF EXISTS cf_referrals_member_all ON public.cf_referrals;
  CREATE POLICY cf_referrals_member_all ON public.cf_referrals FOR ALL TO authenticated
    USING (
      referrer_workspace_id IN (SELECT public.cf_user_workspace_ids())
      OR referred_workspace_id IN (SELECT public.cf_user_workspace_ids())
      OR (SELECT public.has_role((select auth.uid()),'global_admin'))
    )
    WITH CHECK (
      referrer_workspace_id IN (SELECT public.cf_user_workspace_ids())
      OR (SELECT public.has_role((select auth.uid()),'global_admin'))
    );

  FOREACH t IN ARRAY ARRAY[
    'cf_platform_commercial_settings','cf_coupon_campaigns','cf_coupons','cf_api_versions'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_global_admin', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING ((SELECT public.has_role((select auth.uid()),''global_admin''))) WITH CHECK ((SELECT public.has_role((select auth.uid()),''global_admin'')))',
      t || '_global_admin', t
    );
  END LOOP;
END $$;
