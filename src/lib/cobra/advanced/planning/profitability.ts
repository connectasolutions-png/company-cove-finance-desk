import { allocateTransaction, inPeriod, type PlanAllocation, type PlanTx } from "./calc";
import type { PlanningData } from "./data.server";

export interface ProfitRow {
  key: string;
  name: string;
  revenue_cents: number;
  cost_cents: number;
  margin_cents: number;
  margin_pct: number | null;
  charges_count: number;
  paid_count: number;
  open_cents: number;
}

export interface ProfitabilityResult {
  period: { from: string; to: string };
  by_client: ProfitRow[];
  by_contract: ProfitRow[];
  by_service: ProfitRow[];
  recurring: {
    mrr_cents: number;
    active_contracts: number;
    recurring_revenue_cents: number;
    recurring_share_pct: number | null;
  };
  totals: {
    revenue_cents: number;
    cost_cents: number;
    margin_cents: number;
    margin_pct: number | null;
  };
  disclaimer: string;
}

const PERIODICITY_MONTHS: Record<string, number> = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
};

function pct(part: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((part / total) * 1000) / 10;
}

/**
 * Rentabilidade gerencial: receita realizada (lançamentos de entrada) menos custos
 * diretos alocados por centro de custo. Não representa lucro contábil oficial.
 */
export function buildProfitability(
  data: PlanningData,
  from: string,
  to: string,
): ProfitabilityResult {
  const active = data.transactions.filter(
    (t) => t.status !== "cancelled" && inPeriod(t.occurred_at, from, to),
  );
  const incomeTx = active.filter((t) => t.type === "income");
  const expenseTx = active.filter((t) => t.type === "expense");

  const totalRevenue = incomeTx.reduce((s, t) => s + t.amount_cents, 0);
  const totalCost = expenseTx.reduce((s, t) => s + t.amount_cents, 0);

  // Custos por centro de custo (com rateio) para ratear custos indiretos por cliente/contrato
  const costByCenter = new Map<string, number>();
  for (const tx of expenseTx) {
    for (const part of allocateTransaction(tx, data.allocations)) {
      const key = part.cost_center_id ?? "";
      costByCenter.set(key, (costByCenter.get(key) ?? 0) + part.amount_cents);
    }
  }

  const chargeById = new Map(data.charges.map((c) => [c.id, c]));
  const contractById = new Map(data.contracts.map((c) => [c.id, c]));

  const clientMap = new Map<string, ProfitRow>();
  const contractMap = new Map<string, ProfitRow>();
  const serviceMap = new Map<string, ProfitRow>();

  const bump = (
    map: Map<string, ProfitRow>,
    key: string,
    name: string,
    revenue: number,
    open: number,
    paid: boolean,
  ) => {
    const row =
      map.get(key) ??
      ({
        key,
        name,
        revenue_cents: 0,
        cost_cents: 0,
        margin_cents: 0,
        margin_pct: null,
        charges_count: 0,
        paid_count: 0,
        open_cents: 0,
      } as ProfitRow);
    row.revenue_cents += revenue;
    row.open_cents += open;
    row.charges_count += 1;
    if (paid) row.paid_count += 1;
    map.set(key, row);
  };

  for (const tx of incomeTx) {
    const charge = tx.charge_id ? chargeById.get(tx.charge_id) : undefined;
    const contract = charge?.contract_id ? contractById.get(charge.contract_id) : undefined;
    const clientKey = charge?.client_id ?? "sem-cliente";
    const clientName = charge?.client_name ?? "Sem cliente vinculado";
    const paid = tx.status === "confirmed";
    bump(clientMap, clientKey, clientName, tx.amount_cents, 0, paid);
    bump(
      contractMap,
      contract?.id ?? "avulso",
      contract?.name ?? "Receitas avulsas (sem contrato)",
      tx.amount_cents,
      0,
      paid,
    );
    bump(
      serviceMap,
      tx.category || "Geral",
      tx.category || "Geral",
      tx.amount_cents,
      0,
      paid,
    );
  }

  // Cobranças em aberto no período (potencial de receita ainda não realizada)
  for (const c of data.charges) {
    if (!inPeriod(c.due_date, from, to)) continue;
    if (c.status !== "pending" && c.status !== "overdue") continue;
    const open = Math.max(0, c.amount_cents - c.paid_amount_cents);
    if (open <= 0) continue;
    const contract = c.contract_id ? contractById.get(c.contract_id) : undefined;
    bump(clientMap, c.client_id || "sem-cliente", c.client_name, 0, open, false);
    bump(
      contractMap,
      contract?.id ?? "avulso",
      contract?.name ?? "Receitas avulsas (sem contrato)",
      0,
      open,
      false,
    );
  }

  // Rateio gerencial de custos: proporcional à receita de cada cliente/contrato
  const distributeCosts = (map: Map<string, ProfitRow>) => {
    const rows = Array.from(map.values());
    const revenueTotal = rows.reduce((s, r) => s + r.revenue_cents, 0);
    for (const row of rows) {
      row.cost_cents =
        revenueTotal > 0 ? Math.round((totalCost * row.revenue_cents) / revenueTotal) : 0;
      row.margin_cents = row.revenue_cents - row.cost_cents;
      row.margin_pct = pct(row.margin_cents, row.revenue_cents);
    }
    return rows.sort((a, b) => b.revenue_cents - a.revenue_cents);
  };

  const activeContracts = data.contracts.filter((c) => c.status === "active");
  const mrr = activeContracts.reduce((s, c) => {
    const months = PERIODICITY_MONTHS[c.periodicity] ?? 1;
    return s + Math.round(c.amount_cents / months);
  }, 0);
  const recurringRevenue = incomeTx
    .filter((tx) => {
      const charge = tx.charge_id ? chargeById.get(tx.charge_id) : undefined;
      return Boolean(charge?.contract_id);
    })
    .reduce((s, t) => s + t.amount_cents, 0);

  return {
    period: { from, to },
    by_client: distributeCosts(clientMap),
    by_contract: distributeCosts(contractMap),
    by_service: distributeCosts(serviceMap),
    recurring: {
      mrr_cents: mrr,
      active_contracts: activeContracts.length,
      recurring_revenue_cents: recurringRevenue,
      recurring_share_pct: pct(recurringRevenue, totalRevenue),
    },
    totals: {
      revenue_cents: totalRevenue,
      cost_cents: totalCost,
      margin_cents: totalRevenue - totalCost,
      margin_pct: pct(totalRevenue - totalCost, totalRevenue),
    },
    disclaimer:
      "Margem gerencial calculada a partir dos lançamentos e centros de custo cadastrados. Não substitui demonstrações contábeis oficiais.",
  };
}

export type { PlanAllocation, PlanTx };
