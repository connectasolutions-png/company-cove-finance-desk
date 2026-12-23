-- ETAPA 20 — Completude dos módulos financeiros (aditiva, sem recriar estruturas)
-- 1) Encargos e desconto por cobrança (juros de mora, multa e desconto pontual)
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS fine_pct numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS interest_pct_month numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS discount_pct numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE public.cf_charges ADD COLUMN IF NOT EXISTS discount_until date;

-- 2) Controle de geração recorrente de cobranças a partir de contratos
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS last_generated_at timestamptz;
ALTER TABLE public.cf_contracts ADD COLUMN IF NOT EXISTS generated_count integer NOT NULL DEFAULT 0;

-- 3) Índice de apoio para a geração recorrente (contratos ativos com próxima cobrança)
CREATE INDEX IF NOT EXISTS cf_contracts_next_billing_idx
  ON public.cf_contracts(workspace_id, next_billing_date)
  WHERE status = 'active';

-- 4) Apoio à idempotência da geração recorrente (busca por código determinístico CT-<contrato>-<competência>)
CREATE INDEX IF NOT EXISTS cf_charges_contract_code_idx
  ON public.cf_charges(workspace_id, charge_code)
  WHERE contract_id IS NOT NULL;

-- 5) Trilha de auditoria das gerações recorrentes já é registrada em cf_contract_history.
-- Nenhum dado existente é alterado ou removido.
