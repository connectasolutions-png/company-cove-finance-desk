-- ETAPA 2 — Planos oficiais, assinaturas, pagamentos e checkout Mercado Pago
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS billing_type text NOT NULL DEFAULT 'monthly';
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS charge_limit integer;
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS trial_days integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS is_unlimited boolean NOT NULL DEFAULT false;

ALTER TABLE public.cf_workspace_subscriptions ADD COLUMN IF NOT EXISTS billing_type text NOT NULL DEFAULT 'monthly';
ALTER TABLE public.cf_workspace_subscriptions ADD COLUMN IF NOT EXISTS price_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_workspace_subscriptions ADD COLUMN IF NOT EXISTS next_due_at timestamptz;
ALTER TABLE public.cf_workspace_subscriptions ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE public.cf_workspace_subscriptions ADD COLUMN IF NOT EXISTS mp_payment_id text;
ALTER TABLE public.cf_workspace_subscriptions ADD COLUMN IF NOT EXISTS mp_external_reference text;
ALTER TABLE public.cf_workspace_subscriptions ADD COLUMN IF NOT EXISTS mp_status_detail text;
ALTER TABLE public.cf_workspace_subscriptions ADD COLUMN IF NOT EXISTS last_payment_id uuid;

CREATE TABLE IF NOT EXISTS public.cf_subscription_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.cf_workspace_subscriptions(id) ON DELETE SET NULL,
  plan_id uuid REFERENCES public.cf_platform_plans(id),
  plan_slug text NOT NULL DEFAULT '',
  plan_name text NOT NULL DEFAULT '',
  billing_type text NOT NULL DEFAULT 'monthly',
  amount_cents integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled','refunded','in_process')),
  mp_payment_id text,
  mp_external_reference text NOT NULL DEFAULT '',
  mp_status_detail text NOT NULL DEFAULT '',
  payer_email text NOT NULL DEFAULT '',
  pix_qr_code text NOT NULL DEFAULT '',
  pix_qr_code_base64 text NOT NULL DEFAULT '',
  pix_ticket_url text NOT NULL DEFAULT '',
  pix_expires_at timestamptz,
  paid_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cf_sub_payments_mp_payment_uid ON public.cf_subscription_payments(mp_payment_id) WHERE mp_payment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS cf_sub_payments_ext_ref_uid ON public.cf_subscription_payments(mp_external_reference) WHERE mp_external_reference <> '';
CREATE INDEX IF NOT EXISTS cf_sub_payments_workspace_idx ON public.cf_subscription_payments(workspace_id, created_at DESC);

GRANT SELECT ON public.cf_subscription_payments TO authenticated;
GRANT ALL ON public.cf_subscription_payments TO service_role;
ALTER TABLE public.cf_subscription_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cf_sub_payments_owner_read ON public.cf_subscription_payments;
CREATE POLICY cf_sub_payments_owner_read ON public.cf_subscription_payments FOR SELECT TO authenticated
  USING (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),'global_admin')));

DROP POLICY IF EXISTS platform_plans_public_read ON public.cf_platform_plans;
CREATE POLICY platform_plans_public_read ON public.cf_platform_plans FOR SELECT TO anon, authenticated USING (active = true);
GRANT SELECT ON public.cf_platform_plans TO anon;
CREATE UNIQUE INDEX IF NOT EXISTS cf_platform_plans_slug_uid ON public.cf_platform_plans(slug);

DROP POLICY IF EXISTS subscriptions_owner_read ON public.cf_workspace_subscriptions;
CREATE POLICY subscriptions_owner_read ON public.cf_workspace_subscriptions FOR SELECT TO authenticated
  USING (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),'global_admin')));
