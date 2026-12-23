-- Etapa 31 — Prontidão para publicação (go-live) e checklist de lançamento
-- Migração aditiva e idempotente. Não altera dados, planos, preços nem políticas existentes.
-- Registra apenas as conferências manuais do titular (checklist de lançamento).
-- As verificações automáticas (variáveis de servidor, Mercado Pago, Evolution, cron,
-- backup, privacidade, domínios, webhooks) são calculadas em tempo real pelo backend.

CREATE TABLE IF NOT EXISTS public.cf_launch_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  check_key text NOT NULL UNIQUE,
  area text NOT NULL DEFAULT 'geral',
  label text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ok','blocked','not_applicable')),
  notes text NOT NULL DEFAULT '',
  evidence text NOT NULL DEFAULT '',
  checked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cf_launch_checks_status_idx
  ON public.cf_launch_checks(status, updated_at DESC);

ALTER TABLE public.cf_launch_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_launch_checks FROM anon, authenticated;
GRANT ALL ON public.cf_launch_checks TO service_role;
GRANT SELECT ON public.cf_launch_checks TO authenticated;

DROP POLICY IF EXISTS cf_launch_checks_global_admin_read ON public.cf_launch_checks;
CREATE POLICY cf_launch_checks_global_admin_read ON public.cf_launch_checks
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

-- Histórico das alterações do checklist (quem marcou, quando e o que mudou).
CREATE TABLE IF NOT EXISTS public.cf_launch_check_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  check_key text NOT NULL,
  from_status text NOT NULL DEFAULT '',
  to_status text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cf_launch_check_events_key_idx
  ON public.cf_launch_check_events(check_key, created_at DESC);

ALTER TABLE public.cf_launch_check_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_launch_check_events FROM anon, authenticated;
GRANT ALL ON public.cf_launch_check_events TO service_role;
GRANT SELECT ON public.cf_launch_check_events TO authenticated;

DROP POLICY IF EXISTS cf_launch_check_events_global_admin_read ON public.cf_launch_check_events;
CREATE POLICY cf_launch_check_events_global_admin_read ON public.cf_launch_check_events
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));
