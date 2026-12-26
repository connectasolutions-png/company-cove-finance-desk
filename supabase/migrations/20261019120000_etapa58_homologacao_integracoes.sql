-- Fase 58 — Homologação das integrações: registro de testes reais por empresa/provedor,
-- histórico de importações CNAB (banco/finalidade/layout) e metadados de arquivo.
-- Migração aditiva e idempotente: não altera tabelas, dados, permissões ou planos existentes.

-- 1) Registro de homologação funcional por integração (separado da conexão técnica)
CREATE TABLE IF NOT EXISTS public.cf_integration_homologations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.cf_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL,
  category text NOT NULL DEFAULT 'financeiro',
  environment text NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox','homologation','production')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('not_configured','incomplete','awaiting_authorization','connected','pending_homologation','homologated','auth_error','unavailable','disabled')),
  technical_connected boolean NOT NULL DEFAULT false,
  functional_homologated boolean NOT NULL DEFAULT false,
  last_test_at timestamptz,
  last_test_ok boolean,
  last_test_message text NOT NULL DEFAULT '',
  last_test_code text NOT NULL DEFAULT '',
  missing_credentials text[] NOT NULL DEFAULT '{}'::text[],
  external_requirement text NOT NULL DEFAULT '',
  limitations text NOT NULL DEFAULT '',
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  tested_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider)
);
CREATE INDEX IF NOT EXISTS cf_integration_homologations_ws_idx
  ON public.cf_integration_homologations(workspace_id, category, status);

-- 2) Metadados de arquivos CNAB/OFX/CSV importados (banco, finalidade, layout, erros por linha)
ALTER TABLE public.cf_bank_statements ADD COLUMN IF NOT EXISTS bank_code text NOT NULL DEFAULT '';
ALTER TABLE public.cf_bank_statements ADD COLUMN IF NOT EXISTS bank_name text NOT NULL DEFAULT '';
ALTER TABLE public.cf_bank_statements ADD COLUMN IF NOT EXISTS file_purpose text NOT NULL DEFAULT 'extrato';
ALTER TABLE public.cf_bank_statements ADD COLUMN IF NOT EXISTS layout text NOT NULL DEFAULT '';
ALTER TABLE public.cf_bank_statements ADD COLUMN IF NOT EXISTS line_errors jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 3) RLS: isolamento por empresa (membro ativo) + service_role para o backend.
DO $$
BEGIN
  EXECUTE 'ALTER TABLE public.cf_integration_homologations ENABLE ROW LEVEL SECURITY';
  EXECUTE 'REVOKE ALL ON public.cf_integration_homologations FROM anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.cf_integration_homologations TO authenticated';
  EXECUTE 'GRANT ALL ON public.cf_integration_homologations TO service_role';
  EXECUTE 'DROP POLICY IF EXISTS cf_integration_homologations_workspace_isolation ON public.cf_integration_homologations';
  EXECUTE 'CREATE POLICY cf_integration_homologations_workspace_isolation ON public.cf_integration_homologations FOR ALL TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids())) WITH CHECK (workspace_id IN (SELECT public.cf_user_workspace_ids()))';
END $$;
