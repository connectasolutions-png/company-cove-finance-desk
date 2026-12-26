-- Etapa 67 — Evolution API própria por comprador White Label, WhatsApp institucional,
-- limites de WhatsApp nos planos e histórico de conexões.
-- Migração aditiva e idempotente: não remove conexões, dados, planos ou permissões existentes.

-- 1) Configuração Evolution API própria de cada comprador White Label (parceiro).
--    As credenciais ficam cifradas (AES-256-GCM) e nunca são expostas ao frontend.
CREATE TABLE IF NOT EXISTS public.cf_partner_evolution_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL UNIQUE REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'platform' CHECK (mode IN ('platform', 'own')),
  base_url text NOT NULL DEFAULT '',
  api_key_ciphertext text NOT NULL DEFAULT '',
  webhook_url text NOT NULL DEFAULT '',
  connection_status text NOT NULL DEFAULT 'not_configured',
  last_checked_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  max_instances integer NOT NULL DEFAULT 0,
  max_messages_month integer NOT NULL DEFAULT 0,
  allow_client_own_number boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 0,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_partner_evolution_config_partner_idx
  ON public.cf_partner_evolution_config(partner_id, active);

-- 2) Instâncias lógicas de WhatsApp: uma por empresa cliente (isolamento multiempresa).
CREATE TABLE IF NOT EXISTS public.cf_evolution_instances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid REFERENCES public.cf_partners(id) ON DELETE SET NULL,
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  instance_name text NOT NULL UNIQUE,
  provider text NOT NULL DEFAULT 'evolution',
  owner_scope text NOT NULL DEFAULT 'workspace' CHECK (owner_scope IN ('workspace', 'partner', 'platform')),
  status text NOT NULL DEFAULT 'not_connected'
    CHECK (status IN ('not_connected','creating','qr_pending','awaiting_scan','connecting','connected','disconnected','session_expired','error')),
  phone_number text NOT NULL DEFAULT '',
  profile_name text NOT NULL DEFAULT '',
  last_qr_at timestamptz,
  connected_at timestamptz,
  last_seen_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  suspended boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_evolution_instances_workspace_idx
  ON public.cf_evolution_instances(workspace_id, status);
-- Uma instância lógica exclusiva por empresa cliente (isolamento multiempresa).
CREATE UNIQUE INDEX IF NOT EXISTS cf_evolution_instances_workspace_uid
  ON public.cf_evolution_instances(workspace_id);
CREATE INDEX IF NOT EXISTS cf_evolution_instances_partner_idx
  ON public.cf_evolution_instances(partner_id, status);

-- 3) Histórico de conexão / eventos (sem armazenar QR Code).
CREATE TABLE IF NOT EXISTS public.cf_evolution_connection_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid REFERENCES public.cf_partners(id) ON DELETE SET NULL,
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  instance_name text NOT NULL DEFAULT '',
  event_type text NOT NULL DEFAULT 'status',
  status text NOT NULL DEFAULT '',
  detail text NOT NULL DEFAULT '',
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_evolution_connection_events_ws_idx
  ON public.cf_evolution_connection_events(workspace_id, created_at DESC);

-- 4) Ampliação das configurações existentes (compatibilidade preservada).
ALTER TABLE public.cf_evolution_config ADD COLUMN IF NOT EXISTS partner_id uuid;
ALTER TABLE public.cf_evolution_config ADD COLUMN IF NOT EXISTS instance_mode text NOT NULL DEFAULT 'workspace';
ALTER TABLE public.cf_evolution_config ADD COLUMN IF NOT EXISTS managed_by_platform boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_evolution_config ADD COLUMN IF NOT EXISTS phone_number text NOT NULL DEFAULT '';
ALTER TABLE public.cf_evolution_config ADD COLUMN IF NOT EXISTS connected_at timestamptz;

ALTER TABLE public.cf_platform_evolution_config ADD COLUMN IF NOT EXISTS institutional_number text NOT NULL DEFAULT '';
ALTER TABLE public.cf_platform_evolution_config ADD COLUMN IF NOT EXISTS institutional_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_platform_evolution_config ADD COLUMN IF NOT EXISTS default_mode text NOT NULL DEFAULT 'platform';
ALTER TABLE public.cf_platform_evolution_config ADD COLUMN IF NOT EXISTS max_instances_per_partner integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_platform_evolution_config ADD COLUMN IF NOT EXISTS max_messages_month integer NOT NULL DEFAULT 0;

-- 5) Limites de WhatsApp e recursos White Label nos planos oficiais (sem alterar preços).
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS max_whatsapp_instances integer NOT NULL DEFAULT 1;
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS allow_own_evolution boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS allow_custom_domain boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS allow_white_label boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_platform_plans ADD COLUMN IF NOT EXISTS ai_limit_month integer NOT NULL DEFAULT 0;

ALTER TABLE public.cf_wl_plans ADD COLUMN IF NOT EXISTS max_whatsapp_instances integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_wl_plans ADD COLUMN IF NOT EXISTS max_messages_month integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_wl_plans ADD COLUMN IF NOT EXISTS allow_own_evolution boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_wl_plans ADD COLUMN IF NOT EXISTS allow_custom_domain boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_wl_plans ADD COLUMN IF NOT EXISTS allow_white_label boolean NOT NULL DEFAULT true;
ALTER TABLE public.cf_wl_plans ADD COLUMN IF NOT EXISTS ai_limit_month integer NOT NULL DEFAULT 0;

-- Limites de WhatsApp derivados dos limites já existentes (não inventa preços nem condições).
UPDATE public.cf_platform_plans SET max_whatsapp_instances = 1 WHERE slug IN ('gratuito', 'basico') AND max_whatsapp_instances = 1;
UPDATE public.cf_platform_plans SET max_whatsapp_instances = 2 WHERE slug = 'pro' AND max_whatsapp_instances = 1;
UPDATE public.cf_platform_plans SET max_whatsapp_instances = 5 WHERE slug = 'business' AND max_whatsapp_instances = 1;
UPDATE public.cf_platform_plans SET max_whatsapp_instances = 0, allow_own_evolution = true, allow_custom_domain = true, allow_white_label = true
  WHERE slug = 'vitalicio';
UPDATE public.cf_platform_plans SET allow_own_evolution = true WHERE slug IN ('pro', 'business') AND allow_own_evolution = false;

-- 6) RLS: leitura restrita ao escopo do parceiro/empresa; escrita apenas pelo backend (service_role).
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_partner_evolution_config',
    'cf_evolution_instances',
    'cf_evolution_connection_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS cf_partner_evolution_config_select ON public.cf_partner_evolution_config;
CREATE POLICY cf_partner_evolution_config_select ON public.cf_partner_evolution_config
  FOR SELECT TO authenticated
  USING (
    partner_id IN (SELECT public.cf_user_partner_scope())
    OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role = 'global_admin')
  );

DROP POLICY IF EXISTS cf_evolution_instances_select ON public.cf_evolution_instances;
CREATE POLICY cf_evolution_instances_select ON public.cf_evolution_instances
  FOR SELECT TO authenticated
  USING (
    workspace_id IN (SELECT public.cf_user_workspace_ids())
    OR partner_id IN (SELECT public.cf_user_partner_scope())
    OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role = 'global_admin')
  );

DROP POLICY IF EXISTS cf_evolution_connection_events_select ON public.cf_evolution_connection_events;
CREATE POLICY cf_evolution_connection_events_select ON public.cf_evolution_connection_events
  FOR SELECT TO authenticated
  USING (
    workspace_id IN (SELECT public.cf_user_workspace_ids())
    OR partner_id IN (SELECT public.cf_user_partner_scope())
    OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role = 'global_admin')
  );

-- 7) Índices de apoio para consultas de status e limites.
CREATE INDEX IF NOT EXISTS cf_evolution_config_partner_idx ON public.cf_evolution_config(partner_id);
CREATE INDEX IF NOT EXISTS cf_messages_workspace_instance_idx ON public.cf_messages(workspace_id, instance_name, created_at DESC);
