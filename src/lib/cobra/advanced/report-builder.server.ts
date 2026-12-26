/**
 * Etapa 64 — Construtor de relatórios financeiros a partir dos dados reais da empresa.
 * Reutiliza os módulos já existentes (inteligência, planejamento, centro de comando)
 * sem duplicar cálculos nem criar tabelas paralelas.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AdvCtx } from "./context";
import { addDaysIso, todayIso } from "./context";
import { loadIntelData } from "./intelligence/data.server";
import { buildSmartReport } from "./intelligence/reports.server";
import { buildForecast } from "./intelligence/forecast";
import { loadPlanningData } from "./planning/data.server";
import { buildProfitability } from "./planning/profitability";
import { buildPlanningReport } from "./planning/reports.server";
import { REPORT_KINDS } from "./reports-rules";
import type { ReportDocument, ReportRow } from "./report-export";

function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function fakeCtx(admin: SupabaseClient, workspaceId: string): AdvCtx {
  return {
    req: new Request("http://internal/report"),
    admin,
    auth: { userId: "", workspaceId, role: "owner" } as unknown as AdvCtx["auth"],
    access: {} as unknown as AdvCtx["access"],
    url: new URL("http://internal/report"),
    id: "",
    action: "",
    body: {},
    origin: "http://internal",
  };
}

async function executiveSnapshot(admin: SupabaseClient, workspaceId: string, from: string, to: string) {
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
  const received = charges.filter((c) => c["status"] === "paid").reduce((s, c) => s + num(c["amount_cents"]), 0);
  const receivable = charges
    .filter((c) => c["status"] !== "paid" && c["status"] !== "cancelled")
    .reduce((s, c) => s + Math.max(0, num(c["amount_cents"]) - num(c["paid_amount_cents"])), 0);
  const overdue = charges
    .filter((c) => (c["status"] === "overdue" || c["status"] === "pending") && String(c["due_date"] ?? "") < today)
    .reduce((s, c) => s + Math.max(0, num(c["amount_cents"]) - num(c["paid_amount_cents"])), 0);
  const income = txs.filter((t) => t["type"] === "income").reduce((s, t) => s + num(t["amount_cents"]), 0);
  const expenses = txs.filter((t) => t["type"] === "expense").reduce((s, t) => s + num(t["amount_cents"]), 0);
  const payable = payables
    .filter((p) => p["status"] !== "paid" && p["status"] !== "cancelled")
    .reduce((s, p) => s + num(p["amount_cents"]), 0);
  const billed = charges.reduce((s, c) => s + num(c["amount_cents"]), 0);
  const delinquencyPct = billed > 0 ? Math.round((overdue / billed) * 1000) / 10 : 0;
  return {
    balance_cents: income - expenses,
    receivable_cents: receivable,
    payable_cents: payable,
    received_cents: received,
    expenses_cents: expenses,
    overdue_cents: overdue,
    delinquency_pct: delinquencyPct,
    result_cents: received - expenses,
    charges_count: charges.length,
    paid_count: charges.filter((c) => c["status"] === "paid").length,
    overdue_count: charges.filter((c) => (c["status"] === "overdue" || c["status"] === "pending") && String(c["due_date"] ?? "") < today).length,
  };
}

function fromSmartReport(
  report: { title: string; summary: string; sections: Array<{ heading: string; lines: string[] }>; columns: string[]; rows: Array<Record<string, string | number>> },
  from: string,
  to: string,
): ReportDocument {
  return {
    title: report.title,
    subtitle: `Período: ${from} a ${to}`,
    summary: report.summary,
    sections: report.sections,
    columns: report.columns,
    rows: report.rows,
  };
}

export async function buildReportDocument(params: {
  admin: SupabaseClient;
  workspaceId: string;
  kind: string;
  from: string;
  to: string;
  indicators?: string[];
}): Promise<ReportDocument> {
  const { admin, workspaceId, kind, from, to } = params;
  const today = todayIso();
  const ctx = fakeCtx(admin, workspaceId);
  const kindDef = REPORT_KINDS.find((k) => k.key === kind) ?? REPORT_KINDS[0]!;

  if (kind === "daily_summary" || kind === "weekly_summary" || kind === "business_performance") {
    const snap = await executiveSnapshot(admin, workspaceId, from, to);
    const prevTo = addDaysIso(from, -1);
    const days = Math.max(1, Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86400000) + 1);
    const prevFrom = addDaysIso(prevTo, -(days - 1));
    const prev = await executiveSnapshot(admin, workspaceId, prevFrom, prevTo);
    const delta = (cur: number, before: number) => (before > 0 ? `${Math.round(((cur - before) / before) * 1000) / 10}%` : "—");
    const rows: ReportRow[] = [
      { Indicador: "Saldo realizado (entradas - saídas)", Valor: brl(snap.balance_cents), "Período anterior": brl(prev.balance_cents), Variação: delta(snap.balance_cents, prev.balance_cents) },
      { Indicador: "Recebimentos confirmados", Valor: brl(snap.received_cents), "Período anterior": brl(prev.received_cents), Variação: delta(snap.received_cents, prev.received_cents) },
      { Indicador: "Despesas realizadas", Valor: brl(snap.expenses_cents), "Período anterior": brl(prev.expenses_cents), Variação: delta(snap.expenses_cents, prev.expenses_cents) },
      { Indicador: "Resultado (recebido - despesas)", Valor: brl(snap.result_cents), "Período anterior": brl(prev.result_cents), Variação: delta(snap.result_cents, prev.result_cents) },
      { Indicador: "A receber em aberto", Valor: brl(snap.receivable_cents), "Período anterior": brl(prev.receivable_cents), Variação: delta(snap.receivable_cents, prev.receivable_cents) },
      { Indicador: "A pagar em aberto", Valor: brl(snap.payable_cents), "Período anterior": brl(prev.payable_cents), Variação: delta(snap.payable_cents, prev.payable_cents) },
      { Indicador: "Inadimplência (valor vencido)", Valor: brl(snap.overdue_cents), "Período anterior": brl(prev.overdue_cents), Variação: delta(snap.overdue_cents, prev.overdue_cents) },
      { Indicador: "Taxa de inadimplência", Valor: `${snap.delinquency_pct}%`, "Período anterior": `${prev.delinquency_pct}%`, Variação: "—" },
      { Indicador: "Cobranças no período", Valor: String(snap.charges_count), "Período anterior": String(prev.charges_count), Variação: "—" },
      { Indicador: "Cobranças pagas", Valor: String(snap.paid_count), "Período anterior": String(prev.paid_count), Variação: "—" },
    ];
    const sections = [
      {
        heading: "Critério",
        lines: [
          "Valores realizados consideram apenas lançamentos e cobranças confirmados no período.",
          "Valores pendentes e vencidos são apresentados separadamente e não entram como recebimento confirmado.",
          `Comparativo com o período anterior de mesma duração (${prevFrom} a ${prevTo}).`,
        ],
      },
    ];
    if (kind === "business_performance") {
      const planning = await loadPlanningData(ctx);
      const goals = planning.goals.filter((g) => g.status === "active");
      if (goals.length > 0) {
        sections.push({
          heading: "Metas ativas",
          lines: goals.slice(0, 12).map((g) => `${g.title || g.label}: ${g.progress_pct}% (${g.achieved ? "atingida" : "em andamento"})`),
        });
      }
    }
    return {
      title: kindDef.label,
      subtitle: `Período: ${from} a ${to}`,
      summary: `Recebido ${brl(snap.received_cents)}, despesas ${brl(snap.expenses_cents)}, resultado ${brl(snap.result_cents)}, inadimplência ${snap.delinquency_pct}%.`,
      sections,
      columns: ["Indicador", "Valor", "Período anterior", "Variação"],
      rows,
    };
  }

  if (kind === "profitability") {
    const planning = await loadPlanningData(ctx);
    const prof = buildProfitability(planning, from, to);
    const rows: ReportRow[] = prof.by_client.slice(0, 60).map((r) => ({
      Cliente: r.name,
      "Receita realizada": brl(r.revenue_cents),
      "Custos alocados": brl(r.cost_cents),
      "Margem gerencial": brl(r.margin_cents),
      "Margem %": r.margin_pct === null ? "—" : `${r.margin_pct}%`,
      Cobranças: r.charges_count,
    }));
    return {
      title: kindDef.label,
      subtitle: `Período: ${from} a ${to}`,
      summary: `Receita ${brl(prof.totals.revenue_cents)}, custos ${brl(prof.totals.cost_cents)}, margem ${brl(prof.totals.margin_cents)}${prof.totals.margin_pct === null ? "" : ` (${prof.totals.margin_pct}%)`}.`,
      sections: [
        {
          heading: "Critério",
          lines: [
            "Receita realizada = lançamentos de entrada no período; custos = despesas alocadas por centro de custo.",
            "Margem gerencial não substitui a apuração contábil oficial.",
            prof.disclaimer,
          ],
        },
        {
          heading: "Receita recorrente",
          lines: [
            `MRR estimado: ${brl(prof.recurring.mrr_cents)}`,
            `Contratos ativos: ${prof.recurring.active_contracts}`,
            `Participação recorrente: ${prof.recurring.recurring_share_pct === null ? "—" : `${prof.recurring.recurring_share_pct}%`}`,
          ],
        },
      ],
      columns: ["Cliente", "Receita realizada", "Custos alocados", "Margem gerencial", "Margem %", "Cobranças"],
      rows,
    };
  }

  if (kind === "expenses") {
    const planning = await loadPlanningData(ctx);
    const rep = buildPlanningReport(planning, "expenses_by_category", from, to, today);
    return fromSmartReport(rep, from, to);
  }

  // Demais modelos reutilizam os relatórios inteligentes já existentes.
  const intel = await loadIntelData(ctx);
  const map: Record<string, string> = {
    monthly_summary: "monthly_summary",
    cashflow: "monthly_summary",
    delinquency: "delinquency",
    receipts: "monthly_summary",
    financial_forecast: "cash_forecast",
  };
  const smartKind = map[kind] ?? "monthly_summary";
  const smart = buildSmartReport(intel, smartKind, from, to, today);
  const doc = fromSmartReport(smart, from, to);
  if (kind === "cashflow" || kind === "financial_forecast") {
    const forecast = buildForecast(intel, today);
    doc.sections = [
      ...doc.sections,
      {
        heading: "Previsão de caixa (cenários)",
        lines: forecast.horizons.flatMap((h) => [
          `Horizonte ${h.days} dias (${h.from} a ${h.to}): conservador ${brl(h.scenarios.conservative.projected_balance_cents)}, provável ${brl(h.scenarios.probable.projected_balance_cents)}, otimista ${brl(h.scenarios.optimistic.projected_balance_cents)}`,
        ]),
      },
      { heading: "Limitações", lines: [forecast.disclaimer, `Confiança: ${forecast.confidence} — ${forecast.confidence_reason}`] },
    ];
  }
  return doc;
}
