-- FASE 52 — Robustez do PIX, conciliação automática e segurança financeira.
-- Migração aditiva e idempotente: não altera dados existentes nem regras comerciais.

-- 1) Configuração de expiração PIX e antifraude por empresa
CREATE TABLE IF NOT EXISTS public.cf_pix_settings (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  expiration_minutes integer NOT NULL DEFAULT 30 CHECK (expiration_minutes BETWEEN 5 AND 1440),
  allow_regeneration boolean NOT NULL DEFAULT true,
  max_regenerations integer NOT NULL DEFAULT 3 CHECK (max_regenerations BETWEEN 0 AND 20),
  auto_reconcile_enabled boolean NOT NULL DEFAULT true,
  reconcile_interval_minutes integer NOT NULL DEFAULT 15 CHECK (reconcile_interval_minutes BETWEEN 5 AND 1440),
  antifraud_enabled boolean NOT NULL DEFAULT true,
  max_charges_per_client_day integer NOT NULL DEFAULT 20 CHECK (max_charges_per_client_day >= 0),
  max_amount_cents_per_client_day bigint NOT NULL DEFAULT 5000000 CHECK (max_amount_cents_per_client_day >= 0),
  max_pix_attempts_per_hour integer NOT NULL DEFAULT 30 CHECK (max_pix_attempts_per_hour >= 0),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_pix_settings TO service_role;
ALTER TABLE public.cf_pix_settings ENABLE ROW LEVEL SECURITY;

-- 2) Histórico de QR Codes PIX emitidos (regeneração preserva os anteriores)
CREATE TABLE IF NOT EXISTS public.cf_pix_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid NOT NULL REFERENCES public.cf_charges(id) ON DELETE CASCADE,
  mp_payment_id text NOT NULL DEFAULT '',
  mp_external_reference text NOT NULL DEFAULT '',
  qr_code text NOT NULL DEFAULT '',
  qr_code_base64 text NOT NULL DEFAULT '',
  ticket_url text NOT NULL DEFAULT '',
  amount_cents bigint NOT NULL DEFAULT 0,
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','replaced','paid','cancelled')),
  replaced_by uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_pix_codes_charge_idx ON public.cf_pix_codes(charge_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_pix_codes_ws_status_idx ON public.cf_pix_codes(workspace_id, status, expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS cf_pix_codes_mp_payment_uidx ON public.cf_pix_codes(mp_payment_id) WHERE mp_payment_id <> '';
GRANT ALL ON public.cf_pix_codes TO service_role;
ALTER TABLE public.cf_pix_codes ENABLE ROW LEVEL SECURITY;

-- 3) Conciliação automática PIX: estado por cobrança (backoff, tentativas, origem)
CREATE TABLE IF NOT EXISTS public.cf_pix_reconciliation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid NOT NULL REFERENCES public.cf_charges(id) ON DELETE CASCADE,
  mp_payment_id text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','checking','confirmed','expired','divergent','failed','closed')),
  attempts integer NOT NULL DEFAULT 0,
  next_check_at timestamptz NOT NULL DEFAULT now(),
  last_checked_at timestamptz,
  last_mp_status text NOT NULL DEFAULT '',
  last_mp_status_detail text NOT NULL DEFAULT '',
  last_error text NOT NULL DEFAULT '',
  confirmed_source text NOT NULL DEFAULT '',
  confirmed_at timestamptz,
  recovered boolean NOT NULL DEFAULT false,
  divergence_kind text NOT NULL DEFAULT '',
  divergence_detail text NOT NULL DEFAULT '',
  locked_by text NOT NULL DEFAULT '',
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (charge_id)
);
CREATE INDEX IF NOT EXISTS cf_pix_recon_due_idx ON public.cf_pix_reconciliation(status, next_check_at);
CREATE INDEX IF NOT EXISTS cf_pix_recon_ws_idx ON public.cf_pix_reconciliation(workspace_id, status, updated_at DESC);
GRANT ALL ON public.cf_pix_reconciliation TO service_role;
ALTER TABLE public.cf_pix_reconciliation ENABLE ROW LEVEL SECURITY;

-- 4) Histórico imutável de eventos financeiros (append-only)
CREATE TABLE IF NOT EXISTS public.cf_financial_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  mp_payment_id text NOT NULL DEFAULT '',
  event_type text NOT NULL,
  source text NOT NULL DEFAULT '',
  actor_user_id uuid,
  amount_cents bigint NOT NULL DEFAULT 0,
  previous_status text NOT NULL DEFAULT '',
  new_status text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_fin_events_ws_idx ON public.cf_financial_events(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_fin_events_charge_idx ON public.cf_financial_events(charge_id, created_at DESC);
GRANT ALL ON public.cf_financial_events TO service_role;
ALTER TABLE public.cf_financial_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.cf_financial_events_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'cf_financial_events é um histórico imutável (append-only).';
END;
$$;
DROP TRIGGER IF EXISTS cf_financial_events_no_update ON public.cf_financial_events;
CREATE TRIGGER cf_financial_events_no_update
  BEFORE UPDATE ON public.cf_financial_events
  FOR EACH ROW EXECUTE FUNCTION public.cf_financial_events_immutable();

-- 5) Taxas e liquidação informadas pelo PSP (dados oficiais x estimativa)
ALTER TABLE public.cf_charges
  ADD COLUMN IF NOT EXISTS mp_fee_cents bigint,
  ADD COLUMN IF NOT EXISTS mp_net_amount_cents bigint,
  ADD COLUMN IF NOT EXISTS mp_fee_source text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS mp_settlement_date date,
  ADD COLUMN IF NOT EXISTS mp_payment_method_detail text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pix_regeneration_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pix_last_regenerated_at timestamptz,
  ADD COLUMN IF NOT EXISTS confirmed_source text NOT NULL DEFAULT '';

-- 6) Antifraude: regras, bloqueios e alertas
CREATE TABLE IF NOT EXISTS public.cf_antifraud_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  scope text NOT NULL DEFAULT 'client' CHECK (scope IN ('client','email','cpf','phone','workspace')),
  target_key text NOT NULL,
  target_label text NOT NULL DEFAULT '',
  reason text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','released')),
  created_by uuid,
  created_by_name text NOT NULL DEFAULT '',
  released_by uuid,
  released_at timestamptz,
  release_reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_antifraud_blocks_ws_idx ON public.cf_antifraud_blocks(workspace_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cf_antifraud_blocks_active_uidx ON public.cf_antifraud_blocks(workspace_id, scope, target_key) WHERE status = 'active';
GRANT ALL ON public.cf_antifraud_blocks TO service_role;
ALTER TABLE public.cf_antifraud_blocks ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.cf_antifraud_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  rule_key text NOT NULL,
  severity text NOT NULL DEFAULT 'warn' CHECK (severity IN ('info','warn','critical')),
  action_taken text NOT NULL DEFAULT 'flagged' CHECK (action_taken IN ('flagged','blocked','review')),
  message text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed','dismissed','blocked')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_antifraud_alerts_ws_idx ON public.cf_antifraud_alerts(workspace_id, status, created_at DESC);
GRANT ALL ON public.cf_antifraud_alerts TO service_role;
ALTER TABLE public.cf_antifraud_alerts ENABLE ROW LEVEL SECURITY;

-- 7) Disputas e contestações
CREATE TABLE IF NOT EXISTS public.cf_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  mp_payment_id text NOT NULL DEFAULT '',
  mp_dispute_id text NOT NULL DEFAULT '',
  amount_cents bigint NOT NULL DEFAULT 0,
  reason text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_review','evidence_submitted','won','lost','cancelled')),
  due_at timestamptz,
  owner_user_id uuid,
  owner_name text NOT NULL DEFAULT '',
  resolution_note text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','mercadopago')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_disputes_ws_idx ON public.cf_disputes(workspace_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cf_disputes_mp_uidx ON public.cf_disputes(workspace_id, mp_dispute_id) WHERE mp_dispute_id <> '';
GRANT ALL ON public.cf_disputes TO service_role;
ALTER TABLE public.cf_disputes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.cf_dispute_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  dispute_id uuid NOT NULL REFERENCES public.cf_disputes(id) ON DELETE CASCADE,
  actor_user_id uuid,
  actor_name text NOT NULL DEFAULT '',
  event_type text NOT NULL DEFAULT 'note',
  message text NOT NULL DEFAULT '',
  attachment_name text NOT NULL DEFAULT '',
  attachment_url text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_dispute_events_idx ON public.cf_dispute_events(dispute_id, created_at DESC);
GRANT ALL ON public.cf_dispute_events TO service_role;
ALTER TABLE public.cf_dispute_events ENABLE ROW LEVEL SECURITY;

-- 8) RPC atômica de conciliação: aplica status + registra origem e histórico imutável
CREATE OR REPLACE FUNCTION public.cf_apply_mp_payment_status_v2(
  p_charge_id uuid,
  p_next_status text,
  p_mp_status text,
  p_mp_status_detail text DEFAULT NULL,
  p_mp_payment_id text DEFAULT NULL,
  p_amount_cents bigint DEFAULT NULL,
  p_source text DEFAULT 'mercadopago_sync',
  p_fee_cents bigint DEFAULT NULL,
  p_net_amount_cents bigint DEFAULT NULL,
  p_fee_source text DEFAULT NULL,
  p_settlement_date date DEFAULT NULL,
  p_payment_method_detail text DEFAULT NULL
)
RETURNS public.cf_charges
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.cf_charges;
  v_prev text;
  v_updated public.cf_charges;
BEGIN
  SELECT * INTO v_row FROM public.cf_charges WHERE id = p_charge_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CHARGE_NOT_FOUND';
  END IF;
  v_prev := v_row.status;

  v_updated := public.cf_apply_mp_payment_status(
    p_charge_id, p_next_status, p_mp_status, p_mp_status_detail,
    p_mp_payment_id, p_amount_cents, p_source
  );

  UPDATE public.cf_charges
     SET mp_fee_cents = COALESCE(p_fee_cents, mp_fee_cents),
         mp_net_amount_cents = COALESCE(p_net_amount_cents, mp_net_amount_cents),
         mp_fee_source = COALESCE(p_fee_source, mp_fee_source),
         mp_settlement_date = COALESCE(p_settlement_date, mp_settlement_date),
         mp_payment_method_detail = COALESCE(p_payment_method_detail, mp_payment_method_detail),
         confirmed_source = CASE WHEN p_next_status = 'paid' AND v_prev <> 'paid' THEN p_source ELSE confirmed_source END,
         updated_at = now()
   WHERE id = p_charge_id
   RETURNING * INTO v_updated;

  IF v_prev <> p_next_status THEN
    INSERT INTO public.cf_financial_events (
      workspace_id, charge_id, mp_payment_id, event_type, source,
      amount_cents, previous_status, new_status, details
    ) VALUES (
      v_updated.workspace_id, v_updated.id, COALESCE(p_mp_payment_id, v_updated.mp_payment_id, ''),
      'charge_status_changed', p_source,
      COALESCE(p_amount_cents, v_updated.amount_cents), v_prev, p_next_status,
      jsonb_build_object('mp_status', p_mp_status, 'mp_status_detail', p_mp_status_detail)
    );
  END IF;

  RETURN v_updated;
END;
$$;
REVOKE ALL ON FUNCTION public.cf_apply_mp_payment_status_v2(uuid,text,text,text,text,bigint,text,bigint,bigint,text,date,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_apply_mp_payment_status_v2(uuid,text,text,text,text,bigint,text,bigint,bigint,text,date,text) TO service_role;

-- 9) Claim atômico de conciliação (evita cron concorrente consultando a mesma cobrança)
CREATE OR REPLACE FUNCTION public.cf_pix_recon_claim(
  p_workspace_id uuid,
  p_owner text,
  p_limit integer DEFAULT 25,
  p_lease_seconds integer DEFAULT 120
)
RETURNS SETOF public.cf_pix_reconciliation
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT r.id
      FROM public.cf_pix_reconciliation r
     WHERE r.workspace_id = p_workspace_id
       AND r.status IN ('pending','checking','failed')
       AND r.next_check_at <= now()
       AND (r.locked_until IS NULL OR r.locked_until < now())
     ORDER BY r.next_check_at ASC
     LIMIT GREATEST(1, LEAST(p_limit, 100))
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.cf_pix_reconciliation r
     SET locked_by = p_owner,
         locked_until = now() + make_interval(secs => GREATEST(30, p_lease_seconds)),
         status = 'checking',
         updated_at = now()
    FROM due
   WHERE r.id = due.id
  RETURNING r.*;
END;
$$;
REVOKE ALL ON FUNCTION public.cf_pix_recon_claim(uuid,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_pix_recon_claim(uuid,text,integer,integer) TO service_role;

-- 10) Índices de apoio para o dashboard e relatório de taxas
CREATE INDEX IF NOT EXISTS cf_charges_ws_paid_idx
  ON public.cf_charges(workspace_id, paid_at DESC)
  WHERE status = 'paid';
CREATE INDEX IF NOT EXISTS cf_charges_ws_mp_payment_idx
  ON public.cf_charges(workspace_id, mp_payment_id)
  WHERE mp_payment_id IS NOT NULL;
