-- ETAPA 18 — Finalização do funil comercial e contratação
-- Migração exclusivamente aditiva: apenas índices de apoio para as consultas
-- de idempotência do checkout (reaproveitamento de PIX pendente) e do vínculo
-- de compras públicas à empresa. Não altera planos, preços, limites nem dados.

-- 1. Reaproveitamento de compra pública pendente por e-mail + plano.
CREATE INDEX IF NOT EXISTS cf_plan_purchases_pending_lookup_idx
  ON public.cf_plan_purchases (payer_email, plan_slug, status, pix_expires_at DESC);

-- 2. Reaproveitamento de cobrança de assinatura pendente por empresa + plano.
CREATE INDEX IF NOT EXISTS cf_sub_payments_pending_lookup_idx
  ON public.cf_subscription_payments (workspace_id, plan_slug, status, pix_expires_at DESC);

-- 3. Histórico de compras por empresa (página Minha Assinatura).
CREATE INDEX IF NOT EXISTS cf_plan_purchases_workspace_created_idx
  ON public.cf_plan_purchases (workspace_id, created_at DESC);

-- 4. Histórico de eventos de assinatura por empresa (auditoria de upgrade/downgrade/renovação).
CREATE INDEX IF NOT EXISTS cf_subscription_events_workspace_created_idx
  ON public.cf_subscription_events (workspace_id, created_at DESC);
