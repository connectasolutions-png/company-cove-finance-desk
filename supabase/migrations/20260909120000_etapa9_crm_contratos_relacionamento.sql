-- ETAPA 9 — CRM avançado, contratos digitais e relacionamento
-- Migração aditiva: amplia cf_clients, cf_contracts, cf_support_requests e cria
-- tabelas de apoio (contatos, jornada, etiquetas, modelos/versões de contrato,
-- evidências de assinatura e anexos privados de atendimento).
-- Não cria segundo cadastro de clientes, não altera preços/limites e não envia mensagens.

-- 1. CRM no cadastro existente de clientes (aditivo, sem alterar dados)
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS lifecycle_stage text NOT NULL DEFAULT 'ativo';
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS owner_user_id uuid;
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS internal_notes text NOT NULL DEFAULT '';
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS last_contact_at timestamptz;
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS churn_reason text NOT NULL DEFAULT '';
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS churned_at timestamptz;
ALTER TABLE public.cf_clients ADD COLUMN IF NOT EXISTS relationship_started_at date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cf_clients_lifecycle_stage_check'
  ) THEN
    ALTER TABLE public.cf_clients
      ADD CONSTRAINT cf_clients_lifecycle_stage_check
      CHECK (lifecycle_stage IN ('lead','em_negociacao','ativo','em_renovacao','em_risco','inativo'));
  END IF;
END $$;

-- 2. Etiquetas personalizadas por empresa
CREATE TABLE IF NOT EXISTS public.cf_crm_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#6366f1',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);

-- 3. Histórico de contatos, reuniões e atividades
CREATE TABLE IF NOT EXISTS public.cf_client_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.cf_clients(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'contato'
    CHECK (kind IN ('contato','reuniao','ligacao','whatsapp','email','visita','tarefa','observacao')),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  occurred_at timestamptz NOT NULL DEFAULT now(),
  follow_up_at timestamptz,
  owner_user_id uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_client_contacts_client_idx
  ON public.cf_client_contacts(workspace_id, client_id, occurred_at DESC);

-- 4. Etapas da jornada configuráveis por empresa
CREATE TABLE IF NOT EXISTS public.cf_journey_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  stage_key text NOT NULL
    CHECK (stage_key IN ('lead','em_negociacao','ativo','em_renovacao','em_risco','inativo')),
  label text NOT NULL,
  color text NOT NULL DEFAULT '#6366f1',
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, stage_key)
);

-- 5. Histórico de movimentações da jornada
CREATE TABLE IF NOT EXISTS public.cf_client_journey_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.cf_clients(id) ON DELETE CASCADE,
  from_stage text NOT NULL DEFAULT '',
  to_stage text NOT NULL,
  note text NOT NULL DEFAULT '',
  moved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_client_journey_client_idx
  ON public.cf_client_journey_history(workspace_id, client_id, created_at DESC);

-- 6. Contratos digitais: modelos, versões e evidências de assinatura
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS template_id uuid;
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS services jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS payment_terms text NOT NULL DEFAULT '';
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS renewal_mode text NOT NULL DEFAULT 'manual';
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS renewal_notice_days integer NOT NULL DEFAULT 30;
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS cancel_reason text NOT NULL DEFAULT '';
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS signature_status text NOT NULL DEFAULT 'not_requested';
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS signature_provider text NOT NULL DEFAULT '';
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS signature_external_id text NOT NULL DEFAULT '';
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS signature_sent_at timestamptz;
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS signature_signed_at timestamptz;
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS signature_evidence jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.cf_contract_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_contract_templates_ws_idx
  ON public.cf_contract_templates(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.cf_contract_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  contract_id uuid NOT NULL REFERENCES public.cf_contracts(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  change_note text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contract_id, version)
);
CREATE INDEX IF NOT EXISTS cf_contract_versions_contract_idx
  ON public.cf_contract_versions(contract_id, version DESC);

CREATE TABLE IF NOT EXISTS public.cf_contract_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  contract_id uuid NOT NULL REFERENCES public.cf_contracts(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT '',
  external_id text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'not_configured'
    CHECK (status IN ('not_configured','not_requested','requested','viewed','signed','refused','cancelled','error')),
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  note text NOT NULL DEFAULT '',
  requested_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_contract_signatures_contract_idx
  ON public.cf_contract_signatures(contract_id, created_at DESC);

-- 7. Atendimento: vínculo com cliente/cobrança/contrato, prioridade, prazo e anexos privados
ALTER TABLE public.cf_support_requests ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES public.cf_clients(id) ON DELETE SET NULL;
ALTER TABLE public.cf_support_requests ADD COLUMN IF NOT EXISTS charge_id uuid REFERENCES public.cf_charges(id) ON DELETE SET NULL;
ALTER TABLE public.cf_support_requests ADD COLUMN IF NOT EXISTS contract_id uuid REFERENCES public.cf_contracts(id) ON DELETE SET NULL;
ALTER TABLE public.cf_support_requests ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal';
ALTER TABLE public.cf_support_requests ADD COLUMN IF NOT EXISTS assignee_user_id uuid;
ALTER TABLE public.cf_support_requests ADD COLUMN IF NOT EXISTS due_at timestamptz;
ALTER TABLE public.cf_support_requests ADD COLUMN IF NOT EXISTS first_response_at timestamptz;
ALTER TABLE public.cf_support_requests ADD COLUMN IF NOT EXISTS resolved_at timestamptz;
ALTER TABLE public.cf_support_replies ADD COLUMN IF NOT EXISTS is_internal boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cf_support_requests_priority_check'
  ) THEN
    ALTER TABLE public.cf_support_requests
      ADD CONSTRAINT cf_support_requests_priority_check
      CHECK (priority IN ('low','normal','high','urgent'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.cf_support_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.cf_support_requests(id) ON DELETE CASCADE,
  reply_id uuid REFERENCES public.cf_support_replies(id) ON DELETE SET NULL,
  file_path text NOT NULL DEFAULT '',
  file_url text NOT NULL DEFAULT '',
  file_name text NOT NULL DEFAULT '',
  file_size integer NOT NULL DEFAULT 0,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_support_attachments_request_idx
  ON public.cf_support_attachments(request_id, created_at);

-- 8. RLS: isolamento por empresa (membros da empresa ou admin global)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_crm_tags','cf_client_contacts','cf_journey_stages','cf_client_journey_history',
    'cf_contract_templates','cf_contract_versions','cf_contract_signatures','cf_support_attachments'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_member_all', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),''global_admin''))) WITH CHECK (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),''global_admin'')))',
      t || '_member_all', t
    );
  END LOOP;
END $$;
