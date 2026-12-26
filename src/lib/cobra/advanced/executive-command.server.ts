/**
 * Etapa 62 — Centro de Comando Financeiro Executivo.
 * Visão executiva integrada ao Connect Finance, com comparação de períodos,
 * consolidação multiempresa (somente para o proprietário White Label, com rastreabilidade),
 * alertas executivos e preferências de indicadores visíveis.
 */
import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import { addDaysIso, addMonthsIso, monthKey, todayIso, type AdvCtx } from "./context";
import { assertModuleAccess, partnerWorkspaceIds, resolveAccessLevel } from "./white-label.server";

export const EXECUTIVE_INDICATORS = [
  "balance",
  "receivable",
  "payable",
  "received",
  "expenses",
  "delinquency",
  "cashflow",
  "result",
  "revenue_growth",
  "operational_costs",
  "fees",
  "pending_payments",
] as const;

export type ExecutiveIndicator = (typeof EXECUTIVE_INDICATORS)[number];

function toInt(v: unknown): number {
  const n = Math.round(Number(v ?? 0));
  return Number.isFinite(n) ? n : 0;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function resolvePeriod(url: URL, today: string): { from: string; to: string; label: string } {
  const preset = url.searchParams.get("period") ?? "month";
  const customFrom = url.searchParams.get("from");
  const customTo = url.searchParams.get("to");
  if (preset === "custom" && customFrom && customTo) {
    return { from: customFrom, to: customTo, label: "Período personalizado" };
  }
  const d = new Date(`${today}T12:00:00Z`);
  if (preset === "today") return { from: today, to: today, label: "Hoje" };
  if (preset === "week") {
    const dow = d.getUTCDay();
    const start = addDaysIso(today, -dow);
    return { from: start, to: today, label: "Semana atual" };
  }
  if (preset === "prev_month") {
    const first = `${addMonthsIso(`${monthKey(today)}-01`, -1).slice(0, 7)}-01`;
    const last = addDaysIso(`${monthKey(today)}-01`, -1);
    return { from: first, to: last, label: "Mês anterior" };
  }
  if (preset === "quarter") {
    const q = Math.floor(d.getUTCMonth() / 3);
    const startMonth = q * 3;
    const start = `${d.getUTCFullYear()}-${String(startMonth + 1).padStart(2, "0")}-01`;
    return { from: start, to: today, label: "Trimestre" };
  }
  if (preset === "year") return { from: `${d.getUTCFullYear()}-01-01`, to: today, label: "Ano" };
  return { from: `${monthKey(today)}-01`, to: today, label: "Mês atual" };
}

async function workspaceSnapshot(admin: AdvCtx["admin"], workspaceId: string, from: string, to: string) {
  const [chargesRes, txRes, payablesRes] = await Promise.all([
    admin
      .from("cf_charges")
      .select("id, amount_cents, paid_amount_cents, due_date, paid_at, status")
      .eq("workspace_id", workspaceId)
      .gte("due_date", from)
      .lte("due_date", to)
      .limit(5000),
    admin
      .from("cf_transactions")
      .select("id, type, amount_cents, occurred_at, status")
      .eq("workspace_id", workspaceId)
      .neq("status", "cancelled")
      .gte("occurred_at", from)
      .lte("occurred_at", to)
      .limit(5000),
    admin
      .from("cf_payables")
      .select("id, amount_cents, due_date, paid_at, status")
      .eq("workspace_id", workspaceId)
      .gte("due_date", from)
      .lte("due_date", to)
      .limit(5000),
  ]);
  const charges = (chargesRes.data ?? []) as Array<Record<string, unknown>>;
  const txs = (txRes.data ?? []) as Array<Record<string, unknown>>;
  const payables = (payablesRes.data ?? []) as Array<Record<string, unknown>>;
  const today = todayIso();
  const received = charges.filter((c) => c["status"] === "paid").reduce((s, c) => s + toInt(c["amount_cents"]), 0);
  const receivable = charges.filter((c) => c["status"] !== "paid" && c["status"] !== "cancelled").reduce((s, c) => s + Math.max(0, toInt(c["amount_cents"]) - toInt(c["paid_amount_cents"])), 0);
  const overdue = charges.filter((c) => (c["status"] === "overdue" || c["status"] === "pending") && String(c["due_date"] ?? "") < today).reduce((s, c) => s + Math.max(0, toInt(c["amount_cents"]) - toInt(c["paid_amount_cents"])), 0);
  const expenses = txs.filter((t) => t["type"] === "expense").reduce((s, t) => s + toInt(t["amount_cents"]), 0);
  const income = txs.filter((t) => t["type"] === "income").reduce((s, t) => s + toInt(t["amount_cents"]), 0);
  const payable = payables.filter((p) => p["status"] !== "paid" && p["status"] !== "cancelled").reduce((s, p) => s + toInt(p["amount_cents"]), 0);
  const pendingPayments = charges.filter((c) => c["status"] === "pending").reduce((s, c) => s + Math.max(0, toInt(c["amount_cents"]) - toInt(c["paid_amount_cents"])), 0);
  return {
    balance_cents: income - expenses,
    receivable_cents: receivable,
    payable_cents: payable,
    received_cents: received,
    expenses_cents: expenses,
    delinquency_cents: overdue,
    cashflow_cents: income - expenses,
    result_cents: received - expenses,
    operational_costs_cents: expenses,
    fees_cents: 0,
    pending_payments_cents: pendingPayments,
    charges_count: charges.length,
  };
}

function growthPct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export async function handleExecutiveCommand(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action, body } = ctx;
  assertCan(ctx.access, "reports", req.method === "GET" ? "view" : "edit");
  await assertModuleAccess(admin, { workspaceId: auth.workspaceId, userId: auth.userId, moduleKey: "financial_command" });
  const today = todayIso();
  const access = await resolveAccessLevel(admin, auth.userId, auth.workspaceId);

  if (req.method === "GET" && action === "preferences") {
    const { data } = await admin
      .from("cf_executive_preferences")
      .select("visible_indicators, default_period")
      .eq("workspace_id", auth.workspaceId)
      .eq("user_id", auth.userId)
      .maybeSingle();
    return jsonResponse(req, {
      data: {
        visible_indicators: data?.visible_indicators ?? [...EXECUTIVE_INDICATORS],
        default_period: data?.default_period ?? "month",
        available: [...EXECUTIVE_INDICATORS],
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "preferences") {
    const visible = Array.isArray(body["visible_indicators"])
      ? (body["visible_indicators"] as unknown[]).map((k) => String(k)).filter((k) => (EXECUTIVE_INDICATORS as readonly string[]).includes(k))
      : [...EXECUTIVE_INDICATORS];
    const defaultPeriod = String(body["default_period"] ?? "month");
    const { error } = await admin.from("cf_executive_preferences").upsert(
      {
        workspace_id: auth.workspaceId,
        user_id: auth.userId,
        visible_indicators: visible,
        default_period: defaultPeriod,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,user_id" },
    );
    if (error) throw new ResponseError("Não foi possível salvar as preferências.", 500);
    return jsonResponse(req, { data: { saved: true, visible_indicators: visible }, error: null });
  }

  if (req.method === "GET" && action === "consolidated") {
    if (access.level !== "white_label_owner" && access.level !== "white_label_admin" && access.level !== "global_admin") {
      throw new ResponseError("Visão consolidada multiempresa é exclusiva do proprietário White Label.", 403);
    }
    if (!access.partnerId) throw new ResponseError("Nenhum comprador White Label vinculado.", 403);
    const period = resolvePeriod(url, today);
    const wsIds = await partnerWorkspaceIds(admin, access.partnerId);
    const filterWs = url.searchParams.get("workspace_id");
    const targetIds = filterWs ? wsIds.filter((id) => id === filterWs) : wsIds;
    if (targetIds.length === 0) {
      return jsonResponse(req, { data: { period, companies: [], totals: null, note: "Nenhuma empresa vinculada." }, error: null });
    }
    const { data: wsRows } = await admin.from("cf_workspaces").select("id, name").in("id", targetIds);
    const nameMap = new Map(((wsRows ?? []) as Array<Record<string, unknown>>).map((w) => [String(w["id"]), String(w["name"] ?? "Empresa")]));
    const companies = [];
    const totals = { balance_cents: 0, receivable_cents: 0, payable_cents: 0, received_cents: 0, expenses_cents: 0, delinquency_cents: 0, result_cents: 0 };
    for (const wsId of targetIds) {
      const snap = await workspaceSnapshot(admin, wsId, period.from, period.to);
      companies.push({ workspace_id: wsId, name: nameMap.get(wsId) ?? "Empresa", ...snap });
      totals.balance_cents += snap.balance_cents;
      totals.receivable_cents += snap.receivable_cents;
      totals.payable_cents += snap.payable_cents;
      totals.received_cents += snap.received_cents;
      totals.expenses_cents += snap.expenses_cents;
      totals.delinquency_cents += snap.delinquency_cents;
      totals.result_cents += snap.result_cents;
    }
    return jsonResponse(req, {
      data: {
        period,
        companies,
        totals,
        traceability: "Cada valor consolidado mantém a empresa de origem identificada; nenhum dado é somado sem rastreabilidade.",
      },
      error: null,
    });
  }

  if (req.method === "GET") {
    const period = resolvePeriod(url, today);
    const prevFrom = addMonthsIso(period.from, -1);
    const prevTo = addDaysIso(addMonthsIso(period.to, -1), 1);
    const [current, previous] = await Promise.all([
      workspaceSnapshot(admin, auth.workspaceId, period.from, period.to),
      workspaceSnapshot(admin, auth.workspaceId, prevFrom, prevTo),
    ]);
    const alerts: Array<{ severity: "info" | "warn" | "critical"; title: string; detail: string }> = [];
    const revGrowth = growthPct(current.received_cents, previous.received_cents);
    const expGrowth = growthPct(current.expenses_cents, previous.expenses_cents);
    if (revGrowth !== null && revGrowth < -10) alerts.push({ severity: "warn", title: "Queda de receita", detail: `Recebimentos caíram ${Math.abs(revGrowth)}% em relação ao período anterior.` });
    if (expGrowth !== null && expGrowth > 20) alerts.push({ severity: "warn", title: "Aumento de despesas", detail: `Despesas subiram ${expGrowth}% em relação ao período anterior.` });
    if (current.delinquency_cents > 0 && current.receivable_cents > 0 && current.delinquency_cents / current.receivable_cents > 0.3) {
      alerts.push({ severity: "critical", title: "Crescimento da inadimplência", detail: "Mais de 30% do valor a receber está vencido." });
    }
    if (current.balance_cents < 0) alerts.push({ severity: "critical", title: "Saldo negativo no período", detail: "As saídas superaram as entradas no período selecionado." });
    if (current.payable_cents > 0) alerts.push({ severity: "info", title: "Contas a pagar em aberto", detail: `Existem R$ ${(current.payable_cents / 100).toFixed(2)} em contas a pagar no período.` });
    return jsonResponse(req, {
      data: {
        generated_at: new Date().toISOString(),
        today,
        period,
        previous_period: { from: prevFrom, to: prevTo },
        access_level: access.level,
        indicators: {
          balance: { value_cents: current.balance_cents, previous_cents: previous.balance_cents },
          receivable: { value_cents: current.receivable_cents, previous_cents: previous.receivable_cents },
          payable: { value_cents: current.payable_cents, previous_cents: previous.payable_cents },
          received: { value_cents: current.received_cents, previous_cents: previous.received_cents, change_pct: revGrowth },
          expenses: { value_cents: current.expenses_cents, previous_cents: previous.expenses_cents, change_pct: expGrowth },
          delinquency: { value_cents: current.delinquency_cents, previous_cents: previous.delinquency_cents },
          cashflow: { value_cents: current.cashflow_cents, previous_cents: previous.cashflow_cents },
          result: { value_cents: current.result_cents, previous_cents: previous.result_cents },
          revenue_growth: { value_pct: revGrowth },
          operational_costs: { value_cents: current.operational_costs_cents, previous_cents: previous.operational_costs_cents },
          fees: { value_cents: current.fees_cents, previous_cents: previous.fees_cents },
          pending_payments: { value_cents: current.pending_payments_cents, previous_cents: previous.pending_payments_cents },
        },
        alerts,
        reports: [
          { key: "monthly", label: "Relatório financeiro mensal" },
          { key: "revenue", label: "Relatório de receitas" },
          { key: "expenses", label: "Relatório de despesas" },
          { key: "delinquency", label: "Relatório de inadimplência" },
          { key: "cashflow", label: "Relatório de fluxo de caixa" },
          { key: "performance", label: "Relatório de desempenho" },
        ],
      },
      error: null,
    });
  }

  return jsonResponse(req, { data: null, error: "Ação do centro de comando não encontrada." }, 404);
}
