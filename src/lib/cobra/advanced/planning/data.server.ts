import type { AdvCtx } from "../context";
import type {
  PlanAllocation,
  PlanBudget,
  PlanBudgetLine,
  PlanCharge,
  PlanContract,
  PlanPayable,
  PlanTx,
} from "./calc";

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export interface PlanningData {
  workspaceId: string;
  transactions: PlanTx[];
  allocations: PlanAllocation[];
  payables: PlanPayable[];
  charges: PlanCharge[];
  contracts: PlanContract[];
  budgets: PlanBudget[];
  budgetLines: Array<PlanBudgetLine & { budget_id: string }>;
  costCenters: Array<{ id: string; name: string; code: string; is_active: boolean }>;
  categories: Array<{
    id: string;
    kind: string;
    name: string;
    parent_id: string | null;
    color: string;
    is_active: boolean;
  }>;
  goals: Array<{
    id: string;
    kind: string;
    label: string;
    title: string;
    target_value: number;
    current_value: number;
    unit: "cents" | "pct";
    progress_pct: number;
    period_start: string;
    period_end: string;
    status: string;
    achieved: boolean;
  }>;
  loadedAt: string;
}

/**
 * Carrega somente dados do workspace autenticado. Nenhuma consulta cruza empresas.
 */
export async function loadPlanningData(ctx: AdvCtx): Promise<PlanningData> {
  const ws = ctx.auth.workspaceId;
  const [txRes, allocRes, payRes, chRes, ctRes, budRes, lineRes, ccRes, catRes, goalRes] =
    await Promise.all([
      ctx.admin
        .from("cf_transactions")
        .select(
          "id, type, category, description, amount_cents, status, occurred_at, cost_center_id, payable_id, charge_id",
        )
        .eq("workspace_id", ws)
        .order("occurred_at", { ascending: false })
        .limit(3000),
      ctx.admin
        .from("cf_transaction_cost_allocations")
        .select("transaction_id, cost_center_id, share_pct, amount_cents")
        .eq("workspace_id", ws)
        .limit(3000),
      ctx.admin
        .from("cf_payables")
        .select("id, description, category, amount_cents, due_date, status, paid_at, cost_center_id")
        .eq("workspace_id", ws)
        .order("due_date", { ascending: false })
        .limit(1500),
      ctx.admin
        .from("cf_charges")
        .select(
          "id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, paid_at, client_id, contract_id, cf_clients(name)",
        )
        .eq("workspace_id", ws)
        .order("due_date", { ascending: false })
        .limit(2000),
      ctx.admin
        .from("cf_contracts")
        .select("id, name, client_id, amount_cents, periodicity, status, cf_clients(name)")
        .eq("workspace_id", ws)
        .limit(800),
      ctx.admin
        .from("cf_budgets")
        .select(
          "id, name, period_type, period_start, period_end, status, version, parent_budget_id, notes, created_at, closed_at",
        )
        .eq("workspace_id", ws)
        .order("period_start", { ascending: false })
        .limit(120),
      ctx.admin
        .from("cf_budget_lines")
        .select("id, budget_id, kind, category, cost_center_id, planned_cents, alert_pct")
        .eq("workspace_id", ws)
        .limit(2000),
      ctx.admin
        .from("cf_cost_centers")
        .select("id, name, code, is_active")
        .eq("workspace_id", ws)
        .order("name", { ascending: true })
        .limit(200),
      ctx.admin
        .from("cf_account_categories")
        .select("id, kind, name, parent_id, color, is_active")
        .eq("workspace_id", ws)
        .order("name", { ascending: true })
        .limit(400),
      ctx.admin
        .from("cf_financial_goals")
        .select("id, kind, title, target_cents, target_pct, period_start, period_end, status")
        .eq("workspace_id", ws)
        .order("period_end", { ascending: false })
        .limit(120),
    ]);

  const transactions: PlanTx[] = ((txRes.data ?? []) as Array<Record<string, unknown>>).map((t) => ({
    id: str(t.id),
    type: str(t.type),
    category: str(t.category || "Geral"),
    description: str(t.description),
    amount_cents: num(t.amount_cents),
    status: str(t.status),
    occurred_at: str(t.occurred_at).slice(0, 10),
    cost_center_id: t.cost_center_id ? str(t.cost_center_id) : null,
    payable_id: t.payable_id ? str(t.payable_id) : null,
    charge_id: t.charge_id ? str(t.charge_id) : null,
  }));

  const allocations: PlanAllocation[] = ((allocRes.data ?? []) as Array<Record<string, unknown>>).map(
    (a) => ({
      transaction_id: str(a.transaction_id),
      cost_center_id: str(a.cost_center_id),
      share_pct: num(a.share_pct),
      amount_cents: num(a.amount_cents),
    }),
  );

  const payables: PlanPayable[] = ((payRes.data ?? []) as Array<Record<string, unknown>>).map((p) => ({
    id: str(p.id),
    description: str(p.description),
    category: str(p.category || "Operacional"),
    amount_cents: num(p.amount_cents),
    due_date: str(p.due_date).slice(0, 10),
    status: str(p.status),
    paid_at: p.paid_at ? str(p.paid_at).slice(0, 10) : null,
    cost_center_id: p.cost_center_id ? str(p.cost_center_id) : null,
  }));

  const charges: PlanCharge[] = ((chRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
    id: str(c.id),
    charge_code: str(c.charge_code),
    title: str(c.title),
    amount_cents: num(c.amount_cents),
    paid_amount_cents: num(c.paid_amount_cents),
    due_date: str(c.due_date).slice(0, 10),
    status: str(c.status),
    paid_at: c.paid_at ? str(c.paid_at).slice(0, 10) : null,
    client_id: str(c.client_id),
    contract_id: c.contract_id ? str(c.contract_id) : null,
    client_name: (c.cf_clients as { name?: string } | null)?.name ?? "Cliente",
  }));

  const contracts: PlanContract[] = ((ctRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
    id: str(c.id),
    name: str(c.name),
    client_id: str(c.client_id),
    client_name: (c.cf_clients as { name?: string } | null)?.name ?? "Cliente",
    amount_cents: num(c.amount_cents),
    periodicity: str(c.periodicity || "monthly"),
    status: str(c.status),
  }));

  const budgets: PlanBudget[] = ((budRes.data ?? []) as Array<Record<string, unknown>>).map((b) => ({
    id: str(b.id),
    name: str(b.name),
    period_type: str(b.period_type || "monthly"),
    period_start: str(b.period_start).slice(0, 10),
    period_end: str(b.period_end).slice(0, 10),
    status: str(b.status || "active"),
    version: num(b.version) || 1,
    parent_budget_id: b.parent_budget_id ? str(b.parent_budget_id) : null,
    notes: str(b.notes),
    created_at: str(b.created_at),
    closed_at: b.closed_at ? str(b.closed_at) : null,
  }));

  const budgetLines: PlanningData["budgetLines"] = ((lineRes.data ?? []) as Array<Record<string, unknown>>).map(
    (l) => ({
      id: str(l.id),
      budget_id: str(l.budget_id),
      kind: str(l.kind || "expense"),
      category: str(l.category),
      cost_center_id: l.cost_center_id ? str(l.cost_center_id) : null,
      planned_cents: num(l.planned_cents),
      alert_pct: num(l.alert_pct) || 90,
    }),
  );

  return {
    workspaceId: ws,
    transactions,
    allocations,
    payables,
    charges,
    contracts,
    budgets,
    budgetLines,
    costCenters: ((ccRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
      id: str(c.id),
      name: str(c.name),
      code: str(c.code),
      is_active: c.is_active !== false,
    })),
    categories: ((catRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
      id: str(c.id),
      kind: str(c.kind || "expense"),
      name: str(c.name),
      parent_id: c.parent_id ? str(c.parent_id) : null,
      color: str(c.color),
      is_active: c.is_active !== false,
    })),
    goals: ((goalRes.data ?? []) as Array<Record<string, unknown>>).map((g) => {
      const kind = str(g.kind);
      const targetCents = num(g.target_cents);
      const targetPct = num(g.target_pct);
      const start = str(g.period_start).slice(0, 10);
      const end = str(g.period_end).slice(0, 10);
      const inRange = transactions.filter(
        (t) => t.status !== "cancelled" && t.occurred_at >= start && t.occurred_at <= end,
      );
      const income = inRange.filter((t) => t.type === "income").reduce((s, t) => s + t.amount_cents, 0);
      const expense = inRange.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount_cents, 0);
      const isPct = kind === "delinquency_reduction";
      const target = isPct ? targetPct : targetCents;
      const current = isPct ? 0 : kind === "expense_reduction" ? expense : kind === "revenue" ? income : income - expense;
      const progress = target > 0 ? Math.round((current / target) * 1000) / 10 : 0;
      return {
        id: str(g.id),
        kind,
        label: GOAL_LABEL_MAP[kind] ?? kind,
        title: str(g.title),
        target_value: target,
        current_value: current,
        unit: isPct ? ("pct" as const) : ("cents" as const),
        progress_pct: Math.max(0, Math.min(200, progress)),
        period_start: start,
        period_end: end,
        status: str(g.status || "active"),
        achieved: target > 0 && current >= target,
      };
    }),
    loadedAt: new Date().toISOString(),
  };
}

const GOAL_LABEL_MAP: Record<string, string> = {
  revenue: "Faturamento",
  receipts: "Recebimentos",
  delinquency_reduction: "Redução da inadimplência",
  expense_reduction: "Redução de despesas",
  operating_result: "Resultado operacional gerencial",
  reserve: "Reserva financeira",
};

export function costCenterNameMap(data: PlanningData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const cc of data.costCenters) out[cc.id] = cc.name;
  return out;
}
