/**
 * Etapa 20 — Cálculo de encargos e desconto de cobrança (valores sempre em centavos inteiros).
 * Multa: percentual único sobre o saldo em aberto.
 * Juros: percentual ao mês, proporcional aos dias de atraso (base 30 dias).
 * Desconto: percentual sobre o saldo em aberto, válido até a data informada.
 */

export interface ChargeAdjustmentInput {
  amount_cents: number;
  paid_amount_cents?: number | null;
  due_date: string;
  status?: string | null;
  fine_pct?: number | null;
  interest_pct_month?: number | null;
  discount_pct?: number | null;
  discount_until?: string | null;
}

export interface ChargeAmounts {
  base_cents: number;
  paid_cents: number;
  open_base_cents: number;
  days_late: number;
  fine_cents: number;
  interest_cents: number;
  discount_cents: number;
  discount_applied: boolean;
  total_due_cents: number;
}

function clampPct(value: number | null | undefined): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(100, n);
}

function diffDays(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso.slice(0, 10)}T12:00:00Z`).getTime();
  const b = new Date(`${toIso.slice(0, 10)}T12:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export function computeChargeAmounts(
  input: ChargeAdjustmentInput,
  todayIso = new Date().toISOString().slice(0, 10),
): ChargeAmounts {
  const base = Math.max(0, Math.round(Number(input.amount_cents) || 0));
  const paid = Math.max(0, Math.round(Number(input.paid_amount_cents ?? 0) || 0));
  const openBase = Math.max(0, base - paid);
  const status = String(input.status ?? "pending");
  const settled = status === "paid" || status === "cancelled" || status === "refunded";

  const daysLate = settled ? 0 : Math.max(0, diffDays(input.due_date, todayIso));
  const finePct = clampPct(input.fine_pct);
  const interestPct = clampPct(input.interest_pct_month);
  const discountPct = clampPct(input.discount_pct);

  const fineCents = daysLate > 0 ? Math.round((openBase * finePct) / 100) : 0;
  const interestCents =
    daysLate > 0 ? Math.round((openBase * interestPct * daysLate) / (100 * 30)) : 0;

  const discountUntil = input.discount_until ? String(input.discount_until).slice(0, 10) : "";
  const discountApplied =
    !settled &&
    discountPct > 0 &&
    discountUntil.length === 10 &&
    todayIso.slice(0, 10) <= discountUntil;
  const discountCents = discountApplied ? Math.round((openBase * discountPct) / 100) : 0;

  const totalDue = Math.max(0, openBase + fineCents + interestCents - discountCents);

  return {
    base_cents: base,
    paid_cents: paid,
    open_base_cents: openBase,
    days_late: daysLate,
    fine_cents: fineCents,
    interest_cents: interestCents,
    discount_cents: discountCents,
    discount_applied: discountApplied,
    total_due_cents: totalDue,
  };
}

/** Soma dos encargos (multa + juros) e do desconto para exibição resumida. */
export function summarizeChargeAmounts(amounts: ChargeAmounts): string {
  const parts: string[] = [];
  if (amounts.fine_cents > 0) parts.push(`multa ${(amounts.fine_cents / 100).toFixed(2).replace(".", ",")}`);
  if (amounts.interest_cents > 0)
    parts.push(`juros ${(amounts.interest_cents / 100).toFixed(2).replace(".", ",")}`);
  if (amounts.discount_cents > 0)
    parts.push(`desconto ${(amounts.discount_cents / 100).toFixed(2).replace(".", ",")}`);
  return parts.join(" · ");
}
