-- Etapa 30 — LGPD, privacidade e documentação jurídica
-- Migração aditiva e idempotente. Não apaga nem altera dados financeiros/históricos.
-- Nenhuma exclusão automática é executada: o sistema registra solicitações, prazos,
-- verificação de identidade, retenção e exportação de dados do titular.

-- 1. Amplia o registro de solicitações do titular (cf_privacy_requests)
ALTER TABLE public.cf_privacy_requests ADD COLUMN IF NOT EXISTS protocol text NOT NULL DEFAULT '';
ALTER TABLE public.cf_privacy_requests ADD COLUMN IF NOT EXISTS due_at timestamptz;
ALTER TABLE public.cf_privacy_requests ADD COLUMN IF NOT EXISTS identity_verified boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_privacy_requests ADD COLUMN IF NOT EXISTS verified_at timestamptz;
ALTER TABLE public.cf_privacy_requests ADD COLUMN IF NOT EXISTS verified_by uuid;
ALTER TABLE public.cf_privacy_requests ADD COLUMN IF NOT EXISTS legal_hold boolean NOT NULL DEFAULT false;
ALTER TABLE public.cf_privacy_requests ADD COLUMN IF NOT EXISTS legal_hold_reason text NOT NULL DEFAULT '';
ALTER TABLE public.cf_privacy_requests ADD COLUMN IF NOT EXISTS retention_until date;
ALTER TABLE public.cf_privacy_requests ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'workspace';
ALTER TABLE public.cf_privacy_requests ADD COLUMN IF NOT EXISTS updated_by uuid;

CREATE INDEX IF NOT EXISTS cf_privacy_requests_status_idx
  ON public.cf_privacy_requests(workspace_id, status, created_at DESC);

-- 2. Histórico de tramitação das solicitações
CREATE TABLE IF NOT EXISTS public.cf_privacy_request_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.cf_privacy_requests(id) ON DELETE CASCADE,
  event_type text NOT NULL DEFAULT 'note',
  note text NOT NULL DEFAULT '',
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_privacy_request_events_req_idx
  ON public.cf_privacy_request_events(request_id, created_at DESC);

-- 3. Configuração de privacidade por empresa (canal do titular, prazo e retenção)
CREATE TABLE IF NOT EXISTS public.cf_privacy_settings (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  dpo_name text NOT NULL DEFAULT '',
  dpo_email text NOT NULL DEFAULT '',
  contact_channel text NOT NULL DEFAULT '',
  response_days integer NOT NULL DEFAULT 15 CHECK (response_days BETWEEN 1 AND 60),
  retention_years integer NOT NULL DEFAULT 5 CHECK (retention_years BETWEEN 1 AND 30),
  legal_hold_default boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Documentos jurídicos versionados (por empresa; workspace_id nulo = modelo da plataforma)
CREATE TABLE IF NOT EXISTS public.cf_privacy_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  doc_key text NOT NULL CHECK (doc_key IN ('privacy_policy','terms_of_use','cookie_policy','data_processing')),
  title text NOT NULL DEFAULT '',
  version text NOT NULL DEFAULT '1.0',
  content text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  requires_legal_review boolean NOT NULL DEFAULT true,
  published_at timestamptz,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cf_privacy_documents_scope_key_idx
  ON public.cf_privacy_documents(COALESCE(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid), doc_key);

-- 5. RLS: tabelas por empresa seguem o padrão de membros (mesmo padrão da Etapa 11)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cf_privacy_request_events','cf_privacy_settings','cf_privacy_documents']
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

-- 6. Exportação dos dados pessoais de um cliente (somente leitura; executável só por service_role)
CREATE OR REPLACE FUNCTION public.cf_privacy_export_client(p_workspace_id uuid, p_client_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_client jsonb;
BEGIN
  SELECT jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'email', c.email,
    'cpf_masked', c.cpf_masked,
    'phone_raw', c.phone_raw,
    'phone_sanitized', c.phone_sanitized,
    'company_name', c.company_name,
    'address', c.address,
    'city', c.city,
    'notes', c.notes,
    'tags', c.tags,
    'status', c.status,
    'total_billed_cents', c.total_billed_cents,
    'total_paid_cents', c.total_paid_cents,
    'created_at', c.created_at,
    'updated_at', c.updated_at
  ) INTO v_client
  FROM public.cf_clients c
  WHERE c.id = p_client_id AND c.workspace_id = p_workspace_id;

  IF v_client IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'generated_at', now(),
    'client', v_client,
    'charges', COALESCE((
      SELECT jsonb_agg(to_jsonb(x)) FROM public.cf_charges x
      WHERE x.workspace_id = p_workspace_id AND x.client_id = p_client_id
    ), '[]'::jsonb),
    'payments', COALESCE((
      SELECT jsonb_agg(to_jsonb(x)) FROM public.cf_charge_payments x
      WHERE x.workspace_id = p_workspace_id AND x.client_id = p_client_id
    ), '[]'::jsonb),
    'contracts', COALESCE((
      SELECT jsonb_agg(to_jsonb(x)) FROM public.cf_contracts x
      WHERE x.workspace_id = p_workspace_id AND x.client_id = p_client_id
    ), '[]'::jsonb),
    'portal_requests', COALESCE((
      SELECT jsonb_agg(to_jsonb(x)) FROM public.cf_portal_requests x
      WHERE x.workspace_id = p_workspace_id AND x.client_id = p_client_id
    ), '[]'::jsonb),
    'scheduled_messages', COALESCE((
      SELECT jsonb_agg(to_jsonb(x)) FROM public.cf_scheduled_messages x
      WHERE x.workspace_id = p_workspace_id AND x.client_id = p_client_id
    ), '[]'::jsonb),
    'portal_tokens', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', t.id,
        'token_prefix', t.token_prefix,
        'expires_at', t.expires_at,
        'revoked_at', t.revoked_at,
        'last_used_at', t.last_used_at,
        'use_count', t.use_count,
        'created_at', t.created_at
      ))
      FROM public.cf_client_portal_tokens t
      WHERE t.workspace_id = p_workspace_id AND t.client_id = p_client_id
    ), '[]'::jsonb)
  );
END $$;

-- 7. Candidatos à retenção (somente leitura): registros mais antigos que a janela configurada.
-- Não exclui nada — apenas informa o que depende de decisão e revisão jurídica.
CREATE OR REPLACE FUNCTION public.cf_privacy_retention_candidates(p_workspace_id uuid, p_years integer DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_years integer;
  v_cutoff timestamptz;
  v_charges bigint;
  v_messages bigint;
  v_portal bigint;
  v_support bigint;
  v_privacy bigint;
BEGIN
  SELECT COALESCE(
    p_years,
    (SELECT s.retention_years FROM public.cf_privacy_settings s WHERE s.workspace_id = p_workspace_id),
    5
  ) INTO v_years;
  v_years := GREATEST(1, LEAST(30, COALESCE(v_years, 5)));
  v_cutoff := now() - make_interval(years => v_years);

  SELECT count(*) INTO v_charges FROM public.cf_charges
    WHERE workspace_id = p_workspace_id AND status = 'paid'
      AND COALESCE(paid_at::timestamptz, created_at) < v_cutoff;
  SELECT count(*) INTO v_messages FROM public.cf_scheduled_messages
    WHERE workspace_id = p_workspace_id AND status = 'sent'
      AND COALESCE(sent_at, created_at) < v_cutoff;
  SELECT count(*) INTO v_portal FROM public.cf_portal_requests
    WHERE workspace_id = p_workspace_id AND created_at < v_cutoff;
  SELECT count(*) INTO v_support FROM public.cf_support_requests
    WHERE workspace_id = p_workspace_id AND created_at < v_cutoff;
  SELECT count(*) INTO v_privacy FROM public.cf_privacy_requests
    WHERE workspace_id = p_workspace_id AND status IN ('completed','rejected') AND created_at < v_cutoff;

  RETURN jsonb_build_object(
    'retention_years', v_years,
    'cutoff', v_cutoff,
    'candidates', jsonb_build_object(
      'charges_paid', v_charges,
      'scheduled_messages_sent', v_messages,
      'portal_requests', v_portal,
      'support_requests', v_support,
      'privacy_requests_closed', v_privacy
    ),
    'total', v_charges + v_messages + v_portal + v_support + v_privacy,
    'note', 'Contagem apenas informativa. Nenhum registro é excluído automaticamente: a eliminação depende de análise jurídica e das obrigações legais de guarda (fiscal, contratual e regulatória).'
  );
END $$;

REVOKE ALL ON FUNCTION public.cf_privacy_export_client(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cf_privacy_export_client(uuid, uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.cf_privacy_export_client(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.cf_privacy_retention_candidates(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cf_privacy_retention_candidates(uuid, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.cf_privacy_retention_candidates(uuid, integer) TO service_role;
