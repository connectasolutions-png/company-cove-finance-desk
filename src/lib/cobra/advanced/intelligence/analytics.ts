import { addDaysIso, lastMonths, monthKey, monthLabel, todayIso } from "../context";
import { computeMrr } from "./forecast";
import { isOverdueCharge, openAmount, type IntelData } from "./data.server";

export interface AnalyticsFilters {
  from: string;
  to: string;
  clientId?: string;
  category?: string;
  status?: string;
}

export interface AnalyticsResult {
  period: { from: string; to: string };
  filters: AnalyticsFilters;
  kpis: {
    revenue_received_cents: number;
    revenue_forecast_cents: number;
    expenses_cents: number;
    operating_result_cents: number;
    delinquency_rate_pct: number;
    mrr_cents: number;
    mrr_evolution: Array<{ month: string; label: string; mrr_cents: number }>;
    average_ticket_cents: number;
    recovery_rate_pct: number;
    active_contracts: number;
    cancelled_contracts: number;
    growth_trend_pct: number;
  };
  revenue_evolution: Array<{ month: string; label: string; received_cents: number; forecast_cents: number; expenses_cents: number; result_cents: number }>;
  top_clients: Array<{ client_id: string; name: string; billed_cents: number; paid_cents: number; open_cents: number }>;
  comparison: { current_received_cents: number; previous_received_cents: number; delta_pct: number | null };
  empty: boolean;
}

function inRange(dateIso: string | null | undefined, from: string, to: string): boolean {
  if (!dateIso) return false;
  const d = dateIso.slice(0, 10);
  return d >= from && d <= to;
}

export function buildAnalytics(data: IntelData, filters: AnalyticsFilters, today = todayIso()): AnalyticsResult {
  const { from, to } = filters;
  const charges = data.charges.filter((c) => {
    if (filters.clientId && c.client_id !== filters.clientId) return false;
    if (filters.status && c.status !== filters.status) return false;
    return true;
  });
  const txs = data.transactions.filter((t) => {
    if (filters.category && t.category !== filters.category) return false;
    return true;
  });

  const received = charges
    .filter((c) => c.status === "paid" && inRange(c.paid_at ?? c.due_date, from, to))
    .reduce((s, c) => s + c.amount_cents, 0);
  const openInPeriod = charges
    .filter((c) => (c.status === "pending" || c.status === "overdue") && inRange(c.due_date, from, to))
    .reduce((s, c) => s + openAmount(c), 0);
  const overdueInPeriod = charges
    .filter((c) => isOverdueCharge(c, today) && inRange(c.due_date, from, to))
    .reduce((s, c) => s + openAmount(c), 0);
  const expenses = txs
    .filter((t) => t.type === "expense" && inRange(t.occurred_at, from, to))
    .reduce((s, t) => s + t.amount_cents, 0);
  const paidCount = charges.filter((c) => c.status === "paid" && inRange(c.paid_at ?? c.due_date, from, to)).length;
  const delinquencyRate = received + overdueInPeriod > 0 ? Math.round((overdueInPeriod / (received + overdueInPeriod)) * 100) : 0;

  // Taxa de recuperação: cobranças vencidas que foram quitadas / total que já venceu.
  const dueCharges = charges.filter((c) => c.due_date <= today);
  const recovered = dueCharges.filter((c) => c.status === "paid").length;
  const recoveryRate = dueCharges.length > 0 ? Math.round((recovered / dueCharges.length) * 100) : 0;

  const months = lastMonths(6);
  const mrrNow = computeMrr(data);
  const mrrEvolution = months.map((m) => ({
    month: m,
    label: monthLabel(m),
    mrr_cents: mrrNow,
  }));

  const revenueEvolution = months.map((m) => {
    const receivedM = data.charges
      .filter((c) => c.status === "paid" && monthKey(c.paid_at ?? c.due_date) === m)
      .reduce((s, c) => s + c.amount_cents, 0);
    const forecastM = data.charges
      .filter((c) => (c.status === "pending" || c.status === "overdue") && monthKey(c.due_date) === m)
      .reduce((s, c) => s + openAmount(c), 0);
    const expensesM = data.transactions
      .filter((t) => t.type === "expense" && monthKey(t.occurred_at) === m)
      .reduce((s, t) => s + t.amount_cents, 0);
    return {
      month: m,
      label: monthLabel(m),
      received_cents: receivedM,
      forecast_cents: forecastM,
      expenses_cents: expensesM,
      result_cents: receivedM - expensesM,
    };
  });

  const firstHalf = revenueEvolution.slice(0, 3).reduce((s, r) => s + r.received_cents, 0);
  const secondHalf = revenueEvolution.slice(3).reduce((s, r) => s + r.received_cents, 0);
  const growthTrend = firstHalf > 0 ? Math.round(((secondHalf - firstHalf) / firstHalf) * 100) : secondHalf > 0 ? 100 : 0;

  const clientMap = new Map<string, { name: string; billed: number; paid: number; open: number }>();
  for (const c of charges) {
    if (!c.client_id) continue;
    const e = clientMap.get(c.client_id) ?? { name: c.client_name, billed: 0, paid: 0, open: 0 };
    e.billed += c.amount_cents;
    if (c.status === "paid") e.paid += c.amount_cents;
    else if (c.status === "pending" || c.status === "overdue") e.open += openAmount(c);
    clientMap.set(c.client_id, e);
  }
  const topClients = [...clientMap.entries()]
    .map(([id, v]) => ({ client_id: id, name: v.name, billed_cents: v.billed, paid_cents: v.paid, open_cents: v.open }))
    .sort((a, b) => b.billed_cents - a.billed_cents)
    .slice(0, 10);

  // Comparação com período anterior de mesma duração.
  const days = Math.max(1, Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86400000) + 1);
  const prevTo = addDaysIso(from, -1);
  const prevFrom = addDaysIso(prevTo, -(days - 1));
  const prevReceived = data.charges
    .filter((c) => c.status === "paid" && inRange(c.paid_at ?? c.due_date, prevFrom, prevTo))
    .reduce((s, c) => s + c.amount_cents, 0);
  const delta = prevReceived > 0 ? Math.round(((received - prevReceived) / prevReceived) * 100) : null;

  return {
    period: { from, to },
    filters,
    kpis: {
      revenue_received_cents: received,
      revenue_forecast_cents: openInPeriod,
      expenses_cents: expenses,
      operating_result_cents: received - expenses,
      delinquency_rate_pct: delinquencyRate,
      mrr_cents: mrrNow,
      mrr_evolution: mrrEvolution,
      average_ticket_cents: paidCount > 0 ? Math.round(received / paidCount) : 0,
      recovery_rate_pct: recoveryRate,
      active_contracts: data.contracts.filter((c) => c.status === "active").length,
      cancelled_contracts: data.contracts.filter((c) => c.status === "cancelled").length,
      growth_trend_pct: growthTrend,
    },
    revenue_evolution: revenueEvolution,
    top_clients: topClients,
    comparison: { current_received_cents: received, previous_received_cents: prevReceived, delta_pct: delta },
    empty: data.charges.length === 0 && data.transactions.length === 0,
  };
}
