import { addMonthsIso, monthKey, monthLabel } from "../context";
import { inPeriod } from "./calc";
import type { PlanningData } from "./data.server";

export interface ScenarioParams {
  revenue_change_pct: number;
  expense_change_pct: number;
  new_hires: number;
  hire_cost_cents: number;
  new_contracts: number;
  new_contract_value_cents: number;
  delinquency_change_pct: number;
}

export const DEFAULT_SCENARIO_PARAMS: ScenarioParams = {
  revenue_change_pct: 0,
  expense_change_pct: 0,
  new_hires: 0,
  hire_cost_cents: 0,
  new_contracts: 0,
  new_contract_value_cents: 0,
  delinquency_change_pct: 0,
};

export function normalizeScenarioParams(raw: unknown): ScenarioParams {
  const r = (raw ?? {}) as Record<string, unknown>;
  const clamp = (v: unknown, min: number, max: number) =>
    Math.max(min, Math.min(max, Number(v ?? 0) || 0));
  return {
    revenue_change_pct: clamp(r.revenue_change_pct, -100, 500),
    expense_change_pct: clamp(r.expense_change_pct, -100, 500),
    new_hires: Math.max(0, Math.min(200, Math.round(Number(r.new_hires ?? 0) || 0))),
    hire_cost_cents: Math.max(0, Math.round(Number(r.hire_cost_cents ?? 0) || 0)),
    new_contracts: Math.max(0, Math.min(500, Math.round(Number(r.new_contracts ?? 0) || 0))),
    new_contract_value_cents: Math.max(0, Math.round(Number(r.new_contract_value_cents ?? 0) || 0)),
    delinquency_change_pct: clamp(r.delinquency_change_pct, -100, 300),
  };
}

export interface ScenarioMonth {
  month: string;
  label: string;
  baseline_income_cents: number;
  baseline_expense_cents: number;
  simulated_income_cents: number;
  simulated_expense_cents: number;
  simulated_net_cents: number;
  cumulative_cents: number;
}

export interface ScenarioResult {
  generated_at: string;
  today: string;
  horizon_months: number;
  params: ScenarioParams;
  baseline: { monthly_income_cents: number; monthly_expense_cents: number; current_balance_cents: number };
  months: ScenarioMonth[];
  totals: {
    simulated_income_cents: number;
    simulated_expense_cents: number;
    simulated_net_cents: number;
    projected_balance_cents: number;
    delta_vs_baseline_cents: number;
  };
  assumptions: string[];
  disclaimer: string;
}

/**
 * Simulação isolada: parte do histórico realizado e projeta cenários.
 * Nunca grava nem altera lançamentos, cobranças ou contas a pagar reais.
 */
export function simulateScenario(
  data: PlanningData,
  params: ScenarioParams,
  horizonMonths: number,
  today: string,
): ScenarioResult {
  const months = Math.max(1, Math.min(24, Math.round(horizonMonths || 6)));
  const historyFrom = addMonthsIso(today, -3);
  const active = data.transactions.filter(
    (t) => t.status !== "cancelled" && inPeriod(t.occurred_at, historyFrom, today),
  );
  const histIncome = active.filter((t) => t.type === "income").reduce((s, t) => s + t.amount_cents, 0);
  const histExpense = active.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount_cents, 0);
  const baseIncome = Math.round(histIncome / 3);
  const baseExpense = Math.round(histExpense / 3);

  const allTime = data.transactions.filter((t) => t.status !== "cancelled");
  const currentBalance =
    allTime.filter((t) => t.type === "income").reduce((s, t) => s + t.amount_cents, 0) -
    allTime.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount_cents, 0);

  const openCharges = data.charges.filter((c) => c.status === "pending" || c.status === "overdue");
  const openTotal = openCharges.reduce((s, c) => s + Math.max(0, c.amount_cents - c.paid_amount_cents), 0);
  const overdueTotal = openCharges
    .filter((c) => c.due_date < today)
    .reduce((s, c) => s + Math.max(0, c.amount_cents - c.paid_amount_cents), 0);
  const historicalDelinquency = openTotal > 0 ? overdueTotal / openTotal : 0;

  const revenueFactor = 1 + params.revenue_change_pct / 100;
  const expenseFactor = 1 + params.expense_change_pct / 100;
  const delinquencyFactor = Math.max(0, 1 + params.delinquency_change_pct / 100);
  const effectiveDelinquency = Math.min(1, historicalDelinquency * delinquencyFactor);
  const hireCost = params.new_hires * params.hire_cost_cents;
  const newContractRevenue = params.new_contracts * params.new_contract_value_cents;

  const rows: ScenarioMonth[] = [];
  let cumulative = 0;
  let totalIncome = 0;
  let totalExpense = 0;
  let baselineNet = 0;
  for (let i = 1; i <= months; i++) {
    const iso = addMonthsIso(`${today.slice(0, 7)}-01`, i);
    const mk = monthKey(iso);
    const simIncome = Math.round((baseIncome + newContractRevenue) * revenueFactor * (1 - effectiveDelinquency));
    const simExpense = Math.round(baseExpense * expenseFactor + hireCost);
    const net = simIncome - simExpense;
    cumulative += net;
    totalIncome += simIncome;
    totalExpense += simExpense;
    baselineNet += baseIncome - baseExpense;
    rows.push({
      month: mk,
      label: monthLabel(mk),
      baseline_income_cents: baseIncome,
      baseline_expense_cents: baseExpense,
      simulated_income_cents: simIncome,
      simulated_expense_cents: simExpense,
      simulated_net_cents: net,
      cumulative_cents: cumulative,
    });
  }

  return {
    generated_at: new Date().toISOString(),
    today,
    horizon_months: months,
    params,
    baseline: {
      monthly_income_cents: baseIncome,
      monthly_expense_cents: baseExpense,
      current_balance_cents: currentBalance,
    },
    months: rows,
    totals: {
      simulated_income_cents: totalIncome,
      simulated_expense_cents: totalExpense,
      simulated_net_cents: totalIncome - totalExpense,
      projected_balance_cents: currentBalance + cumulative,
      delta_vs_baseline_cents: totalIncome - totalExpense - baselineNet,
    },
    assumptions: [
      "Receita e despesa mensais de base: média dos últimos 3 meses de lançamentos confirmados.",
      `Inadimplência histórica considerada: ${(historicalDelinquency * 100).toFixed(1)}% (ajustada para ${(effectiveDelinquency * 100).toFixed(1)}% no cenário).`,
      "Novos contratos e contratações entram integralmente a partir do primeiro mês projetado.",
      "Simulação isolada: nenhum lançamento real é criado ou alterado.",
    ],
    disclaimer:
      "Projeção estimada para planejamento. Não representa garantia de resultado nem altera o caixa efetivo.",
  };
}
