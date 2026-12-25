-- ETAPA 50 — Aplicação efetiva das recompensas de indicação, ciclo de vida completo e manutenção promocional
-- Migração aditiva e idempotente: não altera preços oficiais, planos, limites nem assinaturas existentes.

-- 1. Recompensas: vínculo com o pagamento em que foram aplicadas
ALTER TABLE public.cf_referral_rewards
  ADD COLUMN IF NOT EXISTS applied_payment_id uuid,
  ADD COLUMN IF NOT EXISTS applied_plan_slug text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS expired_at timestamptz;
CREATE INDEX IF NOT EXISTS cf_referral_rewards_applied_payment_idx
  ON public.cf_referral_rewards(applied_payment_id) WHERE applied_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS cf_referral_rewards_status_idx
  ON public.cf_referral_rewards(workspace_id, status, expires_at);

-- 2. Pagamentos de assinatura: benefício aplicado (campanha, indicação, cupom ou recompensa)
ALTER TABLE public.cf_subscription_payments
  ADD COLUMN IF NOT EXISTS reward_id uuid REFERENCES public.cf_referral_rewards(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS referral_id uuid REFERENCES public.cf_referrals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS benefit_type text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS benefit_label text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS cf_sub_payments_reward_idx
  ON public.cf_subscription_payments(reward_id) WHERE reward_id IS NOT NULL;

-- 3. Indicações: vínculo com pagamento de assinatura e token de visitante (funil inicial)
ALTER TABLE public.cf_referrals
  ADD COLUMN IF NOT EXISTS referred_subscription_payment_id uuid REFERENCES public.cf_subscription_payments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS visitor_token text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS signup_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS visitor_identified_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS cf_referrals_sub_payment_uid
  ON public.cf_referrals(referred_subscription_payment_id) WHERE referred_subscription_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS cf_referrals_visitor_idx
  ON public.cf_referrals(visitor_token) WHERE visitor_token <> '';

-- 4. Eventos do funil de indicação (auditoria do ciclo de vida)
CREATE TABLE IF NOT EXISTS public.cf_referral_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_id uuid REFERENCES public.cf_referrals(id) ON DELETE CASCADE,
  referral_code text NOT NULL DEFAULT '',
  event text NOT NULL DEFAULT 'visitor_identified'
    CHECK (event IN ('visitor_identified','signup_started','purchase_pending','awaiting_confirmation','approved','reward_released','rejected','cancelled','refunded','reward_applied','reward_expired')),
  detail text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_referral_events_referral_idx
  ON public.cf_referral_events(referral_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_referral_events_code_idx
  ON public.cf_referral_events(referral_code, event, created_at DESC);

-- 5. RLS — eventos de indicação acessados exclusivamente pelo backend (service_role)
ALTER TABLE public.cf_referral_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_referral_events FROM anon, authenticated;
GRANT ALL ON public.cf_referral_events TO service_role;

-- 5b. Utilização de benefícios: aceita recompensa de indicação e é única por pagamento de assinatura
ALTER TABLE public.cf_promo_benefit_uses DROP CONSTRAINT IF EXISTS cf_promo_benefit_uses_benefit_type_check;
ALTER TABLE public.cf_promo_benefit_uses
  ADD CONSTRAINT cf_promo_benefit_uses_benefit_type_check
  CHECK (benefit_type IN ('campaign','referral_new_customer','referral_reward','manual_coupon','partner_offer','none'));
CREATE UNIQUE INDEX IF NOT EXISTS cf_promo_benefit_uses_payment_uid
  ON public.cf_promo_benefit_uses(payment_id) WHERE payment_id IS NOT NULL;

-- 6. Permissões administrativas na matriz central (somente Administrador Geral)
INSERT INTO public.cf_feature_catalog (feature_key, category, label, description, is_active, is_special, sort_order)
VALUES
  ('adm_rewards_apply', 'Administração', 'Aplicar recompensas de indicação', 'Aplicar, liberar, expirar e reverter recompensas de indicação nas mensalidades.', true, true, 906)
ON CONFLICT (feature_key) DO NOTHING;

INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT p.slug, 'adm_rewards_apply', 'admin_only'
FROM public.cf_platform_plans p
ON CONFLICT DO NOTHING;
