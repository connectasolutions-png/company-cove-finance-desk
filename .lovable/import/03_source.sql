-- Corrige quebras de linha literais (\n) nos templates padrão de cf_evolution_config
-- (no PostgreSQL com standard_conforming_strings = on, strings sem prefixo E'...' gravavam \n literal)

ALTER TABLE public.cf_evolution_config
  ALTER COLUMN tpl_charge_pix SET DEFAULT E'Olá {{nome}}! Sua cobrança #{{codigo}} ({{descricao}}) no valor de {{valor}} com vencimento em {{vencimento}} está disponível.\n\nUse o QR Code acima ou copie a chave PIX abaixo:\n{{pix_copia_cola}}',
  ALTER COLUMN tpl_due_reminder SET DEFAULT E'Olá {{nome}}, lembrete amigável: sua cobrança #{{codigo}} no valor de {{valor}} vence em {{vencimento}}. Chave PIX:\n{{pix_copia_cola}}',
  ALTER COLUMN tpl_overdue_notice SET DEFAULT E'Olá {{nome}}, identificamos que a cobrança #{{codigo}} ({{valor}}) venceu em {{vencimento}}. Para regularizar agora via PIX, utilize o código abaixo:\n{{pix_copia_cola}}';

UPDATE public.cf_evolution_config
SET
  tpl_charge_pix = replace(tpl_charge_pix, '\n', E'\n'),
  tpl_due_reminder = replace(tpl_due_reminder, '\n', E'\n'),
  tpl_overdue_notice = replace(tpl_overdue_notice, '\n', E'\n'),
  tpl_payment_confirmed = replace(tpl_payment_confirmed, '\n', E'\n'),
  tpl_appointment_reminder = replace(tpl_appointment_reminder, '\n', E'\n'),
  updated_at = now()
WHERE
  tpl_charge_pix LIKE '%\n%'
  OR tpl_due_reminder LIKE '%\n%'
  OR tpl_overdue_notice LIKE '%\n%'
  OR tpl_payment_confirmed LIKE '%\n%'
  OR tpl_appointment_reminder LIKE '%\n%';
