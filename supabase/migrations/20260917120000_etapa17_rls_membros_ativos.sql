-- ETAPA 17 — Endurecimento de RLS: vínculo desativado não herda acesso
-- Migração exclusivamente aditiva. Não altera dados, não remove policies e não
-- mexe em planos, preços ou limites.
--
-- Contexto: a função public.cf_user_workspace_ids() (base de todas as policies
-- por workspace, inclusive as da Etapa 8) listava TODOS os vínculos de
-- cf_workspace_members, sem considerar a coluna `status` (adicionada na Etapa 4
-- com default 'active'). Um membro marcado como `inactive`/`disabled` continuava
-- enxergando os dados da empresa via RLS. Esta migração passa a considerar
-- apenas vínculos ativos, preservando o isolamento entre empresas e o acesso do
-- global_admin (que segue pelas policies com has_role(..., 'global_admin')).

CREATE OR REPLACE FUNCTION public.cf_user_workspace_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT workspace_id
    FROM public.cf_workspace_members
   WHERE user_id = (select auth.uid())
     AND COALESCE(status, 'active') NOT IN ('inactive', 'disabled');
$$;

REVOKE ALL ON FUNCTION public.cf_user_workspace_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cf_user_workspace_ids() TO authenticated, service_role;

-- Reafirma (idempotente) a policy de leitura do bucket privado cf-media:
-- cada empresa só lê objetos da própria pasta; escrita continua exclusiva do backend.
INSERT INTO storage.buckets (id, name, public)
VALUES ('cf-media', 'cf-media', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS cf_media_member_select ON storage.objects;
CREATE POLICY cf_media_member_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'cf-media'
    AND (storage.foldername(name))[1] IN (SELECT public.cf_user_workspace_ids()::text)
  );
