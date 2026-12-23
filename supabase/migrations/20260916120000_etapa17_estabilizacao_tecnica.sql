-- ETAPA 17 — Estabilização técnica e fechamento das pendências
-- Migração exclusivamente aditiva:
--   1) colunas de controle/idempotência nos itens de campanha (consumidos pelo cron existente);
--   2) ajuste pontual das policies RLS da Etapa 8 para incluir global_admin (mesmo padrão das demais fases);
--   3) garantia de que o bucket privado cf-media permanece privado e com leitura restrita à própria empresa.
-- Não altera planos, preços, limites, dados existentes nem remove políticas de outras fases.

-- 1. Itens de campanha: tentativas, reivindicação atômica e rastreabilidade do envio
ALTER TABLE public.cf_collection_campaign_items
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;
ALTER TABLE public.cf_collection_campaign_items
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz;
ALTER TABLE public.cf_collection_campaign_items
  ADD COLUMN IF NOT EXISTS processed_at timestamptz;
ALTER TABLE public.cf_collection_campaign_items
  ADD COLUMN IF NOT EXISTS message_id text;

CREATE INDEX IF NOT EXISTS cf_campaign_items_due_idx
  ON public.cf_collection_campaign_items(workspace_id, status, scheduled_for)
  WHERE status = 'queued';

-- 2. RLS da Etapa 8: inclui global_admin apenas nas policies das tabelas da automação,
-- preservando integralmente o isolamento entre empresas (workspace_id do usuário).
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cf_collection_strategies','cf_collection_campaigns','cf_collection_campaign_items',
    'cf_automation_controls','cf_automation_runs','cf_payment_recovery_events',
    'cf_negotiation_proposals'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_member_all', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),''global_admin''))) WITH CHECK (workspace_id IN (SELECT public.cf_user_workspace_ids()) OR (SELECT public.has_role((select auth.uid()),''global_admin'')))',
      t || '_member_all', t
    );
  END LOOP;
END $$;

-- 3. Storage privado cf-media: garante bucket privado (sem leitura pública) e
-- leitura autenticada restrita à pasta da própria empresa. Escrita continua exclusiva do backend.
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
