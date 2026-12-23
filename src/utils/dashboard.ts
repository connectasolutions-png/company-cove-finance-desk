import type { Charge, Client, FinancialTransaction, MessageLog } from "../types";
import { isChargeOverdue } from "./finance";

export type DashboardPeriod = "7d" | "30d" | "90d" | "12m";
export type DashboardStatusFilter = "all" | "pending" | "paid" | "overdue" | "cancelled";

export interface PeriodRange {
  startIso: string;
  endIso: string;
  days: number;
}

const PERIOD_DAYS: Record<DashboardPeriod, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "12m": 365,
};

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function buildPeriodRange(period: DashboardPeriod, now = new Date()): PeriodRange {
  const days = PERIOD_DAYS[period];
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end.getTime() - (days - 1) * 86400000);
  return { startIso: isoDate(start), endIso: isoDate(end), days };
}

export function buildPreviousRange(range: PeriodRange): PeriodRange {
  const start = new Date(`${range.startIso}T00:00:00Z`);
  const prevEnd = new Date(start.getTime() - 86400000);
  const prevStart = new Date(prevEnd.getTime() - (range.days - 1) * 86400000);
  return { startIso: isoDate(prevStart), endIso: isoDate(prevEnd), days: range.days };
}

function inRange(dateStr: string | null | undefined, range: PeriodRange): boolean {
  if (!dateStr) return false;
  const d = dateStr.slice(0, 10);
  return d >= range.startIso && d <= range.endIso;
}

export function filterChargesByStatus(charges: Charge[], status: DashboardStatusFilter): Charge[] {
  if (status === "all") return charges;
  if (status === "overdue") return charges.filter((c) => isChargeOverdue(c));
  if (status === "pending")
    return charges.filter((c) => c.status === "pending" && !isChargeOverdue(c));
  return charges.filter((c) => c.status === status);
}

export interface PeriodMetrics {
  receivedCents: number;
  openCents: number;
  overdueCents: number;
  overdueCount: number;
  pendingPaymentsCount: number;
  forecastCents: number;
  delinquencyRate: number;
  activeClients: number;
  activeContracts: number;
  monthChargesCount: number;
  messagesSent: number;
  messagesFailed: number;
  chargesCount: number;
  paidCount: number;
  cancelledCount: number;
  // Etapa 20 — indicadores adicionais do dashboard financeiro
  receiptRatePct: number;
  delinquentClientsCount: number;
  upcomingDueCents: number;
  upcomingDueCount: number;
}

export function computePeriodMetrics(params: {
  charges: Charge[];
  clients: Client[];
  contracts: Array<Record<string, unknown>>;
  messages: MessageLog[];
  range: PeriodRange;
  todayIso?: string;
}): PeriodMetrics {
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const monthKey = todayIso.slice(0, 7);

  let receivedCents = 0;
  let openCents = 0;
  let overdueCents = 0;
  let overdueCount = 0;
  let pendingPaymentsCount = 0;
  let paidCount = 0;
  let cancelledCount = 0;
  let chargesCount = 0;
  // Etapa 20 — valores em centavos considerando pagamento parcial e próximos vencimentos.
  const delinquentClients = new Set<string>();
  let upcomingDueCents = 0;
  let upcomingDueCount = 0;
  const todayDate = new Date(`${todayIso.slice(0, 10)}T12:00:00Z`).getTime();
  const upcomingLimit = new Date(todayDate + 7 * 86400000).toISOString().slice(0, 10);

  for (const ch of params.charges) {
    const dueInRange = inRange(ch.due_date, params.range);
    const paidInRange = inRange(ch.paid_at ?? ch.due_date, params.range);
    const paidAmount = Math.max(0, Number(ch.paid_amount_cents ?? 0));
    const openAmount = Math.max(0, Number(ch.amount_cents) - paidAmount);
    if (ch.status === "paid") {
      if (paidInRange) {
        receivedCents += paidAmount > 0 ? paidAmount : Number(ch.amount_cents);
        paidCount += 1;
      }
      continue;
    }
    if (ch.status === "cancelled" || ch.status === "refunded") {
      if (inRange(ch.created_at, params.range)) cancelledCount += 1;
      continue;
    }
    if (isChargeOverdue(ch, todayIso)) {
      if (dueInRange) {
        overdueCents += openAmount;
        overdueCount += 1;
        if (ch.client_id) delinquentClients.add(ch.client_id);
      }
      continue;
    }
    if (ch.status === "pending") {
      if (dueInRange) {
        openCents += openAmount;
        pendingPaymentsCount += 1;
      }
      const dueDay = String(ch.due_date ?? "").slice(0, 10);
      if (dueDay >= todayIso.slice(0, 10) && dueDay <= upcomingLimit) {
        upcomingDueCents += openAmount;
        upcomingDueCount += 1;
      }
    }
  }

  for (const ch of params.charges) {
    if (inRange(ch.created_at, params.range)) chargesCount += 1;
  }

  const monthChargesCount = params.charges.filter((c) => c.created_at.slice(0, 7) === monthKey).length;
  const activeClients = params.clients.filter((c) => c.status === "active").length;
  const activeContracts = params.contracts.filter((c) => String(c["status"] ?? "") === "active").length;

  let messagesSent = 0;
  let messagesFailed = 0;
  for (const m of params.messages) {
    if (!inRange(m.created_at, params.range)) continue;
    if (m.status === "sent") messagesSent += 1;
    else if (m.status === "failed") messagesFailed += 1;
  }

  const base = receivedCents + overdueCents;
  const delinquencyRate = base > 0 ? Math.round((overdueCents / base) * 100) : 0;
  const receiptRatePct = base > 0 ? Math.round((receivedCents / base) * 100) : 0;

  return {
    receivedCents,
    openCents,
    overdueCents,
    overdueCount,
    pendingPaymentsCount,
    forecastCents: receivedCents + openCents + overdueCents,
    delinquencyRate,
    activeClients,
    activeContracts,
    monthChargesCount,
    messagesSent,
    messagesFailed,
    chargesCount,
    paidCount,
    cancelledCount,
    receiptRatePct,
    delinquentClientsCount: delinquentClients.size,
    upcomingDueCents,
    upcomingDueCount,
  };
}

export function deltaPercent(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}

export interface Bucket {
  label: string;
  startIso: string;
  endIso: string;
}

export function buildBuckets(range: PeriodRange): Bucket[] {
  const buckets: Bucket[] = [];
  const start = new Date(`${range.startIso}T00:00:00Z`);
  const end = new Date(`${range.endIso}T00:00:00Z`);
  const totalDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;

  if (totalDays <= 31) {
    const step = totalDays <= 10 ? 1 : Math.ceil(totalDays / 10);
    for (let i = 0; i < totalDays; i += step) {
      const bStart = new Date(start.getTime() + i * 86400000);
      const bEnd = new Date(Math.min(end.getTime(), bStart.getTime() + (step - 1) * 86400000));
      buckets.push({
        label: `${String(bStart.getUTCDate()).padStart(2, "0")}/${String(bStart.getUTCMonth() + 1).padStart(2, "0")}`,
        startIso: isoDate(bStart),
        endIso: isoDate(bEnd),
      });
    }
    return buckets;
  }

  const months = Math.max(1, Math.min(12, Math.ceil(totalDays / 30)));
  const anchor = new Date(end.getTime());
  for (let i = months - 1; i >= 0; i--) {
    const mStart = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - i, 1));
    const mEnd = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - i + 1, 0));
    buckets.push({
      label: `${String(mStart.getUTCMonth() + 1).padStart(2, "0")}/${String(mStart.getUTCFullYear()).slice(2)}`,
      startIso: isoDate(mStart),
      endIso: isoDate(mEnd),
    });
  }
  return buckets;
}

export interface ChartSeries {
  received: Array<{ label: string; value: number; secondary?: number }>;
  delinquency: Array<{ label: string; value: number }>;
  monthlyRevenue: Array<{ label: string; value: number }>;
  clientsEvolution: Array<{ label: string; value: number }>;
  statusBreakdown: Array<{ label: string; value: number }>;
}

export function computeChartSeries(params: {
  charges: Charge[];
  clients: Client[];
  range: PeriodRange;
  todayIso?: string;
}): ChartSeries {
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const buckets = buildBuckets(params.range);

  const received = buckets.map((b) => {
    let paid = 0;
    let expected = 0;
    for (const ch of params.charges) {
      if (ch.status === "cancelled" || ch.status === "refunded") continue;
      const paidDate = (ch.paid_at ?? ch.due_date ?? "").slice(0, 10);
      if (ch.status === "paid" && paidDate >= b.startIso && paidDate <= b.endIso) {
        paid += ch.amount_cents;
      }
      const due = (ch.due_date ?? "").slice(0, 10);
      if (due >= b.startIso && due <= b.endIso) expected += ch.amount_cents;
    }
    return { label: b.label, value: paid, secondary: expected };
  });

  const delinquency = buckets.map((b) => {
    let overdue = 0;
    let total = 0;
    for (const ch of params.charges) {
      if (ch.status === "cancelled" || ch.status === "refunded") continue;
      const due = (ch.due_date ?? "").slice(0, 10);
      if (due < b.startIso || due > b.endIso) continue;
      total += ch.amount_cents;
      if (isChargeOverdue(ch, todayIso)) overdue += ch.amount_cents;
    }
    return { label: b.label, value: total > 0 ? Math.round((overdue / total) * 100) : 0 };
  });

  const monthlyRevenue = buckets.map((b) => {
    let paid = 0;
    for (const ch of params.charges) {
      if (ch.status !== "paid") continue;
      const paidDate = (ch.paid_at ?? ch.due_date ?? "").slice(0, 10);
      if (paidDate >= b.startIso && paidDate <= b.endIso) paid += ch.amount_cents;
    }
    return { label: b.label, value: paid };
  });

  const clientsEvolution = buckets.map((b) => {
    const count = params.clients.filter((c) => (c.created_at ?? "").slice(0, 10) <= b.endIso).length;
    return { label: b.label, value: count };
  });

  let paidCount = 0;
  let pendingCount = 0;
  let overdueCount = 0;
  let cancelledCount = 0;
  for (const ch of params.charges) {
    if (ch.status === "paid") paidCount += 1;
    else if (ch.status === "cancelled" || ch.status === "refunded") cancelledCount += 1;
    else if (isChargeOverdue(ch, todayIso)) overdueCount += 1;
    else pendingCount += 1;
  }

  return {
    received,
    delinquency,
    monthlyRevenue,
    clientsEvolution,
    statusBreakdown: [
      { label: "Pagas", value: paidCount },
      { label: "Pendentes", value: pendingCount },
      { label: "Vencidas", value: overdueCount },
      { label: "Canceladas", value: cancelledCount },
    ],
  };
}

export interface ActivityItem {
  id: string;
  kind: "payment" | "charge_created" | "overdue" | "client_created" | "message_sent" | "integration_failure" | "upcoming_due";
  title: string;
  detail: string;
  dateIso: string;
  amountCents?: number;
}

export function buildRecentActivities(params: {
  charges: Charge[];
  clients: Client[];
  messages: MessageLog[];
  payments: Array<Record<string, unknown>>;
  todayIso?: string;
}): ActivityItem[] {
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const items: ActivityItem[] = [];

  for (const ch of params.charges) {
    if (ch.status === "paid") {
      items.push({
        id: `pay-${ch.id}`,
        kind: "payment",
        title: `Pagamento recebido · ${ch.cf_clients?.name ?? "Cliente"}`,
        detail: `${ch.title} (#${ch.charge_code})`,
        dateIso: ch.paid_at ?? ch.due_date,
        amountCents: ch.amount_cents,
      });
    }
    items.push({
      id: `created-${ch.id}`,
      kind: "charge_created",
      title: `Cobrança criada · ${ch.cf_clients?.name ?? "Cliente"}`,
      detail: `${ch.title} (#${ch.charge_code}) · vence ${ch.due_date.slice(0, 10).split("-").reverse().join("/")}`,
      dateIso: ch.created_at,
      amountCents: ch.amount_cents,
    });
    if (isChargeOverdue(ch, todayIso)) {
      items.push({
        id: `overdue-${ch.id}`,
        kind: "overdue",
        title: `Cobrança vencida · ${ch.cf_clients?.name ?? "Cliente"}`,
        detail: `${ch.title} (#${ch.charge_code})`,
        dateIso: ch.due_date,
        amountCents: ch.amount_cents,
      });
    } else if (ch.status === "pending" && ch.due_date.slice(0, 10) >= todayIso) {
      const diff = Math.round(
        (new Date(`${ch.due_date.slice(0, 10)}T12:00:00Z`).getTime() -
          new Date(`${todayIso}T12:00:00Z`).getTime()) /
          86400000,
      );
      if (diff <= 7) {
        items.push({
          id: `upcoming-${ch.id}`,
          kind: "upcoming_due",
          title: `Próximo vencimento · ${ch.cf_clients?.name ?? "Cliente"}`,
          detail: `${ch.title} (#${ch.charge_code}) · em ${diff === 0 ? "hoje" : `${diff} dia(s)`}`,
          dateIso: ch.due_date,
          amountCents: ch.amount_cents,
        });
      }
    }
  }

  for (const c of params.clients) {
    items.push({
      id: `client-${c.id}`,
      kind: "client_created",
      title: `Cliente cadastrado · ${c.name}`,
      detail: c.company_name || c.email || c.phone_sanitized,
      dateIso: c.created_at,
    });
  }

  for (const m of params.messages) {
    if (m.status === "sent") {
      items.push({
        id: `msg-${m.id}`,
        kind: "message_sent",
        title: "Mensagem enviada",
        detail: `${m.event_type} · ${m.phone_sanitized}`,
        dateIso: m.created_at,
      });
    } else if (m.status === "failed") {
      items.push({
        id: `fail-${m.id}`,
        kind: "integration_failure",
        title: "Falha de integração no envio",
        detail: m.error_detail || `${m.event_type} · ${m.phone_sanitized}`,
        dateIso: m.created_at,
      });
    }
  }

  for (const p of params.payments) {
    if (String(p["status"] ?? "") !== "pending_review") continue;
    const charge = (p["cf_charges"] ?? {}) as Record<string, unknown>;
    items.push({
      id: `receipt-${String(p["id"])}`,
      kind: "payment",
      title: "Comprovante aguardando conferência",
      detail: `${String(charge["title"] ?? "Cobrança")} · enviado pelo cliente`,
      dateIso: String(p["created_at"] ?? ""),
      amountCents: Number(p["amount_cents"] ?? 0),
    });
  }

  return items
    .filter((i) => Boolean(i.dateIso))
    .sort((a, b) => (a.dateIso < b.dateIso ? 1 : -1))
    .slice(0, 18);
}

export function computeRulePerformance(scheduled: Array<Record<string, unknown>>) {
  let sent = 0;
  let failed = 0;
  let pending = 0;
  let cancelled = 0;
  let skipped = 0;
  for (const s of scheduled) {
    const st = String(s["status"] ?? "");
    if (st === "sent") sent += 1;
    else if (st === "failed") failed += 1;
    else if (st === "pending") pending += 1;
    else if (st === "cancelled") cancelled += 1;
    else if (st === "skipped") skipped += 1;
  }
  const total = sent + failed + pending + cancelled + skipped;
  return { sent, failed, pending, cancelled, skipped, total };
}

export function sumTransactionsInRange(
  transactions: FinancialTransaction[],
  range: PeriodRange,
): { incomeCents: number; expenseCents: number } {
  let incomeCents = 0;
  let expenseCents = 0;
  for (const tx of transactions) {
    if (tx.status === "cancelled") continue;
    if (!inRange(tx.occurred_at, range)) continue;
    if (tx.type === "income") incomeCents += tx.amount_cents;
    else expenseCents += tx.amount_cents;
  }
  return { incomeCents, expenseCents };
}
