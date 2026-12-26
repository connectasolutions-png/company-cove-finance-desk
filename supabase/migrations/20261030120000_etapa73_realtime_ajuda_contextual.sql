-- Etapa 73 — Realtime para cobranças/pagamentos e limpeza de pendências
-- Habilita a publicação Realtime (Supabase) nas tabelas usadas pelo painel em tempo real.
-- A RLS existente continua valendo: cada usuário só recebe eventos da própria empresa.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'cf_charges'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.cf_charges;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'cf_charge_payments'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.cf_charge_payments;
    END IF;
  END IF;
END $$;

-- Garante que eventos de UPDATE/DELETE entreguem a linha completa (necessário para o filtro por workspace_id).
ALTER TABLE public.cf_charges REPLICA IDENTITY FULL;
ALTER TABLE public.cf_charge_payments REPLICA IDENTITY FULL;
