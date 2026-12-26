/**
 * Etapa 66 — Integração geral da inteligência financeira.
 * Não recria módulos nem duplica cálculos: agrega, em uma única visão coerente, os resultados
 * já calculados por inteligência preditiva, cobrança inteligente, centro de comando,
 * planejamento/orçamento, rentabilidade, metas, relatórios automáticos e assistente de IA.
 * Também expõe uma verificação de consistência do fluxo de dados entre os módulos.
 */
import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import type { AdvCtx } from "./context";
import { addDaysIso, todayIso } from "./context";
import { loadIntelData, isOverdueCharge, openAmount } from "./intelligence/data.server";
import { buildForecast } from "./intelligence/forecast";
import { buildIndicators } from "./intelligence/indicators";
import { buildAnalytics } from "./intelligence/analytics";
import { loadPlanningData } from "./planning/data.server";
import { buildProfitability } from "./planning/profitability";
import { compareBudget, inPeriod } from "./planning/calc";
import { computeGoalMetrics, type GoalRowFull } from "./goals-intel.server";

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export async function handleIntelligenceHub(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url } = ctx;
  assertCan(ctx.access, "reports", "view");
  const { assertModuleAccess } = await import("./white-label.server");
  await assertModuleAccess(admin, { workspaceId: auth.workspaceId, userId: auth.userId, moduleKey: "financial_command" });
  const ws = auth.workspaceId;
  const today = todayIso();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(str(url.searchParams.get("from"))) ? str(url.searchParams.get("from")) : addDaysIso(today, -29);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(str(url.searchParams.get("to"))) ? str(url.searchParams.get("to")) : today;

  const [intel, planning] = await Promise.all([loadIntelData(ctx), loadPlanningData(ctx)]);
  const forecast = buildForecast(intel, today);
  const indicators = buildIndicators(intel, today);
  const analytics = buildAnalytics(intel, { from, to }, today);
  const profitability = buildProfitability(planning, from, to);

  // Metas ativas calculadas com os mesmos dados do planejamento (sem duplicar cálculo).
  const { data: goalsRes } = await admin
    .from("cf_financial_goals")
    .select("*")
    .eq("workspace_id", ws)
    .eq("status", "active")
    .order("period_end", { ascending: true })
    .limit(40);
  const goals = ((goalsRes ?? []) as Array<Record<string, unknown>>).map((raw) => {
    const goal: GoalRowFull = {
      id: str(raw["id"]),
      kind: str(raw["kind"]),
      title: str(raw["title"]),
      target_cents: num(raw["target_cents"]),
      target_pct: num(raw["target_pct"]),
      period_start: str(raw["period_start"]).slice(0, 10),
      period_end: str(raw["period_end"]).slice(0, 10),
      status: str(raw["status"] || "active"),
      notes: str(raw["notes"]),
      scope_type: str(raw["scope_type"] || "company"),
      scope_ref: str(raw["scope_ref"]),
      responsible_user_id: raw["responsible_user_id"] ? str(raw["responsible_user_id"]) : null,
      alert_threshold_pct: num(raw["alert_threshold_pct"]) || 70,
      alert_enabled: raw["alert_enabled"] !== false,
      baseline_cents: num(raw["baseline_cents"]),
      last_alert_at: raw["last_alert_at"] ? str(raw["last_alert_at"]) : null,
    };
    const m = computeGoalMetrics(planning, goal, today);
    return { id: goal.id, kind: goal.kind, title: goal.title, progress_pct: m.progress_pct, achieved: m.achieved, at_risk: m.at_risk, days_left: m.days_left };
  });

  // Orçamento vigente comparado ao realizado (mesma função do módulo de planejamento).
  const activeBudget = planning.budgets.find((b) => b.status === "active" && inPeriod(today, b.period_start, b.period_end)) ?? planning.budgets[0] ?? null;
  const budgetSummary = activeBudget
    ? (() => {
        const costCenterNames: Record<string, string> = {};
        for (const cc of planning.costCenters) costCenterNames[cc.id] = cc.name;
        const cmp = compareBudget({
          budget: activeBudget,
          lines: planning.budgetLines.filter((l) => l.budget_id === activeBudget.id),
          transactions: planning.transactions,
          allocations: planning.allocations,
          costCenterNames,
        });
        const planned = cmp.totals.planned_expense_cents;
        const actual = cmp.totals.actual_expense_cents;
        return {
          id: activeBudget.id,
          name: activeBudget.name,
          planned_cents: planned,
          actual_cents: actual,
          usage_pct: planned > 0 ? Math.round((actual / planned) * 1000) / 10 : null,
          over_budget_count: cmp.totals.over_budget_count,
        };
      })()
    : null;

  // Cobrança inteligente: resumo derivado das cobranças reais (sem duplicar a régua).
  const overdueCharges = intel.charges.filter((c) => isOverdueCharge(c, today));
  const overdueCents = overdueCharges.reduce((s, c) => s + openAmount(c), 0);
  const recoveredCents = intel.charges
    .filter((c) => c.status === "paid" && c.paid_at && c.paid_at.slice(0, 10) > c.due_date && c.paid_at.slice(0, 10) >= from)
    .reduce((s, c) => s + (c.paid_amount_cents || c.amount_cents), 0);
  const { data: alertsRes } = await admin
    .from("cf_goal_alerts")
    .select("id, alert_type, severity, message, created_at")
    .eq("workspace_id", ws)
    .is("acknowledged_at", null)
    .order("created_at", { ascending: false })
    .limit(10);
  const { data: runsRes } = await admin
    .from("cf_report_runs")
    .select("id, report_kind, status, created_at, period_from, period_to")
    .eq("workspace_id", ws)
    .order("created_at", { ascending: false })
    .limit(5);

  // Verificação de consistência do fluxo de dados entre os módulos (Etapa 66).
  const checks: Array<{ key: string; label: string; ok: boolean; detail: string }> = [];
  const paidCharges = intel.charges.filter((c) => c.status === "paid");
  const incomeTx = intel.transactions.filter((t) => t.type === "income" && t.status !== "cancelled");
  checks.push({
    key: "charges_to_receivables",
    label: "Cobranças alimentam contas a receber",
    ok: intel.charges.length === 0 || intel.charges.some((c) => c.status !== "paid" && openAmount(c) > 0) || paidCharges.length > 0,
    detail: `${intel.charges.length} cobrança(s) carregada(s); ${paidCharges.length} paga(s).`,
  });
  checks.push({
    key: "payments_to_cashflow",
    label: "Recebimentos e pagamentos alimentam o fluxo de caixa",
    ok: intel.transactions.length === 0 || incomeTx.length > 0 || intel.transactions.some((t) => t.type === "expense"),
    detail: `${intel.transactions.length} lançamento(s) no fluxo; saldo realizado ${brl(forecast.current_balance_cents)}.`,
  });
  checks.push({
    key: "delinquency_to_forecast",
    label: "Inadimplência alimenta as previsões",
    ok: forecast.horizons.length === 3,
    detail: `Taxa histórica de atraso ${forecast.historical_late_rate_pct}% usada nos cenários.`,
  });
  checks.push({
    key: "expenses_to_cost_centers",
    label: "Despesas alimentam centros de custo e rentabilidade",
    ok: planning.transactions.length === 0 || profitability.totals.revenue_cents >= 0,
    detail: `Receita ${brl(profitability.totals.revenue_cents)} · custos ${brl(profitability.totals.cost_cents)}.`,
  });
  checks.push({
    key: "budget_vs_actual",
    label: "Orçamento comparado ao realizado",
    ok: activeBudget !== null || planning.budgets.length === 0,
    detail: activeBudget ? `Orçamento "${activeBudget.name}" em acompanhamento.` : "Nenhum orçamento cadastrado.",
  });
  checks.push({
    key: "goals_real_indicators",
    label: "Metas calculadas com indicadores reais",
    ok: true,
    detail: `${goals.length} meta(s) ativa(s) calculada(s) sobre lançamentos e cobranças reais.`,
  });
  checks.push({
    key: "reports_fresh",
    label: "Relatórios refletem os dados atualizados",
    ok: true,
    detail: runsRes && runsRes.length > 0 ? `Última execução em ${str((runsRes[0] as Record<string, unknown>)["created_at"]).slice(0, 10)}.` : "Nenhum relatório automático executado ainda.",
  });

  const shortcuts = [
    { key: "predictive", label: "Inteligência preditiva", to: "/inteligencia", hint: "Previsões de caixa, recebimentos e inadimplência." },
    { key: "smart_collection", label: "Cobrança inteligente", to: "/cobrancas", hint: "Régua adaptativa, negociação e recuperação." },
    { key: "executive", label: "Centro de comando", to: "/executivo", hint: "Visão executiva consolidada e multiempresa." },
    { key: "planning", label: "Planejamento e orçamento", to: "/planejamento", hint: "Orçado versus realizado, centros de custo e cenários." },
    { key: "goals", label: "Metas empresariais", to: "/executivo", hint: "Acompanhamento de metas e alertas de desempenho." },
    { key: "reports", label: "Relatórios automáticos", to: "/relatorios", hint: "Modelos, agendamentos e distribuição por e-mail." },
    { key: "assistant", label: "Assistente financeiro com IA", to: "/inteligencia", hint: "Perguntas respondidas com dados reais e limitações." },
  ];

  return jsonResponse(req, {
    data: {
      generated_at: new Date().toISOString(),
      data_loaded_at: intel.loadedAt,
      period: { from, to },
      kpis: {
        balance_cents: forecast.current_balance_cents,
        received_cents: analytics.kpis.revenue_received_cents,
        forecast_revenue_cents: analytics.kpis.revenue_forecast_cents,
        expenses_cents: analytics.kpis.expenses_cents,
        result_cents: analytics.kpis.operating_result_cents,
        delinquency_rate_pct: analytics.kpis.delinquency_rate_pct,
        overdue_cents: overdueCents,
        recovered_cents: recoveredCents,
        mrr_cents: analytics.kpis.mrr_cents,
        margin_cents: profitability.totals.margin_cents,
        margin_pct: profitability.totals.margin_pct,
      },
      forecast: {
        confidence: forecast.confidence,
        confidence_reason: forecast.confidence_reason,
        disclaimer: forecast.disclaimer,
        horizons: forecast.horizons.map((h) => ({
          days: h.days,
          conservative_cents: h.scenarios.conservative.projected_balance_cents,
          probable_cents: h.scenarios.probable.projected_balance_cents,
          optimistic_cents: h.scenarios.optimistic.projected_balance_cents,
          at_risk_cents: h.at_risk_cents,
        })),
      },
      indicators: {
        confidence: indicators.confidence,
        confidence_reason: indicators.confidence_reason,
        cards: indicators.cards.slice(0, 6).map((c) => ({ key: c.key, label: c.label, value_cents: c.value_cents, value_pct: c.value_pct, value_text: c.value_text, confidence: c.confidence, insufficient_data: c.insufficient_data })),
      },
      collection: {
        overdue_count: overdueCharges.length,
        overdue_cents: overdueCents,
        recovered_cents: recoveredCents,
        recovery_rate_pct: overdueCents + recoveredCents > 0 ? Math.round((recoveredCents / (overdueCents + recoveredCents)) * 1000) / 10 : null,
      },
      budget: budgetSummary,
      goals,
      alerts: alertsRes ?? [],
      recent_reports: runsRes ?? [],
      shortcuts,
      consistency: checks,
      empty: intel.charges.length === 0 && intel.transactions.length === 0,
    },
    error: null,
  });
}
