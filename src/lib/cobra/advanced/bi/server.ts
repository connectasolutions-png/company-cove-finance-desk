import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import type { AdvCtx } from "../context";

/**
 * Fase 57 — Inteligência financeira, BI e gestão executiva.
 * Todos os números são calculados a partir das tabelas reais do Connect Finance
 * (cf_charges, cf_charge_payments, cf_transactions, cf_payables, cf_contracts).
 * Nenhum valor é estimado sem ser marcado como projeção.
 */

function toInt(v: unknown): number {
  const n = Math.round(Number(v ?? 0));
  return Number.isFinite(n) ? n : 0;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

function addMonths(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1, 12));
  return d.toISOString().slice(0, 7);
}

function monthRange(fromKey: string, toKey: string): string[] {
  const out: string[] = [];
  let cur = fromKey;
  let guard = 0;
  while (cur <= toKey && guard < 60) {
    out.push(cur);
    cur = addMonths(cur, 1);
    guard += 1;
  }
  return out;
}

interface Dataset {
  charges: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  transactions: Array<Record<string, unknown>>;
  payables: Array<Record<string, unknown>>;
  contracts: Array<Record<string, unknown>>;
}

async function loadDataset(ctx: AdvCtx, from: string, to: string): Promise<Dataset> {
  const { admin, auth } = ctx;
  const ws = auth.workspaceId;
  // Janela ampliada para permitir comparação com o período anterior no cálculo de crescimento.
  const paymentsFrom = `${addMonths(monthKey(from), -1)}-01`;
  const [charges, payments, transactions, payables, contracts] = await Promise.all([
    admin
      .from("cf_charges")
      .select("id, amount_cents, paid_amount_cents, due_date, paid_at, status, payment_method, client_id, created_at")
      .eq("workspace_id", ws)
      .gte("due_date", from)
      .lte("due_date", to)
      .limit(5000),
    admin
      .from("cf_charge_payments")
      .select("id, charge_id, amount_cents, paid_at, method, status, created_at")
      .eq("workspace_id", ws)
      .eq("status", "confirmed")
      .gte("paid_at", paymentsFrom)
      .lte("paid_at", to)
      .limit(5000),
    admin
      .from("cf_transactions")
      .select("id, type, category, amount_cents, occurred_at, status, payment_method")
      .eq("workspace_id", ws)
      .eq("status", "confirmed")
      .gte("occurred_at", from)
      .lte("occurred_at", to)
      .limit(5000),
    admin
      .from("cf_payables")
      .select("id, amount_cents, due_date, paid_at, status, category")
      .eq("workspace_id", ws)
      .gte("due_date", from)
      .lte("due_date", to)
      .limit(5000),
    admin
      .from("cf_contracts")
      .select("id, amount_cents, periodicity, status, next_billing_date")
      .eq("workspace_id", ws)
      .limit(2000),
  ]);
  return {
    charges: (charges.data ?? []) as Array<Record<string, unknown>>,
    payments: (payments.data ?? []) as Array<Record<string, unknown>>,
    transactions: (transactions.data ?? []) as Array<Record<string, unknown>>,
    payables: (payables.data ?? []) as Array<Record<string, unknown>>,
    contracts: (contracts.data ?? []) as Array<Record<string, unknown>>,
  };
}

const PERIOD_MONTHS: Record<string, number> = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 };

function monthlyRecurringCents(contracts: Array<Record<string, unknown>>): number {
  let total = 0;
  for (const c of contracts) {
    if (String(c["status"] ?? "") !== "active") continue;
    const months = PERIOD_MONTHS[String(c["periodicity"] ?? "monthly")] ?? 1;
    total += Math.round(toInt(c["amount_cents"]) / months);
  }
  return total;
}

function buildExecutive(ds: Dataset, from: string, to: string) {
  const today = isoDate(new Date());
  let billed = 0;
  let received = 0;
  let pending = 0;
  let overdue = 0;
  let overdueCount = 0;
  let chargesCount = 0;
  let paidCount = 0;
  for (const c of ds.charges) {
    const amount = toInt(c["amount_cents"]);
    const paid = toInt(c["paid_amount_cents"]);
    const status = String(c["status"] ?? "");
    if (status === "cancelled") continue;
    chargesCount += 1;
    billed += amount;
    received += paid;
    if (status === "paid") paidCount += 1;
    const open = Math.max(0, amount - paid);
    if (open > 0) {
      if (String(c["due_date"] ?? "") < today) {
        overdue += open;
        overdueCount += 1;
      } else {
        pending += open;
      }
    }
  }
  let expenses = 0;
  let expensesPaid = 0;
  let payablesOpen = 0;
  for (const p of ds.payables) {
    const amount = toInt(p["amount_cents"]);
    const status = String(p["status"] ?? "");
    if (status === "cancelled") continue;
    expenses += amount;
    if (status === "paid") expensesPaid += amount;
    else payablesOpen += amount;
  }
  let otherIncome = 0;
  let otherExpense = 0;
  for (const t of ds.transactions) {
    if (t["type"] === "income") otherIncome += toInt(t["amount_cents"]);
    else otherExpense += toInt(t["amount_cents"]);
  }
  const mrr = monthlyRecurringCents(ds.contracts);
  const activeContracts = ds.contracts.filter((c) => String(c["status"] ?? "") === "active").length;
  const totalReceived = received + otherIncome;
  const totalExpenses = expenses + otherExpense;
  const delinquencyRate = billed > 0 ? Number(((overdue / billed) * 100).toFixed(2)) : 0;
  const conversionRate = chargesCount > 0 ? Number(((paidCount / chargesCount) * 100).toFixed(2)) : 0;
  const ticket = paidCount > 0 ? Math.round(received / paidCount) : 0;
  return {
    period: { from, to },
    revenue: {
      billed_cents: billed,
      received_cents: received,
      pending_cents: pending,
      overdue_cents: overdue,
      other_income_cents: otherIncome,
      total_received_cents: totalReceived,
    },
    expenses: {
      total_cents: totalExpenses,
      paid_cents: expensesPaid,
      open_cents: payablesOpen,
      other_expense_cents: otherExpense,
    },
    result: {
      operational_cents: totalReceived - totalExpenses,
      cash_cents: received - expensesPaid,
    },
    receivables_cents: pending + overdue,
    payables_cents: payablesOpen,
    recurring: { mrr_cents: mrr, arr_cents: mrr * 12, active_contracts: activeContracts },
    indicators: {
      ticket_cents: ticket,
      delinquency_rate_pct: delinquencyRate,
      conversion_rate_pct: conversionRate,
      overdue_charges: overdueCount,
      charges_count: chargesCount,
      paid_count: paidCount,
    },
  };
}

function buildCashflow(ds: Dataset, from: string, to: string, horizonMonths: number) {
  const today = isoDate(new Date());
  const months = monthRange(monthKey(from), monthKey(to));
  const map = new Map<string, { confirmed_in: number; confirmed_out: number; projected_in: number; projected_out: number }>();
  for (const m of months) map.set(m, { confirmed_in: 0, confirmed_out: 0, projected_in: 0, projected_out: 0 });
  const ensure = (m: string) => {
    if (!map.has(m)) map.set(m, { confirmed_in: 0, confirmed_out: 0, projected_in: 0, projected_out: 0 });
    return map.get(m)!;
  };
  for (const p of ds.payments) {
    const paidAt = String(p["paid_at"] ?? "");
    if (paidAt < from) continue;
    const m = monthKey(paidAt);
    if (m) ensure(m).confirmed_in += toInt(p["amount_cents"]);
  }
  for (const t of ds.transactions) {
    const m = monthKey(String(t["occurred_at"] ?? ""));
    if (!m) continue;
    if (t["type"] === "income") ensure(m).confirmed_in += toInt(t["amount_cents"]);
    else ensure(m).confirmed_out += toInt(t["amount_cents"]);
  }
  for (const p of ds.payables) {
    const m = monthKey(String(p["paid_at"] ?? p["due_date"] ?? ""));
    if (!m) continue;
    if (String(p["status"] ?? "") === "paid") ensure(m).confirmed_out += toInt(p["amount_cents"]);
    else if (String(p["status"] ?? "") !== "cancelled") ensure(m).projected_out += toInt(p["amount_cents"]);
  }
  for (const c of ds.charges) {
    const status = String(c["status"] ?? "");
    if (status === "paid" || status === "cancelled") continue;
    const open = Math.max(0, toInt(c["amount_cents"]) - toInt(c["paid_amount_cents"]));
    if (open <= 0) continue;
    const due = String(c["due_date"] ?? "");
    const m = due < today ? monthKey(today) : monthKey(due);
    ensure(m).projected_in += open;
  }
  // Projeção futura: contratos recorrentes ativos + média histórica de despesas.
  const mrr = monthlyRecurringCents(ds.contracts);
  const lastKey = months[months.length - 1] ?? monthKey(today);
  const histOut = months.map((m) => map.get(m)!.confirmed_out + map.get(m)!.projected_out);
  const avgOut = histOut.length > 0 ? Math.round(histOut.reduce((a, b) => a + b, 0) / histOut.length) : 0;
  for (let i = 1; i <= horizonMonths; i++) {
    const m = addMonths(lastKey, i);
    const slot = ensure(m);
    slot.projected_in += mrr;
    slot.projected_out += avgOut;
  }
  let running = 0;
  const rows = Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => {
      const confirmedNet = v.confirmed_in - v.confirmed_out;
      const projectedNet = v.projected_in - v.projected_out;
      running += confirmedNet + projectedNet;
      return {
        month,
        confirmed_in_cents: v.confirmed_in,
        confirmed_out_cents: v.confirmed_out,
        projected_in_cents: v.projected_in,
        projected_out_cents: v.projected_out,
        confirmed_net_cents: confirmedNet,
        projected_net_cents: projectedNet,
        cumulative_cents: running,
        is_projection: month > monthKey(today),
      };
    });
  return {
    rows,
    totals: {
      confirmed_in_cents: rows.reduce((s, r) => s + r.confirmed_in_cents, 0),
      confirmed_out_cents: rows.reduce((s, r) => s + r.confirmed_out_cents, 0),
      projected_in_cents: rows.reduce((s, r) => s + r.projected_in_cents, 0),
      projected_out_cents: rows.reduce((s, r) => s + r.projected_out_cents, 0),
    },
    assumptions: [
      "Valores confirmados vêm de pagamentos confirmados e lançamentos financeiros.",
      "Valores projetados incluem cobranças em aberto e contratos recorrentes ativos (MRR).",
      "Despesas futuras usam a média mensal das despesas do período analisado.",
    ],
  };
}

function buildIndicators(ds: Dataset, from: string, to: string) {
  const exec = buildExecutive(ds, from, to);
  const prevFrom = `${addMonths(monthKey(from), -1)}-01`;
  const prevTo = `${addMonths(monthKey(to), -1)}-28`;
  const prevReceived = ds.charges
    .filter((c) => {
      const due = String(c["due_date"] ?? "");
      return c["status"] !== "cancelled" && due >= prevFrom && due <= prevTo;
    })
    .reduce((s, c) => s + toInt(c["paid_amount_cents"]), 0);
  const growth = prevReceived > 0 ? Number((((exec.revenue.received_cents - prevReceived) / prevReceived) * 100).toFixed(2)) : null;
  const recovered = ds.charges.filter((c) => String(c["status"] ?? "") === "paid" && String(c["paid_at"] ?? "") !== "" && String(c["due_date"] ?? "") < String(c["paid_at"] ?? "")).length;
  const overdueTotal = ds.charges.filter((c) => String(c["status"] ?? "") === "overdue").length;
  const recoveryRate = overdueTotal > 0 ? Number(((recovered / (recovered + overdueTotal)) * 100).toFixed(2)) : null;
  return {
    period: { from, to },
    indicators: [
      { key: "mrr", label: "MRR — receita recorrente mensal", value_cents: exec.recurring.mrr_cents, formula: "Soma do valor mensal dos contratos ativos (valor ÷ meses do ciclo)." },
      { key: "arr", label: "ARR — receita recorrente anual", value_cents: exec.recurring.arr_cents, formula: "MRR × 12." },
      { key: "ticket", label: "Ticket médio", value_cents: exec.indicators.ticket_cents, formula: "Total recebido ÷ quantidade de cobranças pagas." },
      { key: "delinquency", label: "Taxa de inadimplência", value_pct: exec.indicators.delinquency_rate_pct, formula: "Saldo vencido em aberto ÷ total faturado no período." },
      { key: "conversion", label: "Conversão de cobranças", value_pct: exec.indicators.conversion_rate_pct, formula: "Cobranças pagas ÷ cobranças emitidas no período." },
      { key: "recovery", label: "Taxa de recuperação", value_pct: recoveryRate, formula: "Cobranças vencidas pagas após o vencimento ÷ (recuperadas + ainda vencidas)." },
      { key: "growth", label: "Crescimento de receita", value_pct: growth, formula: "Variação do recebido em relação ao período anterior equivalente." },
    ],
    disclaimer: "Indicadores calculados sobre dados confirmados do período selecionado. Receitas não são contadas duas vezes: pagamentos e lançamentos de receita são somados apenas quando de fontes distintas.",
  };
}

export async function handleBi(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action, body } = ctx;
  assertCan(ctx.access, "reports", req.method === "GET" ? "view" : "edit");
  // Etapa 62 — BI executivo sujeito à liberação do módulo pelo proprietário White Label.
  const { assertModuleAccess } = await import("../white-label.server");
  await assertModuleAccess(admin, { workspaceId: auth.workspaceId, userId: auth.userId, moduleKey: "financial_command" });
  const today = isoDate(new Date());
  const defaultFrom = `${addMonths(monthKey(today), -5)}-01`;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("from") ?? "") ? String(url.searchParams.get("from")) : defaultFrom;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("to") ?? "") ? String(url.searchParams.get("to")) : today;

  if (req.method === "GET" && action === "insights") {
    const { data } = await admin
      .from("cf_ai_financial_insights")
      .select("id, kind, period_start, period_end, summary, provider, model, created_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(20);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "GET") {
    const ds = await loadDataset(ctx, from, to);
    const executive = buildExecutive(ds, from, to);
    const cashflow = buildCashflow(ds, from, to, 6);
    const indicators = buildIndicators(ds, from, to);
    const byCategory = new Map<string, number>();
    for (const t of ds.transactions) {
      if (t["type"] !== "expense") continue;
      const cat = String(t["category"] ?? "Geral");
      byCategory.set(cat, (byCategory.get(cat) ?? 0) + toInt(t["amount_cents"]));
    }
    for (const p of ds.payables) {
      if (String(p["status"] ?? "") === "cancelled") continue;
      const cat = String(p["category"] ?? "Operacional");
      byCategory.set(cat, (byCategory.get(cat) ?? 0) + toInt(p["amount_cents"]));
    }
    const expensesByCategory = Array.from(byCategory.entries())
      .map(([category, amount_cents]) => ({ category, amount_cents }))
      .sort((a, b) => b.amount_cents - a.amount_cents)
      .slice(0, 12);
    return jsonResponse(req, {
      data: { executive, cashflow, indicators, expenses_by_category: expensesByCategory },
      error: null,
    });
  }

  if (req.method === "POST" && action === "analyze") {
    const kind = String(body.kind ?? "executive_summary");
    const ds = await loadDataset(ctx, from, to);
    const executive = buildExecutive(ds, from, to);
    const indicators = buildIndicators(ds, from, to);
    const { runCentralAiCall } = await import("../intelligence/ai-gateway.server");
    const prompt = [
      `Período: ${from} a ${to}`,
      `Faturamento: R$ ${(executive.revenue.billed_cents / 100).toFixed(2)}`,
      `Recebido: R$ ${(executive.revenue.received_cents / 100).toFixed(2)}`,
      `Pendente: R$ ${(executive.revenue.pending_cents / 100).toFixed(2)}`,
      `Vencido: R$ ${(executive.revenue.overdue_cents / 100).toFixed(2)}`,
      `Despesas: R$ ${(executive.expenses.total_cents / 100).toFixed(2)}`,
      `Resultado operacional: R$ ${(executive.result.operational_cents / 100).toFixed(2)}`,
      `MRR: R$ ${(executive.recurring.mrr_cents / 100).toFixed(2)}`,
      `Inadimplência: ${executive.indicators.delinquency_rate_pct}%`,
      `Conversão: ${executive.indicators.conversion_rate_pct}%`,
      `Indicadores: ${indicators.indicators.map((i) => `${i.label}=${i.value_cents ?? i.value_pct}`).join("; ")}`,
    ].join("\n");
    const result = await runCentralAiCall(admin, {
      workspaceId: auth.workspaceId,
      userId: auth.userId,
      feature: "narrative",
      featureKey: "int_ai",
      systemPrompt:
        "Você é um analista financeiro sênior. Analise SOMENTE os números fornecidos. Não invente valores, não execute ações e não altere dados. Responda em português com resumo executivo, riscos, oportunidades e 3 recomendações práticas.",
      userContent: prompt,
      maxTokens: 900,
      dataSentSummary: { period: { from, to }, source: "cf_charges/cf_payables/cf_transactions" },
    });
    if (!result.ok) throw new ResponseError(result.reason || "IA indisponível no momento.", 409);
    const { data: saved } = await admin
      .from("cf_ai_financial_insights")
      .insert({
        workspace_id: auth.workspaceId,
        kind,
        period_start: from,
        period_end: to,
        summary: result.text,
        payload: { executive, indicators: indicators.indicators },
        provider: result.provider,
        model: result.model,
        created_by: auth.userId,
      })
      .select("id, kind, period_start, period_end, summary, provider, model, created_at")
      .single();
    return jsonResponse(req, { data: saved, error: null }, 201);
  }

  return jsonResponse(req, { data: null, error: "Ação de BI não encontrada." }, 404);
}
