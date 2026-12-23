import { monthKey } from "../context";

export interface PlanTx {
  id: string;
  type: string;
  category: string;
  description: string;
  amount_cents: number;
  status: string;
  occurred_at: string;
  cost_center_id: string | null;
  payable_id: string | null;
  charge_id: string | null;
}

export interface PlanAllocation {
  transaction_id: string;
  cost_center_id: string;
  share_pct: number;
  amount_cents: number;
}

export interface PlanPayable {
  id: string;
  description: string;
  category: string;
  amount_cents: number;
  due_date: string;
  status: string;
  paid_at: string | null;
  cost_center_id: string | null;
}

export interface PlanCharge {
  id: string;
  charge_code: string;
  title: string;
  amount_cents: number;
  paid_amount_cents: number;
  due_date: string;
  status: string;
  paid_at: string | null;
  client_id: string;
  contract_id: string | null;
  client_name: string;
}

export interface PlanContract {
  id: string;
  name: string;
  client_id: string;
  client_name: string;
  amount_cents: number;
  periodicity: string;
  status: string;
}

export interface PlanBudgetLine {
  id: string;
  kind: string;
  category: string;
  cost_center_id: string | null;
  planned_cents: number;
  alert_pct: number;
}

export interface PlanBudget {
  id: string;
  name: string;
  period_type: string;
  period_start: string;
  period_end: string;
  status: string;
  version: number;
  parent_budget_id: string | null;
  notes: string;
  created_at: string;
  closed_at: string | null;
}

export function inPeriod(dateIso: string | null | undefined, from: string, to: string): boolean {
  if (!dateIso) return false;
  const d = String(dateIso).slice(0, 10);
  return d >= from && d <= to;
}

/**
 * Aloca o valor de um lançamento entre centros de custo.
 * Se houver rateio cadastrado, usa os percentuais (soma = 100%).
 * Caso contrário, usa o centro de custo único do lançamento.
 * Garante que o mesmo lançamento nunca seja contado duas vezes.
 */
export function allocateTransaction(
  tx: PlanTx,
  allocations: PlanAllocation[],
): Array<{ cost_center_id: string | null; amount_cents: number }> {
  const rows = allocations.filter((a) => a.transaction_id === tx.id);
  if (rows.length > 0) {
    const totalPct = rows.reduce((s, r) => s + Number(r.share_pct), 0);
    if (totalPct > 0) {
      let remaining = Number(tx.amount_cents);
      const out = rows.map((r, idx) => {
        const amount =
          idx === rows.length - 1
            ? remaining
            : Math.round((Number(tx.amount_cents) * Number(r.share_pct)) / totalPct);
        remaining -= amount;
        return { cost_center_id: r.cost_center_id, amount_cents: Math.max(0, amount) };
      });
      return out;
    }
  }
  return [{ cost_center_id: tx.cost_center_id, amount_cents: Number(tx.amount_cents) }];
}

export interface BudgetComparisonLine {
  kind: string;
  category: string;
  cost_center_id: string | null;
  cost_center_name: string;
  planned_cents: number;
  actual_cents: number;
  variance_cents: number;
  variance_pct: number | null;
  usage_pct: number | null;
  alert_pct: number;
  status: "ok" | "warning" | "over";
}

export function compareBudget(params: {
  budget: PlanBudget;
  lines: PlanBudgetLine[];
  transactions: PlanTx[];
  allocations: PlanAllocation[];
  costCenterNames: Record<string, string>;
}): {
  lines: BudgetComparisonLine[];
  totals: {
    planned_income_cents: number;
    actual_income_cents: number;
    planned_expense_cents: number;
    actual_expense_cents: number;
    planned_result_cents: number;
    actual_result_cents: number;
    over_budget_count: number;
    warning_count: number;
  };
  alerts: Array<{ kind: string; category: string; cost_center_name: string; usage_pct: number; over_cents: number }>;
} {
  const { budget, lines, transactions, allocations, costCenterNames } = params;
  const active = transactions.filter(
    (t) => t.status !== "cancelled" && inPeriod(t.occurred_at, budget.period_start, budget.period_end),
  );

  const actualByKey = new Map<string, number>();
  for (const tx of active) {
    const parts = allocateTransaction(tx, allocations);
    for (const part of parts) {
      const key = `${tx.type}|${tx.category}|${part.cost_center_id ?? ""}`;
      actualByKey.set(key, (actualByKey.get(key) ?? 0) + part.amount_cents);
    }
  }

  const usedKeys = new Set<string>();
  const out: BudgetComparisonLine[] = lines.map((line) => {
    const key = `${line.kind}|${line.category}|${line.cost_center_id ?? ""}`;
    usedKeys.add(key);
    const actual = actualByKey.get(key) ?? 0;
    const planned = Number(line.planned_cents);
    const variance = planned - actual;
    const usage = planned > 0 ? Math.round((actual / planned) * 1000) / 10 : null;
    const status: BudgetComparisonLine["status"] =
      planned > 0 && actual > planned ? "over" : usage !== null && usage >= line.alert_pct ? "warning" : "ok";
    return {
      kind: line.kind,
      category: line.category,
      cost_center_id: line.cost_center_id,
      cost_center_name: line.cost_center_id ? costCenterNames[line.cost_center_id] ?? "—" : "Todos",
      planned_cents: planned,
      actual_cents: actual,
      variance_cents: variance,
      variance_pct: planned > 0 ? Math.round((variance / planned) * 1000) / 10 : null,
      usage_pct: usage,
      alert_pct: line.alert_pct,
      status,
    };
  });

  // Realizado sem linha orçamentária correspondente (não escondido do gestor)
  for (const [key, actual] of actualByKey.entries()) {
    if (usedKeys.has(key) || actual <= 0) continue;
    const [kind, category, cc] = key.split("|");
    out.push({
      kind: kind ?? "expense",
      category: category ?? "Geral",
      cost_center_id: cc || null,
      cost_center_name: cc ? costCenterNames[cc] ?? "—" : "Todos",
      planned_cents: 0,
      actual_cents: actual,
      variance_cents: -actual,
      variance_pct: null,
      usage_pct: null,
      alert_pct: 100,
      status: "over",
    });
  }

  const sum = (kind: string, field: "planned_cents" | "actual_cents") =>
    out.filter((l) => l.kind === kind).reduce((s, l) => s + l[field], 0);
  const plannedIncome = sum("income", "planned_cents");
  const actualIncome = sum("income", "actual_cents");
  const plannedExpense = sum("expense", "planned_cents");
  const actualExpense = sum("expense", "actual_cents");

  return {
    lines: out.sort((a, b) => b.actual_cents - a.actual_cents),
    totals: {
      planned_income_cents: plannedIncome,
      actual_income_cents: actualIncome,
      planned_expense_cents: plannedExpense,
      actual_expense_cents: actualExpense,
      planned_result_cents: plannedIncome - plannedExpense,
      actual_result_cents: actualIncome - actualExpense,
      over_budget_count: out.filter((l) => l.status === "over").length,
      warning_count: out.filter((l) => l.status === "warning").length,
    },
    alerts: out
      .filter((l) => l.status !== "ok")
      .map((l) => ({
        kind: l.kind,
        category: l.category,
        cost_center_name: l.cost_center_name,
        usage_pct: l.usage_pct ?? 100,
        over_cents: Math.max(0, l.actual_cents - l.planned_cents),
      })),
  };
}

export function monthKeysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const start = new Date(`${from.slice(0, 10)}T12:00:00Z`);
  const end = new Date(`${to.slice(0, 10)}T12:00:00Z`);
  let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1, 12));
  let guard = 0;
  while (cursor.getTime() <= end.getTime() && guard < 60) {
    out.push(monthKey(cursor.toISOString().slice(0, 10)));
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1, 12));
    guard += 1;
  }
  return out;
}
