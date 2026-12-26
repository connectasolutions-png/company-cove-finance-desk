/**
 * Etapa 62 — Inteligência financeira preditiva.
 * Integrado ao módulo de inteligência existente (mesmas tabelas, mesmo gateway de IA).
 * Todos os números vêm de dados persistidos da empresa autenticada; projeções são
 * explicitamente marcadas e nunca inventam transações.
 */
import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import { addDaysIso, addMonthsIso, lastMonths, monthKey, monthLabel, todayIso, type AdvCtx } from "./context";
import { loadIntelData, openAmount, type IntelData } from "./intelligence/data.server";
import { buildForecast, historicalDelinquency } from "./intelligence/forecast";
import { computeClientRisks, DEFAULT_RISK_SETTINGS } from "./intelligence/risk";
import { answerQuestion } from "./intelligence/assistant";
import { assertModuleAccess } from "./white-label.server";

export interface ShortHorizon {
  days: 7 | 15;
  from: string;
  to: string;
  inflow_cents: number;
  outflow_cents: number;
  net_cents: number;
  projected_balance_cents: number;
  confidence: "low" | "medium" | "high";
  assumptions: string[];
}

function realizedBalance(data: IntelData): number {
  const income = data.transactions.filter((t) => t.type === "income").reduce((s, t) => s + t.amount_cents, 0);
  const expense = data.transactions.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount_cents, 0);
  return income - expense;
}

function shortHorizon(data: IntelData, today: string, days: 7 | 15, balance: number, lateRatePct: number): ShortHorizon {
  const to = addDaysIso(today, days);
  const inflow = data.charges
    .filter((c) => (c.status === "pending" || c.status === "overdue") && c.due_date >= today && c.due_date <= to)
    .reduce((s, c) => s + openAmount(c), 0);
  const overdueInflow = data.charges
    .filter((c) => (c.status === "overdue" || (c.status === "pending" && c.due_date < today)))
    .reduce((s, c) => s + openAmount(c), 0);
  const expectedOverdue = Math.round(overdueInflow * Math.max(0, 1 - lateRatePct / 100) * (days / 30));
  const outflow = data.payables
    .filter((p) => p.status !== "paid" && p.status !== "cancelled" && p.due_date >= today && p.due_date <= to)
    .reduce((s, p) => s + p.amount_cents, 0);
  const totalIn = inflow + expectedOverdue;
  const sample = data.charges.length + data.payables.length;
  return {
    days,
    from: today,
    to,
    inflow_cents: totalIn,
    outflow_cents: outflow,
    net_cents: totalIn - outflow,
    projected_balance_cents: balance + totalIn - outflow,
    confidence: sample >= 40 ? "high" : sample >= 12 ? "medium" : "low",
    assumptions: [
      "Entradas: cobranças em aberto com vencimento no período + parcela esperada das vencidas conforme taxa histórica de atraso.",
      "Saídas: contas a pagar não liquidadas com vencimento no período.",
      "Não considera novos faturamentos ainda não cadastrados.",
    ],
  };
}

function seasonality(data: IntelData): Array<{ month: string; label: string; income_cents: number; expense_cents: number; net_cents: number }> {
  const months = lastMonths(12);
  return months.map((m) => {
    const income = data.transactions
      .filter((t) => t.type === "income" && monthKey(t.occurred_at) === m)
      .reduce((s, t) => s + t.amount_cents, 0);
    const expense = data.transactions
      .filter((t) => t.type === "expense" && monthKey(t.occurred_at) === m)
      .reduce((s, t) => s + t.amount_cents, 0);
    return { month: m, label: monthLabel(m), income_cents: income, expense_cents: expense, net_cents: income - expense };
  });
}

function recurringExpenses(data: IntelData): Array<{ description: string; category: string; amount_cents: number; recurrence: string; occurrences: number }> {
  const map = new Map<string, { description: string; category: string; amount_cents: number; recurrence: string; occurrences: number }>();
  for (const p of data.payables) {
    if (p.recurrence && p.recurrence !== "none") {
      const key = `${p.description}|${p.category}`;
      const cur = map.get(key) ?? { description: p.description, category: p.category, amount_cents: p.amount_cents, recurrence: p.recurrence, occurrences: 0 };
      cur.occurrences += 1;
      map.set(key, cur);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.amount_cents - a.amount_cents).slice(0, 20);
}

function periodComparison(data: IntelData, today: string) {
  const curMonth = monthKey(today);
  const prevMonth = addMonthsIso(`${curMonth}-01`, -1).slice(0, 7);
  const sum = (m: string, type: string) =>
    data.transactions.filter((t) => t.type === type && monthKey(t.occurred_at) === m).reduce((s, t) => s + t.amount_cents, 0);
  const curIn = sum(curMonth, "income");
  const prevIn = sum(prevMonth, "income");
  const curOut = sum(curMonth, "expense");
  const prevOut = sum(prevMonth, "expense");
  const pct = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);
  return {
    current_month: curMonth,
    previous_month: prevMonth,
    income: { current_cents: curIn, previous_cents: prevIn, change_pct: pct(curIn, prevIn) },
    expense: { current_cents: curOut, previous_cents: prevOut, change_pct: pct(curOut, prevOut) },
    result: { current_cents: curIn - curOut, previous_cents: prevIn - prevOut },
    revenue_decline: prevIn > 0 && curIn < prevIn * 0.9,
  };
}

function delinquencyIndicators(data: IntelData, today: string) {
  const overdue = data.charges.filter((c) => (c.status === "overdue" || c.status === "pending") && c.due_date < today);
  const overdueCents = overdue.reduce((s, c) => s + openAmount(c), 0);
  const billed = data.charges.reduce((s, c) => s + c.amount_cents, 0);
  const hist = historicalDelinquency(data);
  const aging = { d1_15: 0, d16_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 };
  for (const c of overdue) {
    const days = Math.max(0, Math.round((new Date(`${today}T12:00:00Z`).getTime() - new Date(`${c.due_date}T12:00:00Z`).getTime()) / 86400000));
    if (days <= 15) aging.d1_15 += openAmount(c);
    else if (days <= 30) aging.d16_30 += openAmount(c);
    else if (days <= 60) aging.d31_60 += openAmount(c);
    else if (days <= 90) aging.d61_90 += openAmount(c);
    else aging.d90_plus += openAmount(c);
  }
  return {
    overdue_count: overdue.length,
    overdue_cents: overdueCents,
    delinquency_rate_pct: billed > 0 ? Math.round((overdueCents / billed) * 1000) / 10 : 0,
    historical_late_rate_pct: hist.lateRatePct,
    historical_avg_delay_days: hist.avgDelayDays,
    aging,
  };
}

function riskAlerts(data: IntelData, today: string, forecast: ReturnType<typeof buildForecast>, comparison: ReturnType<typeof periodComparison>, delinq: ReturnType<typeof delinquencyIndicators>) {
  const alerts: Array<{ severity: "info" | "warn" | "critical"; title: string; detail: string }> = [];
  const h30 = forecast.horizons[0];
  if (h30 && h30.scenarios.conservative.projected_balance_cents < 0) {
    alerts.push({ severity: "critical", title: "Saldo projetado negativo em 30 dias", detail: "Cenário conservador indica saldo abaixo de zero. Antecipe recebíveis e renegocie despesas." });
  }
  if (comparison.revenue_decline) {
    alerts.push({ severity: "warn", title: "Redução de receitas no mês atual", detail: `Receitas caíram ${Math.abs(comparison.income.change_pct ?? 0)}% em relação ao mês anterior.` });
  }
  if (comparison.expense.change_pct !== null && comparison.expense.change_pct > 20) {
    alerts.push({ severity: "warn", title: "Aumento de despesas", detail: `Despesas subiram ${comparison.expense.change_pct}% em relação ao mês anterior.` });
  }
  if (delinq.delinquency_rate_pct > 15) {
    alerts.push({ severity: "critical", title: "Inadimplência elevada", detail: `Taxa de inadimplência em ${delinq.delinquency_rate_pct}% do faturamento.` });
  }
  const dueSoon = data.payables.filter((p) => p.status !== "paid" && p.status !== "cancelled" && p.due_date >= today && p.due_date <= addDaysIso(today, 7));
  if (dueSoon.length > 0) {
    alerts.push({ severity: "info", title: "Contas a pagar próximas do vencimento", detail: `${dueSoon.length} conta(s) vencem nos próximos 7 dias.` });
  }
  return alerts;
}

export async function handlePredictive(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body } = ctx;
  assertCan(ctx.access, "reports", req.method === "GET" ? "view" : "edit");
  await assertModuleAccess(admin, { workspaceId: auth.workspaceId, userId: auth.userId, moduleKey: "predictive" });
  const today = todayIso();

  if (req.method === "GET") {
    const data = await loadIntelData(ctx);
    const forecast = buildForecast(data, today);
    const balance = realizedBalance(data);
    const hist = historicalDelinquency(data);
    const comparison = periodComparison(data, today);
    const delinq = delinquencyIndicators(data, today);
    const risks = computeClientRisks(data, DEFAULT_RISK_SETTINGS, today);
    const season = seasonality(data);
    const recurring = recurringExpenses(data);
    const short = [shortHorizon(data, today, 7, balance, hist.lateRatePct), shortHorizon(data, today, 15, balance, hist.lateRatePct)];
    const sufficient = data.charges.length + data.transactions.length + data.payables.length >= 5;
    return jsonResponse(req, {
      data: {
        generated_at: new Date().toISOString(),
        today,
        sufficient_data: sufficient,
        current_balance_cents: balance,
        forecast,
        short_horizons: short,
        seasonality: season,
        recurring_expenses: recurring,
        comparison,
        delinquency: delinq,
        top_risks: risks.filter((r) => r.level !== "low").slice(0, 10),
        alerts: riskAlerts(data, today, forecast, comparison, delinq),
        disclaimer:
          "Projeções calculadas a partir de cobranças, contas a pagar, contratos e lançamentos persistidos da empresa. Não representam garantia de resultado.",
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "ask") {
    const question = String(body["question"] ?? "").trim();
    if (question.length < 5) throw new ResponseError("Descreva a pergunta sobre seus dados financeiros.", 400);
    const data = await loadIntelData(ctx);
    const deterministic = answerQuestion(data, question, today);
    let aiText: string | null = null;
    let aiProvider = "";
    let aiModel = "";
    try {
      const { runCentralAiCall } = await import("./intelligence/ai-gateway.server");
      const forecast = buildForecast(data, today);
      const summary = [
        `Saldo realizado: R$ ${(realizedBalance(data) / 100).toFixed(2)}`,
        `Cobranças: ${data.charges.length}; em aberto: R$ ${(data.charges.reduce((s, c) => s + openAmount(c), 0) / 100).toFixed(2)}`,
        `Contas a pagar: ${data.payables.length}`,
        `Projeção 30d (provável): R$ ${((forecast.horizons[0]?.scenarios.probable.projected_balance_cents ?? 0) / 100).toFixed(2)}`,
        `Resposta determinística: ${deterministic.answer}`,
      ].join("\n");
      const result = await runCentralAiCall(admin, {
        workspaceId: auth.workspaceId,
        userId: auth.userId,
        feature: "assistant",
        featureKey: "int_ai",
        systemPrompt:
          "Você é um analista financeiro. Responda SOMENTE com base nos dados fornecidos. Nunca invente valores ou transações. Se faltarem dados, diga claramente. Responda em português, de forma objetiva.",
        userContent: `Pergunta: ${question}\n\nDados reais da empresa:\n${summary}`,
        maxTokens: 700,
        dataSentSummary: { source: "cf_charges/cf_payables/cf_transactions/cf_contracts" },
      });
      if (result.ok) {
        aiText = result.text;
        aiProvider = result.provider;
        aiModel = result.model;
      }
    } catch {
      // IA generativa é opcional; a resposta determinística permanece disponível.
    }
    return jsonResponse(req, {
      data: {
        question,
        answer: deterministic.answer,
        criteria: deterministic.criteria,
        kind: deterministic.kind,
        insufficient_data: deterministic.insufficient_data,
        tables: deterministic.tables,
        chart: deterministic.chart,
        ai_answer: aiText,
        ai_provider: aiProvider,
        ai_model: aiModel,
        generated_at: new Date().toISOString(),
      },
      error: null,
    });
  }

  return jsonResponse(req, { data: null, error: "Ação de inteligência preditiva não encontrada." }, 404);
}
