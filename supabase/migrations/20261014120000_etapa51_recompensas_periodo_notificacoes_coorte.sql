-- ETAPA 51 — Recompensa de período (Modelo C) em várias faturas, notificações de recompensa e histórico de aplicações
-- Migração aditiva e idempotente: não altera preços oficiais, planos, limites nem assinaturas existentes.

-- 1. Recompensas: controle de múltiplas aplicações (Modelo C — desconto por período)
ALTER TABLE public.cf_referral_rewards
  ADD COLUMN IF NOT EXISTS uses_total integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS uses_remaining integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS period_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_applied_at timestamptz,
  ADD COLUMN IF NOT EXISTS applications_count integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS cf_referral_rewards_period_idx
  ON public.cf_referral_rewards(workspace_id, status, period_ends_at);

-- 2. Histórico de aplicações da recompensa em cada mensalidade (pagamento em que foi usada)
CREATE TABLE IF NOT EXISTS public.cf_referral_reward_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reward_id uuid NOT NULL REFERENCES public.cf_referral_rewards(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  payment_id uuid REFERENCES public.cf_subscription_payments(id) ON DELETE SET NULL,
  plan_slug text NOT NULL DEFAULT '',
  percent integer NOT NULL DEFAULT 0,
  original_amount_cents integer NOT NULL DEFAULT 0,
  discount_cents integer NOT NULL DEFAULT 0,
  final_amount_cents integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('applied','reversed')),
  note text NOT NULL DEFAULT '',
  applied_at timestamptz NOT NULL DEFAULT now(),
  reversed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cf_reward_applications_payment_uid
  ON public.cf_referral_reward_applications(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS cf_reward_applications_reward_idx
  ON public.cf_referral_reward_applications(reward_id, applied_at DESC);
CREATE INDEX IF NOT EXISTS cf_reward_applications_workspace_idx
  ON public.cf_referral_reward_applications(workspace_id, applied_at DESC);

-- 3. Registro de notificações de recompensa (e-mail / WhatsApp) com deduplicação
CREATE TABLE IF NOT EXISTS public.cf_reward_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reward_id uuid REFERENCES public.cf_referral_rewards(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'reward_applied' CHECK (kind IN ('reward_released','reward_applied','reward_expiring')),
  channel text NOT NULL DEFAULT 'email' CHECK (channel IN ('email','whatsapp')),
  dedupe_key text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','failed','skipped')),
  detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cf_reward_notifications_dedupe_uid
  ON public.cf_reward_notifications(dedupe_key, channel) WHERE dedupe_key <> '';
CREATE INDEX IF NOT EXISTS cf_reward_notifications_workspace_idx
  ON public.cf_reward_notifications(workspace_id, created_at DESC);

-- 4. Eventos de indicação: aceita o evento de encerramento do período da recompensa (Modelo C)
ALTER TABLE public.cf_referral_events DROP CONSTRAINT IF EXISTS cf_referral_events_event_check;
ALTER TABLE public.cf_referral_events
  ADD CONSTRAINT cf_referral_events_event_check
  CHECK (event IN ('visitor_identified','signup_started','purchase_pending','awaiting_confirmation','approved','reward_released','rejected','cancelled','refunded','reward_applied','reward_expired','reward_period_ended'));

-- 5. RLS — tabelas acessadas exclusivamente pelo backend (service_role)
ALTER TABLE public.cf_referral_reward_applications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_referral_reward_applications FROM anon, authenticated;
GRANT ALL ON public.cf_referral_reward_applications TO service_role;

ALTER TABLE public.cf_reward_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_reward_notifications FROM anon, authenticated;
GRANT ALL ON public.cf_reward_notifications TO service_role;
