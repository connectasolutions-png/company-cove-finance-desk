-- ETAPA 44 — Homologação das integrações e dos fluxos financeiros
-- Migração aditiva: não altera dados existentes nem regras comerciais.

-- 1) Identificação da conta recebedora (collector_id) do Mercado Pago.
--    Permite validar no servidor que o pagamento foi recebido pela conta correta.
ALTER TABLE public.cf_mp_credentials
  ADD COLUMN IF NOT EXISTS mp_user_id text NOT NULL DEFAULT '';
ALTER TABLE public.cf_platform_mp_credentials
  ADD COLUMN IF NOT EXISTS mp_user_id text NOT NULL DEFAULT '';

-- 2) Registro de estornos/reembolsos solicitados pelo painel (auditoria e idempotência).
CREATE TABLE IF NOT EXISTS public.cf_mp_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  mp_payment_id text NOT NULL DEFAULT '',
  mp_refund_id text NOT NULL DEFAULT '',
  amount_cents integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  idempotency_key text NOT NULL DEFAULT '',
  requested_by uuid,
  error_detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cf_mp_refunds_idempotency_uidx
  ON public.cf_mp_refunds (workspace_id, idempotency_key)
  WHERE idempotency_key <> '';
CREATE INDEX IF NOT EXISTS cf_mp_refunds_charge_idx
  ON public.cf_mp_refunds (workspace_id, charge_id, created_at DESC);
GRANT ALL ON public.cf_mp_refunds TO service_role;
ALTER TABLE public.cf_mp_refunds ENABLE ROW LEVEL SECURITY;
