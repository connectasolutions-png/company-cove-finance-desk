-- ETAPA 33 (complemento) — Controle administrativo avançado de recursos.
-- Migração aditiva e idempotente. Não altera preços, limites, trial ou regras comerciais.
-- 1) Liberações temporárias por empresa (expiração automática).
-- 2) Recursos complementares do catálogo (Comunicação, Portal, Inteligência artificial).

-- 1) Liberações temporárias: data de expiração opcional no override da empresa.
ALTER TABLE public.cf_workspace_feature_overrides
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE public.cf_workspace_feature_overrides
  ADD COLUMN IF NOT EXISTS granted_by uuid;

CREATE INDEX IF NOT EXISTS cf_ws_feature_overrides_expires_idx
  ON public.cf_workspace_feature_overrides(expires_at)
  WHERE expires_at IS NOT NULL;

-- 2) Recursos complementares do catálogo central.
INSERT INTO public.cf_feature_catalog (feature_key, category, label, description, is_special, depends_on, sort_order) VALUES
  ('col_notifications','Comunicação','Notificações','Notificações e avisos automáticos para clientes e equipe.',false,'{}',195),
  ('int_ai_delinquency','Inteligência artificial','Previsão de inadimplência','Estimativa de risco de atraso por cliente.',false,'{int_ai}',270),
  ('int_ai_receipts','Inteligência artificial','Análise de recebimentos','Padrões e melhores horários de recebimento.',false,'{int_ai}',280),
  ('int_ai_reports','Inteligência artificial','Relatórios inteligentes','Relatórios gerenciais gerados com apoio de IA.',false,'{int_ai}',290),
  ('portal_contracts','Portal do Cliente','Contratos no portal','Consulta de contratos e documentos pelo Portal do Cliente.',false,'{portal_basic}',380),
  ('portal_receipts','Portal do Cliente','Comprovantes','Emissão e consulta de comprovantes de pagamento no portal.',false,'{portal_basic}',390)
ON CONFLICT (feature_key) DO NOTHING;

-- Matriz inicial dos recursos complementares (nunca sobrescreve edição do administrador).
INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT v.plan_slug, v.feature_key, v.state
FROM (VALUES
  ('basico','portal_receipts','included'),
  ('pro','portal_receipts','included'),('pro','portal_contracts','included'),
  ('pro','col_notifications','included'),('pro','int_ai_delinquency','included'),
  ('pro','int_ai_receipts','included'),('pro','int_ai_reports','included'),
  ('business','portal_receipts','included'),('business','portal_contracts','included'),
  ('business','col_notifications','included'),('business','int_ai_delinquency','included'),
  ('business','int_ai_receipts','included'),('business','int_ai_reports','included'),
  ('vitalicio','portal_receipts','included'),('vitalicio','portal_contracts','included'),
  ('vitalicio','col_notifications','included'),('vitalicio','int_ai_delinquency','included'),
  ('vitalicio','int_ai_receipts','included'),('vitalicio','int_ai_reports','included')
) AS v(plan_slug, feature_key, state)
ON CONFLICT (plan_slug, feature_key) DO NOTHING;

-- Demais combinações dos recursos complementares ficam explicitamente bloqueadas.
INSERT INTO public.cf_plan_features (plan_slug, feature_key, state)
SELECT p.plan_slug, c.feature_key, 'blocked'
FROM (VALUES ('gratuito'),('basico'),('pro'),('business'),('vitalicio')) AS p(plan_slug)
CROSS JOIN public.cf_feature_catalog c
WHERE c.feature_key IN (
  'col_notifications','int_ai_delinquency','int_ai_receipts','int_ai_reports',
  'portal_contracts','portal_receipts'
)
ON CONFLICT (plan_slug, feature_key) DO NOTHING;
