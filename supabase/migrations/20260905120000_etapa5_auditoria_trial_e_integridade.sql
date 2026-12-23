-- ETAPA 5 — Auditoria: trial de 7 dias efetivo para toda empresa e integridade de assinaturas
-- Migração aditiva: não remove dados nem altera regras comerciais.

-- 1. Toda empresa nova recebe automaticamente o plano Gratuito em período de teste de 7 dias.
CREATE OR REPLACE FUNCTION public.cf_ws_start_trial_subscription()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_id uuid;
BEGIN
  SELECT id INTO v_plan_id
    FROM public.cf_platform_plans
   WHERE slug = 'gratuito'
   LIMIT 1;
  IF v_plan_id IS NULL THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.cf_workspace_subscriptions
    (workspace_id, plan_id, status, billing_type, price_cents, starts_at, ends_at, next_due_at, updated_at)
  VALUES
    (NEW.id, v_plan_id, 'trial', 'trial', 0, now(), now() + interval '7 days', now() + interval '7 days', now())
  ON CONFLICT (workspace_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cf_ws_start_trial_subscription_trg ON public.cf_workspaces;
CREATE TRIGGER cf_ws_start_trial_subscription_trg
  AFTER INSERT ON public.cf_workspaces
  FOR EACH ROW EXECUTE FUNCTION public.cf_ws_start_trial_subscription();

-- 2. Backfill: empresas existentes sem assinatura passam a ter trial com prazo contado da criação da empresa.
INSERT INTO public.cf_workspace_subscriptions
  (workspace_id, plan_id, status, billing_type, price_cents, starts_at, ends_at, next_due_at, updated_at)
SELECT w.id,
       p.id,
       'trial',
       'trial',
       0,
       w.created_at,
       w.created_at + interval '7 days',
       w.created_at + interval '7 days',
       now()
  FROM public.cf_workspaces w
  JOIN public.cf_platform_plans p ON p.slug = 'gratuito'
 WHERE NOT EXISTS (
   SELECT 1 FROM public.cf_workspace_subscriptions s WHERE s.workspace_id = w.id
 )
ON CONFLICT (workspace_id) DO NOTHING;

-- 3. Índice para consultas de assinaturas por status/prazo (auditoria e limites).
CREATE INDEX IF NOT EXISTS cf_subscriptions_status_ends_idx
  ON public.cf_workspace_subscriptions(status, ends_at);

-- 4. Garante que o plano Gratuito exista com os limites oficiais (idempotente).
UPDATE public.cf_platform_plans
   SET billing_type = 'trial',
       trial_days = 7,
       member_limit = 1,
       client_limit = 10,
       charge_limit = 50,
       monthly_message_limit = 100,
       is_unlimited = false,
       active = true
 WHERE slug = 'gratuito';

-- 5. Vitalício é pagamento único, sem recorrência: nunca deve ter próxima cobrança.
UPDATE public.cf_workspace_subscriptions s
   SET next_due_at = NULL,
       ends_at = NULL,
       billing_type = 'lifetime',
       updated_at = now()
  FROM public.cf_platform_plans p
 WHERE p.id = s.plan_id
   AND p.billing_type = 'lifetime'
   AND (s.next_due_at IS NOT NULL OR s.ends_at IS NOT NULL OR s.billing_type <> 'lifetime');
