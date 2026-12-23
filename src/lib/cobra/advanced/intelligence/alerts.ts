import { addDaysIso, lastMonths, monthKey, todayIso } from "../context";
import { buildForecast } from "./forecast";
import { isOverdueCharge, openAmount, type IntelData } from "./data.server";

export interface GeneratedAlert {
  dedupe_key: string;
  kind: string;
  severity: "info" | "warn" | "critical" | "good";
  title: string;
  reason: string;
  impact_cents: number;
  period_start: string;
  period_end: string;
  recommendation: string;
  evidence: Record<string, unknown>;
}

/**
 * Gera alertas determinísticos a partir dos dados reais da empresa.
 * Nenhum alerta executa ação: todos são informativos e exigem decisão humana.
 */
export function generateAlerts(data: IntelData, today = todayIso()): GeneratedAlert[] {
  const alerts: GeneratedAlert[] = [];
  const forecast = buildForecast(data, today);
  const month = today.slice(0, 7);

  // 1. Previsão de saldo negativo (cenário conservador em 30 dias).
  const h30 = forecast.horizons[0];
  if (h30 && h30.scenarios.conservative.projected_balance_cents < 0) {
    alerts.push({
      dedupe_key: `negative_balance:${month}`,
      kind: "negative_balance",
      severity: "critical",
      title: "Previsão de saldo negativo em 30 dias",
      reason: `No cenário conservador, o saldo projetado para ${h30.to} é de ${(h30.scenarios.conservative.projected_balance_cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`,
      impact_cents: Math.abs(h30.scenarios.conservative.projected_balance_cents),
      period_start: today,
      period_end: h30.to,
      recommendation: "Antecipe a cobrança de vencidas, renegocie contas a pagar e avalie postergar despesas não essenciais.",
      evidence: { horizon_days: 30, scenario: "conservative" },
    });
  }

  // 2. Crescimento incomum das despesas (mês atual vs média dos 3 anteriores).
  const months = lastMonths(4);
  const expenseByMonth = months.map((m) =>
    data.transactions.filter((t) => t.type === "expense" && monthKey(t.occurred_at) === m).reduce((s, t) => s + t.amount_cents, 0),
  );
  const currentExpense = expenseByMonth[expenseByMonth.length - 1] ?? 0;
  const prev = expenseByMonth.slice(0, -1);
  const avgPrev = prev.length > 0 ? prev.reduce((s, v) => s + v, 0) / prev.length : 0;
  if (avgPrev > 0 && currentExpense > avgPrev * 1.3) {
    alerts.push({
      dedupe_key: `expense_growth:${month}`,
      kind: "expense_growth",
      severity: "warn",
      title: "Crescimento incomum das despesas",
      reason: `As despesas do mês atual estão ${Math.round(((currentExpense - avgPrev) / avgPrev) * 100)}% acima da média dos 3 meses anteriores.`,
      impact_cents: Math.round(currentExpense - avgPrev),
      period_start: `${month}-01`,
      period_end: today,
      recommendation: "Revise as categorias com maior aumento em Contas a Pagar e confirme se são pontuais ou recorrentes.",
      evidence: { current_cents: currentExpense, average_previous_cents: Math.round(avgPrev) },
    });
  }

  // 3. Aumento da inadimplência (vencidas em aberto relevantes).
  const overdue = data.charges.filter((c) => isOverdueCharge(c, today));
  const overdueCents = overdue.reduce((s, c) => s + openAmount(c), 0);
  if (overdue.length >= 3 && overdueCents > 0) {
    alerts.push({
      dedupe_key: `delinquency_up:${month}`,
      kind: "delinquency_up",
      severity: overdueCents > 500000 ? "critical" : "warn",
      title: "Aumento da inadimplência",
      reason: `${overdue.length} cobrança(s) vencida(s) somam ${(overdueCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} em aberto.`,
      impact_cents: overdueCents,
      period_start: addDaysIso(today, -30),
      period_end: today,
      recommendation: "Priorize acordos para as maiores vencidas e reforce a régua de lembretes nos primeiros dias de atraso.",
      evidence: { overdue_count: overdue.length },
    });
  }

  // 4. Queda de receita recorrente (contratos ativos cancelados/encerrados recentemente).
  const cancelled = data.contracts.filter((c) => c.status === "cancelled" || c.status === "finished");
  if (cancelled.length > 0 && data.contracts.filter((c) => c.status === "active").length === 0) {
    alerts.push({
      dedupe_key: `mrr_drop:${month}`,
      kind: "mrr_drop",
      severity: "warn",
      title: "Queda de receita recorrente",
      reason: `Não há contratos ativos e existem ${cancelled.length} contrato(s) cancelado(s) ou encerrado(s).`,
      impact_cents: cancelled.reduce((s, c) => s + c.amount_cents, 0),
      period_start: `${month}-01`,
      period_end: today,
      recommendation: "Revise os motivos de cancelamento e avalie reativação ou novos contratos recorrentes.",
      evidence: { cancelled_contracts: cancelled.length },
    });
  }

  // 5. Concentração excessiva de receita em poucos clientes.
  const paidByClient = new Map<string, { name: string; cents: number }>();
  for (const c of data.charges) {
    if (c.status !== "paid") continue;
    const e = paidByClient.get(c.client_id) ?? { name: c.client_name, cents: 0 };
    e.cents += c.amount_cents;
    paidByClient.set(c.client_id, e);
  }
  const totalPaid = [...paidByClient.values()].reduce((s, v) => s + v.cents, 0);
  const top = [...paidByClient.values()].sort((a, b) => b.cents - a.cents).slice(0, 3);
  const topSum = top.reduce((s, v) => s + v.cents, 0);
  if (totalPaid > 0 && top.length >= 2 && topSum / totalPaid >= 0.6) {
    alerts.push({
      dedupe_key: `revenue_concentration:${month}`,
      kind: "revenue_concentration",
      severity: "warn",
      title: "Concentração excessiva de receita",
      reason: `Os ${top.length} maiores clientes representam ${Math.round((topSum / totalPaid) * 100)}% da receita recebida.`,
      impact_cents: topSum,
      period_start: addDaysIso(today, -90),
      period_end: today,
      recommendation: "Diversifique a base de clientes para reduzir a dependência de poucos contratos.",
      evidence: { top_clients: top.map((t) => ({ name: t.name, cents: t.cents })) },
    });
  }

  // 6. Cobranças relevantes próximas do vencimento (próximos 7 dias).
  const soon = data.charges.filter(
    (c) => c.status === "pending" && c.due_date >= today && c.due_date <= addDaysIso(today, 7),
  );
  const soonCents = soon.reduce((s, c) => s + openAmount(c), 0);
  if (soon.length > 0) {
    alerts.push({
      dedupe_key: `due_soon:${today}`,
      kind: "due_soon",
      severity: "info",
      title: "Cobranças próximas do vencimento",
      reason: `${soon.length} cobrança(s) vencem nos próximos 7 dias, somando ${(soonCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`,
      impact_cents: soonCents,
      period_start: today,
      period_end: addDaysIso(today, 7),
      recommendation: "Confirme se os lembretes da régua estão ativos para essas cobranças.",
      evidence: { count: soon.length },
    });
  }

  // 7. Contratos com risco de cancelamento (encerrando em até 30 dias).
  const ending = data.contracts.filter(
    (c) => c.status === "active" && c.end_date && c.end_date >= today && c.end_date <= addDaysIso(today, 30),
  );
  if (ending.length > 0) {
    alerts.push({
      dedupe_key: `contract_ending:${month}`,
      kind: "contract_ending",
      severity: "warn",
      title: "Contratos próximos do encerramento",
      reason: `${ending.length} contrato(s) ativo(s) terminam nos próximos 30 dias.`,
      impact_cents: ending.reduce((s, c) => s + c.amount_cents, 0),
      period_start: today,
      period_end: addDaysIso(today, 30),
      recommendation: "Entre em contato com os clientes para renovação antes do vencimento.",
      evidence: { contracts: ending.map((c) => ({ name: c.name, client: c.client_name, end_date: c.end_date })) },
    });
  }

  return alerts;
}
