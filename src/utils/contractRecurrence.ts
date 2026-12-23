/**
 * Etapa 20 — Recorrência de contratos: cálculo puro das próximas competências de cobrança.
 * Não acessa banco: é usado pelo servidor (geração) e pelos testes.
 */

export type ContractPeriodicity = "monthly" | "bimonthly" | "quarterly" | "semiannual" | "annual";

export const CONTRACT_PERIODICITY_MONTHS: Record<ContractPeriodicity, number> = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
};

export interface RecurringContractInput {
  id: string;
  periodicity: string;
  next_billing_date: string | null;
  end_date?: string | null;
  status: string;
  auto_generate?: boolean | null;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addMonthsIso(iso: string, months: number): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map((v) => Number(v));
  if (!y || !m || !d) return iso.slice(0, 10);
  const target = new Date(Date.UTC(y, m - 1 + months, 1, 12));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return isoDate(target);
}

export function periodicityMonths(periodicity: string): number {
  return CONTRACT_PERIODICITY_MONTHS[periodicity as ContractPeriodicity] ?? 1;
}

/** Próxima data de cobrança após uma competência já gerada. */
export function nextBillingAfter(periodicity: string, currentIso: string): string {
  return addMonthsIso(currentIso, periodicityMonths(periodicity));
}

/**
 * Lista as competências vencidas (<= hoje) que devem gerar cobrança.
 * Respeita status ativo, auto_generate, data de término e um teto de segurança.
 */
export function dueBillings(
  contract: RecurringContractInput,
  todayIso: string,
  maxCount = 12,
): string[] {
  if (contract.status !== "active") return [];
  if (contract.auto_generate === false) return [];
  const start = contract.next_billing_date ? String(contract.next_billing_date).slice(0, 10) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return [];
  const end = contract.end_date ? String(contract.end_date).slice(0, 10) : "";
  const today = todayIso.slice(0, 10);
  const out: string[] = [];
  let cursor = start;
  while (cursor <= today && out.length < maxCount) {
    if (end && cursor > end) break;
    out.push(cursor);
    cursor = nextBillingAfter(contract.periodicity, cursor);
  }
  return out;
}

/** Código determinístico da cobrança gerada (idempotência por contrato + competência). */
export function contractChargeCode(contractId: string, billingDate: string): string {
  const short = contractId.replace(/-/g, "").slice(0, 8).toUpperCase();
  return `CT-${short}-${billingDate.slice(0, 10).replace(/-/g, "")}`;
}
