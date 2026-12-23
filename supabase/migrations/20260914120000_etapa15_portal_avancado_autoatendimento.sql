-- ============================================================================
-- FASE 15 — PORTAL DO CLIENTE AVANÇADO E AUTOATENDIMENTO FINANCEIRO
-- Migração aditiva: não altera planos, preços, limites, Mercado Pago, Evolution
-- API, Portal existente nem dados de empresas/clientes já cadastrados.
-- Todas as escritas passam pelo backend (service_role). O navegador só lê o
-- que a RLS permitir (membros da empresa ou administrador global).
-- ============================================================================

-- 1. Configurações de autoatendimento por empresa (regras que o cliente pode pedir)
CREATE TABLE IF NOT EXISTS public.cf_portal_settings (
  workspace_id uuid PRIMARY KEY REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  allow_discount_requests boolean NOT NULL DEFAULT true,
  max_discount_pct numeric(5,2) NOT NULL DEFAULT 30 CHECK (max_discount_pct >= 0 AND max_discount_pct <= 100),
  allow_installments boolean NOT NULL DEFAULT true,
  max_installments integer NOT NULL DEFAULT 12 CHECK (max_installments BETWEEN 1 AND 24),
  allow_due_date_change boolean NOT NULL DEFAULT true,
  allow_agreement boolean NOT NULL DEFAULT true,
  allow_attachment boolean NOT NULL DEFAULT true,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Colunas aditivas na cobrança (desconto aprovado e permissão de solicitação)
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS approved_discount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS portal_requests_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS portal_request_id uuid;

-- 3. Solicitações do cliente pelo portal (desconto, parcelamento, vencimento, acordo)
CREATE TABLE IF NOT EXISTS public.cf_portal_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.cf_clients(id) ON DELETE CASCADE,
  charge_id uuid NOT NULL REFERENCES public.cf_charges(id) ON DELETE CASCADE,
  token_id uuid REFERENCES public.cf_client_portal_tokens(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('discount','installment','due_date_change','agreement')),
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received','in_review','needs_info','approved','rejected','cancelled')),
  original_amount_cents integer NOT NULL DEFAULT 0,
  open_amount_cents integer NOT NULL DEFAULT 0,
  requested_discount_cents integer NOT NULL DEFAULT 0 CHECK (requested_discount_cents >= 0),
  requested_installments integer NOT NULL DEFAULT 1 CHECK (requested_installments BETWEEN 1 AND 24),
  requested_due_date date,
  requested_total_cents integer NOT NULL DEFAULT 0 CHECK (requested_total_cents >= 0),
  justification text NOT NULL DEFAULT '',
  payment_proposal text NOT NULL DEFAULT '',
  attachment_path text NOT NULL DEFAULT '',
  attachment_name text NOT NULL DEFAULT '',
  decided_discount_cents integer NOT NULL DEFAULT 0,
  decided_final_cents integer NOT NULL DEFAULT 0,
  decided_installments integer NOT NULL DEFAULT 0,
  decided_first_due_date date,
  decision_reason text NOT NULL DEFAULT '',
  info_request text NOT NULL DEFAULT '',
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_portal_requests_ws_idx
  ON public.cf_portal_requests(workspace_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_portal_requests_client_idx
  ON public.cf_portal_requests(client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cf_portal_requests_charge_idx
  ON public.cf_portal_requests(charge_id, created_at DESC);
-- Concorrência: impede duas solicitações abertas do mesmo tipo para a mesma cobrança
CREATE UNIQUE INDEX IF NOT EXISTS cf_portal_requests_open_uniq
  ON public.cf_portal_requests(charge_id, kind)
  WHERE status IN ('received','in_review','needs_info');

-- 4. Histórico imutável das solicitações e decisões
CREATE TABLE IF NOT EXISTS public.cf_portal_request_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.cf_portal_requests(id) ON DELETE CASCADE,
  actor_type text NOT NULL DEFAULT 'client' CHECK (actor_type IN ('client','company','system')),
  actor_id uuid,
  actor_name text NOT NULL DEFAULT '',
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_portal_request_history_idx
  ON public.cf_portal_request_history(request_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.cf_portal_request_history_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Permite apenas a remoção em cascata quando a solicitação deixou de existir.
  IF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM public.cf_portal_requests WHERE id = OLD.request_id
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'O histórico de solicitações do portal é imutável.';
END;
$$;

DROP TRIGGER IF EXISTS cf_portal_request_history_guard ON public.cf_portal_request_history;
CREATE TRIGGER cf_portal_request_history_guard
  BEFORE UPDATE OR DELETE ON public.cf_portal_request_history
  FOR EACH ROW EXECUTE FUNCTION public.cf_portal_request_history_immutable();

-- 5. Notificações registradas ao cliente (portal + canais integrados)
CREATE TABLE IF NOT EXISTS public.cf_portal_request_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  request_id uuid REFERENCES public.cf_portal_requests(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.cf_clients(id) ON DELETE CASCADE,
  event text NOT NULL,
  channel text NOT NULL DEFAULT 'portal' CHECK (channel IN ('portal','whatsapp','email')),
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded','sent','failed','skipped')),
  message text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cf_portal_request_notifications_client_idx
  ON public.cf_portal_request_notifications(client_id, created_at DESC);

-- 6. RLS — leitura por membros da empresa ou administrador global; escrita só backend
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_portal_settings','cf_portal_requests','cf_portal_request_history','cf_portal_request_notifications'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_member_read', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),''global_admin'')))',
      t || '_member_read', t
    );
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.cf_portal_request_history_immutable() FROM PUBLIC;
