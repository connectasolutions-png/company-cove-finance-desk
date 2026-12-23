import { daysBetween } from "../context";
import {
  daysLate,
  daysOverdue,
  isOverdueCharge,
  openAmount,
  type IntelData,
} from "../intelligence/data.server";
import type { ClientRisk, RiskLevel } from "../intelligence/risk";

export type SegmentKey =
  | "pontual"
  | "ocasionais"
  | "recorrentes"
  | "divida_elevada"
  | "sem_historico";

export const SEGMENT_KEYS: SegmentKey[] = [
  "pontual",
  "ocasionais",
  "recorrentes",
  "divida_elevada",
  "sem_historico",
];

export const SEGMENT_LABELS: Record<SegmentKey, string> = {
  pontual: "Cliente pontual",
  ocasionais: "Atrasos ocasionais",
  recorrentes: "Atrasos recorrentes",
  divida_elevada: "Dívida elevada",
  sem_historico: "Sem histórico de pagamento",
};

export type RecurrenceProfile = "recorrente" | "esporadico" | "avulso" | "ex_cliente";

export const RECURRENCE_LABELS: Record<RecurrenceProfile, string> = {
  recorrente: "Recorrente (contrato ativo)",
  esporadico: "Esporádico (cobranças avulsas)",
  avulso: "Avulso (poucas cobranças)",
  ex_cliente: "Ex-cliente (contratos encerrados)",
};

export interface ClientSegment {
  client_id: string;
  client_name: string;
  segment: SegmentKey;
  segment_label: string;
  charges_total: number;
  paid_on_time: number;
  paid_late: number;
  overdue_count: number;
  overdue_cents: number;
  open_cents: number;
  billed_cents: number;
  late_rate_pct: number;
  avg_delay_days: number;
  max_delay_days: number;
  relationship_days: number;
  relationship_months: number;
  recurrence: RecurrenceProfile;
  recurrence_label: string;
  active_contracts: number;
  risk_level: RiskLevel;
  risk_score: number;
  priority_score: number;
  explanation: string[];
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value * 1000) / 10));
}

/**
 * Segmentação explicável por comportamento de pagamento, valor em aberto,
 * tempo de relacionamento, cobranças vencidas, recorrência e risco calculado.
 * Nunca usa características pessoais sensíveis.
 */
export function buildClientSegments(
  data: IntelData,
  risks: ClientRisk[],
  today: string,
): ClientSegment[] {
  const riskByClient = new Map(risks.map((r) => [r.client_id, r]));
  const contractsByClient = new Map<string, { active: number; cancelled: number }>();
  for (const c of data.contracts) {
    const e = contractsByClient.get(c.client_id) ?? { active: 0, cancelled: 0 };
    if (c.status === "active") e.active += 1;
    else if (c.status === "cancelled" || c.status === "ended") e.cancelled += 1;
    contractsByClient.set(c.client_id, e);
  }

  const byClient = new Map<
    string,
    {
      name: string;
      total: number;
      paidOnTime: number;
      paidLate: number;
      overdueCount: number;
      overdueCents: number;
      openCents: number;
      billed: number;
      delaySum: number;
      maxDelay: number;
    }
  >();

  for (const c of data.charges) {
    if (!c.client_id) continue;
    if (c.status === "cancelled" || c.status === "refunded") continue;
    const e =
      byClient.get(c.client_id) ??
      {
        name: c.client_name,
        total: 0,
        paidOnTime: 0,
        paidLate: 0,
        overdueCount: 0,
        overdueCents: 0,
        openCents: 0,
        billed: 0,
        delaySum: 0,
        maxDelay: 0,
      };
    e.total += 1;
    e.billed += c.amount_cents;
    if (c.status === "paid") {
      const late = daysLate(c.due_date, c.paid_at);
      if (late > 0) {
        e.paidLate += 1;
        e.delaySum += late;
        e.maxDelay = Math.max(e.maxDelay, late);
      } else {
        e.paidOnTime += 1;
      }
    } else {
      e.openCents += openAmount(c);
      if (isOverdueCharge(c, today)) {
        e.overdueCount += 1;
        e.overdueCents += openAmount(c);
        e.maxDelay = Math.max(e.maxDelay, daysOverdue(c.due_date, today));
      }
    }
    byClient.set(c.client_id, e);
  }

  const out: ClientSegment[] = [];
  for (const client of data.clients) {
    const e = byClient.get(client.id);
    const risk = riskByClient.get(client.id);
    const contracts = contractsByClient.get(client.id) ?? { active: 0, cancelled: 0 };
    const total = e?.total ?? 0;
    const lateEvents = (e?.paidLate ?? 0) + (e?.overdueCount ?? 0);
    const lateRate = total > 0 ? lateEvents / total : 0;
    const avgDelay = lateEvents > 0 ? (e?.delaySum ?? 0) / lateEvents : 0;
    const overdueCents = e?.overdueCents ?? 0;
    const billed = e?.billed ?? 0;

    let segment: SegmentKey;
    if (total === 0) segment = "sem_historico";
    else if (overdueCents >= 100000 && overdueCents >= billed * 0.3) segment = "divida_elevada";
    else if (lateRate >= 0.5) segment = "recorrentes";
    else if (lateRate > 0) segment = "ocasionais";
    else segment = "pontual";

    let recurrence: RecurrenceProfile;
    if (contracts.active > 0) recurrence = "recorrente";
    else if (contracts.cancelled > 0) recurrence = "ex_cliente";
    else if (total >= 3) recurrence = "esporadico";
    else recurrence = "avulso";

    const createdIso = String(client.created_at ?? "").slice(0, 10);
    const relationshipDays = createdIso ? Math.max(0, daysBetween(createdIso, today)) : 0;

    const riskScore = risk?.score ?? 0;
    const overdueWeight = Math.min(1, overdueCents / 200000) * 40;
    const riskWeight = (riskScore / 100) * 35;
    const ageWeight = Math.min(1, (e?.maxDelay ?? 0) / 60) * 15;
    const recurrenceWeight = recurrence === "recorrente" ? 10 : 0;
    const priorityScore = Math.round(
      Math.max(0, Math.min(100, overdueWeight + riskWeight + ageWeight + recurrenceWeight)),
    );

    const explanation: string[] = [];
    if (total === 0) {
      explanation.push("Cliente sem cobranças registradas até o momento.");
    } else {
      explanation.push(
        `${lateEvents} de ${total} cobrança(s) com atraso (${clampPct(lateRate)}%).`,
      );
      explanation.push(
        `${e?.paidOnTime ?? 0} paga(s) em dia, ${e?.paidLate ?? 0} paga(s) com atraso e ${e?.overdueCount ?? 0} vencida(s) em aberto.`,
      );
    }
    if (overdueCents > 0) explanation.push(`Valor vencido em aberto: ${overdueCents} centavos.`);
    if (avgDelay > 0) explanation.push(`Atraso médio de ${Math.round(avgDelay)} dia(s).`);
    explanation.push(
      `Relacionamento de ${relationshipDays} dia(s); recorrência: ${RECURRENCE_LABELS[recurrence].toLowerCase()}.`,
    );
    if (risk) explanation.push(`Classificação de risco calculada: ${risk.level_label} (score ${risk.score}).`);

    out.push({
      client_id: client.id,
      client_name: client.name,
      segment,
      segment_label: SEGMENT_LABELS[segment],
      charges_total: total,
      paid_on_time: e?.paidOnTime ?? 0,
      paid_late: e?.paidLate ?? 0,
      overdue_count: e?.overdueCount ?? 0,
      overdue_cents: overdueCents,
      open_cents: e?.openCents ?? 0,
      billed_cents: billed,
      late_rate_pct: clampPct(lateRate),
      avg_delay_days: Math.round(avgDelay * 10) / 10,
      max_delay_days: e?.maxDelay ?? 0,
      relationship_days: relationshipDays,
      relationship_months: Math.floor(relationshipDays / 30),
      recurrence,
      recurrence_label: RECURRENCE_LABELS[recurrence],
      active_contracts: contracts.active,
      risk_level: risk?.level ?? "low",
      risk_score: riskScore,
      priority_score: priorityScore,
      explanation,
    });
  }

  return out.sort(
    (a, b) => b.priority_score - a.priority_score || b.overdue_cents - a.overdue_cents,
  );
}

export function segmentSummary(segments: ClientSegment[]) {
  const counts: Record<SegmentKey, number> = {
    pontual: 0,
    ocasionais: 0,
    recorrentes: 0,
    divida_elevada: 0,
    sem_historico: 0,
  };
  const overdueBySegment: Record<SegmentKey, number> = {
    pontual: 0,
    ocasionais: 0,
    recorrentes: 0,
    divida_elevada: 0,
    sem_historico: 0,
  };
  for (const s of segments) {
    counts[s.segment] += 1;
    overdueBySegment[s.segment] += s.overdue_cents;
  }
  return SEGMENT_KEYS.map((key) => ({
    segment: key,
    label: SEGMENT_LABELS[key],
    clients: counts[key],
    overdue_cents: overdueBySegment[key],
  }));
}
