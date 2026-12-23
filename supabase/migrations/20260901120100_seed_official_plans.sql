-- ETAPA 2 — Seed dos planos oficiais (valores fechados)
INSERT INTO public.cf_platform_plans
  (name, slug, monthly_price_cents, billing_type, member_limit, client_limit, charge_limit, monthly_message_limit, trial_days, is_unlimited, active, sort_order, description)
VALUES
  ('Gratuito', 'gratuito', 0, 'trial', 1, 10, 50, 100, 7, false, true, 1, 'Trial de 7 dias com até 10 clientes.'),
  ('Básico', 'basico', 2990, 'monthly', 1, 100, 100, 300, 0, false, true, 2, 'Plano mensal para organizar cobranças e clientes.'),
  ('Pro', 'pro', 3990, 'monthly', 2, 300, 500, 1500, 0, false, true, 3, 'Plano mensal com automação WhatsApp e IA.'),
  ('Business', 'business', 6990, 'monthly', 5, 500, 2000, 5000, 0, false, true, 4, 'Plano mensal para equipes com maior volume.'),
  ('Vitalício', 'vitalicio', 9990, 'lifetime', NULL, NULL, NULL, NULL, 0, true, true, 5, 'Pagamento único de R$ 99,90 com recursos ilimitados, sem recorrência.')
ON CONFLICT DO NOTHING;

-- Normaliza registros existentes pelo slug/nome
UPDATE public.cf_platform_plans SET monthly_price_cents = 0, billing_type = 'trial', member_limit = 1, client_limit = 10, charge_limit = 50, monthly_message_limit = 100, trial_days = 7, is_unlimited = false, sort_order = 1 WHERE lower(name) = 'gratuito';
UPDATE public.cf_platform_plans SET monthly_price_cents = 2990, billing_type = 'monthly', member_limit = 1, client_limit = 100, charge_limit = 100, monthly_message_limit = 300, is_unlimited = false, sort_order = 2 WHERE lower(name) = 'básico' OR lower(name) = 'basico';
UPDATE public.cf_platform_plans SET monthly_price_cents = 3990, billing_type = 'monthly', member_limit = 2, client_limit = 300, charge_limit = 500, monthly_message_limit = 1500, is_unlimited = false, sort_order = 3 WHERE lower(name) = 'pro';
UPDATE public.cf_platform_plans SET monthly_price_cents = 6990, billing_type = 'monthly', member_limit = 5, client_limit = 500, charge_limit = 2000, monthly_message_limit = 5000, is_unlimited = false, sort_order = 4 WHERE lower(name) = 'business';
UPDATE public.cf_platform_plans SET monthly_price_cents = 9990, billing_type = 'lifetime', member_limit = NULL, client_limit = NULL, charge_limit = NULL, monthly_message_limit = NULL, is_unlimited = true, sort_order = 5 WHERE lower(name) = 'vitalício' OR lower(name) = 'vitalicio';
