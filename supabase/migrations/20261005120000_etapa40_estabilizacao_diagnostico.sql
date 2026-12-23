-- ETAPA 40 — Estabilização e diagnóstico da versão publicada.
-- Migração aditiva e idempotente. Não altera dados, preços, planos, limites,
-- usuários, empresas ou registros financeiros existentes.

-- 1) Registro das inspeções técnicas da versão publicada (somente backend).
CREATE TABLE IF NOT EXISTS public.cf_release_diagnostics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  environment text NOT NULL DEFAULT 'production',
  app_url text NOT NULL DEFAULT '',
  release_ref text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'ok', 'attention', 'blocked')),
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  checks jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text NOT NULL DEFAULT '',
  executed_by uuid,
  executed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cf_release_diagnostics_executed_idx
  ON public.cf_release_diagnostics(executed_at DESC);

-- 2) RLS: leitura apenas para administrador global; escrita exclusiva do backend.
ALTER TABLE public.cf_release_diagnostics ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'cf_release_diagnostics'
      AND policyname = 'cf_release_diagnostics_global_admin_read'
  ) THEN
    CREATE POLICY cf_release_diagnostics_global_admin_read
      ON public.cf_release_diagnostics
      FOR SELECT
      TO authenticated
      USING (public.has_role((select auth.uid()), 'global_admin'));
  END IF;
END $$;

-- 3) Índice de apoio para diagnóstico de sessões/membros ativos por empresa.
CREATE INDEX IF NOT EXISTS cf_workspace_members_user_status_idx
  ON public.cf_workspace_members(user_id, status);

COMMENT ON TABLE public.cf_release_diagnostics IS
  'Etapa 40 — histórico das inspeções técnicas da versão publicada (somente leitura para administrador global).';
