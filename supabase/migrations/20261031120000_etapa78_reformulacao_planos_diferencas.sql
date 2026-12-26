-- Etapa 78 — Reformulação comercial dos planos e diferenças explícitas entre eles.
-- Migração aditiva e idempotente: não remove planos, assinaturas, empresas ou permissões.
-- 1) Metadados comerciais dos planos oficiais (IA, WhatsApp, White Label, domínio próprio).
-- 2) Matriz de recursos por plano (cf_plan_features) alinhada às diferenças comerciais.

-- 1) Metadados comerciais por plano ------------------------------------------------
UPDATE public.cf_platform_plans SET
  description = 'Teste gratuito de 7 dias para conhecer o Connect Finance com até 10 clientes, 50 cobranças e 100 mensagens.',
  max_whatsapp_instances = 1,
  allow_own_evolution = false,
  allow_custom_domain = false,
  allow_white_label = false,
  ai_limit_month = 0
WHERE slug = 'gratuito';

UPDATE public.cf_platform_plans SET
  description = 'Para quem está organizando a cobrança e o financeiro da empresa, com PIX, régua de lembretes e portal do cliente.',
  max_whatsapp_instances = 1,
  allow_own_evolution = false,
  allow_custom_domain = false,
  allow_white_label = false,
  ai_limit_month = 0
WHERE slug = 'basico';

UPDATE public.cf_platform_plans SET
  description = 'Para operações em crescimento que já usam automação no WhatsApp, campanhas de cobrança e inteligência artificial.',
  max_whatsapp_instances = 2,
  allow_own_evolution = true,
  allow_custom_domain = false,
  allow_white_label = false,
  ai_limit_month = 500
WHERE slug = 'pro';

UPDATE public.cf_platform_plans SET
  description = 'Para equipes com volume maior de clientes, cobranças e mensagens, com API pública, webhooks e White Label mediante liberação.',
  max_whatsapp_instances = 5,
  allow_own_evolution = true,
  allow_custom_domain = true,
  allow_white_label = true,
  ai_limit_month = 2000
WHERE slug = 'business';

UPDATE public.cf_platform_plans SET
  description = 'Pagamento único de R$ 99,90 com usuários, clientes, cobranças e mensagens ilimitados. Sem mensalidade, renovação ou cobrança recorrente.',
  max_whatsapp_instances = 0,
  allow_own_evolution = true,
  allow_custom_domain = true,
  allow_white_label = true,
  ai_limit_month = 0
WHERE slug = 'vitalicio';

-- 2) Matriz de recursos por plano ---------------------------------------------------
-- Garante que os recursos existam no catálogo antes de montar a matriz.
INSERT INTO public.cf_feature_catalog (feature_key, category, label, description, is_special, depends_on, sort_order)
VALUES
  ('wl_logo', 'White Label e parceiros', 'Logo e marca própria', 'Personalização da marca exibida na plataforma e no portal do cliente.', true, '{}', 500),
  ('wl_colors', 'White Label e parceiros', 'Cores personalizadas', 'Paleta de cores própria aplicada à interface.', true, '{}', 510),
  ('wl_white_label', 'White Label e parceiros', 'White Label completo', 'Operação com marca própria, incluindo remoção da marca da plataforma.', true, '{}', 520),
  ('wl_custom_domain', 'White Label e parceiros', 'Domínio personalizado', 'Publicação em domínio próprio com certificado SSL.', true, '{}', 530),
  ('pt_program', 'White Label e parceiros', 'Programa de parceiros', 'Cadastro e gestão de parceiros e revendedores.', true, '{}', 540),
  ('pt_reseller', 'White Label e parceiros', 'Revenda de planos', 'Revenda dos planos oficiais com margem configurada.', true, '{}', 550),
  ('pt_sub_reseller', 'White Label e parceiros', 'Sub-revenda', 'Criação de sub-revendedores em hierarquia.', true, '{}', 560),
  ('pt_managed_companies', 'White Label e parceiros', 'Carteira de empresas', 'Gestão das empresas clientes vinculadas ao parceiro.', true, '{}', 570),
  ('pt_commissions', 'White Label e parceiros', 'Comissões', 'Cálculo e acompanhamento de comissões de parceiros.', true, '{}', 580),
  ('pt_payouts', 'White Label e parceiros', 'Repasses e saques', 'Solicitação e controle de repasses financeiros.', true, '{}', 590),
  ('pt_panel', 'White Label e parceiros', 'Painel do parceiro', 'Área exclusiva do parceiro para acompanhar a operação.', true, '{}', 600),
  ('int_public_api', 'Integrações', 'API pública v1', 'Acesso programático com chaves e limites por plano.', false, '{}', 610),
  ('int_webhooks', 'Integrações', 'Webhooks de saída', 'Notificação de eventos do workspace para sistemas externos.', false, '{}', 620),
  ('int_ai', 'Inteligência artificial', 'Agente de IA', 'Assistente inteligente para análise e apoio à cobrança.', false, '{}', 630),
  ('int_ai_delinquency', 'Inteligência artificial', 'IA de inadimplência', 'Análise preditiva de risco de inadimplência.', false, '{}', 640),
  ('int_ai_receipts', 'Inteligência artificial', 'IA de recebimentos', 'Classificação e previsão de recebimentos.', false, '{}', 650),
  ('int_ai_reports', 'Inteligência artificial', 'IA de relatórios', 'Geração de relatórios e resumos inteligentes.', false, '{}', 660)
ON CONFLICT (feature_key) DO NOTHING;

-- 2.1) Recursos de IA: bloqueados no Gratuito e Básico, incluídos do Pro em diante.
INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT p.plan_slug, f.feature_key,
       CASE WHEN p.plan_slug IN ('pro', 'business', 'vitalicio') THEN 'included' ELSE 'blocked' END
FROM (VALUES ('gratuito'), ('basico'), ('pro'), ('business'), ('vitalicio')) AS p(plan_slug)
CROSS JOIN (VALUES ('int_ai'), ('int_ai_delinquency'), ('int_ai_receipts'), ('int_ai_reports')) AS f(feature_key)
ON CONFLICT (plan_slug, feature_key) DO UPDATE SET state = EXCLUDED.state, updated_at = now();

-- 2.2) API pública v1 e webhooks: incluídos apenas em Business e Vitalício.
INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT p.plan_slug, f.feature_key,
       CASE WHEN p.plan_slug IN ('business', 'vitalicio') THEN 'included' ELSE 'blocked' END
FROM (VALUES ('gratuito'), ('basico'), ('pro'), ('business'), ('vitalicio')) AS p(plan_slug)
CROSS JOIN (VALUES ('int_public_api'), ('int_webhooks')) AS f(feature_key)
ON CONFLICT (plan_slug, feature_key) DO UPDATE SET state = EXCLUDED.state, updated_at = now();

-- 2.3) White Label e parceiros: bloqueados até o Pro; no Business ficam mediante liberação
--      administrativa; no Vitalício ficam incluídos.
INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT p.plan_slug, f.feature_key,
       CASE
         WHEN p.plan_slug = 'vitalicio' THEN 'included'
         WHEN p.plan_slug = 'business' THEN 'admin_only'
         ELSE 'blocked'
       END
FROM (VALUES ('gratuito'), ('basico'), ('pro'), ('business'), ('vitalicio')) AS p(plan_slug)
CROSS JOIN (VALUES
  ('wl_logo'), ('wl_colors'), ('wl_white_label'), ('wl_custom_domain'),
  ('pt_program'), ('pt_reseller'), ('pt_sub_reseller'), ('pt_managed_companies'),
  ('pt_commissions'), ('pt_payouts'), ('pt_panel')
) AS f(feature_key)
ON CONFLICT (plan_slug, feature_key) DO UPDATE SET state = EXCLUDED.state, updated_at = now();

-- 2.4) Automação e campanhas: incluídas do Pro em diante; no Básico apenas a régua simples.
INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT p.plan_slug, f.feature_key,
       CASE WHEN p.plan_slug IN ('pro', 'business', 'vitalicio') THEN 'included' ELSE 'blocked' END
FROM (VALUES ('gratuito'), ('basico'), ('pro'), ('business'), ('vitalicio')) AS p(plan_slug)
CROSS JOIN (VALUES ('col_campaigns'), ('col_recovery'), ('col_scheduling'), ('col_notifications')) AS f(feature_key)
ON CONFLICT (plan_slug, feature_key) DO UPDATE SET state = EXCLUDED.state, updated_at = now();

-- 2.5) Registra a reformulação no histórico da matriz (idempotente por justificativa).
INSERT INTO public.cf_feature_change_log (scope, plan_slug, feature_key, previous_state, new_state, justification)
SELECT 'plan', 'todos', 'matriz_comercial', 'anterior', 'reformulada',
       'Etapa 78 — reformulação comercial dos planos: IA a partir do Pro, API/Webhooks no Business, White Label no Business (mediante liberação) e Vitalício (incluído).'
WHERE NOT EXISTS (
  SELECT 1 FROM public.cf_feature_change_log
  WHERE scope = 'plan' AND feature_key = 'matriz_comercial'
    AND justification LIKE 'Etapa 78%'
);
