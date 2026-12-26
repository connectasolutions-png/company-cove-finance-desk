-- Etapa 63 — Catálogo de módulos, planos, adicionais e licenciamento White Label.
-- Migração aditiva e idempotente: não altera dados, planos ou permissões existentes.

-- 1) Catálogo central de módulos e recursos comercializáveis
CREATE TABLE IF NOT EXISTS public.cf_wl_module_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module_key text NOT NULL UNIQUE,
  label text NOT NULL,
  category text NOT NULL DEFAULT 'Geral',
  description text NOT NULL DEFAULT '',
  dependencies text[] NOT NULL DEFAULT '{}'::text[],
  requirements text[] NOT NULL DEFAULT '{}'::text[],
  commercially_available boolean NOT NULL DEFAULT true,
  is_addon boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2) Planos White Label (criados e editados pelo administrador principal)
CREATE TABLE IF NOT EXISTS public.cf_wl_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_cents integer NOT NULL DEFAULT 0,
  periodicity text NOT NULL DEFAULT 'monthly' CHECK (periodicity IN ('monthly','quarterly','semiannual','annual','lifetime')),
  trial_days integer NOT NULL DEFAULT 0,
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  included_modules text[] NOT NULL DEFAULT '{}'::text[],
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3) Adicionais contratáveis (mais empresas, usuários, IA ou liberações de módulo)
CREATE TABLE IF NOT EXISTS public.cf_wl_addons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_cents integer NOT NULL DEFAULT 0,
  periodicity text NOT NULL DEFAULT 'monthly' CHECK (periodicity IN ('monthly','quarterly','semiannual','annual','lifetime')),
  module_key text NOT NULL DEFAULT '',
  extra_companies integer NOT NULL DEFAULT 0,
  extra_users integer NOT NULL DEFAULT 0,
  extra_ai_requests_month integer NOT NULL DEFAULT 0,
  extra_module_grants jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4) Adicionais contratados por licença de comprador White Label
CREATE TABLE IF NOT EXISTS public.cf_wl_license_addons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  addon_id uuid NOT NULL REFERENCES public.cf_wl_addons(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  price_cents integer NOT NULL DEFAULT 0,
  contracted_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  contracted_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id, addon_id)
);
CREATE INDEX IF NOT EXISTS cf_wl_license_addons_partner_idx ON public.cf_wl_license_addons(partner_id, status);

-- 5) Trilha de auditoria de licenças, planos, limites e módulos
CREATE TABLE IF NOT EXISTS public.cf_wl_license_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  actor_user_id uuid,
  event_type text NOT NULL DEFAULT 'update',
  previous_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  new_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_wl_license_events_partner_idx ON public.cf_wl_license_events(partner_id, created_at DESC);

-- 6) Ampliação da licença existente (Etapa 62) com plano, periodicidade, preço, avaliação e limites
ALTER TABLE public.cf_wl_licenses ADD COLUMN IF NOT EXISTS plan_id uuid;
ALTER TABLE public.cf_wl_licenses ADD COLUMN IF NOT EXISTS periodicity text NOT NULL DEFAULT 'monthly';
ALTER TABLE public.cf_wl_licenses ADD COLUMN IF NOT EXISTS price_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_wl_licenses ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz;
ALTER TABLE public.cf_wl_licenses ADD COLUMN IF NOT EXISTS limits jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 7) RLS: leitura apenas no próprio escopo; escrita somente pelo backend (service_role).
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_wl_module_catalog',
    'cf_wl_plans',
    'cf_wl_addons',
    'cf_wl_license_addons',
    'cf_wl_license_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- Catálogo, planos e adicionais: leitura para autenticados (catálogo comercial público interno).
DROP POLICY IF EXISTS cf_wl_module_catalog_select_auth ON public.cf_wl_module_catalog;
CREATE POLICY cf_wl_module_catalog_select_auth ON public.cf_wl_module_catalog
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS cf_wl_plans_select_auth ON public.cf_wl_plans;
CREATE POLICY cf_wl_plans_select_auth ON public.cf_wl_plans
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS cf_wl_addons_select_auth ON public.cf_wl_addons;
CREATE POLICY cf_wl_addons_select_auth ON public.cf_wl_addons
  FOR SELECT TO authenticated USING (true);

-- Adicionais contratados e eventos: somente membros ativos do parceiro ou global_admin.
DROP POLICY IF EXISTS cf_wl_license_addons_select_scope ON public.cf_wl_license_addons;
CREATE POLICY cf_wl_license_addons_select_scope ON public.cf_wl_license_addons
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cf_partner_members m
      WHERE m.partner_id = cf_wl_license_addons.partner_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'global_admin'
    )
  );

DROP POLICY IF EXISTS cf_wl_license_events_select_scope ON public.cf_wl_license_events;
CREATE POLICY cf_wl_license_events_select_scope ON public.cf_wl_license_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cf_partner_members m
      WHERE m.partner_id = cf_wl_license_events.partner_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'global_admin'
    )
  );

-- 8) Semente do catálogo central (idempotente; não sobrescreve edições do administrador).
INSERT INTO public.cf_wl_module_catalog
  (module_key, label, category, description, dependencies, requirements, commercially_available, is_addon, sort_order)
VALUES
  ('financial_management', 'Gestão financeira', 'Financeiro', 'Contas a receber, contas a pagar, fluxo de caixa e visão geral financeira da empresa.', '{}'::text[], ARRAY['Plano base ativo'], true, false, 10),
  ('billing_pix', 'Cobranças e PIX', 'Cobrança', 'Emissão de cobranças, PIX, boleto, cartão e baixa automática de pagamentos.', ARRAY['financial_management'], ARRAY['Conta de recebimento ou provedor PIX configurado'], true, false, 20),
  ('contracts_recurrence', 'Contratos e recorrências', 'Contratos', 'Contratos de serviço, documentos, renovação e geração recorrente de cobranças.', ARRAY['billing_pix'], ARRAY['Modelos de contrato cadastrados'], true, false, 30),
  ('bank_reconciliation', 'Conciliação bancária', 'Financeiro', 'Importação de extratos CSV, OFX e CNAB com conciliação automática e sugestões.', ARRAY['financial_management'], ARRAY['Extratos bancários em CSV, OFX ou CNAB'], true, false, 40),
  ('smart_collection', 'Cobrança inteligente', 'Cobrança', 'Régua adaptativa, priorização de inadimplentes, negociação e recuperação de recebíveis.', ARRAY['billing_pix','communication'], ARRAY['Canal de comunicação ativo','Régua de cobrança configurada'], true, false, 50),
  ('predictive', 'Inteligência financeira preditiva', 'Inteligência', 'Previsão de fluxo de caixa, recebimentos, despesas, inadimplência e alertas de risco.', ARRAY['financial_management'], ARRAY['Histórico financeiro mínimo de 30 dias'], true, false, 60),
  ('financial_command', 'Centro de comando financeiro', 'Inteligência', 'Visão executiva consolidada, comparação de períodos, multiempresa e relatórios.', ARRAY['financial_management','predictive'], ARRAY['Módulo preditivo habilitado'], true, false, 70),
  ('open_finance', 'Open Finance', 'Integrações', 'Consentimentos bancários e sincronização de saldos e movimentações.', ARRAY['bank_reconciliation'], ARRAY['Consentimento bancário do cliente'], true, false, 80),
  ('erp_integrations', 'Integrações ERP', 'Integrações', 'Conectores ERP, filas de sincronização e mapeamento de dados.', ARRAY['financial_management'], ARRAY['Credenciais do ERP'], true, false, 90),
  ('fiscal_integrations', 'Integrações fiscais', 'Integrações', 'Emissão de documentos fiscais e gestão de certificado digital.', ARRAY['billing_pix'], ARRAY['Certificado digital A1'], true, false, 100),
  ('automation', 'Automação empresarial', 'Automação', 'Réguas automáticas, campanhas, webhooks e recuperação programada.', ARRAY['billing_pix','communication'], ARRAY['Canal de comunicação ativo'], true, false, 110),
  ('ai', 'Inteligência artificial', 'Inteligência', 'Assistente financeiro, gateway de IA, limites e monitoramento de consumo.', ARRAY['financial_management'], ARRAY['Provedor de IA configurado pelo administrador principal'], true, false, 120),
  ('advanced_reports', 'Relatórios avançados', 'Relatórios', 'Relatórios gerenciais, comparativos e exportações PDF e CSV.', ARRAY['financial_management'], '{}'::text[], true, false, 130),
  ('financial_intelligence', 'Inteligência financeira', 'Inteligência', 'Indicadores, análises e recomendações financeiras.', ARRAY['financial_management'], '{}'::text[], true, false, 140),
  ('communication', 'Comunicação', 'Cobrança', 'WhatsApp, e-mail, SMS e notificações com templates aprovados.', '{}'::text[], ARRAY['Provedor de WhatsApp ou e-mail configurado'], true, false, 150),
  ('contracts', 'Gestão de contratos', 'Contratos', 'Contratos, documentos e histórico de alterações.', ARRAY['billing_pix'], '{}'::text[], true, false, 160),
  ('recurrence', 'Recorrência', 'Cobrança', 'Cobranças recorrentes e PIX automático.', ARRAY['billing_pix'], '{}'::text[], true, false, 170),
  ('negotiations', 'Negociação de débitos', 'Cobrança', 'Acordos, parcelamentos e descontos autorizados.', ARRAY['billing_pix'], '{}'::text[], true, false, 180),
  ('portal', 'Portal do cliente', 'Relacionamento', 'Autoatendimento do cliente final para consulta e negociação.', ARRAY['billing_pix'], '{}'::text[], true, false, 190)
ON CONFLICT (module_key) DO NOTHING;
