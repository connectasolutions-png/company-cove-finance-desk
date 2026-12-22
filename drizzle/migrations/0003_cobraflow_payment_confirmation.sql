-- Garante idempotência atômica no disparo de confirmação de pagamento PIX no WhatsApp
-- Evita duplicidade em corridas simultâneas entre webhook Mercado Pago e polling/verificação manual

ALTER TABLE public.cf_charges
  ADD COLUMN IF NOT EXISTS payment_confirmed_whatsapp_sent_at TIMESTAMPTZ;

-- Marca cobranças já pagas que já possuem mensagem payment_confirmed enviada em cf_messages
UPDATE public.cf_charges c
SET payment_confirmed_whatsapp_sent_at = m.sent_at
FROM (
  SELECT charge_id, MIN(created_at) AS sent_at
  FROM public.cf_messages
  WHERE event_type = 'payment_confirmed'
    AND status = 'sent'
    AND charge_id IS NOT NULL
  GROUP BY charge_id
) m
WHERE c.id = m.charge_id
  AND c.payment_confirmed_whatsapp_sent_at IS NULL;

CREATE OR REPLACE FUNCTION public.cf_claim_payment_confirmed_whatsapp(p_charge_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_claimed UUID;
BEGIN
  UPDATE public.cf_charges
     SET payment_confirmed_whatsapp_sent_at = now(),
         updated_at = now()
   WHERE id = p_charge_id
     AND status = 'paid'
     AND payment_confirmed_whatsapp_sent_at IS NULL
  RETURNING id INTO v_claimed;

  RETURN v_claimed IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.cf_claim_payment_confirmed_whatsapp(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cf_claim_payment_confirmed_whatsapp(UUID) TO service_role;
