import type { AdvCtx } from "../context";

export interface IntelCharge {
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
  created_at: string;
  client_name: string;
}

export interface IntelTx {
  id: string;
  type: string;
  category: string;
  amount_cents: number;
  status: string;
  occurred_at: string;
}

export interface IntelPayable {
  id: string;
  description: string;
  category: string;
  amount_cents: number;
  due_date: string;
  status: string;
  paid_at: string | null;
  recurrence: string;
}

export interface IntelContract {
  id: string;
  name: string;
  client_id: string;
  client_name: string;
  amount_cents: number;
  periodicity: string;
  status: string;
  start_date: string;
  end_date: string | null;
  next_billing_date: string | null;
}

export interface IntelClient {
  id: string;
  name: string;
  status: string;
  total_billed_cents: number;
  total_paid_cents: number;
  created_at: string;
}

export interface IntelNegotiation {
  id: string;
  client_id: string | null;
  status: string;
  negotiated_total_cents: number;
  created_at: string;
  approved_at: string | null;
}

export interface IntelData {
  workspaceId: string;
  charges: IntelCharge[];
  transactions: IntelTx[];
  payables: IntelPayable[];
  contracts: IntelContract[];
  clients: IntelClient[];
  negotiations: IntelNegotiation[];
  loadedAt: string;
}

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function openAmount(c: IntelCharge): number {
  return Math.max(0, num(c.amount_cents) - num(c.paid_amount_cents));
}

export function isOverdueCharge(c: IntelCharge, today: string): boolean {
  return (
    (c.status === "overdue" || c.status === "pending") &&
    str(c.due_date).slice(0, 10) < today
  );
}

export function daysLate(dueDate: string, paidAt: string | null): number {
  if (!paidAt) return 0;
  const a = new Date(`${dueDate.slice(0, 10)}T12:00:00Z`).getTime();
  const b = new Date(`${paidAt.slice(0, 10)}T12:00:00Z`).getTime();
  return Math.max(0, Math.round((b - a) / 86400000));
}

export function daysOverdue(dueDate: string, today: string): number {
  const a = new Date(`${dueDate.slice(0, 10)}T12:00:00Z`).getTime();
  const b = new Date(`${today.slice(0, 10)}T12:00:00Z`).getTime();
  return Math.max(0, Math.round((b - a) / 86400000));
}

/**
 * Carrega somente dados da empresa autenticada (workspace_id do contexto).
 * Nenhuma consulta cruza empresas; todos os filtros usam o workspace do token.
 */
export async function loadIntelData(ctx: AdvCtx): Promise<IntelData> {
  const ws = ctx.auth.workspaceId;
  const [chargesRes, txRes, payablesRes, contractsRes, clientsRes, negRes] = await Promise.all([
    ctx.admin
      .from("cf_charges")
      .select(
        "id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, paid_at, client_id, contract_id, created_at, cf_clients(name)",
      )
      .eq("workspace_id", ws)
      .order("due_date", { ascending: false })
      .limit(2000),
    ctx.admin
      .from("cf_transactions")
      .select("id, type, category, amount_cents, status, occurred_at")
      .eq("workspace_id", ws)
      .neq("status", "cancelled")
      .order("occurred_at", { ascending: false })
      .limit(3000),
    ctx.admin
      .from("cf_payables")
      .select("id, description, category, amount_cents, due_date, status, paid_at, recurrence")
      .eq("workspace_id", ws)
      .order("due_date", { ascending: false })
      .limit(1500),
    ctx.admin
      .from("cf_contracts")
      .select(
        "id, name, client_id, amount_cents, periodicity, status, start_date, end_date, next_billing_date, cf_clients(name)",
      )
      .eq("workspace_id", ws)
      .limit(800),
    ctx.admin
      .from("cf_clients")
      .select("id, name, status, total_billed_cents, total_paid_cents, created_at")
      .eq("workspace_id", ws)
      .limit(1500),
    ctx.admin
      .from("cf_negotiations")
      .select("id, client_id, status, negotiated_total_cents, created_at, approved_at")
      .eq("workspace_id", ws)
      .limit(800),
  ]);

  const charges = ((chargesRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
    id: str(c.id),
    charge_code: str(c.charge_code),
    title: str(c.title),
    amount_cents: num(c.amount_cents),
    paid_amount_cents: num(c.paid_amount_cents),
    due_date: str(c.due_date).slice(0, 10),
    status: str(c.status),
    paid_at: c.paid_at ? str(c.paid_at) : null,
    client_id: str(c.client_id),
    contract_id: c.contract_id ? str(c.contract_id) : null,
    created_at: str(c.created_at),
    client_name: (c.cf_clients as { name?: string } | null)?.name ?? "Cliente",
  }));

  const transactions = ((txRes.data ?? []) as Array<Record<string, unknown>>).map((t) => ({
    id: str(t.id),
    type: str(t.type),
    category: str(t.category || "Geral"),
    amount_cents: num(t.amount_cents),
    status: str(t.status),
    occurred_at: str(t.occurred_at).slice(0, 10),
  }));

  const payables = ((payablesRes.data ?? []) as Array<Record<string, unknown>>).map((p) => ({
    id: str(p.id),
    description: str(p.description),
    category: str(p.category || "Operacional"),
    amount_cents: num(p.amount_cents),
    due_date: str(p.due_date).slice(0, 10),
    status: str(p.status),
    paid_at: p.paid_at ? str(p.paid_at) : null,
    recurrence: str(p.recurrence || "none"),
  }));

  const contracts = ((contractsRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
    id: str(c.id),
    name: str(c.name),
    client_id: str(c.client_id),
    client_name: (c.cf_clients as { name?: string } | null)?.name ?? "Cliente",
    amount_cents: num(c.amount_cents),
    periodicity: str(c.periodicity || "monthly"),
    status: str(c.status),
    start_date: str(c.start_date).slice(0, 10),
    end_date: c.end_date ? str(c.end_date).slice(0, 10) : null,
    next_billing_date: c.next_billing_date ? str(c.next_billing_date).slice(0, 10) : null,
  }));

  const clients = ((clientsRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({
    id: str(c.id),
    name: str(c.name),
    status: str(c.status),
    total_billed_cents: num(c.total_billed_cents),
    total_paid_cents: num(c.total_paid_cents),
    created_at: str(c.created_at),
  }));

  const negotiations = ((negRes.data ?? []) as Array<Record<string, unknown>>).map((n) => ({
    id: str(n.id),
    client_id: n.client_id ? str(n.client_id) : null,
    status: str(n.status),
    negotiated_total_cents: num(n.negotiated_total_cents),
    created_at: str(n.created_at),
    approved_at: n.approved_at ? str(n.approved_at) : null,
  }));

  return {
    workspaceId: ws,
    charges,
    transactions,
    payables,
    contracts,
    clients,
    negotiations,
    loadedAt: new Date().toISOString(),
  };
}

export const PERIODICITY_MONTHS: Record<string, number> = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
};

/** Valor mensal equivalente (MRR) de um contrato conforme a periodicidade. */
export function monthlyEquivalent(amountCents: number, periodicity: string): number {
  const months = PERIODICITY_MONTHS[periodicity] ?? 1;
  return Math.round(amountCents / months);
}
