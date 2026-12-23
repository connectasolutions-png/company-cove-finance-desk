-- ETAPA 3 — Dashboard, contratos, cobranças, portal do cliente, mensagens, régua automática e atendimento
-- Migração aditiva: preserva dados e funcionalidades existentes.

-- 1. Clientes: pessoa física/jurídica e endereço completo
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS person_type text NOT NULL DEFAULT 'pf';
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS cnpj_masked text NOT NULL DEFAULT '';
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS cnpj_digits_hash text;
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS cnpj_ciphertext text;
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT '';
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS postal_code text NOT NULL DEFAULT '';
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS neighborhood text NOT NULL DEFAULT '';
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS complement text NOT NULL DEFAULT '';

-- 2. Workspace: portal, envio automático consciente e fuso
ALTER TABLE public.cf_workspaces ADD COLUMN IF NOT EXISTS portal_base_url text NOT NULL DEFAULT '';
ALTER TABLE public.cf_workspaces ADD COLUMN IF NOT EXISTS auto_send_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_workspaces ADD COLUMN IF NOT EXISTS collection_timezone text NOT NULL DEFAULT 'America/Sao_Paulo';

-- 3. Cobranças: contrato, pagamento parcial, cancelamento, comprovante e confirmação
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS contract_id uuid;
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS paid_amount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS cancel_reason text NOT NULL DEFAULT '';
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS receipt_url text NOT NULL DEFAULT '';
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS receipt_path text NOT NULL DEFAULT '';
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS confirmed_by uuid;
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS confirmation_source text NOT NULL DEFAULT '';
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS confirmation_date date;
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS confirmation_method text NOT NULL DEFAULT '';

-- 4. Contratos de serviços dos clientes (não confundir com planos comerciais da plataforma)
CREATE TABLE IF NOT EXISTS public.cf_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.cf_clients(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  amount_cents integer NOT NULL DEFAULT 0,
  periodicity text NOT NULL DEFAULT 'monthly'
    CHECK (periodicity IN ('monthly','bimonthly','quarterly','semiannual','annual')),
  start_date date NOT NULL,
  end_date date,
  due_day integer NOT NULL DEFAULT 10 CHECK (due_day BETWEEN 1 AND 31),
  next_billing_date date,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','paused','finished','cancelled')),
  auto_generate boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_contracts_workspace_idx ON public.cf_contracts(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_contracts_client_idx ON public.cf_contracts(client_id);
CREATE INDEX IF NOT EXISTS cf_charges_contract_idx ON public.cf_charges(contract_id);

CREATE TABLE IF NOT EXISTS public.cf_contract_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  contract_id uuid NOT NULL REFERENCES public.cf_contracts(id) ON DELETE CASCADE,
  actor_user_id uuid,
  action text NOT NULL,
  changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_contract_history_idx ON public.cf_contract_history(contract_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_charge_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid NOT NULL REFERENCES public.cf_charges(id) ON DELETE CASCADE,
  actor_user_id uuid,
  action text NOT NULL,
  changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_charge_history_idx ON public.cf_charge_history(charge_id, created_at DESC);

-- 5. Pagamentos e comprovantes (parciais, manuais e enviados pelo cliente)
CREATE TABLE IF NOT EXISTS public.cf_charge_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid NOT NULL REFERENCES public.cf_charges(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  amount_cents integer NOT NULL DEFAULT 0,
  paid_at date NOT NULL DEFAULT CURRENT_DATE,
  method text NOT NULL DEFAULT 'pix',
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','mercadopago','portal_receipt')),
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','pending_review','rejected')),
  receipt_path text NOT NULL DEFAULT '',
  receipt_url text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  confirmed_by uuid,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_charge_payments_charge_idx ON public.cf_charge_payments(charge_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_charge_payments_workspace_idx ON public.cf_charge_payments(workspace_id, status, created_at DESC);

-- 6. Portal do cliente: tokens seguros, revogação e registro de uso
CREATE TABLE IF NOT EXISTS public.cf_client_portal_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.cf_clients(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  token_ciphertext text NOT NULL,
  token_prefix text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_by uuid,
  last_used_at timestamptz,
  use_count integer NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_portal_tokens_client_idx ON public.cf_client_portal_tokens(client_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_client_portal_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.cf_clients(id) ON DELETE CASCADE,
  token_id uuid REFERENCES public.cf_client_portal_tokens(id) ON DELETE SET NULL,
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_portal_logs_client_idx ON public.cf_client_portal_access_logs(client_id, created_at DESC);

-- 7. Modelos de mensagem editáveis
CREATE TABLE IF NOT EXISTS public.cf_message_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  template_key text NOT NULL,
  name text NOT NULL,
  event_type text NOT NULL DEFAULT 'due_reminder',
  content text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, template_key)
);

-- 8. Régua automática de cobrança
CREATE TABLE IF NOT EXISTS public.cf_collection_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  offset_days integer NOT NULL DEFAULT 0,
  send_time text NOT NULL DEFAULT '09:00',
  template_key text NOT NULL DEFAULT 'before_due',
  channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp')),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_collection_rules_ws_idx ON public.cf_collection_rules(workspace_id, sort_order);

CREATE TABLE IF NOT EXISTS public.cf_scheduled_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid NOT NULL REFERENCES public.cf_charges(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  rule_id uuid REFERENCES public.cf_collection_rules(id) ON DELETE SET NULL,
  template_key text NOT NULL DEFAULT '',
  scheduled_for timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','sent','failed','cancelled','skipped')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  sent_at timestamptz,
  message_id uuid,
  dedupe_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_scheduled_ws_idx ON public.cf_scheduled_messages(workspace_id, status, scheduled_for);
CREATE INDEX IF NOT EXISTS cf_scheduled_charge_idx ON public.cf_scheduled_messages(charge_id, status);

-- 9. Sugestões e atendimento
CREATE TABLE IF NOT EXISTS public.cf_support_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE SET NULL,
  user_id uuid,
  protocol text NOT NULL UNIQUE,
  request_type text NOT NULL DEFAULT 'duvida'
    CHECK (request_type IN ('duvida','sugestao','melhoria','problema','elogio')),
  subject text NOT NULL,
  description text NOT NULL,
  requester_name text NOT NULL DEFAULT '',
  requester_email text NOT NULL DEFAULT '',
  attachment_path text NOT NULL DEFAULT '',
  attachment_url text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received','in_review','answered','completed')),
  email_notified boolean NOT NULL DEFAULT false,
  email_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_support_ws_idx ON public.cf_support_requests(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_support_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.cf_support_requests(id) ON DELETE CASCADE,
  workspace_id uuid,
  author_user_id uuid,
  author_name text NOT NULL DEFAULT '',
  message text NOT NULL,
  status_after text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_support_replies_idx ON public.cf_support_replies(request_id, created_at);

-- 10. RLS e permissões (isolamento por empresa; admin global via has_role)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_contracts','cf_contract_history','cf_charge_history','cf_charge_payments',
    'cf_client_portal_tokens','cf_client_portal_access_logs','cf_message_templates',
    'cf_collection_rules','cf_scheduled_messages','cf_support_requests','cf_support_replies'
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
END $$;

-- Solicitações de suporte podem existir sem workspace vinculado (atendimento pela Central Administrativa)
DROP POLICY IF EXISTS cf_support_requests_member_all ON public.cf_support_requests;
CREATE POLICY cf_support_requests_member_all ON public.cf_support_requests FOR ALL TO authenticated
  USING (
    (workspace_id IS NOT NULL AND workspace_id IN (SELECT public.cf_user_workspace_ids()))
    OR user_id = (select auth.uid())
    OR (SELECT public.has_role((select auth.uid()),'global_admin'))
  )
  WITH CHECK (
    (workspace_id IS NOT NULL AND workspace_id IN (SELECT public.cf_user_workspace_ids()))
    OR user_id = (select auth.uid())
    OR (SELECT public.has_role((select auth.uid()),'global_admin'))
  );

DROP POLICY IF EXISTS cf_support_replies_member_all ON public.cf_support_replies;
CREATE POLICY cf_support_replies_member_all ON public.cf_support_replies FOR ALL TO authenticated
  USING (
    (workspace_id IS NOT NULL AND workspace_id IN (SELECT public.cf_user_workspace_ids()))
    OR (SELECT public.has_role((select auth.uid()),'global_admin'))
  )
  WITH CHECK (
    (workspace_id IS NOT NULL AND workspace_id IN (SELECT public.cf_user_workspace_ids()))
    OR (SELECT public.has_role((select auth.uid()),'global_admin'))
  );
