CREATE TABLE public.profiles (
 id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 display_name text NOT NULL DEFAULT '', avatar_url text NOT NULL DEFAULT '', preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profiles_self_select ON public.profiles FOR SELECT TO authenticated USING (id=(select auth.uid()));
CREATE POLICY profiles_self_update ON public.profiles FOR UPDATE TO authenticated USING (id=(select auth.uid())) WITH CHECK (id=(select auth.uid()));
CREATE FUNCTION public.cf_create_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN INSERT INTO public.profiles(id,display_name) VALUES (NEW.id,coalesce(NEW.raw_user_meta_data->>'display_name','')) ON CONFLICT(id) DO NOTHING; RETURN NEW; END; $$;
REVOKE ALL ON FUNCTION public.cf_create_profile() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER cf_create_profile AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.cf_create_profile();
-- ============================================================================
-- CobrarPix (prefixo cf_) — Migration Inicial Multi-Tenant Completa
-- Sistema de Cobranças PIX (Mercado Pago) + WhatsApp (Evolution API) +
-- Agente IA (OpenAI) + Financeiro + CRM de Leads + Agenda + Storage
-- ============================================================================



CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Workspaces (Multi-Tenant) & Membros
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cf_workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_cnpj TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  pix_key_label TEXT NOT NULL DEFAULT '',
  webhook_secret TEXT NOT NULL DEFAULT encode(gen_random_bytes(24), 'hex'),
  auto_remind_days_before INTEGER NOT NULL DEFAULT 2 CHECK (auto_remind_days_before BETWEEN 0 AND 30),
  auto_remind_on_due BOOLEAN NOT NULL DEFAULT true,
  auto_remind_days_after INTEGER NOT NULL DEFAULT 3 CHECK (auto_remind_days_after BETWEEN 0 AND 60),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_workspaces TO service_role;
GRANT SELECT ON public.cf_workspaces TO authenticated;

CREATE TABLE IF NOT EXISTS public.cf_workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'admin', 'operator')),
  display_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);
GRANT ALL ON public.cf_workspace_members TO service_role;
GRANT SELECT ON public.cf_workspace_members TO authenticated;

CREATE INDEX IF NOT EXISTS idx_cf_workspace_members_user
  ON public.cf_workspace_members (user_id);

-- Helper RLS para consultar workspaces do usuário autenticado
CREATE OR REPLACE FUNCTION public.cf_user_workspace_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT workspace_id
    FROM public.cf_workspace_members
   WHERE user_id = (select auth.uid());
$$;

-- ----------------------------------------------------------------------------
-- 2. Gestão de Clientes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cf_clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  cpf_masked TEXT NOT NULL DEFAULT '',
  cpf_digits_hash TEXT,
  phone_raw TEXT NOT NULL,
  phone_sanitized TEXT NOT NULL,
  company_name TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  avatar_url TEXT NOT NULL DEFAULT '',
  document_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'delinquent')),
  total_billed_cents BIGINT NOT NULL DEFAULT 0,
  total_paid_cents BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, phone_sanitized)
);
GRANT ALL ON public.cf_clients TO service_role;
GRANT SELECT ON public.cf_clients TO authenticated;

CREATE INDEX IF NOT EXISTS idx_cf_clients_ws_created
  ON public.cf_clients (workspace_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. Cobranças & PIX Mercado Pago
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cf_charges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.cf_clients(id) ON DELETE CASCADE,
  charge_code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 100),
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'overdue', 'cancelled', 'refunded')),
  payment_method TEXT NOT NULL DEFAULT 'pix' CHECK (payment_method IN ('pix', 'boleto', 'cartao', 'dinheiro')),
  installment_number INTEGER NOT NULL DEFAULT 1 CHECK (installment_number >= 1),
  installment_total INTEGER NOT NULL DEFAULT 1 CHECK (installment_total >= 1),
  mp_payment_id TEXT UNIQUE,
  mp_external_reference TEXT UNIQUE,
  mp_status_detail TEXT,
  mp_last_checked_at TIMESTAMPTZ,
  pix_qr_code TEXT NOT NULL DEFAULT '',
  pix_qr_code_base64 TEXT NOT NULL DEFAULT '',
  pix_ticket_url TEXT NOT NULL DEFAULT '',
  pix_expires_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  whatsapp_sent_at TIMESTAMPTZ,
  whatsapp_send_count INTEGER NOT NULL DEFAULT 0,
  auto_send_whatsapp BOOLEAN NOT NULL DEFAULT true,
  attachment_url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_charges TO service_role;
GRANT SELECT ON public.cf_charges TO authenticated;

CREATE INDEX IF NOT EXISTS idx_cf_charges_ws_status_due
  ON public.cf_charges (workspace_id, status, due_date DESC);

CREATE INDEX IF NOT EXISTS idx_cf_charges_mp_payment
  ON public.cf_charges (mp_payment_id)
  WHERE mp_payment_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. Financeiro — Entradas e Saídas (Fluxo de Caixa)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cf_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id UUID REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  client_id UUID REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  category TEXT NOT NULL DEFAULT 'Geral',
  description TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'pending', 'cancelled')),
  occurred_at DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT NOT NULL DEFAULT 'pix',
  attachment_url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_transactions TO service_role;
GRANT SELECT ON public.cf_transactions TO authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS ux_cf_transactions_charge_income
  ON public.cf_transactions (charge_id)
  WHERE charge_id IS NOT NULL AND type = 'income';

CREATE INDEX IF NOT EXISTS idx_cf_transactions_ws_date
  ON public.cf_transactions (workspace_id, occurred_at DESC);

-- ----------------------------------------------------------------------------
-- 5. CRM & Gestão de Leads
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cf_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id UUID REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone_raw TEXT NOT NULL DEFAULT '',
  phone_sanitized TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'novo' CHECK (stage IN ('novo', 'contato', 'proposta', 'negociacao', 'ganho', 'perdido')),
  estimated_value_cents BIGINT NOT NULL DEFAULT 0 CHECK (estimated_value_cents >= 0),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('whatsapp_ia', 'site', 'indicacao', 'campanha', 'manual')),
  temperature TEXT NOT NULL DEFAULT 'morno' CHECK (temperature IN ('frio', 'morno', 'quente')),
  next_follow_up TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_leads TO service_role;
GRANT SELECT ON public.cf_leads TO authenticated;

CREATE INDEX IF NOT EXISTS idx_cf_leads_ws_stage
  ON public.cf_leads (workspace_id, stage, created_at DESC);

-- ----------------------------------------------------------------------------
-- 6. Agenda Conectada a Leads & Clientes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cf_appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES public.cf_leads(id) ON DELETE SET NULL,
  client_id UUID REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  scheduled_at TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 5 AND 480),
  type TEXT NOT NULL DEFAULT 'retorno' CHECK (type IN ('reuniao', 'retorno', 'cobranca', 'demonstracao')),
  status TEXT NOT NULL DEFAULT 'agendado' CHECK (status IN ('agendado', 'concluido', 'cancelado', 'remarcado')),
  reminder_whatsapp BOOLEAN NOT NULL DEFAULT true,
  reminder_sent_at TIMESTAMPTZ,
  location TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_appointments TO service_role;
GRANT SELECT ON public.cf_appointments TO authenticated;

CREATE INDEX IF NOT EXISTS idx_cf_appointments_ws_date
  ON public.cf_appointments (workspace_id, scheduled_at ASC);

-- ----------------------------------------------------------------------------
-- 7. Credenciais Mercado Pago (Criptografadas AES-256-GCM — Somente Backend)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cf_mp_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL UNIQUE REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL DEFAULT '',
  access_token_ciphertext TEXT NOT NULL DEFAULT '',
  access_token_last4 TEXT NOT NULL DEFAULT '',
  webhook_secret_ciphertext TEXT,
  webhook_secret_last4 TEXT,
  environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'production')),
  pix_enabled BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_mp_credentials TO service_role;
GRANT SELECT ON public.cf_mp_credentials TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. Configuração Evolution API + Templates de Cobrança + Anti-Ban (13 campos)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cf_evolution_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL UNIQUE REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  base_url TEXT NOT NULL DEFAULT '',
  api_key_ciphertext TEXT NOT NULL DEFAULT '',
  api_key_last4 TEXT NOT NULL DEFAULT '',
  selected_instance TEXT NOT NULL DEFAULT '',
  auto_on_charge_created BOOLEAN NOT NULL DEFAULT true,
  auto_on_due_reminder BOOLEAN NOT NULL DEFAULT true,
  auto_on_overdue BOOLEAN NOT NULL DEFAULT true,
  auto_on_payment_confirmed BOOLEAN NOT NULL DEFAULT true,
  auto_on_appointment_reminder BOOLEAN NOT NULL DEFAULT true,
  tpl_charge_pix TEXT NOT NULL DEFAULT 'Olá {{nome}}! Sua cobrança #{{codigo}} ({{descricao}}) no valor de {{valor}} com vencimento em {{vencimento}} está disponível.\n\nUse o QR Code acima ou copie a chave PIX abaixo:\n{{pix_copia_cola}}',
  tpl_due_reminder TEXT NOT NULL DEFAULT 'Olá {{nome}}, lembrete amigável: sua cobrança #{{codigo}} no valor de {{valor}} vence em {{vencimento}}. Chave PIX:\n{{pix_copia_cola}}',
  tpl_overdue_notice TEXT NOT NULL DEFAULT 'Olá {{nome}}, identificamos que a cobrança #{{codigo}} ({{valor}}) venceu em {{vencimento}}. Para regularizar agora via PIX, utilize o código abaixo:\n{{pix_copia_cola}}',
  tpl_payment_confirmed TEXT NOT NULL DEFAULT 'Obrigado, {{nome}}! Confirmamos o recebimento do seu PIX de {{valor}} referente à cobrança #{{codigo}} em {{empresa}}.',
  tpl_appointment_reminder TEXT NOT NULL DEFAULT 'Olá {{nome}}! Confirmando nosso compromisso "{{descricao}}" agendado para {{vencimento}} com {{empresa}}.',
  antiban_enabled BOOLEAN NOT NULL DEFAULT true,
  delay_min_sec INTEGER NOT NULL DEFAULT 8,
  delay_max_sec INTEGER NOT NULL DEFAULT 18,
  batch_size INTEGER NOT NULL DEFAULT 10,
  batch_pause_sec INTEGER NOT NULL DEFAULT 45,
  hourly_limit INTEGER NOT NULL DEFAULT 35,
  daily_limit INTEGER NOT NULL DEFAULT 120,
  quiet_hours_enabled BOOLEAN NOT NULL DEFAULT true,
  quiet_start_hour INTEGER NOT NULL DEFAULT 22,
  quiet_end_hour INTEGER NOT NULL DEFAULT 8,
  simulate_typing BOOLEAN NOT NULL DEFAULT true,
  spintax_enabled BOOLEAN NOT NULL DEFAULT true,
  dedup_window_hours INTEGER NOT NULL DEFAULT 24,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_evolution_config TO service_role;
GRANT SELECT ON public.cf_evolution_config TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. Agente IA OpenAI + Base de Conhecimento + Workflow 5 Nós + Sessões
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cf_ai_agent_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL UNIQUE REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT true,
  openai_key_ciphertext TEXT NOT NULL DEFAULT '',
  openai_key_last4 TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT 'gpt-4o-mini',
  agent_name TEXT NOT NULL DEFAULT 'Clara · Assistente Financeira',
  tone TEXT NOT NULL DEFAULT 'Cordial, clara e resolutiva',
  temperature NUMERIC(3,2) NOT NULL DEFAULT 0.35,
  greeting_message TEXT NOT NULL DEFAULT 'Olá! Sou a assistente virtual. Posso enviar a 2ª via do seu PIX, agendar um retorno ou tirar dúvidas.',
  system_prompt TEXT NOT NULL DEFAULT 'Você é especialista em atendimento financeiro, cobranças PIX e pré-vendas no WhatsApp. Use sempre os dados reais de cobranças, prazos e base de conhecimento do painel.',
  auto_sync_context BOOLEAN NOT NULL DEFAULT true,
  auto_create_leads BOOLEAN NOT NULL DEFAULT true,
  auto_send_pix_copy BOOLEAN NOT NULL DEFAULT true,
  fallback_human_message TEXT NOT NULL DEFAULT 'Vou transferir seu atendimento para nossa equipe financeira agora mesmo!',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_ai_agent_config TO service_role;
GRANT SELECT ON public.cf_ai_agent_config TO authenticated;

CREATE TABLE IF NOT EXISTS public.cf_knowledge_base (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'faq' CHECK (category IN ('cobranca', 'pix', 'servicos', 'agenda', 'faq')),
  content TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_knowledge_base TO service_role;
GRANT SELECT ON public.cf_knowledge_base TO authenticated;

CREATE TABLE IF NOT EXISTS public.cf_workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL UNIQUE REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Fluxo Principal · Cobranças & Leads WhatsApp IA',
  is_active BOOLEAN NOT NULL DEFAULT true,
  nodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  edges JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_workflows TO service_role;
GRANT SELECT ON public.cf_workflows TO authenticated;

CREATE TABLE IF NOT EXISTS public.cf_conversation_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  phone_sanitized TEXT NOT NULL,
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  handoff_to_human BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, phone_sanitized)
);
GRANT ALL ON public.cf_conversation_sessions TO service_role;
GRANT SELECT ON public.cf_conversation_sessions TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. Auditoria de Mensagens WhatsApp & Trilha Financeira
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cf_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id UUID REFERENCES public.cf_clients(id) ON DELETE SET NULL,
  charge_id UUID REFERENCES public.cf_charges(id) ON DELETE SET NULL,
  direction TEXT NOT NULL DEFAULT 'outbound' CHECK (direction IN ('outbound', 'inbound')),
  event_type TEXT NOT NULL DEFAULT 'manual' CHECK (event_type IN (
    'manual', 'bulk', 'charge_pix', 'due_reminder', 'overdue_notice',
    'payment_confirmed', 'appointment_reminder', 'ai_reply', 'inbound_webhook'
  )),
  message TEXT NOT NULL,
  media_sent BOOLEAN NOT NULL DEFAULT false,
  phone_sanitized TEXT NOT NULL,
  instance_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'queued', 'received', 'skipped_antiban')),
  error_detail TEXT,
  delay_applied_ms INTEGER NOT NULL DEFAULT 0,
  antiban_reason TEXT,
  attempts INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_messages TO service_role;
GRANT SELECT ON public.cf_messages TO authenticated;

CREATE INDEX IF NOT EXISTS idx_cf_messages_ws_created
  ON public.cf_messages (workspace_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cf_messages_antiban_quota
  ON public.cf_messages (workspace_id, direction, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  actor_user_id UUID,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.cf_audit_logs TO service_role;
GRANT SELECT ON public.cf_audit_logs TO authenticated;

CREATE INDEX IF NOT EXISTS idx_cf_audit_logs_ws_created
  ON public.cf_audit_logs (workspace_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 11. RPC Atômica de Sincronização Mercado Pago PIX (SELECT ... FOR UPDATE)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cf_apply_mp_payment_status(
  p_charge_id UUID,
  p_next_status TEXT,
  p_mp_status TEXT,
  p_mp_status_detail TEXT DEFAULT NULL,
  p_mp_payment_id TEXT DEFAULT NULL,
  p_amount_cents BIGINT DEFAULT NULL,
  p_source TEXT DEFAULT 'mercadopago_sync'
)
RETURNS public.cf_charges
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.cf_charges;
  v_prev_status TEXT;
  v_paid_at TIMESTAMPTZ;
BEGIN
  SELECT *
    INTO v_row
    FROM public.cf_charges
   WHERE id = p_charge_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CHARGE_NOT_FOUND';
  END IF;

  v_prev_status := v_row.status;

  -- Nunca regredir uma cobrança já paga para pending/overdue
  IF v_prev_status = 'paid' AND p_next_status IN ('pending', 'overdue') THEN
    UPDATE public.cf_charges
       SET mp_status_detail = COALESCE(p_mp_status_detail, mp_status_detail),
           mp_last_checked_at = now(),
           updated_at = now()
     WHERE id = p_charge_id
     RETURNING * INTO v_row;
    RETURN v_row;
  END IF;

  v_paid_at := CASE
    WHEN p_next_status = 'paid' THEN COALESCE(v_row.paid_at, now())
    ELSE v_row.paid_at
  END;

  UPDATE public.cf_charges
     SET status = p_next_status,
         mp_status_detail = COALESCE(p_mp_status_detail, mp_status_detail),
         mp_last_checked_at = now(),
         paid_at = v_paid_at,
         updated_at = now()
   WHERE id = p_charge_id
   RETURNING * INTO v_row;

  -- Ao transicionar para pago, registra entrada idempotente no Fluxo de Caixa e soma total pago do cliente
  IF p_next_status = 'paid' AND v_prev_status <> 'paid' THEN
    INSERT INTO public.cf_transactions (
      workspace_id, charge_id, client_id, type, category, description,
      amount_cents, status, occurred_at, payment_method, notes
    ) VALUES (
      v_row.workspace_id,
      v_row.id,
      v_row.client_id,
      'income',
      'Cobrança PIX',
      v_row.title || ' (#' || v_row.charge_code || ')',
      v_row.amount_cents,
      'confirmed',
      CURRENT_DATE,
      'pix',
      'Baixa automática via Mercado Pago PIX'
    )
    ON CONFLICT (charge_id) WHERE (charge_id IS NOT NULL AND type = 'income')
    DO UPDATE SET status = 'confirmed', updated_at = now();

    UPDATE public.cf_clients
       SET total_paid_cents = total_paid_cents + v_row.amount_cents,
           updated_at = now()
     WHERE id = v_row.client_id;
  END IF;

  IF p_next_status <> v_prev_status THEN
    INSERT INTO public.cf_audit_logs (
      workspace_id, action, entity_type, entity_id, metadata
    ) VALUES (
      v_row.workspace_id,
      'charge.' || p_next_status,
      'charge',
      v_row.id::TEXT,
      jsonb_build_object(
        'source', p_source,
        'previous_status', v_prev_status,
        'new_status', p_next_status,
        'mp_payment_id', COALESCE(p_mp_payment_id, v_row.mp_payment_id),
        'mp_status', p_mp_status,
        'mp_status_detail', p_mp_status_detail,
        'amount_cents', COALESCE(p_amount_cents, v_row.amount_cents)
      )
    );
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.cf_apply_mp_payment_status(UUID, TEXT, TEXT, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_apply_mp_payment_status(UUID, TEXT, TEXT, TEXT, TEXT, BIGINT, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 12. Row Level Security (RLS) — Defesa em Profundidade
-- ----------------------------------------------------------------------------
ALTER TABLE public.cf_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_mp_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_evolution_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_ai_agent_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_knowledge_base ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_conversation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cf_audit_logs ENABLE ROW LEVEL SECURITY;

-- Tabelas de credenciais sensíveis: ZERO acesso para anon/authenticated (exclusivo service_role via Edge Functions)
DROP POLICY IF EXISTS cf_mp_credentials_deny_all ON public.cf_mp_credentials;
CREATE POLICY cf_mp_credentials_deny_all ON public.cf_mp_credentials
  FOR ALL USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS cf_evolution_config_deny_all ON public.cf_evolution_config;
CREATE POLICY cf_evolution_config_deny_all ON public.cf_evolution_config
  FOR ALL USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS cf_ai_agent_config_deny_all ON public.cf_ai_agent_config;
CREATE POLICY cf_ai_agent_config_deny_all ON public.cf_ai_agent_config
  FOR ALL USING (false) WITH CHECK (false);

-- Isolamento por tenant nas demais tabelas (todas as mutações passam pelas Edge Functions)
DROP POLICY IF EXISTS cf_workspaces_member_select ON public.cf_workspaces;
CREATE POLICY cf_workspaces_member_select ON public.cf_workspaces
  FOR SELECT TO authenticated USING (id IN (SELECT public.cf_user_workspace_ids()));

DROP POLICY IF EXISTS cf_members_self_select ON public.cf_workspace_members;
CREATE POLICY cf_members_self_select ON public.cf_workspace_members
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS cf_clients_tenant_select ON public.cf_clients;
CREATE POLICY cf_clients_tenant_select ON public.cf_clients
  FOR SELECT TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()));

DROP POLICY IF EXISTS cf_charges_tenant_select ON public.cf_charges;
CREATE POLICY cf_charges_tenant_select ON public.cf_charges
  FOR SELECT TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()));

DROP POLICY IF EXISTS cf_transactions_tenant_select ON public.cf_transactions;
CREATE POLICY cf_transactions_tenant_select ON public.cf_transactions
  FOR SELECT TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()));

DROP POLICY IF EXISTS cf_leads_tenant_select ON public.cf_leads;
CREATE POLICY cf_leads_tenant_select ON public.cf_leads
  FOR SELECT TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()));

DROP POLICY IF EXISTS cf_appointments_tenant_select ON public.cf_appointments;
CREATE POLICY cf_appointments_tenant_select ON public.cf_appointments
  FOR SELECT TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()));

DROP POLICY IF EXISTS cf_knowledge_tenant_select ON public.cf_knowledge_base;
CREATE POLICY cf_knowledge_tenant_select ON public.cf_knowledge_base
  FOR SELECT TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()));

DROP POLICY IF EXISTS cf_workflows_tenant_select ON public.cf_workflows;
CREATE POLICY cf_workflows_tenant_select ON public.cf_workflows
  FOR SELECT TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()));

DROP POLICY IF EXISTS cf_messages_tenant_select ON public.cf_messages;
CREATE POLICY cf_messages_tenant_select ON public.cf_messages
  FOR SELECT TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()));

DROP POLICY IF EXISTS cf_audit_logs_tenant_select ON public.cf_audit_logs;
CREATE POLICY cf_audit_logs_tenant_select ON public.cf_audit_logs
  FOR SELECT TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()));


REVOKE ALL ON FUNCTION public.cf_user_workspace_ids() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cf_user_workspace_ids() TO authenticated,service_role;
REVOKE ALL ON public.cf_mp_credentials FROM authenticated,anon;
REVOKE ALL ON public.cf_evolution_config FROM authenticated,anon;
REVOKE ALL ON public.cf_ai_agent_config FROM authenticated,anon;
CREATE INDEX IF NOT EXISTS idx_cf_workspaces_owner_user_id ON public.cf_workspaces(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_cf_workspace_members_workspace_id ON public.cf_workspace_members(workspace_id);
CREATE INDEX IF NOT EXISTS idx_cf_charges_client_id ON public.cf_charges(client_id);
CREATE INDEX IF NOT EXISTS idx_cf_transactions_charge_id ON public.cf_transactions(charge_id);
CREATE INDEX IF NOT EXISTS idx_cf_transactions_client_id ON public.cf_transactions(client_id);
CREATE INDEX IF NOT EXISTS idx_cf_leads_client_id ON public.cf_leads(client_id);
CREATE INDEX IF NOT EXISTS idx_cf_appointments_lead_id ON public.cf_appointments(lead_id);
CREATE INDEX IF NOT EXISTS idx_cf_appointments_client_id ON public.cf_appointments(client_id);
CREATE INDEX IF NOT EXISTS idx_cf_mp_credentials_updated_by ON public.cf_mp_credentials(updated_by);
CREATE INDEX IF NOT EXISTS idx_cf_knowledge_base_workspace_id ON public.cf_knowledge_base(workspace_id);
CREATE INDEX IF NOT EXISTS idx_cf_conversation_sessions_workspace_id ON public.cf_conversation_sessions(workspace_id);
CREATE INDEX IF NOT EXISTS idx_cf_messages_client_id ON public.cf_messages(client_id);
CREATE INDEX IF NOT EXISTS idx_cf_messages_charge_id ON public.cf_messages(charge_id);
CREATE FUNCTION public.cf_validate_tenant_links() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE payload jsonb:=to_jsonb(NEW); ref_id uuid;
BEGIN
 IF payload->>'client_id' IS NOT NULL THEN
  ref_id:=(payload->>'client_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.cf_clients WHERE id=ref_id AND workspace_id=NEW.workspace_id) THEN RAISE EXCEPTION 'Cliente pertence a outra empresa'; END IF;
 END IF;
 IF payload->>'charge_id' IS NOT NULL THEN
  ref_id:=(payload->>'charge_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.cf_charges WHERE id=ref_id AND workspace_id=NEW.workspace_id) THEN RAISE EXCEPTION 'Cobrança pertence a outra empresa'; END IF;
 END IF;
 IF payload->>'lead_id' IS NOT NULL THEN
  ref_id:=(payload->>'lead_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.cf_leads WHERE id=ref_id AND workspace_id=NEW.workspace_id) THEN RAISE EXCEPTION 'Lead pertence a outra empresa'; END IF;
 END IF; RETURN NEW;
END; $$;
CREATE TRIGGER cf_charges_tenant_links BEFORE INSERT OR UPDATE ON public.cf_charges FOR EACH ROW EXECUTE FUNCTION public.cf_validate_tenant_links();
CREATE TRIGGER cf_transactions_tenant_links BEFORE INSERT OR UPDATE ON public.cf_transactions FOR EACH ROW EXECUTE FUNCTION public.cf_validate_tenant_links();
CREATE TRIGGER cf_leads_tenant_links BEFORE INSERT OR UPDATE ON public.cf_leads FOR EACH ROW EXECUTE FUNCTION public.cf_validate_tenant_links();
CREATE TRIGGER cf_appointments_tenant_links BEFORE INSERT OR UPDATE ON public.cf_appointments FOR EACH ROW EXECUTE FUNCTION public.cf_validate_tenant_links();
CREATE TRIGGER cf_messages_tenant_links BEFORE INSERT OR UPDATE ON public.cf_messages FOR EACH ROW EXECUTE FUNCTION public.cf_validate_tenant_links();
