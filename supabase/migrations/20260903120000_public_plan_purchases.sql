-- Compra de plano antes da criação da conta (checkout público)
CREATE TABLE IF NOT EXISTS public.cf_plan_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid REFERENCES public.cf_platform_plans(id),
  plan_slug text NOT NULL DEFAULT '',
  plan_name text NOT NULL DEFAULT '',
  billing_type text NOT NULL DEFAULT 'monthly',
  amount_cents integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled','refunded','in_process')),
  mp_payment_id text,
  mp_external_reference text NOT NULL DEFAULT '',
  mp_status_detail text NOT NULL DEFAULT '',
  payer_name text NOT NULL DEFAULT '',
  payer_email text NOT NULL DEFAULT '',
  payer_cpf text NOT NULL DEFAULT '',
  pix_qr_code text NOT NULL DEFAULT '',
  pix_qr_code_base64 text NOT NULL DEFAULT '',
  pix_ticket_url text NOT NULL DEFAULT '',
  pix_expires_at timestamptz,
  access_token_hash text NOT NULL DEFAULT '',
  paid_at timestamptz,
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS cf_plan_purchases_mp_payment_uid ON public.cf_plan_purchases(mp_payment_id) WHERE mp_payment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS cf_plan_purchases_ext_ref_uid ON public.cf_plan_purchases(mp_external_reference) WHERE mp_external_reference <> '';
CREATE INDEX IF NOT EXISTS cf_plan_purchases_token_idx ON public.cf_plan_purchases(id, access_token_hash);
CREATE INDEX IF NOT EXISTS cf_plan_purchases_workspace_idx ON public.cf_plan_purchases(workspace_id);

GRANT ALL ON public.cf_plan_purchases TO service_role;
ALTER TABLE public.cf_plan_purchases ENABLE ROW LEVEL SECURITY;
-- Sem policies para anon/authenticated: o acesso é feito exclusivamente pelas APIs de servidor.
