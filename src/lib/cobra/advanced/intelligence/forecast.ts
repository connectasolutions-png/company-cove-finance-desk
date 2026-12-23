import { addDaysIso, addMonthsIso, monthKey, todayIso } from "../context";
import {
  daysLate,
  isOverdueCharge,
  monthlyEquivalent,
  openAmount,
  PERIODICITY_MONTHS,
  type IntelData,
} from "./data.server";

export type ScenarioKey = "conservative" | "probable" | "optimistic";

export interface ForecastHorizon {
  days: 30 | 60 | 90;
  from: string;
  to: string;
  scenarios: Record<
    ScenarioKey,
    {
      label: string;
      inflow_cents: number;
      outflow_cents: number;
      net_cents: number;
      projected_balance_cents: number;
    }
  >;
  commitments_cents: number;
  at_risk_cents: number;
  assumptions: string[];
}

export interface ForecastResult {
  generated_at: string;
  today: string;
  current_balance_cents: number;
  confidence: "low" | "medium" | "high";
  confidence_reason: string;
  historical_late_rate_pct: number;
  historical_avg_delay_days: number;
  horizons: ForecastHorizon[];
  disclaimer: string;
}

function realizedBalance(data: IntelData): number {
  const income = data.transactions
    .filter((t) => t.type === "income")
    .reduce((s, t) => s + t.amount_cents, 0);
  const expense = data.transactions
    .filter((t) => t.type === "expense")
    .reduce((s, t) => s + t.amount_cents, 0);
  return income - expense;
}

/** Taxa histórica de atraso e atraso médio com base em cobranças já liquidadas. */
export function historicalDelinquency(data: IntelData): { lateRatePct: number; avgDelayDays: number; sample: number } {
  const paid = data.charges.filter((c) => c.status === "paid" && c.paid_at);
  if (paid.length === 0) return { lateRatePct: 0, avgDelayDays: 0, sample: 0 };
  let late = 0;
  let delaySum = 0;
  for (const c of paid) {
    const d = daysLate(c.due_date, c.paid_at);
    if (d > 0) {
      late += 1;
      delaySum += d;
    }
  }
  return {
    lateRatePct: Math.round((late / paid.length) * 100),
    avgDelayDays: late > 0 ? Math.round((delaySum / late) * 10) / 10 : 0,
    sample: paid.length,
  };
}

/** Receita recorrente mensal (MRR) dos contratos ativos. */
export function computeMrr(data: IntelData): number {
  return data.contracts
    .filter((c) => c.status === "active")
    .reduce((s, c) => s + monthlyEquivalent(c.amount_cents, c.periodicity), 0);
}

/** Entradas esperadas por vencimento de cobranças abertas dentro de uma janela. */
function expectedInflows(data: IntelData, from: string, to: string, today: string) {
  let onTime = 0;
  let atRisk = 0;
  for (const c of data.charges) {
    if (c.status !== "pending" && c.status !== "overdue") continue;
    const open = openAmount(c);
    if (open <= 0) continue;
    const due = c.due_date;
    if (isOverdueCharge(c, today)) {
      // Vencidas entram na janela a partir de hoje (recuperação esperada).
      if (to >= today) atRisk += open;
      continue;
    }
    if (due >= from && due <= to) onTime += open;
  }
  return { onTime, atRisk };
}

/** Saídas previstas: contas a pagar pendentes + recorrências dos contratos/despesas. */
function expectedOutflows(data: IntelData, from: string, to: string) {
  let pending = 0;
  for (const p of data.payables) {
    if (p.status !== "pending" && p.status !== "overdue") continue;
    if (p.due_date >= from && p.due_date <= to) pending += p.amount_cents;
  }
  // Despesas recorrentes mensais (média das pagas nos últimos 3 meses) como compromisso estimado.
  const months = new Set<string>();
  const now = new Date(`${from}T12:00:00Z`);
  for (let i = 1; i <= 3; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1, 12));
    months.add(d.toISOString().slice(0, 7));
  }
  let recurringSum = 0;
  for (const p of data.payables) {
    if (p.status !== "paid" || !p.paid_at) continue;
    if (months.has(monthKey(p.paid_at))) recurringSum += p.amount_cents;
  }
  const monthlyRecurring = months.size > 0 ? Math.round(recurringSum / months.size) : 0;
  const days = Math.max(1, Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86400000) + 1);
  const recurring = Math.round((monthlyRecurring / 30) * days);
  return { pending, recurring, total: pending + recurring };
}

/** Receita recorrente de contratos ativos que vencem dentro da janela. */
function contractInflows(data: IntelData, from: string, to: string): number {
  let total = 0;
  for (const c of data.contracts) {
    if (c.status !== "active") continue;
    const months = PERIODICITY_MONTHS[c.periodicity] ?? 1;
    let cursor = c.next_billing_date || c.start_date;
    let guard = 0;
    while (cursor && cursor <= to && guard < 24) {
      if (cursor >= from) total += c.amount_cents;
      cursor = addMonthsIso(cursor, months);
      guard += 1;
    }
  }
  return total;
}

export function buildForecast(data: IntelData, today = todayIso()): ForecastResult {
  const balance = realizedBalance(data);
  const hist = historicalDelinquency(data);
  const recoveryFactor = Math.max(0.35, Math.min(0.95, 1 - hist.lateRatePct / 100));
  const horizons: ForecastHorizon[] = ([30, 60, 90] as const).map((days) => {
    const from = today;
    const to = addDaysIso(today, days);
    const { onTime, atRisk } = expectedInflows(data, from, to, today);
    const contracts = contractInflows(data, from, to);
    const out = expectedOutflows(data, from, to);

    const conservativeIn = Math.round((onTime + contracts) * recoveryFactor);
    const probableIn = Math.round(onTime + contracts + atRisk * recoveryFactor);
    const optimisticIn = Math.round(onTime + contracts + atRisk);

    const conservativeOut = Math.round(out.total * 1.1);
    const probableOut = out.total;
    const optimisticOut = Math.round(out.total * 0.95);

    const mk = (label: string, inflow: number, outflow: number) => ({
      label,
      inflow_cents: inflow,
      outflow_cents: outflow,
      net_cents: inflow - outflow,
      projected_balance_cents: balance + inflow - outflow,
    });

    return {
      days,
      from,
      to,
      scenarios: {
        conservative: mk("Conservador", conservativeIn, conservativeOut),
        probable: mk("Provável", probableIn, probableOut),
        optimistic: mk("Otimista", optimisticIn, optimisticOut),
      },
      commitments_cents: out.pending,
      at_risk_cents: atRisk,
      assumptions: [
        `Entradas: cobranças abertas com vencimento na janela (${onTime > 0 ? "consideradas" : "nenhuma"}) + contratos ativos (${contracts > 0 ? "considerados" : "nenhum"}) + recuperação de vencidas.`,
        `Recuperação histórica estimada em ${Math.round(recoveryFactor * 100)}% (taxa de atraso histórica de ${hist.lateRatePct}% em ${hist.sample} cobrança(s) quitada(s)).`,
        `Saídas: contas a pagar pendentes (${out.pending > 0 ? "consideradas" : "nenhuma"}) + despesas recorrentes estimadas (${out.recurring > 0 ? "consideradas" : "nenhuma"}).`,
        "Cenário conservador aplica fator de recuperação menor e +10% nas saídas; otimista considera recuperação total das vencidas e -5% nas saídas.",
      ],
    };
  });

  const confidence: ForecastResult["confidence"] =
    data.charges.length >= 30 && data.transactions.length >= 20
      ? "high"
      : data.charges.length >= 8 || data.transactions.length >= 5
        ? "medium"
        : "low";

  return {
    generated_at: new Date().toISOString(),
    today,
    current_balance_cents: balance,
    confidence,
    confidence_reason:
      confidence === "high"
        ? "Base histórica robusta (cobranças e lançamentos suficientes)."
        : confidence === "medium"
          ? "Base histórica moderada; previsões têm margem de erro maior."
          : "Poucos dados históricos; previsões são apenas indicativas.",
    historical_late_rate_pct: hist.lateRatePct,
    historical_avg_delay_days: hist.avgDelayDays,
    horizons,
    disclaimer:
      "Previsões são estimativas baseadas em dados históricos e não representam dinheiro garantido. Nenhuma cobrança, pagamento ou alteração é executada automaticamente.",
  };
}
