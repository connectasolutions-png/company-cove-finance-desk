-- FASES 53 e 54 — Central inteligente de cobrança multicanal + arquitetura multi-PSP.
-- Migração aditiva e idempotente: não altera cobranças, pagamentos ou credenciais existentes.

-- ============================================================================
-- FASE 53 — CENTRAL MULTICANAL
-- ============================================================================

-- 1) Provedores de comunicação por empresa (credenciais criptografadas no backend)
CREATE TABLE IF NOT EXISTS public.cf_comm_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('whatsapp_evolution','whatsapp_cloud','email_resend','email_ses','email_sendgrid','sms_twilio','voice_twilio')),
  provider_key text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT false,
  is_default boolean NOT NULL DEFAULT false,
  priority integer NOT NULL DEFAULT 100,
  environment text NOT NULL DEFAULT 'production' CHECK (environment IN ('sandbox','production')),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  credentials_ciphertext text NOT NULL DEFAULT '',
  credentials_last4 text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'unconfigured' CHECK (status IN ('unconfigured','configured','verified','error')),
  last_verified_at timestamptz,
  last_verified_message text NOT NULL DEFAULT '',
  last_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider_key)
);
CREATE INDEX IF NOT EXISTS cf_comm_providers_ws_idx ON public.cf_comm_providers(workspace_id, channel, is_enabled);
GRANT ALL ON public.cf_comm_providers TO service_role;
ALTER TABLE public.cf_comm_providers ENABLE ROW LEVEL SECURITY;

-- 2) Modelos de mensagem por canal (e-mail HTML responsivo, SMS, WhatsApp)
CREATE TABLE IF NOT EXISTS public.cf_comm_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  template_key text NOT NULL,
  channel text NOT NULL DEFAULT 'email' CHECK (channel IN ('email','sms','whatsapp')),
  name text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, template_key, channel)
);
CREATE INDEX IF NOT EXISTS cf_comm_templates_ws_idx ON public.cf_comm_templates(workspace_id, channel);
GRANT ALL ON public.cf_comm_templates TO service_role;
ALTER TABLE public.cf_comm_templates ENABLE ROW LEVEL SECURITY;

-- 3) Log unificado de comunicações (todos os canais)
CREATE TABLE IF NOT EXISTS public.cf_comm_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('whatsapp','email','sms','voice')),
  provider_key text NOT NULL DEFAULT '',
  direction text NOT NULL DEFAULT 'outbound' CHECK (direction IN ('outbound','inbound')),
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  campaign_id uuid,
  template_key text NOT NULL DEFAULT '',
  event_type text NOT NULL DEFAULT 'manual',
  recipient text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','delivered','read','opened','clicked','failed','bounced','skipped','undelivered')),
  provider_message_id text NOT NULL DEFAULT '',
  error_detail text NOT NULL DEFAULT '',
  attempts integer NOT NULL DEFAULT 0,
  cost_cents integer NOT NULL DEFAULT 0,
  fallback_from text NOT NULL DEFAULT '',
  dedupe_key text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  sent_at timestamptz,
  delivered_at timestamptz,
  opened_at timestamptz,
  clicked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_comm_messages_ws_idx ON public.cf_comm_messages(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_comm_messages_charge_idx ON public.cf_comm_messages(charge_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_comm_messages_client_idx ON public.cf_comm_messages(client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_comm_messages_provider_idx ON public.cf_comm_messages(provider_message_id) WHERE provider_message_id <> '';
CREATE UNIQUE INDEX IF NOT EXISTS cf_comm_messages_dedupe_uidx ON public.cf_comm_messages(workspace_id, dedupe_key) WHERE dedupe_key <> '';
GRANT ALL ON public.cf_comm_messages TO service_role;
ALTER TABLE public.cf_comm_messages ENABLE ROW LEVEL SECURITY;

-- 4) Eventos de entrega/abertura/clique (webhooks de provedores)
CREATE TABLE IF NOT EXISTS public.cf_comm_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  message_id uuid REFERENCES public.cf_comm_messages(id) ON DELETE CASCADE,
  provider_key text NOT NULL DEFAULT '',
  event_type text NOT NULL DEFAULT '',
  provider_event_id text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_comm_events_msg_idx ON public.cf_comm_events(message_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cf_comm_events_provider_uidx ON public.cf_comm_events(provider_key, provider_event_id) WHERE provider_event_id <> '';
GRANT ALL ON public.cf_comm_events TO service_role;
ALTER TABLE public.cf_comm_events ENABLE ROW LEVEL SECURITY;

-- 5) Régua inteligente: passos configuráveis com canal, fallback e horário
CREATE TABLE IF NOT EXISTS public.cf_dunning_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  offset_days integer NOT NULL DEFAULT 0,
  send_time text NOT NULL DEFAULT '09:00',
  template_key text NOT NULL DEFAULT 'before_due',
  channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp','email','sms')),
  fallback_channels text[] NOT NULL DEFAULT '{}',
  max_attempts integer NOT NULL DEFAULT 2 CHECK (max_attempts BETWEEN 1 AND 5),
  priority integer NOT NULL DEFAULT 100,
  condition_kind text NOT NULL DEFAULT 'always' CHECK (condition_kind IN ('always','min_amount','max_amount','overdue_only','before_due_only')),
  condition_amount_cents bigint NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_dunning_steps_ws_idx ON public.cf_dunning_steps(workspace_id, is_active, sort_order);
GRANT ALL ON public.cf_dunning_steps TO service_role;
ALTER TABLE public.cf_dunning_steps ENABLE ROW LEVEL SECURITY;

-- 6) Campanhas de recuperação multicanal
CREATE TABLE IF NOT EXISTS public.cf_recovery_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp','email','sms')),
  fallback_channels text[] NOT NULL DEFAULT '{}',
  template_key text NOT NULL DEFAULT 'overdue_notice',
  segment_min_amount_cents bigint NOT NULL DEFAULT 0,
  segment_max_amount_cents bigint NOT NULL DEFAULT 0,
  segment_min_days_overdue integer NOT NULL DEFAULT 0,
  segment_max_days_overdue integer NOT NULL DEFAULT 0,
  scheduled_for timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','review','approved','running','completed','cancelled')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text NOT NULL DEFAULT '',
  total_targets integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  recovered_count integer NOT NULL DEFAULT 0,
  recovered_cents bigint NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_recovery_campaigns_ws_idx ON public.cf_recovery_campaigns(workspace_id, status, created_at DESC);
GRANT ALL ON public.cf_recovery_campaigns TO service_role;
ALTER TABLE public.cf_recovery_campaigns ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.cf_recovery_campaign_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.cf_recovery_campaigns(id) ON DELETE CASCADE,
  charge_id uuid NOT NULL REFERENCES public.cf_charges(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  amount_cents bigint NOT NULL DEFAULT 0,
  days_overdue integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','skipped','recovered')),
  message_id uuid REFERENCES public.cf_comm_messages(id) ON DELETE SET NULL,
  error_detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, charge_id)
);
CREATE INDEX IF NOT EXISTS cf_recovery_items_campaign_idx ON public.cf_recovery_campaign_items(campaign_id, status);
GRANT ALL ON public.cf_recovery_campaign_items TO service_role;
ALTER TABLE public.cf_recovery_campaign_items ENABLE ROW LEVEL SECURITY;

-- 7) Consentimento e opt-out por canal (LGPD)
CREATE TABLE IF NOT EXISTS public.cf_comm_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('whatsapp','email','sms','voice')),
  recipient text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'subscribed' CHECK (status IN ('subscribed','opted_out')),
  source text NOT NULL DEFAULT 'manual',
  reason text NOT NULL DEFAULT '',
  ip_address text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, channel, recipient)
);
CREATE INDEX IF NOT EXISTS cf_comm_consents_ws_idx ON public.cf_comm_consents(workspace_id, channel, status);
GRANT ALL ON public.cf_comm_consents TO service_role;
ALTER TABLE public.cf_comm_consents ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- FASE 54 — MULTI-PSP, BOLETO, CARTÃO, PIX AUTOMÁTICO E SPLIT
-- ============================================================================

-- 8) Provedores de pagamento por empresa
CREATE TABLE IF NOT EXISTS public.cf_psp_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  psp_key text NOT NULL CHECK (psp_key IN ('mercadopago','asaas','efi','pagbank','pagarme','stripe')),
  is_enabled boolean NOT NULL DEFAULT false,
  is_primary boolean NOT NULL DEFAULT false,
  is_secondary boolean NOT NULL DEFAULT false,
  environment text NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox','production')),
  supported_methods text[] NOT NULL DEFAULT '{}',
  credentials_ciphertext text NOT NULL DEFAULT '',
  credentials_last4 text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'unconfigured' CHECK (status IN ('unconfigured','configured','verified','error')),
  last_verified_at timestamptz,
  last_verified_message text NOT NULL DEFAULT '',
  last_error text NOT NULL DEFAULT '',
  priority integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, psp_key)
);
CREATE INDEX IF NOT EXISTS cf_psp_providers_ws_idx ON public.cf_psp_providers(workspace_id, is_enabled, priority);
GRANT ALL ON public.cf_psp_providers TO service_role;
ALTER TABLE public.cf_psp_providers ENABLE ROW LEVEL SECURITY;

-- 9) Cobranças multi-PSP (rastreabilidade de tentativas e roteamento)
CREATE TABLE IF NOT EXISTS public.cf_psp_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid NOT NULL REFERENCES public.cf_charges(id) ON DELETE CASCADE,
  psp_key text NOT NULL,
  method text NOT NULL DEFAULT 'pix' CHECK (method IN ('pix','boleto','card','pix_automatic')),
  psp_charge_id text NOT NULL DEFAULT '',
  psp_external_reference text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','authorized','paid','failed','cancelled','refunded','expired','unknown')),
  amount_cents bigint NOT NULL DEFAULT 0,
  fee_cents bigint,
  net_amount_cents bigint,
  fee_source text NOT NULL DEFAULT '',
  barcode text NOT NULL DEFAULT '',
  digitable_line text NOT NULL DEFAULT '',
  pdf_url text NOT NULL DEFAULT '',
  checkout_url text NOT NULL DEFAULT '',
  qr_code text NOT NULL DEFAULT '',
  qr_code_base64 text NOT NULL DEFAULT '',
  card_brand text NOT NULL DEFAULT '',
  card_last4 text NOT NULL DEFAULT '',
  installments integer NOT NULL DEFAULT 1,
  authorization_code text NOT NULL DEFAULT '',
  decline_reason text NOT NULL DEFAULT '',
  expires_at timestamptz,
  paid_at timestamptz,
  settled_at timestamptz,
  attempt_number integer NOT NULL DEFAULT 1,
  routing_reason text NOT NULL DEFAULT '',
  raw_response jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_psp_charges_charge_idx ON public.cf_psp_charges(charge_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_psp_charges_ws_idx ON public.cf_psp_charges(workspace_id, psp_key, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cf_psp_charges_psp_uidx ON public.cf_psp_charges(psp_key, psp_charge_id) WHERE psp_charge_id <> '';
GRANT ALL ON public.cf_psp_charges TO service_role;
ALTER TABLE public.cf_psp_charges ENABLE ROW LEVEL SECURITY;

-- 10) Webhooks multi-PSP (idempotência, replay, reprocessamento)
CREATE TABLE IF NOT EXISTS public.cf_psp_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  psp_key text NOT NULL,
  event_id text NOT NULL DEFAULT '',
  event_type text NOT NULL DEFAULT '',
  signature_valid boolean NOT NULL DEFAULT false,
  processed boolean NOT NULL DEFAULT false,
  process_error text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
CREATE INDEX IF NOT EXISTS cf_psp_webhooks_ws_idx ON public.cf_psp_webhook_events(workspace_id, psp_key, received_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cf_psp_webhooks_uidx ON public.cf_psp_webhook_events(psp_key, event_id) WHERE event_id <> '';
GRANT ALL ON public.cf_psp_webhook_events TO service_role;
ALTER TABLE public.cf_psp_webhook_events ENABLE ROW LEVEL SECURITY;

-- 11) PIX Automático (autorizações de recorrência)
CREATE TABLE IF NOT EXISTS public.cf_pix_automatic_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  contract_id uuid REFERENCES public.cf_contracts(id) ON DELETE SET NULL,
  psp_key text NOT NULL DEFAULT '',
  psp_authorization_id text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','authorized','active','suspended','cancelled','expired','rejected')),
  periodicity text NOT NULL DEFAULT 'monthly' CHECK (periodicity IN ('weekly','monthly','quarterly','semiannual','annual','custom')),
  custom_days integer NOT NULL DEFAULT 0,
  amount_cents bigint NOT NULL DEFAULT 0,
  max_amount_cents bigint NOT NULL DEFAULT 0,
  next_charge_date date,
  last_charge_at timestamptz,
  consent_granted_at timestamptz,
  consent_reference text NOT NULL DEFAULT '',
  cancelled_at timestamptz,
  cancel_reason text NOT NULL DEFAULT '',
  raw_response jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_pix_auto_ws_idx ON public.cf_pix_automatic_authorizations(workspace_id, status, next_charge_date);
GRANT ALL ON public.cf_pix_automatic_authorizations TO service_role;
ALTER TABLE public.cf_pix_automatic_authorizations ENABLE ROW LEVEL SECURITY;

-- 12) Split de pagamento (recebedores e regras)
CREATE TABLE IF NOT EXISTS public.cf_split_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  document text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  psp_key text NOT NULL DEFAULT '',
  psp_recipient_id text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'partner' CHECK (kind IN ('affiliate','partner','reseller','commission','provider','other')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_split_recipients_ws_idx ON public.cf_split_recipients(workspace_id, is_active);
GRANT ALL ON public.cf_split_recipients TO service_role;
ALTER TABLE public.cf_split_recipients ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.cf_split_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.cf_split_recipients(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  split_type text NOT NULL DEFAULT 'percentage' CHECK (split_type IN ('percentage','fixed')),
  percentage numeric(6,3) NOT NULL DEFAULT 0,
  fixed_cents bigint NOT NULL DEFAULT 0,
  applies_to text NOT NULL DEFAULT 'all' CHECK (applies_to IN ('all','pix','boleto','card','pix_automatic')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_split_rules_ws_idx ON public.cf_split_rules(workspace_id, is_active);
GRANT ALL ON public.cf_split_rules TO service_role;
ALTER TABLE public.cf_split_rules ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.cf_split_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  psp_charge_id uuid REFERENCES public.cf_psp_charges(id) ON DELETE SET NULL,
  recipient_id uuid REFERENCES public.cf_split_recipients(id) ON DELETE SET NULL,
  psp_key text NOT NULL DEFAULT '',
  psp_transfer_id text NOT NULL DEFAULT '',
  amount_cents bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','paid','failed','reversed','internal_wallet')),
  is_native boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_split_transfers_ws_idx ON public.cf_split_transfers(workspace_id, status, created_at DESC);
GRANT ALL ON public.cf_split_transfers TO service_role;
ALTER TABLE public.cf_split_transfers ENABLE ROW LEVEL SECURITY;

-- 13) Assinaturas/recorrências com periodicidade personalizada
ALTER TABLE public.cf_contracts
  ADD COLUMN IF NOT EXISTS billing_periodicity text NOT NULL DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS custom_period_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'pix',
  ADD COLUMN IF NOT EXISTS psp_key text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pix_auto_authorization_id uuid REFERENCES public.cf_pix_automatic_authorizations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recovery_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspend_reason text NOT NULL DEFAULT '';

-- 14) RPC de claim para campanhas de recuperação (evita envio duplicado)
CREATE OR REPLACE FUNCTION public.cf_recovery_campaign_claim(
  p_workspace_id uuid,
  p_campaign_id uuid,
  p_limit integer DEFAULT 50
)
RETURNS SETOF public.cf_recovery_campaign_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT i.id
      FROM public.cf_recovery_campaign_items i
     WHERE i.workspace_id = p_workspace_id
       AND i.campaign_id = p_campaign_id
       AND i.status = 'pending'
     ORDER BY i.amount_cents DESC
     LIMIT GREATEST(1, LEAST(p_limit, 200))
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.cf_recovery_campaign_items i
     SET status = 'sent',
         updated_at = now()
    FROM due
   WHERE i.id = due.id
  RETURNING i.*;
END;
$$;
REVOKE ALL ON FUNCTION public.cf_recovery_campaign_claim(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_recovery_campaign_claim(uuid,uuid,integer) TO service_role;

-- 15) Colunas de boleto, PSP e recorrência na cobrança (aditivas, preservam dados existentes)
ALTER TABLE public.cf_charges
  ADD COLUMN IF NOT EXISTS psp_key text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS boleto_barcode text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS boleto_digitable_line text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS boleto_pdf_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS decline_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS next_due_date date;

-- Amplia os meios de pagamento aceitos (cartão e PIX Automático) sem remover os existentes.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.cf_charges'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%payment_method%'
  LOOP
    EXECUTE format('ALTER TABLE public.cf_charges DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE public.cf_charges
  ADD CONSTRAINT cf_charges_payment_method_check
  CHECK (payment_method IN ('pix', 'boleto', 'cartao', 'card', 'dinheiro', 'pix_automatic'));

-- 16) Índices de apoio
CREATE INDEX IF NOT EXISTS cf_charges_ws_status_due_idx ON public.cf_charges(workspace_id, status, due_date);
CREATE INDEX IF NOT EXISTS cf_comm_messages_ws_status_idx ON public.cf_comm_messages(workspace_id, status, created_at DESC);
