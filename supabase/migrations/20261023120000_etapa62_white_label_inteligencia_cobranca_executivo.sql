-- Etapa 62 — Arquitetura White Label (3 níveis), inteligência financeira preditiva,
-- cobrança inteligente e centro de comando executivo.
-- Migração aditiva e idempotente: não altera dados, planos ou permissões existentes.

-- 1) Licenças White Label (Nível 1 → Nível 2)
CREATE TABLE IF NOT EXISTS public.cf_wl_licenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  license_code text NOT NULL DEFAULT '',
  plan_name text NOT NULL DEFAULT 'white_label',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','trial','suspended','cancelled')),
  max_companies integer NOT NULL DEFAULT 0,
  max_users integer NOT NULL DEFAULT 0,
  max_ai_requests_month integer NOT NULL DEFAULT 0,
  allowed_modules text[] NOT NULL DEFAULT '{}'::text[],
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  activated_at timestamptz NOT NULL DEFAULT now(),
  suspended_at timestamptz,
  expires_at timestamptz,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id)
);

-- 2) Módulos habilitados pelo proprietário White Label (dentro da licença)
CREATE TABLE IF NOT EXISTS public.cf_wl_module_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  module_key text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id, module_key)
);

-- 3) Liberação por empresa cliente (Nível 2 → Nível 3)
CREATE TABLE IF NOT EXISTS public.cf_wl_workspace_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.cf_partners(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  module_key text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id, workspace_id, module_key)
);
CREATE INDEX IF NOT EXISTS cf_wl_workspace_modules_ws_idx ON public.cf_wl_workspace_modules(workspace_id, module_key);

-- 4) Configuração da cobrança inteligente (exclusiva do admin principal e do proprietário White Label)
CREATE TABLE IF NOT EXISTS public.cf_collection_intel_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  partner_id uuid REFERENCES public.cf_partners(id) ON DELETE SET NULL,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id)
);

-- 5) Eventos de cobrança/negociação (tentativas, acordos, pagamentos, cancelamentos)
CREATE TABLE IF NOT EXISTS public.cf_collection_intel_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  charge_id uuid,
  client_id uuid,
  negotiation_id uuid,
  event_type text NOT NULL DEFAULT 'attempt' CHECK (event_type IN ('attempt','delivery','response','agreement','agreement_fulfilled','agreement_broken','payment','cancellation','discount_applied')),
  channel text NOT NULL DEFAULT '',
  outcome text NOT NULL DEFAULT '',
  amount_cents integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_collection_intel_events_ws_idx ON public.cf_collection_intel_events(workspace_id, created_at DESC);

-- 6) Preferências de indicadores visíveis do centro de comando executivo
CREATE TABLE IF NOT EXISTS public.cf_executive_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  visible_indicators text[] NOT NULL DEFAULT '{}'::text[],
  default_period text NOT NULL DEFAULT 'month',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);

-- 7) RLS: isolamento entre compradores White Label e entre empresas clientes.
--    Leitura autenticada apenas para o próprio escopo; escrita somente pelo backend (service_role).
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_wl_licenses',
    'cf_wl_module_settings',
    'cf_wl_workspace_modules',
    'cf_collection_intel_settings',
    'cf_collection_intel_events',
    'cf_executive_preferences'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- Licenças e módulos do parceiro: somente membros ativos do próprio parceiro ou global_admin.
DROP POLICY IF EXISTS cf_wl_licenses_select_scope ON public.cf_wl_licenses;
CREATE POLICY cf_wl_licenses_select_scope ON public.cf_wl_licenses
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cf_partner_members m
      WHERE m.partner_id = cf_wl_licenses.partner_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'global_admin'
    )
  );

DROP POLICY IF EXISTS cf_wl_module_settings_select_scope ON public.cf_wl_module_settings;
CREATE POLICY cf_wl_module_settings_select_scope ON public.cf_wl_module_settings
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cf_partner_members m
      WHERE m.partner_id = cf_wl_module_settings.partner_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'global_admin'
    )
  );

-- Liberações por empresa: membros ativos da empresa OU do parceiro proprietário OU global_admin.
DROP POLICY IF EXISTS cf_wl_workspace_modules_select_scope ON public.cf_wl_workspace_modules;
CREATE POLICY cf_wl_workspace_modules_select_scope ON public.cf_wl_workspace_modules
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cf_workspace_members wm
      WHERE wm.workspace_id = cf_wl_workspace_modules.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.cf_partner_members m
      WHERE m.partner_id = cf_wl_workspace_modules.partner_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'global_admin'
    )
  );

-- Configuração da cobrança inteligente: leitura apenas para administradores do parceiro/empresa.
DROP POLICY IF EXISTS cf_collection_intel_settings_select_scope ON public.cf_collection_intel_settings;
CREATE POLICY cf_collection_intel_settings_select_scope ON public.cf_collection_intel_settings
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cf_workspace_members wm
      WHERE wm.workspace_id = cf_collection_intel_settings.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.status = 'active'
        AND wm.job_role IN ('proprietario','administrador')
    )
    OR EXISTS (
      SELECT 1 FROM public.cf_partner_members m
      WHERE m.partner_id = cf_collection_intel_settings.partner_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'global_admin'
    )
  );

DROP POLICY IF EXISTS cf_collection_intel_events_select_scope ON public.cf_collection_intel_events;
CREATE POLICY cf_collection_intel_events_select_scope ON public.cf_collection_intel_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cf_workspace_members wm
      WHERE wm.workspace_id = cf_collection_intel_events.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'global_admin'
    )
  );

DROP POLICY IF EXISTS cf_executive_preferences_select_scope ON public.cf_executive_preferences;
CREATE POLICY cf_executive_preferences_select_scope ON public.cf_executive_preferences
  FOR SELECT TO authenticated
  USING (
    cf_executive_preferences.user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.cf_workspace_members wm
      WHERE wm.workspace_id = cf_executive_preferences.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.status = 'active'
    )
  );
