-- ETAPA 45 — Backup, integridade e recuperação do Connect Finance.
-- Migração exclusivamente aditiva e idempotente:
--   1) amplia os tipos de conferência de backup e registra evidência, responsável, frequência e retenção;
--   2) amplia o registro de testes de restauração (origem do backup, ambiente de destino, integridade, problemas, evidência);
--   3) cria o registro de segredos (somente nomes e procedimento de recuperação — NUNCA valores);
--   4) cria funções de inventário do Storage, integridade de referências de arquivos e prontidão real de backup;
--   5) restringe leitura ao administrador global e escrita ao backend (service_role).
-- Não altera dados existentes, não executa restauração, não exclui backups e não modifica planos/preços.

-- 1) Conferências de backup: novos campos e novos tipos
ALTER TABLE public.cf_backup_checks ADD COLUMN IF NOT EXISTS evidence jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.cf_backup_checks ADD COLUMN IF NOT EXISTS responsible text NOT NULL DEFAULT '';
ALTER TABLE public.cf_backup_checks ADD COLUMN IF NOT EXISTS frequency text NOT NULL DEFAULT '';
ALTER TABLE public.cf_backup_checks ADD COLUMN IF NOT EXISTS retention_days integer;
ALTER TABLE public.cf_backup_checks ADD COLUMN IF NOT EXISTS backup_source text NOT NULL DEFAULT '';
ALTER TABLE public.cf_backup_checks ADD COLUMN IF NOT EXISTS next_check_at timestamptz;

DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.cf_backup_checks'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%check_kind%'
  LOOP
    EXECUTE format('ALTER TABLE public.cf_backup_checks DROP CONSTRAINT %I', c.conname);
  END LOOP;
  ALTER TABLE public.cf_backup_checks
    ADD CONSTRAINT cf_backup_checks_check_kind_check
    CHECK (check_kind IN (
      'database','pitr','storage','secrets','retention','restore_test','cron',
      'storage_objects','integrity','responsible','frequency','rpo_rto'
    ));
END $$;

CREATE INDEX IF NOT EXISTS cf_backup_checks_kind_status_idx
  ON public.cf_backup_checks(check_kind, status, checked_at DESC);

-- 2) Testes de restauração: origem, destino, integridade, problemas e evidência
ALTER TABLE public.cf_backup_restore_tests ADD COLUMN IF NOT EXISTS backup_source text NOT NULL DEFAULT '';
ALTER TABLE public.cf_backup_restore_tests ADD COLUMN IF NOT EXISTS destination_environment text NOT NULL DEFAULT '';
ALTER TABLE public.cf_backup_restore_tests ADD COLUMN IF NOT EXISTS integrity_result text NOT NULL DEFAULT '';
ALTER TABLE public.cf_backup_restore_tests ADD COLUMN IF NOT EXISTS problems text NOT NULL DEFAULT '';
ALTER TABLE public.cf_backup_restore_tests ADD COLUMN IF NOT EXISTS evidence jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.cf_backup_restore_tests ADD COLUMN IF NOT EXISTS authorized_by text NOT NULL DEFAULT '';
ALTER TABLE public.cf_backup_restore_tests ADD COLUMN IF NOT EXISTS restored_counts jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 3) Registro de segredos (somente metadados e procedimento de recuperação; nunca valores)
CREATE TABLE IF NOT EXISTS public.cf_backup_secret_registry (
  secret_name text PRIMARY KEY,
  purpose text NOT NULL DEFAULT '',
  storage_location text NOT NULL DEFAULT '',
  recovery_procedure text NOT NULL DEFAULT '',
  rotation_owner text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'not_verified' CHECK (status IN ('not_verified','verified','attention')),
  last_verified_at timestamptz,
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cf_backup_secret_registry ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cf_backup_secret_registry FROM anon, authenticated;
GRANT ALL ON public.cf_backup_secret_registry TO service_role;
GRANT SELECT ON public.cf_backup_secret_registry TO authenticated;

DROP POLICY IF EXISTS cf_backup_secret_registry_global_admin_read ON public.cf_backup_secret_registry;
CREATE POLICY cf_backup_secret_registry_global_admin_read ON public.cf_backup_secret_registry
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((select auth.uid()), 'global_admin')));

INSERT INTO public.cf_backup_secret_registry (secret_name, purpose, storage_location, recovery_procedure, rotation_owner)
VALUES
  ('CF_INTEGRATION_ENCRYPTION_KEY',
   'Chave-mestra (AES-256-GCM) que cifra credenciais de integração (Evolution API, Mercado Pago da plataforma, provedor de IA).',
   'Variável de ambiente de servidor do projeto (Lovable Cloud / Supabase). Nunca é gravada no banco nem em logs.',
   'Preservar a mesma chave em qualquer restauração. Em recuperação de desastre, copiar o valor do cofre/ambiente de origem para o ambiente restaurado ANTES de abrir credenciais. Se a chave for perdida, os textos cifrados (prefixo cf2:) não podem ser decifrados e as credenciais precisam ser cadastradas novamente pelos administradores.',
   'Titular da conta / administrador geral'),
  ('LOVABLE_CRON_SECRET',
   'Autentica o endpoint público do cron de cobrança (Bearer token).',
   'Variável de ambiente de servidor do projeto.',
   'Recadastrar o mesmo valor no ambiente restaurado e no agendador externo; nunca registrar o valor em relatórios.',
   'Titular da conta'),
  ('LOVABLE_CRON_SECRET_PREVIOUS',
   'Permite rotação sem interrupção do segredo do cron.',
   'Variável de ambiente de servidor do projeto.',
   'Manter apenas durante a janela de rotação; remover após confirmar o novo segredo.',
   'Titular da conta'),
  ('SUPABASE_SERVICE_ROLE_KEY',
   'Chave de serviço usada pelo backend para acessar banco e Storage.',
   'Variável de ambiente de servidor do projeto.',
   'Em ambiente restaurado, usar a chave de serviço do PRÓPRIO ambiente restaurado (nunca copiar a de produção para testes).',
   'Titular da conta'),
  ('SUPABASE_URL',
   'Endereço do projeto Supabase/Lovable Cloud.',
   'Variável de ambiente de servidor do projeto.',
   'No ambiente restaurado, apontar para a URL do projeto isolado.',
   'Titular da conta'),
  ('VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY',
   'Endereço e chave pública usados pelo frontend.',
   'Variáveis de build do projeto.',
   'Reconfigurar no ambiente restaurado com os valores do projeto isolado.',
   'Titular da conta'),
  ('VITE_SITE_URL / PUBLIC_APP_URL',
   'URL pública oficial usada em canonical, links de cobrança e Portal do Cliente.',
   'Variáveis de build/servidor do projeto.',
   'Reconfigurar no ambiente restaurado; não reutilizar a URL de produção em testes.',
   'Titular da conta'),
  ('Credenciais Mercado Pago (plataforma e empresas)',
   'Tokens de acesso e segredo de webhook do Mercado Pago.',
   'Banco de dados, cifrados (AES-256-GCM) em cf_platform_mp_credentials e cf_mp_credentials.',
   'Restauram-se junto com o backup do banco, desde que CF_INTEGRATION_ENCRYPTION_KEY seja a mesma. Após restauração, revalidar credenciais no painel antes de reativar webhooks.',
   'Administrador geral'),
  ('Credenciais Evolution API (global e empresas)',
   'URL, instância e token da Evolution API para envio de mensagens.',
   'Banco de dados, cifrados (AES-256-GCM) em cf_platform_evolution_config e cf_evolution_config.',
   'Restauram-se junto com o backup do banco, desde que CF_INTEGRATION_ENCRYPTION_KEY seja a mesma. Revalidar conexão da instância após restauração.',
   'Administrador geral'),
  ('Chave do provedor de IA',
   'Chave de API do provedor de inteligência artificial.',
   'Banco de dados, cifrada (AES-256-GCM) em cf_ai_provider_config.',
   'Restaura-se junto com o backup do banco, desde que CF_INTEGRATION_ENCRYPTION_KEY seja a mesma.',
   'Administrador geral')
ON CONFLICT (secret_name) DO NOTHING;

-- 4) Inventário do Storage (arquivos) — separado do backup do banco de dados
CREATE OR REPLACE FUNCTION public.cf_storage_inventory()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'generated_at', now(),
    'buckets', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'bucket_id', b.id,
        'public', b.public,
        'objects', COALESCE(o.cnt, 0),
        'bytes', COALESCE(o.bytes, 0)
      ) ORDER BY b.id)
      FROM storage.buckets b
      LEFT JOIN (
        SELECT bucket_id,
               count(*) AS cnt,
               COALESCE(sum(CASE WHEN (metadata->>'size') ~ '^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END), 0) AS bytes
          FROM storage.objects
         GROUP BY bucket_id
      ) o ON o.bucket_id = b.id
    ), '[]'::jsonb),
    'cf_media_folders', COALESCE((
      SELECT jsonb_object_agg(folder, cnt)
        FROM (
          SELECT split_part(name, '/', 2) AS folder, count(*) AS cnt
            FROM storage.objects
           WHERE bucket_id = 'cf-media'
           GROUP BY 1
        ) x
    ), '{}'::jsonb),
    'cf_media_objects', (SELECT count(*) FROM storage.objects WHERE bucket_id = 'cf-media'),
    'cf_media_public', COALESCE((SELECT public FROM storage.buckets WHERE id = 'cf-media'), false)
  );
$$;

-- 5) Integridade das referências de arquivos: caminhos gravados no banco x objetos no Storage
CREATE OR REPLACE FUNCTION public.cf_backup_reference_integrity()
RETURNS TABLE(check_name text, missing_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 'charges_receipt_missing_object'::text, count(*)::bigint
    FROM public.cf_charges c
   WHERE c.receipt_path <> ''
     AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'cf-media' AND o.name = c.receipt_path)
  UNION ALL
  SELECT 'charge_payments_receipt_missing_object'::text, count(*)::bigint
    FROM public.cf_charge_payments p
   WHERE p.receipt_path <> ''
     AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'cf-media' AND o.name = p.receipt_path)
  UNION ALL
  SELECT 'payables_receipt_missing_object'::text, count(*)::bigint
    FROM public.cf_payables p
   WHERE p.receipt_path <> ''
     AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'cf-media' AND o.name = p.receipt_path)
  UNION ALL
  SELECT 'support_requests_attachment_missing_object'::text, count(*)::bigint
    FROM public.cf_support_requests s
   WHERE s.attachment_path <> ''
     AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'cf-media' AND o.name = s.attachment_path)
  UNION ALL
  SELECT 'support_attachments_missing_object'::text, count(*)::bigint
    FROM public.cf_support_attachments a
   WHERE a.file_path <> ''
     AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'cf-media' AND o.name = a.file_path)
  UNION ALL
  SELECT 'portal_requests_attachment_missing_object'::text, count(*)::bigint
    FROM public.cf_portal_requests r
   WHERE r.attachment_path <> ''
     AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'cf-media' AND o.name = r.attachment_path)
  UNION ALL
  SELECT 'storage_objects_outside_workspace_folder'::text, count(*)::bigint
    FROM storage.objects o
   WHERE o.bucket_id = 'cf-media'
     AND split_part(o.name, '/', 1) NOT IN (SELECT w.id::text FROM public.cf_workspaces w);
$$;

-- 6) Prontidão real de backup: só considera "ok" a conferência com evidência registrada e recente.
--    Nunca declara backup concluído apenas porque existe configuração cadastrada.
CREATE OR REPLACE FUNCTION public.cf_backup_readiness()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  WITH latest AS (
    SELECT DISTINCT ON (check_kind)
           check_kind, status, checked_at, evidence, responsible, frequency,
           retention_days, backup_source, notes
      FROM public.cf_backup_checks
     ORDER BY check_kind, checked_at DESC
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'checks', COALESCE((
      SELECT jsonb_object_agg(check_kind, jsonb_build_object(
        'status', status,
        'checked_at', checked_at,
        'age_days', floor(extract(epoch FROM (now() - checked_at)) / 86400)::int,
        'has_evidence', (evidence IS NOT NULL AND evidence <> '{}'::jsonb),
        'effective_status', CASE
          WHEN status <> 'ok' THEN status
          WHEN evidence IS NULL OR evidence = '{}'::jsonb THEN 'not_confirmed'
          WHEN extract(epoch FROM (now() - checked_at)) > 30 * 86400 THEN 'stale'
          ELSE 'ok'
        END,
        'responsible', responsible,
        'frequency', frequency,
        'retention_days', retention_days,
        'backup_source', backup_source,
        'notes', notes
      ))
      FROM latest
    ), '{}'::jsonb),
    'restore_test', (
      SELECT jsonb_build_object(
        'id', id,
        'status', status,
        'environment', environment,
        'executed_at', executed_at,
        'age_days', floor(extract(epoch FROM (now() - executed_at)) / 86400)::int,
        'rto_minutes', rto_minutes,
        'rpo_minutes', rpo_minutes,
        'backup_source', backup_source,
        'integrity_result', integrity_result,
        'problems', problems,
        'has_evidence', (evidence IS NOT NULL AND evidence <> '{}'::jsonb),
        'valid', (
          status = 'passed'
          AND environment = 'separate'
          AND evidence IS NOT NULL AND evidence <> '{}'::jsonb
          AND extract(epoch FROM (now() - executed_at)) <= 90 * 86400
        )
      )
      FROM public.cf_backup_restore_tests
     ORDER BY executed_at DESC
     LIMIT 1
    ),
    'secrets', COALESCE((
      SELECT jsonb_build_object(
        'total', count(*),
        'verified', count(*) FILTER (
          WHERE status = 'verified'
            AND last_verified_at IS NOT NULL
            AND extract(epoch FROM (now() - last_verified_at)) <= 90 * 86400
        ),
        'pending', count(*) FILTER (
          WHERE status <> 'verified'
             OR last_verified_at IS NULL
             OR extract(epoch FROM (now() - last_verified_at)) > 90 * 86400
        )
      )
      FROM public.cf_backup_secret_registry
    ), jsonb_build_object('total', 0, 'verified', 0, 'pending', 0)),
    'integrity', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('check_name', check_name, 'mismatch_count', mismatch_count))
        FROM public.cf_backup_integrity_checks()
    ), '[]'::jsonb),
    'storage_references', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('check_name', check_name, 'missing_count', missing_count))
        FROM public.cf_backup_reference_integrity()
    ), '[]'::jsonb),
    'storage', public.cf_storage_inventory()
  ) INTO v_result;
  RETURN v_result;
EXCEPTION WHEN undefined_table THEN
  RETURN jsonb_build_object('generated_at', now(), 'error', 'missing_table');
END;
$$;

-- 7) Permissões: funções restritas ao backend; administrador global lê o registro de segredos.
REVOKE ALL ON FUNCTION public.cf_storage_inventory() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cf_backup_reference_integrity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cf_backup_readiness() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cf_storage_inventory() TO service_role;
GRANT EXECUTE ON FUNCTION public.cf_backup_reference_integrity() TO service_role;
GRANT EXECUTE ON FUNCTION public.cf_backup_readiness() TO service_role;
