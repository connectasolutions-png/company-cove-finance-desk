-- ETAPA 49 — Central de campanhas promocionais, descontos por plano e programa de indicação
-- Migração aditiva e idempotente: não altera preços oficiais, planos, limites nem assinaturas existentes.

-- 1. Campanhas promocionais globais
CREATE TABLE IF NOT EXISTS public.cf_promo_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  banner_title text NOT NULL DEFAULT '',
  promo_text text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  accent_color text NOT NULL DEFAULT '#2563eb',
  button_label text NOT NULL DEFAULT '',
  button_url text NOT NULL DEFAULT '',
  starts_at timestamptz,
  ends_at timestamptz,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','scheduled','active','paused','ended')),
  show_home boolean NOT NULL DEFAULT true,
  show_plans boolean NOT NULL DEFAULT true,
  show_plan_cards boolean NOT NULL DEFAULT true,
  banner_position text NOT NULL DEFAULT 'top'
    CHECK (banner_position IN ('top','plans','both')),
  priority integer NOT NULL DEFAULT 100,
  max_uses integer NOT NULL DEFAULT 0,
  used_count integer NOT NULL DEFAULT 0,
  allow_stacking boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_promo_campaigns_status_idx
  ON public.cf_promo_campaigns(status, starts_at, ends_at);

-- 2. Descontos individuais por plano dentro da campanha
CREATE TABLE IF NOT EXISTS public.cf_promo_campaign_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.cf_promo_campaigns(id) ON DELETE CASCADE,
  plan_slug text NOT NULL,
  participates boolean NOT NULL DEFAULT false,
  discount_type text NOT NULL DEFAULT 'percent'
    CHECK (discount_type IN ('percent','fixed')),
  discount_value integer NOT NULL DEFAULT 0,
  promo_text text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, plan_slug)
);
CREATE INDEX IF NOT EXISTS cf_promo_campaign_plans_campaign_idx
  ON public.cf_promo_campaign_plans(campaign_id);

-- 3. Regras gerais do programa de indicação (linha única)
CREATE TABLE IF NOT EXISTS public.cf_referral_program_settings (
  id text PRIMARY KEY DEFAULT 'default',
  enabled boolean NOT NULL DEFAULT false,
  client_area_enabled boolean NOT NULL DEFAULT true,
  reward_model text NOT NULL DEFAULT 'next_invoice_percent'
    CHECK (reward_model IN ('next_invoice_percent','fixed_credit','tiered_period','progressive')),
  reward_percent numeric(5,2) NOT NULL DEFAULT 0,
  reward_fixed_cents integer NOT NULL DEFAULT 0,
  reward_duration_days integer NOT NULL DEFAULT 30,
  reward_validity_days integer NOT NULL DEFAULT 90,
  reward_max_discount_pct numeric(5,2) NOT NULL DEFAULT 100,
  reward_plan_slugs text[] NOT NULL DEFAULT '{}',
  progressive_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  referred_discount_type text NOT NULL DEFAULT 'percent'
    CHECK (referred_discount_type IN ('percent','fixed')),
  referred_discount_value integer NOT NULL DEFAULT 0,
  referred_plan_slugs text[] NOT NULL DEFAULT '{}',
  referred_valid_until timestamptz,
  referred_first_purchase_only boolean NOT NULL DEFAULT true,
  referred_new_companies_only boolean NOT NULL DEFAULT true,
  referred_auto_apply boolean NOT NULL DEFAULT true,
  referred_promo_code text NOT NULL DEFAULT '',
  referred_max_uses integer NOT NULL DEFAULT 0,
  referred_used_count integer NOT NULL DEFAULT 0,
  max_referrals_per_campaign integer NOT NULL DEFAULT 0,
  allow_stacking boolean NOT NULL DEFAULT false,
  priority_order text[] NOT NULL DEFAULT '{campaign,referral_new_customer,referral_reward,manual_coupon}',
  reward_on_trial boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.cf_referral_program_settings (id) VALUES ('default')
  ON CONFLICT (id) DO NOTHING;

-- 4. Recompensas de indicação (ledger imutável de eventos financeiros promocionais)
CREATE TABLE IF NOT EXISTS public.cf_referral_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  referral_id uuid REFERENCES public.cf_referrals(id) ON DELETE SET NULL,
  campaign_id uuid REFERENCES public.cf_promo_campaigns(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'percent_next_invoice'
    CHECK (kind IN ('percent_next_invoice','fixed_credit','tiered_period','progressive')),
  percent numeric(5,2) NOT NULL DEFAULT 0,
  amount_cents integer NOT NULL DEFAULT 0,
  duration_days integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','available','applied','cancelled','reversed')),
  note text NOT NULL DEFAULT '',
  expires_at timestamptz,
  applied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_referral_rewards_ws_idx
  ON public.cf_referral_rewards(workspace_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cf_referral_rewards_referral_kind_uid
  ON public.cf_referral_rewards(referral_id, kind) WHERE referral_id IS NOT NULL;

-- 5. Utilização de benefícios promocionais (idempotente por compra)
CREATE TABLE IF NOT EXISTS public.cf_promo_benefit_uses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  purchase_id uuid REFERENCES public.cf_plan_purchases(id) ON DELETE SET NULL,
  payment_id uuid,
  campaign_id uuid REFERENCES public.cf_promo_campaigns(id) ON DELETE SET NULL,
  referral_id uuid REFERENCES public.cf_referrals(id) ON DELETE SET NULL,
  benefit_type text NOT NULL DEFAULT 'none'
    CHECK (benefit_type IN ('campaign','referral_new_customer','manual_coupon','partner_offer','none')),
  benefit_label text NOT NULL DEFAULT '',
  plan_slug text NOT NULL DEFAULT '',
  original_amount_cents integer NOT NULL DEFAULT 0,
  discount_cents integer NOT NULL DEFAULT 0,
  final_amount_cents integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved','applied','cancelled','refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cf_promo_benefit_uses_purchase_uid
  ON public.cf_promo_benefit_uses(purchase_id) WHERE purchase_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS cf_promo_benefit_uses_campaign_idx
  ON public.cf_promo_benefit_uses(campaign_id, status);

-- 6. Avisos promocionais configuráveis
CREATE TABLE IF NOT EXISTS public.cf_promo_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  accent_color text NOT NULL DEFAULT '#2563eb',
  button_label text NOT NULL DEFAULT '',
  button_url text NOT NULL DEFAULT '',
  audience text NOT NULL DEFAULT 'public'
    CHECK (audience IN ('public','authenticated','both')),
  pages text[] NOT NULL DEFAULT '{home}',
  campaign_id uuid REFERENCES public.cf_promo_campaigns(id) ON DELETE SET NULL,
  referral_program boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_promo_notices_active_idx
  ON public.cf_promo_notices(is_active, audience);

-- 7. Ampliação aditiva de cf_referrals (estados do ciclo de vida e origem)
ALTER TABLE public.cf_referrals
  ADD COLUMN IF NOT EXISTS lifecycle_status text NOT NULL DEFAULT 'visitor_identified',
  ADD COLUMN IF NOT EXISTS campaign_id uuid REFERENCES public.cf_promo_campaigns(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS referred_plan_slug text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS referred_document text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS referred_discount_type text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS referred_discount_value integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS referred_discount_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS reward_released_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS cf_referrals_lifecycle_idx
  ON public.cf_referrals(lifecycle_status, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_referrals_document_idx
  ON public.cf_referrals(referred_document) WHERE referred_document <> '';

-- 8. Ampliação aditiva de cf_plan_purchases (benefício aplicado no checkout)
ALTER TABLE public.cf_plan_purchases
  ADD COLUMN IF NOT EXISTS campaign_id uuid REFERENCES public.cf_promo_campaigns(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS benefit_type text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS benefit_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS referral_id uuid REFERENCES public.cf_referrals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS original_amount_cents integer NOT NULL DEFAULT 0;

-- 9. RLS — tabelas promocionais são acessadas exclusivamente pelo backend (service_role)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_promo_campaigns','cf_promo_campaign_plans','cf_referral_program_settings',
    'cf_referral_rewards','cf_promo_benefit_uses','cf_promo_notices'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- 10. Permissões administrativas na matriz central (somente Administrador Geral)
INSERT INTO public.cf_feature_catalog (feature_key, category, label, description, is_active, is_special, sort_order)
VALUES
  ('adm_campaigns', 'Administração', 'Administrar campanhas', 'Criar, editar, ativar, pausar e encerrar campanhas promocionais globais.', true, true, 900),
  ('adm_referral_rules', 'Administração', 'Administrar regras de indicação', 'Configurar modelos de recompensa e regras do programa de indicação.', true, true, 901),
  ('adm_campaign_reports', 'Administração', 'Relatórios de campanhas', 'Visualizar relatórios de campanhas, descontos e indicações.', true, true, 902),
  ('adm_referral_view', 'Administração', 'Visualizar indicações', 'Consultar indicações, atribuições e situação de cada conversão.', true, true, 903),
  ('adm_rewards_view', 'Administração', 'Consultar recompensas', 'Consultar recompensas acumuladas, liberadas e revertidas.', true, true, 904),
  ('adm_promo_notices', 'Administração', 'Gerenciar avisos promocionais', 'Configurar banners e avisos promocionais públicos e autenticados.', true, true, 905)
ON CONFLICT (feature_key) DO NOTHING;

INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT p.slug, f.feature_key, 'admin_only'
FROM public.cf_platform_plans p
CROSS JOIN (VALUES
  ('adm_campaigns'),('adm_referral_rules'),('adm_campaign_reports'),
  ('adm_referral_view'),('adm_rewards_view'),('adm_promo_notices')
) AS f(feature_key)
ON CONFLICT DO NOTHING;

-- reexecutar (corrigida a coluna category obrigatória em cf_feature_catalog)
