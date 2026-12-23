import { todayIso } from "../context";
import { daysLate, daysOverdue, isOverdueCharge, openAmount, type IntelData } from "./data.server";

export type RiskLevel = "low" | "attention" | "high";

export interface RiskSettings {
  attention_score: number;
  high_score: number;
}

export const DEFAULT_RISK_SETTINGS: RiskSettings = { attention_score: 25, high_score: 55 };

export interface ClientRisk {
  client_id: string;
  client_name: string;
  level: RiskLevel;
  level_label: string;
  score: number;
  charges_total: number;
  overdue_count: number;
  overdue_cents: number;
  late_paid_count: number;
  avg_delay_days: number;
  max_delay_days: number;
  agreements_total: number;
  agreements_approved: number;
  agreements_broken: number;
  payment_behavior: string;
  trend: "improving" | "stable" | "worsening";
  explanation: string[];
}

export function riskLabel(level: RiskLevel): string {
  return level === "high" ? "Alto risco" : level === "attention" ? "Atenção" : "Baixo risco";
}

/**
 * Score explicável (0-100) baseado apenas em comportamento de pagamento:
 * - 45% taxa de atraso (cobranças atrasadas / total)
 * - 25% tempo médio de atraso normalizado (até 30 dias)
 * - 20% valor vencido em aberto relativo ao total cobrado
 * - 10% acordos não cumpridos
 * Não usa características pessoais sensíveis e não bloqueia o cliente.
 */
export function computeClientRisks(
  data: IntelData,
  settings: RiskSettings = DEFAULT_RISK_SETTINGS,
  today = todayIso(),
): ClientRisk[] {
  const byClient = new Map<
    string,
    {
      name: string;
      total: number;
      billed: number;
      overdueCount: number;
      overdueCents: number;
      latePaid: number;
      delaySum: number;
      maxDelay: number;
      recentLate: number;
      recentTotal: number;
    }
  >();

  for (const c of data.charges) {
    if (!c.client_id) continue;
    const e =
      byClient.get(c.client_id) ??
      {
        name: c.client_name,
        total: 0,
        billed: 0,
        overdueCount: 0,
        overdueCents: 0,
        latePaid: 0,
        delaySum: 0,
        maxDelay: 0,
        recentLate: 0,
        recentTotal: 0,
      };
    e.total += 1;
    e.billed += c.amount_cents;
    const isRecent = c.due_date >= today.slice(0, 7) + "-01";
    if (isRecent) e.recentTotal += 1;
    if (c.status === "paid" && c.paid_at) {
      const late = daysLate(c.due_date, c.paid_at);
      if (late > 0) {
        e.latePaid += 1;
        e.delaySum += late;
        e.maxDelay = Math.max(e.maxDelay, late);
        if (isRecent) e.recentLate += 1;
      }
    } else if (isOverdueCharge(c, today)) {
      e.overdueCount += 1;
      e.overdueCents += openAmount(c);
      e.maxDelay = Math.max(e.maxDelay, daysOverdue(c.due_date, today));
      if (isRecent) e.recentLate += 1;
    }
    byClient.set(c.client_id, e);
  }

  const agreementsByClient = new Map<string, { total: number; approved: number; broken: number }>();
  for (const n of data.negotiations) {
    if (!n.client_id) continue;
    const a = agreementsByClient.get(n.client_id) ?? { total: 0, approved: 0, broken: 0 };
    a.total += 1;
    if (n.status === "approved" || n.status === "settled") a.approved += 1;
    if (n.status === "rejected" || n.status === "cancelled") a.broken += 1;
    agreementsByClient.set(n.client_id, a);
  }

  const out: ClientRisk[] = [];
  for (const [clientId, e] of byClient.entries()) {
    if (e.total === 0) continue;
    const lateRate = (e.latePaid + e.overdueCount) / e.total;
    const avgDelay = e.latePaid + e.overdueCount > 0 ? e.delaySum / Math.max(1, e.latePaid + e.overdueCount) : 0;
    const overdueRatio = e.billed > 0 ? e.overdueCents / e.billed : 0;
    const ag = agreementsByClient.get(clientId) ?? { total: 0, approved: 0, broken: 0 };
    const brokenRate = ag.total > 0 ? ag.broken / ag.total : 0;

    const score = Math.round(
      Math.min(100, lateRate * 45 + Math.min(1, avgDelay / 30) * 25 + Math.min(1, overdueRatio) * 20 + brokenRate * 10),
    );
    const level: RiskLevel =
      score >= settings.high_score ? "high" : score >= settings.attention_score ? "attention" : "low";

    const recentRate = e.recentTotal > 0 ? e.recentLate / e.recentTotal : 0;
    const trend: ClientRisk["trend"] =
      e.recentTotal === 0
        ? "stable"
        : recentRate > lateRate + 0.15
          ? "worsening"
          : recentRate < lateRate - 0.15
            ? "improving"
            : "stable";

    const explanation: string[] = [
      `${e.latePaid + e.overdueCount} de ${e.total} cobrança(s) com atraso (${Math.round(lateRate * 100)}%).`,
    ];
    if (e.overdueCount > 0) explanation.push(`${e.overdueCount} cobrança(s) vencida(s) em aberto.`);
    if (avgDelay > 0) explanation.push(`Atraso médio de ${Math.round(avgDelay)} dia(s); maior atraso ${e.maxDelay} dia(s).`);
    if (ag.total > 0) explanation.push(`${ag.approved} acordo(s) aprovado(s) de ${ag.total} registrado(s).`);
    explanation.push(
      trend === "worsening"
        ? "Comportamento recente piorou em relação ao histórico."
        : trend === "improving"
          ? "Comportamento recente melhorou em relação ao histórico."
          : "Comportamento recente estável.",
    );

    out.push({
      client_id: clientId,
      client_name: e.name,
      level,
      level_label: riskLabel(level),
      score,
      charges_total: e.total,
      overdue_count: e.overdueCount,
      overdue_cents: e.overdueCents,
      late_paid_count: e.latePaid,
      avg_delay_days: Math.round(avgDelay * 10) / 10,
      max_delay_days: e.maxDelay,
      agreements_total: ag.total,
      agreements_approved: ag.approved,
      agreements_broken: ag.broken,
      payment_behavior:
        lateRate === 0
          ? "Paga em dia"
          : lateRate < 0.25
            ? "Atrasos ocasionais"
            : lateRate < 0.6
              ? "Atrasos frequentes"
              : "Atrasos recorrentes",
      trend,
      explanation,
    });
  }

  return out.sort((a, b) => b.score - a.score || b.overdue_cents - a.overdue_cents);
}
