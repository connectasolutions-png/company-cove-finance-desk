-- Fase 13 — SEO técnico e posicionamento orgânico
-- Migração aditiva: métricas anônimas de aquisição e conversão (sem dados pessoais).
-- Não altera tabelas, planos, preços ou limites existentes.

CREATE TABLE IF NOT EXISTS public.cf_seo_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name text NOT NULL CHECK (event_name IN (
    'page_view','signup_started','signup_completed','trial_started',
    'checkout_started','purchase_completed','cta_click'
  )),
  path text NOT NULL DEFAULT '/',
  referrer_host text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'direto',
  medium text NOT NULL DEFAULT '',
  campaign text NOT NULL DEFAULT '',
  session_id text NOT NULL DEFAULT '',
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cf_seo_events_created_idx
  ON public.cf_seo_events (created_at DESC);
CREATE INDEX IF NOT EXISTS cf_seo_events_name_created_idx
  ON public.cf_seo_events (event_name, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_seo_events_source_idx
  ON public.cf_seo_events (source, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_seo_events_path_idx
  ON public.cf_seo_events (path, created_at DESC);

ALTER TABLE public.cf_seo_events ENABLE ROW LEVEL SECURITY;

-- Somente administradores globais leem os agregados; a escrita pública ocorre
-- exclusivamente pelo servidor (service_role) após validação e rate limit.
DROP POLICY IF EXISTS cf_seo_events_global_admin_read ON public.cf_seo_events;
CREATE POLICY cf_seo_events_global_admin_read ON public.cf_seo_events
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

GRANT SELECT ON public.cf_seo_events TO authenticated;
GRANT ALL ON public.cf_seo_events TO service_role;

-- Retenção: mantém apenas 180 dias de eventos anônimos.
CREATE OR REPLACE FUNCTION public.cf_seo_events_prune()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.cf_seo_events WHERE created_at < now() - interval '180 days';
$$;

REVOKE ALL ON FUNCTION public.cf_seo_events_prune() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_seo_events_prune() TO service_role;
