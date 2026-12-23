/**
 * Etapa 38 — Indicadores inteligentes (determinísticos).
 * Previsão de recebimentos, previsão de inadimplência, taxa de recuperação,
 * evolução da receita, desempenho das cobranças e projeção de fluxo de caixa.
 * Todos os números derivam de dados reais da empresa e trazem nível de confiança.
 */
import { addDaysIso, lastMonths, monthKey, monthLabel, todayIso } from "../context";
import { buildForecast, historicalDelinquency } from "./forecast";
import { isOverdueCharge, openAmount, type IntelData } from "./data.server";

export type Confidence = "low" | "medium" | "high";

export interface IndicatorCard {
  key: string;
  label: string;
  value_cents?: number;
  value_pct?: number;
  value_text?: string;
  confidence: Confidence;
  explanation: string;
  data_used: string[];
  period: { from: string; to: string };
  insufficient_data: boolean;
}

export interface IndicatorsResult {
  generated_at: string;
  today: string;
  period: { from: string; to: string };
  confidence: Confidence;
  confidence_reason: string;
  cards: IndicatorCard[];
  receivables_forecast: Array<{ horizon_days: number; expected_cents: number; at_risk_cents: number; confidence: Confidence }>;
  delinquency_forecast: { expected_rate_pct: number; expected_overdue_cents: number; confidence: Confidence; basis: string };
  recovery: { rate_pct: number; recovered_cents: number; due_cents: number; sample: number };
  revenue_evolution: Array<{ month: string; label: string; received_cents: number; variation_pct: number | null }>;
  charge_performance: { paid_rate_pct: number; overdue_rate_pct: number; open_rate_pct: number; total: number };
  cash_projection: Array<{ horizon_days: number; conservative_cents: number; probable_cents: number; optimistic_cents: number }>;
  notes: string[];
  disclaimer: string;
}

function confidenceFor(sample: number): Confidence {
  return sample >= 30 ? "high" : sample >= 8 ? "medium" : "low";
}

export function buildIndicators(data: IntelData, today = todayIso()): IndicatorsResult {
  const forecast = buildForecast(data, today);
  const hist = historicalDelinquency(data);
  const from = addDaysIso(today, -89);
  const notes: string[] = [];

  const totalCharges = data.charges.length;
  const paidCharges = data.charges.filter((c) => c.status === "paid");
  const overdueCharges = data.charges.filter((c) => isOverdueCharge(c, today));
  const pendingCharges = data.charges.filter((c) => c.status === "pending" && c.due_date >= today);
  const openCents = [...overdueCharges, ...pendingCharges].reduce((s, c) => s + openAmount(c), 0);
  const overdueCents = overdueCharges.reduce((s, c) => s + openAmount(c), 0);

  const dueCharges = data.charges.filter((c) => c.due_date <= today);
  const recovered = dueCharges.filter((c) => c.status === "paid");
  const recoveryRate = dueCharges.length > 0 ? Math.round((recovered.length / dueCharges.length) * 100) : 0;
  const recoveredCents = recovered.reduce((s, c) => s + c.amount_cents, 0);
  const dueCents = dueCharges.reduce((s, c) => s + c.amount_cents, 0);

  const months = lastMonths(6);
  const revenueEvolution = months.map((m, idx) => {
    const received = data.charges
      .filter((c) => c.status === "paid" && monthKey(c.paid_at ?? c.due_date) === m)
      .reduce((s, c) => s + c.amount_cents, 0);
    let variation: number | null = null;
    if (idx > 0) {
      const prevMonth = months[idx - 1] ?? "";
      const prev = data.charges
        .filter((c) => c.status === "paid" && monthKey(c.paid_at ?? c.due_date) === prevMonth)
        .reduce((s, c) => s + c.amount_cents, 0);
      variation = prev > 0 ? Math.round(((received - prev) / prev) * 100) : null;
    }
    return { month: m, label: monthLabel(m), received_cents: received, variation_pct: variation };
  });

  const expectedDelinquencyRate = Math.min(100, Math.max(hist.lateRatePct, totalCharges > 0 ? Math.round((overdueCharges.length / totalCharges) * 100) : 0));
  const expectedOverdueCents = Math.round(openCents * (expectedDelinquencyRate / 100));

  const paidRate = totalCharges > 0 ? Math.round((paidCharges.length / totalCharges) * 100) : 0;
  const overdueRate = totalCharges > 0 ? Math.round((overdueCharges.length / totalCharges) * 100) : 0;
  const openRate = totalCharges > 0 ? Math.max(0, 100 - paidRate - overdueRate) : 0;

  const receivablesForecast = forecast.horizons.map((h) => ({
    horizon_days: h.days,
    expected_cents: h.scenarios.probable.inflow_cents,
    at_risk_cents: h.at_risk_cents,
    confidence: forecast.confidence,
  }));

  const cashProjection = forecast.horizons.map((h) => ({
    horizon_days: h.days,
    conservative_cents: h.scenarios.conservative.projected_balance_cents,
    probable_cents: h.scenarios.probable.projected_balance_cents,
    optimistic_cents: h.scenarios.optimistic.projected_balance_cents,
  }));

  if (totalCharges < 8) notes.push("Poucas cobranças no histórico: previsões têm margem de erro maior.");
  if (hist.sample < 5) notes.push("Amostra insuficiente de cobranças quitadas para estimar atraso histórico com segurança.");
  if (data.transactions.length < 5) notes.push("Poucos lançamentos financeiros: a projeção de caixa considera apenas o saldo realizado disponível.");

  const cards: IndicatorCard[] = [
    {
      key: "receivables_forecast",
      label: "Previsão de recebimentos (30 dias)",
      value_cents: receivablesForecast[0]?.expected_cents ?? 0,
      confidence: forecast.confidence,
      explanation: `Cenário provável para os próximos 30 dias: cobranças a vencer, contratos ativos e recuperação parcial das vencidas. Em aberto hoje: ${openCents} centavos.`,
      data_used: ["Cobranças abertas e vencidas", "Contratos ativos", "Taxa histórica de atraso"],
      period: { from: today, to: addDaysIso(today, 30) },
      insufficient_data: totalCharges === 0 && data.contracts.length === 0,
    },
    {
      key: "delinquency_forecast",
      label: "Previsão de inadimplência",
      value_pct: expectedDelinquencyRate,
      confidence: confidenceFor(hist.sample),
      explanation: `Taxa histórica de atraso de ${hist.lateRatePct}% em ${hist.sample} cobrança(s) quitada(s); ${overdueCharges.length} vencida(s) em aberto hoje.`,
      data_used: ["Cobranças quitadas com data de pagamento", "Cobranças vencidas em aberto"],
      period: { from: addDaysIso(today, -180), to: today },
      insufficient_data: hist.sample === 0 && overdueCharges.length === 0,
    },
    {
      key: "recovery_rate",
      label: "Taxa de recuperação",
      value_pct: recoveryRate,
      confidence: confidenceFor(dueCharges.length),
      explanation: `${recovered.length} de ${dueCharges.length} cobrança(s) já vencidas foram quitadas.`,
      data_used: ["Cobranças com vencimento até hoje", "Status de pagamento"],
      period: { from: addDaysIso(today, -365), to: today },
      insufficient_data: dueCharges.length === 0,
    },
    {
      key: "revenue_evolution",
      label: "Evolução da receita (6 meses)",
      value_cents: revenueEvolution.reduce((s, r) => s + r.received_cents, 0),
      confidence: confidenceFor(paidCharges.length),
      explanation: "Soma dos recebimentos confirmados nos últimos 6 meses, com variação mês a mês.",
      data_used: ["Cobranças pagas com data de pagamento"],
      period: { from: `${months[0] ?? today.slice(0, 7)}-01`, to: today },
      insufficient_data: paidCharges.length === 0,
    },
    {
      key: "charge_performance",
      label: "Desempenho das cobranças",
      value_pct: paidRate,
      confidence: confidenceFor(totalCharges),
      explanation: `${paidRate}% quitadas, ${overdueRate}% vencidas e ${openRate}% em aberto de ${totalCharges} cobrança(s).`,
      data_used: ["Todas as cobranças da empresa"],
      period: { from: addDaysIso(today, -365), to: today },
      insufficient_data: totalCharges === 0,
    },
    {
      key: "cash_projection",
      label: "Projeção de fluxo de caixa (30 dias)",
      value_cents: cashProjection[0]?.probable_cents ?? 0,
      confidence: forecast.confidence,
      explanation: `Saldo realizado atual de ${forecast.current_balance_cents} centavos somado às entradas e saídas previstas para 30 dias.`,
      data_used: ["Lançamentos financeiros", "Contas a pagar", "Cobranças e contratos"],
      period: { from: today, to: addDaysIso(today, 30) },
      insufficient_data: data.transactions.length === 0 && data.payables.length === 0,
    },
  ];

  return {
    generated_at: new Date().toISOString(),
    today,
    period: { from, to: today },
    confidence: forecast.confidence,
    confidence_reason: forecast.confidence_reason,
    cards,
    receivables_forecast: receivablesForecast,
    delinquency_forecast: {
      expected_rate_pct: expectedDelinquencyRate,
      expected_overdue_cents: expectedOverdueCents,
      confidence: confidenceFor(hist.sample),
      basis: `Taxa histórica de atraso (${hist.lateRatePct}%) e proporção atual de vencidas (${overdueRate}%).`,
    },
    recovery: { rate_pct: recoveryRate, recovered_cents: recoveredCents, due_cents: dueCents, sample: dueCharges.length },
    revenue_evolution: revenueEvolution,
    charge_performance: { paid_rate_pct: paidRate, overdue_rate_pct: overdueRate, open_rate_pct: openRate, total: totalCharges },
    cash_projection: cashProjection,
    notes,
    disclaimer:
      "Indicadores calculados por regras determinísticas sobre dados reais da empresa. Previsões são estimativas e não representam dinheiro garantido.",
  };
}
