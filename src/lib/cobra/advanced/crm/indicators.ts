// Indicadores de relacionamento, retenção e recomendações explicáveis (Fase 9).
// Funções puras: recebem dados já carregados da empresa e nunca alteram nada.

export const LIFECYCLE_STAGES = [
  { key: "lead", label: "Lead", color: "#6366f1" },
  { key: "em_negociacao", label: "Em negociação", color: "#f59e0b" },
  { key: "ativo", label: "Cliente ativo", color: "#10b981" },
  { key: "em_renovacao", label: "Em renovação", color: "#0ea5e9" },
  { key: "em_risco", label: "Em risco", color: "#ef4444" },
  { key: "inativo", label: "Inativo", color: "#94a3b8" },
] as const;

export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number]["key"];

export const STAGE_LABEL: Record<string, string> = Object.fromEntries(
  LIFECYCLE_STAGES.map((s) => [s.key, s.label]),
);

export interface CrmClientRow {
  id: string;
  name: string;
  company_name: string;
  email: string;
  phone_sanitized: string;
  status: string;
  tags: string[];
  lifecycle_stage: string;
  owner_user_id: string | null;
  internal_notes: string;
  last_contact_at: string | null;
  churn_reason: string;
  churned_at: string | null;
  relationship_started_at: string | null;
  total_billed_cents: number;
  total_paid_cents: number;
  created_at: string;
}

export interface CrmChargeRow {
  id: string;
  client_id: string;
  amount_cents: number;
  paid_amount_cents: number;
  due_date: string;
  status: string;
  paid_at: string | null;
  contract_id: string | null;
}

export interface CrmContractRow {
  id: string;
  client_id: string;
  name: string;
  amount_cents: number;
  periodicity: string;
  status: string;
  start_date: string;
  end_date: string | null;
  next_billing_date: string | null;
  renewal_mode: string;
  renewal_notice_days: number;
  cancelled_at: string | null;
  cancel_reason: string;
  signature_status: string;
}

export interface CrmContactRow {
  id: string;
  client_id: string;
  kind: string;
  title: string;
  description: string;
  occurred_at: string;
  follow_up_at: string | null;
  owner_user_id: string | null;
  created_at: string;
}

export interface CrmSupportRow {
  id: string;
  client_id: string | null;
  protocol: string;
  subject: string;
  status: string;
  priority: string;
  created_at: string;
  resolved_at: string | null;
}

export interface CrmDataset {
  today: string;
  clients: CrmClientRow[];
  charges: CrmChargeRow[];
  contracts: CrmContractRow[];
  contacts: CrmContactRow[];
  support: CrmSupportRow[];
}

export interface ClientRelationship {
  client_id: string;
  relationship_months: number;
  charges_total: number;
  paid_count: number;
  overdue_count: number;
  overdue_cents: number;
  late_rate_pct: number;
  avg_delay_days: number;
  last_payment_at: string | null;
  days_since_last_payment: number | null;
  contacts_count: number;
  last_contact_at: string | null;
  days_since_last_contact: number | null;
  open_tickets: number;
  active_contracts: number;
  mrr_cents: number;
  health_score: number;
  health_label: "saudavel" | "atencao" | "risco";
  churn_risk: "low" | "medium" | "high";
  churn_reasons: string[];
  next_action: string;
  next_action_reason: string;
}

function dayDiff(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso.slice(0, 10)}T12:00:00Z`).getTime();
  const b = new Date(`${toIso.slice(0, 10)}T12:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
}

function monthsBetween(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso.slice(0, 10)}T12:00:00Z`);
  const b = new Date(`${toIso.slice(0, 10)}T12:00:00Z`);
  const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  return Math.max(0, months);
}

const PERIODICITY_MONTHS: Record<string, number> = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
};

export function monthlyEquivalent(amountCents: number, periodicity: string): number {
  const months = PERIODICITY_MONTHS[periodicity] ?? 1;
  return Math.round(amountCents / months);
}

export function buildRelationship(
  client: CrmClientRow,
  data: CrmDataset,
): ClientRelationship {
  const today = data.today;
  const charges = data.charges.filter((c) => c.client_id === client.id && c.status !== "cancelled" && c.status !== "refunded");
  const contracts = data.contracts.filter((c) => c.client_id === client.id);
  const contacts = data.contacts.filter((c) => c.client_id === client.id);
  const tickets = data.support.filter((s) => s.client_id === client.id);

  let paidCount = 0;
  let lateCount = 0;
  let delaySum = 0;
  let overdueCount = 0;
  let overdueCents = 0;
  let lastPaymentAt: string | null = null;

  for (const c of charges) {
    const due = String(c.due_date ?? "").slice(0, 10);
    const amount = Number(c.amount_cents) || 0;
    const paid = Number(c.paid_amount_cents) || 0;
    if (c.status === "paid") {
      paidCount += 1;
      const paidAt = c.paid_at ? String(c.paid_at).slice(0, 10) : "";
      if (paidAt) {
        if (!lastPaymentAt || paidAt > lastPaymentAt) lastPaymentAt = paidAt;
        if (due && paidAt > due) {
          lateCount += 1;
          delaySum += dayDiff(due, paidAt);
        }
      }
    } else if (due && due < today) {
      overdueCount += 1;
      overdueCents += Math.max(0, amount - paid);
    }
  }

  const lateRate = charges.length > 0 ? lateCount / charges.length : 0;
  const avgDelay = lateCount > 0 ? Math.round(delaySum / lateCount) : 0;
  const startIso = (client.relationship_started_at || client.created_at || today).slice(0, 10);
  const relationshipMonths = monthsBetween(startIso, today);

  const lastContactAt = contacts.length
    ? contacts.reduce((max, c) => (c.occurred_at > max ? c.occurred_at : max), contacts[0]!.occurred_at)
    : client.last_contact_at;
  const daysSinceContact = lastContactAt ? Math.max(0, dayDiff(lastContactAt.slice(0, 10), today)) : null;
  const daysSincePayment = lastPaymentAt ? Math.max(0, dayDiff(lastPaymentAt, today)) : null;

  const activeContracts = contracts.filter((c) => c.status === "active");
  const mrr = activeContracts.reduce((sum, c) => sum + monthlyEquivalent(Number(c.amount_cents) || 0, c.periodicity), 0);
  const openTickets = tickets.filter((t) => t.status !== "completed").length;

  // Score explicável 0–100: pontualidade (40) + contato recente (20) + sem vencidos (20) + receita recente (20)
  let score = 0;
  score += Math.round(40 * (1 - Math.min(1, lateRate)));
  if (daysSinceContact === null) score += 0;
  else if (daysSinceContact <= 30) score += 20;
  else if (daysSinceContact <= 60) score += 14;
  else if (daysSinceContact <= 90) score += 8;
  score += overdueCents === 0 ? 20 : overdueCents <= 50000 ? 10 : 0;
  if (daysSincePayment !== null && daysSincePayment <= 90) score += 20;
  else if (daysSincePayment !== null && daysSincePayment <= 180) score += 10;
  else if (activeContracts.length > 0) score += 8;
  score = Math.max(0, Math.min(100, score));

  const reasons: string[] = [];
  if (overdueCents > 0) reasons.push(`Possui ${overdueCount} cobrança(s) vencida(s) em aberto.`);
  if (lateRate >= 0.4 && charges.length >= 3) reasons.push(`Atraso recorrente em ${Math.round(lateRate * 100)}% das cobranças.`);
  if (daysSincePayment !== null && daysSincePayment > 90) reasons.push(`Sem pagamento confirmado há ${daysSincePayment} dias.`);
  if (daysSinceContact !== null && daysSinceContact > 60) reasons.push(`Sem contato registrado há ${daysSinceContact} dias.`);
  if (activeContracts.length === 0 && contracts.length > 0) reasons.push("Nenhum contrato ativo no momento.");
  if (openTickets >= 2) reasons.push(`${openTickets} solicitações de atendimento em aberto.`);
  const endingSoon = activeContracts.filter((c) => c.end_date && dayDiff(today, c.end_date) <= 30 && dayDiff(today, c.end_date) >= 0);
  if (endingSoon.length > 0) reasons.push(`${endingSoon.length} contrato(s) vencem nos próximos 30 dias.`);

  const churnRisk: ClientRelationship["churn_risk"] =
    score < 40 || (overdueCents >= 100000 && lateRate >= 0.5)
      ? "high"
      : score < 65 || reasons.length >= 2
        ? "medium"
        : "low";

  const healthLabel: ClientRelationship["health_label"] =
    churnRisk === "high" ? "risco" : churnRisk === "medium" ? "atencao" : "saudavel";

  let nextAction = "Manter acompanhamento regular.";
  let nextActionReason = "Indicadores de relacionamento saudáveis.";
  if (overdueCents > 0) {
    nextAction = "Priorizar contato sobre cobranças vencidas.";
    nextActionReason = `Há ${overdueCount} cobrança(s) vencida(s) somando valor em aberto.`;
  } else if (endingSoon.length > 0) {
    nextAction = "Iniciar conversa de renovação.";
    nextActionReason = "Contrato ativo próximo do encerramento da vigência.";
  } else if (daysSinceContact !== null && daysSinceContact > 60) {
    nextAction = "Agendar contato de relacionamento.";
    nextActionReason = `Último contato registrado há ${daysSinceContact} dias.`;
  } else if (daysSincePayment !== null && daysSincePayment > 90 && activeContracts.length > 0) {
    nextAction = "Confirmar se o contrato segue ativo.";
    nextActionReason = "Contrato ativo sem pagamento confirmado nos últimos 90 dias.";
  }

  return {
    client_id: client.id,
    relationship_months: relationshipMonths,
    charges_total: charges.length,
    paid_count: paidCount,
    overdue_count: overdueCount,
    overdue_cents: overdueCents,
    late_rate_pct: Math.round(lateRate * 100),
    avg_delay_days: avgDelay,
    last_payment_at: lastPaymentAt,
    days_since_last_payment: daysSincePayment,
    contacts_count: contacts.length,
    last_contact_at: lastContactAt,
    days_since_last_contact: daysSinceContact,
    open_tickets: openTickets,
    active_contracts: activeContracts.length,
    mrr_cents: mrr,
    health_score: score,
    health_label: healthLabel,
    churn_risk: churnRisk,
    churn_reasons: reasons,
    next_action: nextAction,
    next_action_reason: nextActionReason,
  };
}

export interface RetentionMetrics {
  total_clients: number;
  active_clients: number;
  inactive_clients: number;
  at_risk_clients: number;
  renewals_next_60d: number;
  renewals_value_cents: number;
  cancelled_contracts: number;
  cancellation_reasons: Array<{ reason: string; count: number }>;
  avg_relationship_months: number;
  churn_rate_pct: number;
  retention_rate_pct: number;
  mrr_cents: number;
  by_stage: Array<{ stage: string; label: string; count: number }>;
}

export function buildRetention(data: CrmDataset, relationships: ClientRelationship[]): RetentionMetrics {
  const today = data.today;
  const byId = new Map(relationships.map((r) => [r.client_id, r]));
  const active = data.clients.filter((c) => c.lifecycle_stage === "ativo" || c.lifecycle_stage === "em_renovacao");
  const inactive = data.clients.filter((c) => c.lifecycle_stage === "inativo");
  const atRisk = data.clients.filter(
    (c) => c.lifecycle_stage === "em_risco" || byId.get(c.id)?.churn_risk === "high",
  );
  const renewals = data.contracts.filter((c) => {
    if (c.status !== "active" || !c.end_date) return false;
    const d = dayDiff(today, c.end_date);
    return d >= 0 && d <= 60;
  });
  const cancelled = data.contracts.filter((c) => c.status === "cancelled");
  const reasonMap = new Map<string, number>();
  for (const c of cancelled) {
    const reason = (c.cancel_reason || "Não informado").trim() || "Não informado";
    reasonMap.set(reason, (reasonMap.get(reason) ?? 0) + 1);
  }
  for (const c of data.clients) {
    if (c.lifecycle_stage === "inativo" && c.churn_reason.trim()) {
      const reason = c.churn_reason.trim();
      reasonMap.set(reason, (reasonMap.get(reason) ?? 0) + 1);
    }
  }
  const total = data.clients.length;
  const avgMonths =
    relationships.length > 0
      ? Math.round((relationships.reduce((s, r) => s + r.relationship_months, 0) / relationships.length) * 10) / 10
      : 0;
  const churnRate = total > 0 ? Math.round((inactive.length / total) * 1000) / 10 : 0;
  const retentionRate = total > 0 ? Math.round((active.length / total) * 1000) / 10 : 0;

  return {
    total_clients: total,
    active_clients: active.length,
    inactive_clients: inactive.length,
    at_risk_clients: atRisk.length,
    renewals_next_60d: renewals.length,
    renewals_value_cents: renewals.reduce((s, c) => s + (Number(c.amount_cents) || 0), 0),
    cancelled_contracts: cancelled.length,
    cancellation_reasons: Array.from(reasonMap.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    avg_relationship_months: avgMonths,
    churn_rate_pct: churnRate,
    retention_rate_pct: retentionRate,
    mrr_cents: relationships.reduce((s, r) => s + r.mrr_cents, 0),
    by_stage: LIFECYCLE_STAGES.map((s) => ({
      stage: s.key,
      label: s.label,
      count: data.clients.filter((c) => c.lifecycle_stage === s.key).length,
    })),
  };
}

export interface CrmRecommendation {
  client_id: string;
  client_name: string;
  priority: "alta" | "media" | "baixa";
  action: string;
  reason: string;
  factors: string[];
  risk: ClientRelationship["churn_risk"];
  health_score: number;
}

/** Recomendações consultivas e explicáveis — nunca executam ações sobre clientes. */
export function buildRecommendations(
  data: CrmDataset,
  relationships: ClientRelationship[],
): CrmRecommendation[] {
  const byId = new Map(data.clients.map((c) => [c.id, c]));
  const out: CrmRecommendation[] = [];
  for (const r of relationships) {
    const client = byId.get(r.client_id);
    if (!client) continue;
    if (client.lifecycle_stage === "inativo") continue;
    if (r.churn_risk === "low" && r.overdue_cents === 0) continue;
    const priority: CrmRecommendation["priority"] =
      r.churn_risk === "high" ? "alta" : r.churn_risk === "medium" ? "media" : "baixa";
    out.push({
      client_id: r.client_id,
      client_name: client.name,
      priority,
      action: r.next_action,
      reason: r.next_action_reason,
      factors: r.churn_reasons.length > 0 ? r.churn_reasons : ["Indicadores dentro do esperado."],
      risk: r.churn_risk,
      health_score: r.health_score,
    });
  }
  const order = { alta: 0, media: 1, baixa: 2 } as const;
  return out.sort((a, b) => order[a.priority] - order[b.priority] || a.health_score - b.health_score);
}
