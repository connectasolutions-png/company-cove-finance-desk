/**
 * Etapa 38 — Análise de comportamento (100% determinística, sem IA generativa).
 * Usa apenas dados históricos da própria empresa e informa quando a amostra é insuficiente.
 */
import { addDaysIso, todayIso } from "../context";
import {
  daysLate,
  daysOverdue,
  isOverdueCharge,
  openAmount,
  type IntelCharge,
  type IntelData,
} from "./data.server";

export interface BehaviorMessage {
  id: string;
  charge_id: string | null;
  status: string;
  created_at: string;
}

const WEEKDAY_LABELS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

function brlWeekday(iso: string): number {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return -1;
  return new Date(t - 3 * 3600_000).getUTCDay();
}

function brlHour(iso: string): number {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return 0;
  return new Date(t - 3 * 3600_000).getUTCHours();
}

export interface WeekdayStat {
  weekday: number;
  label: string;
  paid_count: number;
  paid_cents: number;
  share_pct: number;
}

export function paymentWeekdayStats(charges: IntelCharge[]): {
  weekdays: WeekdayStat[];
  best: WeekdayStat | null;
  sample: number;
} {
  const paid = charges.filter((c) => c.status === "paid" && c.paid_at);
  const buckets = new Map<number, { count: number; cents: number }>();
  for (const c of paid) {
    const wd = brlWeekday(c.paid_at ?? "");
    if (wd < 0) continue;
    const e = buckets.get(wd) ?? { count: 0, cents: 0 };
    e.count += 1;
    e.cents += c.amount_cents;
    buckets.set(wd, e);
  }
  const total = paid.length;
  const weekdays: WeekdayStat[] = WEEKDAY_LABELS.map((label, weekday) => {
    const e = buckets.get(weekday) ?? { count: 0, cents: 0 };
    return {
      weekday,
      label,
      paid_count: e.count,
      paid_cents: e.cents,
      share_pct: total > 0 ? Math.round((e.count / total) * 1000) / 10 : 0,
    };
  });
  const best = [...weekdays].sort((a, b) => b.paid_count - a.paid_count || b.paid_cents - a.paid_cents)[0] ?? null;
  return { weekdays, best: best && best.paid_count > 0 ? best : null, sample: total };
}

export interface LateClientPattern {
  client_id: string;
  client_name: string;
  charges_total: number;
  late_count: number;
  late_rate_pct: number;
  avg_delay_days: number;
  overdue_cents: number;
  pattern: string;
}

export function frequentLateClients(data: IntelData, today: string, minCharges = 2): LateClientPattern[] {
  const map = new Map<string, { name: string; total: number; late: number; delaySum: number; overdueCents: number }>();
  for (const c of data.charges) {
    if (!c.client_id) continue;
    const e = map.get(c.client_id) ?? { name: c.client_name, total: 0, late: 0, delaySum: 0, overdueCents: 0 };
    e.total += 1;
    if (c.status === "paid" && c.paid_at) {
      const d = daysLate(c.due_date, c.paid_at);
      if (d > 0) {
        e.late += 1;
        e.delaySum += d;
      }
    } else if (isOverdueCharge(c, today)) {
      e.late += 1;
      e.delaySum += daysOverdue(c.due_date, today);
      e.overdueCents += openAmount(c);
    }
    map.set(c.client_id, e);
  }
  return [...map.entries()]
    .filter(([, v]) => v.total >= minCharges && v.late > 0)
    .map(([id, v]) => {
      const rate = Math.round((v.late / v.total) * 100);
      return {
        client_id: id,
        client_name: v.name,
        charges_total: v.total,
        late_count: v.late,
        late_rate_pct: rate,
        avg_delay_days: Math.round((v.delaySum / v.late) * 10) / 10,
        overdue_cents: v.overdueCents,
        pattern: rate >= 60 ? "Atrasos recorrentes" : rate >= 30 ? "Atrasos frequentes" : "Atrasos ocasionais",
      };
    })
    .sort((a, b) => b.late_rate_pct - a.late_rate_pct || b.overdue_cents - a.overdue_cents)
    .slice(0, 15);
}

export interface ChargePerformance {
  group: string;
  total: number;
  paid: number;
  overdue: number;
  open_cents: number;
  conversion_pct: number;
  avg_ticket_cents: number;
}

export function chargePerformance(data: IntelData, today: string, minSample = 2): ChargePerformance[] {
  const map = new Map<string, { total: number; paid: number; overdue: number; open: number; cents: number }>();
  for (const c of data.charges) {
    const key = (c.title || "Sem título").trim().slice(0, 60) || "Sem título";
    const e = map.get(key) ?? { total: 0, paid: 0, overdue: 0, open: 0, cents: 0 };
    e.total += 1;
    e.cents += c.amount_cents;
    if (c.status === "paid") e.paid += 1;
    else if (isOverdueCharge(c, today)) {
      e.overdue += 1;
      e.open += openAmount(c);
    } else if (c.status === "pending") e.open += openAmount(c);
    map.set(key, e);
  }
  return [...map.entries()]
    .filter(([, v]) => v.total >= minSample)
    .map(([group, v]) => ({
      group,
      total: v.total,
      paid: v.paid,
      overdue: v.overdue,
      open_cents: v.open,
      conversion_pct: Math.round((v.paid / v.total) * 100),
      avg_ticket_cents: Math.round(v.cents / v.total),
    }))
    .sort((a, b) => b.conversion_pct - a.conversion_pct || b.total - a.total)
    .slice(0, 12);
}

export interface CancellationRiskClient {
  client_id: string;
  client_name: string;
  score: number;
  level: "low" | "attention" | "high";
  reasons: string[];
  active_contracts: number;
  ending_contracts: number;
  last_payment_days: number | null;
  overdue_cents: number;
}

export function cancellationRisk(data: IntelData, today: string): CancellationRiskClient[] {
  const activeContracts = data.contracts.filter((c) => c.status === "active");
  const clientIds = new Set<string>();
  for (const c of activeContracts) if (c.client_id) clientIds.add(c.client_id);
  const out: CancellationRiskClient[] = [];
  for (const cid of clientIds) {
    const contracts = activeContracts.filter((c) => c.client_id === cid);
    const charges = data.charges.filter((c) => c.client_id === cid);
    const clientName = contracts[0]?.client_name ?? charges[0]?.client_name ?? "Cliente";
    const ending = contracts.filter(
      (c) => c.end_date && c.end_date >= today && c.end_date <= addDaysIso(today, 60),
    );
    const overdue = charges.filter((c) => isOverdueCharge(c, today));
    const overdueCents = overdue.reduce((s, c) => s + openAmount(c), 0);
    const paid = charges.filter((c) => c.status === "paid" && c.paid_at);
    const lastPaid = paid
      .map((c) => (c.paid_at ?? "").slice(0, 10))
      .filter((d) => d.length === 10)
      .sort()
      .pop() ?? null;
    const lastPaymentDays = lastPaid
      ? Math.max(
          0,
          Math.round(
            (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${lastPaid}T12:00:00Z`).getTime()) / 86400000,
          ),
        )
      : null;
    const lateCount = charges.filter(
      (c) => (c.status === "paid" && c.paid_at && daysLate(c.due_date, c.paid_at) > 0) || isOverdueCharge(c, today),
    ).length;
    const lateRate = charges.length > 0 ? lateCount / charges.length : 0;

    let score = 0;
    const reasons: string[] = [];
    if (ending.length > 0) {
      score += 30;
      reasons.push(`${ending.length} contrato(s) ativo(s) com término em até 60 dias.`);
    }
    if (overdue.length > 0) {
      score += 25;
      reasons.push(`${overdue.length} cobrança(s) vencida(s) em aberto.`);
    }
    if (lateRate >= 0.3) {
      score += 20;
      reasons.push(`${Math.round(lateRate * 100)}% das cobranças com atraso.`);
    }
    if (lastPaymentDays === null) {
      score += 20;
      reasons.push("Nenhum pagamento registrado para o cliente.");
    } else if (lastPaymentDays > 60) {
      score += 25;
      reasons.push(`Último pagamento há ${lastPaymentDays} dias.`);
    } else if (lastPaymentDays > 30) {
      score += 10;
      reasons.push(`Último pagamento há ${lastPaymentDays} dias.`);
    }
    if (reasons.length === 0) reasons.push("Sem sinais relevantes de risco no período analisado.");
    const level: CancellationRiskClient["level"] = score >= 55 ? "high" : score >= 25 ? "attention" : "low";
    out.push({
      client_id: cid,
      client_name: clientName,
      score: Math.min(100, score),
      level,
      reasons,
      active_contracts: contracts.length,
      ending_contracts: ending.length,
      last_payment_days: lastPaymentDays,
      overdue_cents: overdueCents,
    });
  }
  return out.sort((a, b) => b.score - a.score || b.overdue_cents - a.overdue_cents).slice(0, 20);
}

export interface ResponseHourStat {
  hour: number;
  sent: number;
  paid_within_7d: number;
  conversion_pct: number;
}

export function responseHours(
  messages: BehaviorMessage[],
  charges: IntelCharge[],
  minSample = 3,
): { hours: ResponseHourStat[]; best: ResponseHourStat | null; sample: number } {
  const paidAt = new Map<string, number>();
  for (const c of charges) {
    if (c.status === "paid" && c.paid_at) {
      const t = new Date(c.paid_at).getTime();
      if (Number.isFinite(t)) paidAt.set(c.id, t);
    }
  }
  const buckets = new Map<number, { sent: number; paid: number }>();
  for (const m of messages) {
    if (m.status !== "sent" || !m.charge_id) continue;
    const sentAt = new Date(m.created_at).getTime();
    if (!Number.isFinite(sentAt)) continue;
    const hour = brlHour(m.created_at);
    const e = buckets.get(hour) ?? { sent: 0, paid: 0 };
    e.sent += 1;
    const paid = paidAt.get(m.charge_id);
    if (paid !== undefined && paid >= sentAt && paid - sentAt <= 7 * 86400_000) e.paid += 1;
    buckets.set(hour, e);
  }
  const hours: ResponseHourStat[] = [...buckets.entries()]
    .map(([hour, v]) => ({
      hour,
      sent: v.sent,
      paid_within_7d: v.paid,
      conversion_pct: v.sent > 0 ? Math.round((v.paid / v.sent) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.conversion_pct - a.conversion_pct || b.sent - a.sent);
  const eligible = hours.filter((h) => h.sent >= minSample);
  return { hours, best: eligible[0] ?? null, sample: hours.reduce((s, h) => s + h.sent, 0) };
}

export interface BehaviorResult {
  generated_at: string;
  today: string;
  period: { from: string; to: string };
  data_used: string[];
  sufficient_data: boolean;
  notes: string[];
  frequent_late_clients: LateClientPattern[];
  payment_weekdays: WeekdayStat[];
  best_payment_weekday: WeekdayStat | null;
  response_hours: ResponseHourStat[];
  best_response_hour: ResponseHourStat | null;
  charge_performance: ChargePerformance[];
  cancellation_risk: CancellationRiskClient[];
  disclaimer: string;
}

export function buildBehavior(
  data: IntelData,
  messages: BehaviorMessage[],
  today = todayIso(),
): BehaviorResult {
  const weekdays = paymentWeekdayStats(data.charges);
  const hours = responseHours(messages, data.charges);
  const late = frequentLateClients(data, today);
  const perf = chargePerformance(data, today);
  const cancel = cancellationRisk(data, today);

  const notes: string[] = [];
  if (weekdays.sample < 5) notes.push("Amostra de pagamentos pequena: a distribuição por dia da semana é apenas indicativa.");
  if (hours.sample < 5) notes.push("Amostra de mensagens enviadas pequena: os horários de melhor resposta são apenas indicativos.");
  if (data.charges.length < 8) notes.push("Poucas cobranças no histórico: padrões de atraso e desempenho podem mudar com mais dados.");
  if (cancel.length === 0) notes.push("Nenhum contrato ativo encontrado para avaliar risco de cancelamento.");

  return {
    generated_at: new Date().toISOString(),
    today,
    period: { from: addDaysIso(today, -365), to: today },
    data_used: [
      "Cobranças (status, vencimento, pagamento, valor)",
      "Contratos ativos (término e recorrência)",
      "Mensagens enviadas (horário e cobrança relacionada)",
    ],
    sufficient_data: data.charges.length >= 5,
    notes,
    frequent_late_clients: late,
    payment_weekdays: weekdays.weekdays,
    best_payment_weekday: weekdays.best,
    response_hours: hours.hours.slice(0, 12),
    best_response_hour: hours.best,
    charge_performance: perf,
    cancellation_risk: cancel,
    disclaimer:
      "Análise determinística baseada apenas no histórico da própria empresa. São padrões e recomendações: nenhuma cobrança, contrato, desconto ou mensagem é alterado automaticamente.",
  };
}
