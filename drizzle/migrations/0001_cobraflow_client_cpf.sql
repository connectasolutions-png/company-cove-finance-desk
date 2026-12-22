-- ============================================================================
-- CobrarPix — Migration 002: Armazenamento criptografado de CPF em cf_clients
-- Necessário para enviar payer.identification (CPF) ao Mercado Pago PIX
-- com segurança AES-256-GCM no servidor (nunca exposto em texto puro ao cliente)
-- ============================================================================

ALTER TABLE public.cf_clients
  ADD COLUMN IF NOT EXISTS cpf_ciphertext TEXT;

COMMENT ON COLUMN public.cf_clients.cpf_ciphertext IS
  'CPF do cliente criptografado em AES-256-GCM no servidor (Edge Functions) para emissão de cobranças PIX no Mercado Pago.';
