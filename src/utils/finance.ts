import type { Charge, FinancialTransaction, Lead } from "../types";

export interface DashboardMetrics {
  receivedCents: number;
  pendingCents: number;
  overdueCents: number;
  overdueCount: number;
  pixConversionRate: number;
  totalIncomeCents: number;
  totalExpenseCents: number;
  netBalanceCents: number;
  pipelineValueCents: number;
  activeLeadsCount: number;
}

export function isChargeOverdue(
  charge: Pick<Charge, "status" | "due_date">,
  todayIso = new Date().toISOString().slice(0, 10),
): boolean {
  if (charge.status === "overdue") return true;
  if (charge.status === "pending" && charge.due_date && charge.due_date.slice(0, 10) < todayIso) {
    return true;
  }
  return false;
}

export function computeDashboardMetrics(params: {
  charges: Charge[];
  transactions: FinancialTransaction[];
  leads: Lead[];
  todayIso?: string;
}): DashboardMetrics {
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);

  let receivedCents = 0;
  let pendingCents = 0;
  let overdueCents = 0;
  let overdueCount = 0;
  let pixTotal = 0;
  let pixPaid = 0;

  for (const ch of params.charges) {
    if (ch.status === "cancelled" || ch.status === "refunded") continue;
    if (ch.payment_method === "pix") {
      pixTotal += 1;
      if (ch.status === "paid") pixPaid += 1;
    }
    if (ch.status === "paid") {
      receivedCents += ch.amount_cents;
    } else if (isChargeOverdue(ch, todayIso)) {
      overdueCents += ch.amount_cents;
      overdueCount += 1;
    } else if (ch.status === "pending") {
      pendingCents += ch.amount_cents;
    }
  }

  let totalIncomeCents = 0;
  let totalExpenseCents = 0;
  for (const tx of params.transactions) {
    if (tx.status === "cancelled") continue;
    if (tx.type === "income") totalIncomeCents += tx.amount_cents;
    else totalExpenseCents += tx.amount_cents;
  }

  let pipelineValueCents = 0;
  let activeLeadsCount = 0;
  for (const lead of params.leads) {
    if (lead.stage !== "ganho" && lead.stage !== "perdido") {
      pipelineValueCents += lead.estimated_value_cents;
      activeLeadsCount += 1;
    }
  }

  const pixConversionRate = pixTotal > 0 ? Math.round((pixPaid / pixTotal) * 100) : 0;

  return {
    receivedCents,
    pendingCents,
    overdueCents,
    overdueCount,
    pixConversionRate,
    totalIncomeCents,
    totalExpenseCents,
    netBalanceCents: totalIncomeCents - totalExpenseCents,
    pipelineValueCents,
    activeLeadsCount,
  };
}

export interface MonthlyCashflowPoint {
  monthKey: string;
  label: string;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
}

const MONTH_LABELS = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

export function computeMonthlyCashflow(
  transactions: FinancialTransaction[],
  monthsCount = 6,
  anchorDate = new Date(),
): MonthlyCashflowPoint[] {
  const points: MonthlyCashflowPoint[] = [];
  const map = new Map<string, MonthlyCashflowPoint>();

  for (let i = monthsCount - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(anchorDate.getUTCFullYear(), anchorDate.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const pt: MonthlyCashflowPoint = {
      monthKey: key,
      label: MONTH_LABELS[d.getUTCMonth()],
      incomeCents: 0,
      expenseCents: 0,
      netCents: 0,
    };
    points.push(pt);
    map.set(key, pt);
  }

  for (const tx of transactions) {
    if (tx.status === "cancelled") continue;
    const key = tx.occurred_at.slice(0, 7);
    const pt = map.get(key);
    if (!pt) continue;
    if (tx.type === "income") pt.incomeCents += tx.amount_cents;
    else pt.expenseCents += tx.amount_cents;
    pt.netCents = pt.incomeCents - pt.expenseCents;
  }

  return points;
}

export function computeCategoryBreakdown(
  transactions: FinancialTransaction[],
  type: "income" | "expense",
): Array<{ category: string; amountCents: number; percent: number }> {
  const totals = new Map<string, number>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.status === "cancelled" || tx.type !== type) continue;
    const cat = tx.category || "Geral";
    totals.set(cat, (totals.get(cat) ?? 0) + tx.amount_cents);
    grandTotal += tx.amount_cents;
  }

  return Array.from(totals.entries())
    .map(([category, amountCents]) => ({
      category,
      amountCents,
      percent: grandTotal > 0 ? Math.round((amountCents / grandTotal) * 100) : 0,
    }))
    .sort((a, b) => b.amountCents - a.amountCents);
}

export function buildTransactionsCsv(transactions: FinancialTransaction[]): string {
  const header = ["Data", "Tipo", "Categoria", "Descricao", "Metodo", "Status", "Valor_BRL"];
  const escapeCsv = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
  const rows = transactions.map((tx) => [
    tx.occurred_at.slice(0, 10),
    tx.type === "income" ? "Entrada" : "Saida",
    tx.category,
    tx.description,
    tx.payment_method,
    tx.status,
    (tx.amount_cents / 100).toFixed(2).replace(".", ","),
  ]);
  return [header.map(escapeCsv).join(";"), ...rows.map((r) => r.map(escapeCsv).join(";"))].join(
    "\n",
  );
}
