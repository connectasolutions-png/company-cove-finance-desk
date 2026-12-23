-- ETAPA 33 — Matriz inteligente de planos, recursos e controle de permissões pelo administrador geral.
-- Migração aditiva e idempotente. Não altera preços, limites, trial ou regras comerciais existentes.
-- Três níveis independentes: (1) recursos do plano, (2) liberações/restrições por empresa, (3) permissões de usuário.

-- 1) Catálogo central de funcionalidades
CREATE TABLE IF NOT EXISTS public.cf_feature_catalog (
  feature_key text PRIMARY KEY,
  category text NOT NULL,
  label text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_special boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  depends_on text[] NOT NULL DEFAULT '{}',
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

-- 2) Matriz de recursos por plano (included | blocked | admin_only)
CREATE TABLE IF NOT EXISTS public.cf_plan_features (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_slug text NOT NULL,
  feature_key text NOT NULL REFERENCES public.cf_feature_catalog(feature_key) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'blocked' CHECK (state IN ('included','blocked','admin_only')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  UNIQUE (plan_slug, feature_key)
);
CREATE INDEX IF NOT EXISTS cf_plan_features_plan_idx ON public.cf_plan_features(plan_slug);

-- 3) Liberações ou bloqueios individuais por empresa
CREATE TABLE IF NOT EXISTS public.cf_workspace_feature_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  feature_key text NOT NULL REFERENCES public.cf_feature_catalog(feature_key) ON DELETE CASCADE,
  state text NOT NULL CHECK (state IN ('granted','revoked')),
  justification text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, feature_key)
);
CREATE INDEX IF NOT EXISTS cf_ws_feature_overrides_ws_idx ON public.cf_workspace_feature_overrides(workspace_id);

-- 4) Limites personalizados por empresa (não altera o plano; apenas substitui o limite efetivo)
CREATE TABLE IF NOT EXISTS public.cf_workspace_limit_overrides (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  member_limit integer,
  client_limit integer,
  charge_limit integer,
  message_limit integer,
  justification text NOT NULL DEFAULT '',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5) Permissões individuais de recursos por usuário da empresa (allow | deny)
CREATE TABLE IF NOT EXISTS public.cf_member_feature_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  feature_key text NOT NULL REFERENCES public.cf_feature_catalog(feature_key) ON DELETE CASCADE,
  effect text NOT NULL CHECK (effect IN ('allow','deny')),
  justification text NOT NULL DEFAULT '',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id, feature_key)
);
CREATE INDEX IF NOT EXISTS cf_member_feature_perm_ws_idx ON public.cf_member_feature_permissions(workspace_id, user_id);

-- 6) Histórico de alterações da matriz
CREATE TABLE IF NOT EXISTS public.cf_feature_change_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid,
  scope text NOT NULL CHECK (scope IN ('plan','catalog','workspace','limits','user')),
  workspace_id uuid,
  plan_slug text NOT NULL DEFAULT '',
  feature_key text NOT NULL DEFAULT '',
  previous_state text NOT NULL DEFAULT '',
  new_state text NOT NULL DEFAULT '',
  justification text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_feature_change_log_created_idx ON public.cf_feature_change_log(created_at DESC);
CREATE INDEX IF NOT EXISTS cf_feature_change_log_ws_idx ON public.cf_feature_change_log(workspace_id, created_at DESC);

-- RLS: leitura apenas para administrador global; escrita exclusiva do backend (service_role).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_feature_catalog','cf_plan_features','cf_workspace_feature_overrides',
    'cf_workspace_limit_overrides','cf_member_feature_permissions','cf_feature_change_log'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_global_admin_read', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((SELECT public.has_role((select auth.uid()), ''global_admin'')))',
      t || '_global_admin_read', t
    );
  END LOOP;
END $$;

-- Catálogo inicial (idempotente)
INSERT INTO public.cf_feature_catalog (feature_key, category, label, description, is_special, depends_on, sort_order) VALUES
  ('fin_dashboard','Financeiro','Dashboard financeiro','Visão consolidada de recebimentos, em aberto e vencidos.',false,'{}',10),
  ('fin_clients','Financeiro','Gestão de clientes','Cadastro e manutenção da base de clientes.',false,'{}',20),
  ('fin_charges','Financeiro','Gestão de cobranças','Criação, edição e acompanhamento de cobranças.',false,'{}',30),
  ('fin_receipts','Financeiro','Gestão de recebimentos','Registro e baixa de pagamentos recebidos.',false,'{}',40),
  ('fin_payables','Financeiro','Contas a pagar','Lançamento e controle de despesas e contas a pagar.',false,'{}',50),
  ('fin_cashflow','Financeiro','Fluxo de caixa','Projeção e acompanhamento do fluxo de caixa.',false,'{}',60),
  ('fin_dre','Financeiro','DRE gerencial','Demonstrativo de resultado gerencial por período.',false,'{fin_cashflow}',70),
  ('fin_reconciliation','Financeiro','Conciliação financeira','Confronto entre extratos, transações e cobranças.',false,'{}',80),
  ('fin_reports_advanced','Financeiro','Relatórios financeiros avançados','Relatórios gerenciais e exportações consolidadas.',false,'{fin_dashboard}',90),
  ('fin_export','Financeiro','Exportação de dados','Exportação de dados financeiros em planilha e PDF.',false,'{}',100),

  ('col_manual_charges','Cobranças e automação','Cobranças manuais','Emissão manual de cobranças com PIX.',false,'{}',110),
  ('col_dunning','Cobranças e automação','Régua de cobrança','Régua automática de lembretes por vencimento.',false,'{}',120),
  ('col_auto_reminders','Cobranças e automação','Lembretes automáticos','Lembretes programados antes e depois do vencimento.',false,'{col_dunning}',130),
  ('col_campaigns','Cobranças e automação','Campanhas','Campanhas de mensagens segmentadas para clientes.',false,'{col_dunning}',140),
  ('col_recovery','Cobranças e automação','Recuperação de inadimplência','Fluxos de recuperação de clientes em atraso.',false,'{col_dunning}',150),
  ('col_negotiations','Cobranças e automação','Negociações e acordos','Propostas de acordo, descontos e parcelamentos.',false,'{}',160),
  ('col_contracts','Cobranças e automação','Contratos','Contratos de serviço com documentos e assinatura.',false,'{}',170),
  ('col_recurrence','Cobranças e automação','Recorrência automática','Geração recorrente de cobranças a partir de contratos.',false,'{col_contracts}',180),
  ('col_scheduling','Cobranças e automação','Agendamento de mensagens','Agendamento e fila de envio de mensagens.',false,'{col_dunning}',190),

  ('int_mercadopago','Integrações','Mercado Pago','Geração de PIX e baixa automática via Mercado Pago.',false,'{}',200),
  ('int_evolution','Integrações','Evolution API','Conexão de instância WhatsApp pela Evolution API.',false,'{}',210),
  ('int_whatsapp','Integrações','WhatsApp','Envio de mensagens de cobrança pelo WhatsApp.',false,'{}',220),
  ('int_public_api','Integrações','API pública','Chaves de API e endpoints versionados /api/v1.',false,'{}',230),
  ('int_webhooks','Integrações','Webhooks','Webhooks de saída para eventos da empresa.',false,'{}',240),
  ('int_external','Integrações','Integrações externas','Conectores e integrações adicionais de terceiros.',false,'{}',250),
  ('int_ai','Integrações','Inteligência artificial','Análises, previsões e assistente com IA.',false,'{}',260),

  ('portal_basic','Portal do Cliente','Portal básico','Link público do Portal do Cliente por cliente.',false,'{}',300),
  ('portal_charges','Portal do Cliente','Consulta de cobranças','Cliente consulta cobranças em aberto e histórico.',false,'{portal_basic}',310),
  ('portal_payments','Portal do Cliente','Pagamentos','Pagamento de cobranças pelo Portal do Cliente.',false,'{portal_basic}',320),
  ('portal_discount_requests','Portal do Cliente','Solicitação de descontos','Pedido de desconto enviado pelo cliente.',false,'{portal_basic}',330),
  ('portal_due_date_requests','Portal do Cliente','Solicitação de alteração de vencimento','Pedido de mudança de data de vencimento.',false,'{portal_basic}',340),
  ('portal_installment_requests','Portal do Cliente','Solicitação de parcelamento','Pedido de parcelamento de débitos.',false,'{portal_basic}',350),
  ('portal_support','Portal do Cliente','Atendimento','Canal de atendimento e solicitações pelo portal.',false,'{portal_basic}',360),
  ('portal_customization','Portal do Cliente','Personalização do portal','Marca, cores e textos próprios no Portal do Cliente.',false,'{portal_basic}',370),

  ('wl_logo','White Label e parceiros','Personalização de logotipo','Logotipo próprio na plataforma e no portal.',true,'{}',400),
  ('wl_colors','White Label e parceiros','Personalização de cores','Paleta de cores própria na interface.',true,'{}',410),
  ('wl_custom_domain','White Label e parceiros','Domínio próprio','Domínio próprio com verificação de propriedade e SSL.',true,'{wl_white_label}',420),
  ('wl_white_label','White Label e parceiros','White Label','Operação com marca própria em toda a experiência.',true,'{wl_logo,wl_colors}',430),
  ('pt_program','White Label e parceiros','Programa de parceiros','Participação no programa de parceiros e indicações.',true,'{}',440),
  ('pt_reseller','White Label e parceiros','Revenda','Revenda de assinaturas do Connect Finance.',true,'{pt_program}',450),
  ('pt_sub_reseller','White Label e parceiros','Sub-revenda','Criação de sub-revendedores vinculados.',true,'{pt_reseller}',460),
  ('pt_managed_companies','White Label e parceiros','Gestão de clientes de parceiros','Carteira de empresas vinculadas ao parceiro.',true,'{pt_program}',470),
  ('pt_commissions','White Label e parceiros','Gestão de comissões','Cálculo e acompanhamento de comissões.',true,'{pt_program}',480),
  ('pt_payouts','White Label e parceiros','Solicitação de repasses','Solicitação e acompanhamento de repasses.',true,'{pt_commissions}',490),
  ('pt_panel','White Label e parceiros','Painel de parceiros','Painel próprio do parceiro e sub-revendedor.',true,'{pt_program}',500),

  ('adm_users','Administração','Gestão de usuários','Convites, perfis e situação dos usuários da empresa.',false,'{}',600),
  ('adm_advanced_permissions','Administração','Permissões avançadas','Permissões individuais por módulo e ação.',false,'{adm_users}',610),
  ('adm_audit','Administração','Auditoria','Histórico de ações e acessos da empresa.',false,'{}',620),
  ('adm_exports','Administração','Exportações','Exportação de relatórios e dados da empresa.',false,'{}',630),
  ('adm_advanced_settings','Administração','Configurações avançadas','Configurações avançadas de operação da empresa.',false,'{}',640)
ON CONFLICT (feature_key) DO NOTHING;

-- Matriz inicial por plano (somente insere o que ainda não existe; nunca sobrescreve edição do administrador).
-- Recursos incluídos / mediante liberação administrativa:
INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT v.plan_slug, v.feature_key, v.state
FROM (VALUES
  -- Gratuito (trial de 7 dias)
  ('gratuito','fin_dashboard','included'),('gratuito','fin_clients','included'),('gratuito','fin_charges','included'),
  ('gratuito','fin_receipts','included'),('gratuito','col_manual_charges','included'),('gratuito','portal_basic','included'),
  ('gratuito','portal_charges','included'),('gratuito','portal_payments','included'),('gratuito','adm_users','included'),
  ('gratuito','adm_audit','included'),
  -- Básico
  ('basico','fin_dashboard','included'),('basico','fin_clients','included'),('basico','fin_charges','included'),
  ('basico','fin_receipts','included'),('basico','fin_payables','included'),('basico','fin_cashflow','included'),
  ('basico','fin_reconciliation','included'),('basico','fin_export','included'),('basico','col_manual_charges','included'),
  ('basico','col_dunning','included'),('basico','col_auto_reminders','included'),('basico','col_contracts','included'),
  ('basico','col_recurrence','included'),('basico','int_mercadopago','included'),('basico','int_whatsapp','included'),
  ('basico','portal_basic','included'),('basico','portal_charges','included'),('basico','portal_payments','included'),
  ('basico','portal_support','included'),('basico','adm_users','included'),('basico','adm_audit','included'),
  -- Pro
  ('pro','fin_dashboard','included'),('pro','fin_clients','included'),('pro','fin_charges','included'),
  ('pro','fin_receipts','included'),('pro','fin_payables','included'),('pro','fin_cashflow','included'),
  ('pro','fin_dre','included'),('pro','fin_reconciliation','included'),('pro','fin_reports_advanced','included'),
  ('pro','fin_export','included'),('pro','col_manual_charges','included'),('pro','col_dunning','included'),
  ('pro','col_auto_reminders','included'),('pro','col_campaigns','included'),('pro','col_recovery','included'),
  ('pro','col_negotiations','included'),('pro','col_contracts','included'),('pro','col_recurrence','included'),
  ('pro','col_scheduling','included'),('pro','int_mercadopago','included'),('pro','int_evolution','included'),
  ('pro','int_whatsapp','included'),('pro','int_ai','included'),('pro','portal_basic','included'),
  ('pro','portal_charges','included'),('pro','portal_payments','included'),('pro','portal_discount_requests','included'),
  ('pro','portal_due_date_requests','included'),('pro','portal_installment_requests','included'),
  ('pro','portal_support','included'),('pro','adm_users','included'),('pro','adm_audit','included'),('pro','adm_exports','included'),
  -- Business
  ('business','fin_dashboard','included'),('business','fin_clients','included'),('business','fin_charges','included'),
  ('business','fin_receipts','included'),('business','fin_payables','included'),('business','fin_cashflow','included'),
  ('business','fin_dre','included'),('business','fin_reconciliation','included'),('business','fin_reports_advanced','included'),
  ('business','fin_export','included'),('business','col_manual_charges','included'),('business','col_dunning','included'),
  ('business','col_auto_reminders','included'),('business','col_campaigns','included'),('business','col_recovery','included'),
  ('business','col_negotiations','included'),('business','col_contracts','included'),('business','col_recurrence','included'),
  ('business','col_scheduling','included'),('business','int_mercadopago','included'),('business','int_evolution','included'),
  ('business','int_whatsapp','included'),('business','int_public_api','included'),('business','int_webhooks','included'),
  ('business','int_external','included'),('business','int_ai','included'),('business','portal_basic','included'),
  ('business','portal_charges','included'),('business','portal_payments','included'),('business','portal_discount_requests','included'),
  ('business','portal_due_date_requests','included'),('business','portal_installment_requests','included'),
  ('business','portal_support','included'),('business','portal_customization','included'),('business','adm_users','included'),
  ('business','adm_advanced_permissions','included'),('business','adm_audit','included'),('business','adm_exports','included'),
  ('business','adm_advanced_settings','included'),
  -- Vitalício (mesmos recursos do Business; recursos especiais NÃO são liberados automaticamente)
  ('vitalicio','fin_dashboard','included'),('vitalicio','fin_clients','included'),('vitalicio','fin_charges','included'),
  ('vitalicio','fin_receipts','included'),('vitalicio','fin_payables','included'),('vitalicio','fin_cashflow','included'),
  ('vitalicio','fin_dre','included'),('vitalicio','fin_reconciliation','included'),('vitalicio','fin_reports_advanced','included'),
  ('vitalicio','fin_export','included'),('vitalicio','col_manual_charges','included'),('vitalicio','col_dunning','included'),
  ('vitalicio','col_auto_reminders','included'),('vitalicio','col_campaigns','included'),('vitalicio','col_recovery','included'),
  ('vitalicio','col_negotiations','included'),('vitalicio','col_contracts','included'),('vitalicio','col_recurrence','included'),
  ('vitalicio','col_scheduling','included'),('vitalicio','int_mercadopago','included'),('vitalicio','int_evolution','included'),
  ('vitalicio','int_whatsapp','included'),('vitalicio','int_public_api','included'),('vitalicio','int_webhooks','included'),
  ('vitalicio','int_external','included'),('vitalicio','int_ai','included'),('vitalicio','portal_basic','included'),
  ('vitalicio','portal_charges','included'),('vitalicio','portal_payments','included'),('vitalicio','portal_discount_requests','included'),
  ('vitalicio','portal_due_date_requests','included'),('vitalicio','portal_installment_requests','included'),
  ('vitalicio','portal_support','included'),('vitalicio','portal_customization','included'),('vitalicio','adm_users','included'),
  ('vitalicio','adm_advanced_permissions','included'),('vitalicio','adm_audit','included'),('vitalicio','adm_exports','included'),
  ('vitalicio','adm_advanced_settings','included'),
  -- White Label e parceiros: somente mediante liberação administrativa no Business e no Vitalício
  ('business','wl_logo','admin_only'),('business','wl_colors','admin_only'),('business','wl_white_label','admin_only'),
  ('business','wl_custom_domain','admin_only'),('business','pt_program','admin_only'),('business','pt_reseller','admin_only'),
  ('business','pt_sub_reseller','admin_only'),('business','pt_managed_companies','admin_only'),('business','pt_commissions','admin_only'),
  ('business','pt_payouts','admin_only'),('business','pt_panel','admin_only'),
  ('vitalicio','wl_logo','admin_only'),('vitalicio','wl_colors','admin_only'),('vitalicio','wl_white_label','admin_only'),
  ('vitalicio','wl_custom_domain','admin_only'),('vitalicio','pt_program','admin_only'),('vitalicio','pt_reseller','admin_only'),
  ('vitalicio','pt_sub_reseller','admin_only'),('vitalicio','pt_managed_companies','admin_only'),('vitalicio','pt_commissions','admin_only'),
  ('vitalicio','pt_payouts','admin_only'),('vitalicio','pt_panel','admin_only')
) AS v(plan_slug, feature_key, state)
ON CONFLICT (plan_slug, feature_key) DO NOTHING;

-- Demais combinações ficam explicitamente bloqueadas no plano.
INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT p.plan_slug, c.feature_key, 'blocked'
FROM (VALUES ('gratuito'),('basico'),('pro'),('business'),('vitalicio')) AS p(plan_slug)
CROSS JOIN public.cf_feature_catalog c
ON CONFLICT (plan_slug, feature_key) DO NOTHING;
