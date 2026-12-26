import type { IntelData } from "../intelligence/data.server";
import type { ClientSegment, SegmentKey } from "./segments";
import type { StrategyConfig } from "./strategies";

export type RecoveryPotential = "alta" | "media" | "baixa" | "indefinida";

export interface RecoveryRecommendation {
  client_id: string;
  client_name: string;
  segment: SegmentKey;
  segment_label: string;
  priority_score: number;
  priority_label: string;
  needs_attention: boolean;
  attention_reasons: string[];
  recovery_potential: RecoveryPotential;
  recovery_potential_label: string;
  recovery_probability_pct: number | null;
  best_contact: {
    weekday: string;
    window: string;
    basis: string;
  };
  strategy: {
    segment: SegmentKey;
    name: string;
    channels: string[];
    template_sequence: string[];
    requires_human_review: boolean;
    rationale: string;
  };
  negotiation_priority: number;
  explanation: string[];
  disclaimer: string;
}

const WEEKDAYS = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

const POTENTIAL_LABELS: Record<RecoveryPotential, string> = {
  alta: "Alta possibilidade de recuperação",
  media: "Possibilidade moderada de recuperação",
  baixa: "Baixa possibilidade de recuperação",
  indefinida: "Dados insuficientes para estimar",
};

function weekdayOf(iso: string): number {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? -1 : d.getUTCDay();
}

/**
 * Recomendações explicáveis de recuperação. Nenhuma recomendação envia mensagem,
 * altera cobrança ou negocia valores: apenas orienta a decisão humana.
 */
export function buildRecoveryRecommendations(
  data: IntelData,
  segments: ClientSegment[],
  strategies: StrategyConfig[],
  _today: string,
): RecoveryRecommendation[] {
  const strategyBySegment = new Map(strategies.map((s) => [s.segment_key, s]));

  // Dia da semana em que os pagamentos foram confirmados (histórico real da empresa).
  const weekdayCounts = new Array<number>(7).fill(0);
  let paidSamples = 0;
  for (const c of data.charges) {
    if (c.status !== "paid" || !c.paid_at) continue;
    const wd = weekdayOf(c.paid_at);
    if (wd >= 0) {
      weekdayCounts[wd] += 1;
      paidSamples += 1;
    }
  }
  let bestWeekday = -1;
  let bestWeekdayCount = 0;
  for (let i = 0; i < 7; i += 1) {
    if (weekdayCounts[i]! > bestWeekdayCount) {
      bestWeekday = i;
      bestWeekdayCount = weekdayCounts[i]!;
    }
  }

  const out: RecoveryRecommendation[] = [];
  for (const seg of segments) {
    const strategy = strategyBySegment.get(seg.segment) ?? null;
    const window = strategy
      ? `${strategy.allowed_start}–${strategy.allowed_end}`
      : "09:00–18:00";
    const weekday =
      bestWeekday >= 0 && paidSamples >= 3
        ? WEEKDAYS[bestWeekday]!
        : "terça a quinta-feira";
    const basis =
      bestWeekday >= 0 && paidSamples >= 3
        ? `${bestWeekdayCount} de ${paidSamples} pagamento(s) confirmado(s) neste dia da semana (histórico da empresa).`
        : "Sem amostra suficiente de pagamentos; sugestão baseada na janela permitida pela estratégia.";

    const lateEvents = seg.paid_late + seg.overdue_count;
    const historicalRecovery =
      lateEvents > 0 ? seg.paid_late / lateEvents : seg.charges_total > 0 ? 1 : 0;
    const hasHistory = seg.charges_total > 0;

    let potential: RecoveryPotential;
    let probability: number | null;
    if (!hasHistory) {
      potential = "indefinida";
      probability = null;
    } else {
      const base = historicalRecovery * 70 + (1 - seg.risk_score / 100) * 30;
      probability = Math.round(Math.max(0, Math.min(100, base)));
      potential = probability >= 65 ? "alta" : probability >= 35 ? "media" : "baixa";
    }

    const attentionReasons: string[] = [];
    if (seg.overdue_cents > 0) attentionReasons.push("Possui cobrança vencida em aberto.");
    if (seg.risk_level === "high") attentionReasons.push("Classificação de risco alto.");
    if (seg.risk_level === "attention") attentionReasons.push("Classificação de risco atenção.");
    if (seg.segment === "divida_elevada") attentionReasons.push("Dívida elevada: priorizar análise humana.");
    if (seg.overdue_count >= 2) attentionReasons.push(`${seg.overdue_count} cobranças vencidas.`);
    if (seg.avg_delay_days >= 15) attentionReasons.push(`Atraso médio de ${seg.avg_delay_days} dias.`);

    const explanation: string[] = [
      `Segmento: ${seg.segment_label}.`,
      `Prioridade calculada ${seg.priority_score}/100 a partir de valor vencido, risco, tempo de atraso e recorrência.`,
    ];
    if (hasHistory) {
      explanation.push(
        `Recuperação histórica: ${seg.paid_late} de ${lateEvents} cobrança(s) atrasada(s) foram pagas (${Math.round(historicalRecovery * 100)}%).`,
      );
    } else {
      explanation.push("Sem histórico de cobranças para estimar recuperação.");
    }
    explanation.push(
      strategy
        ? `Estratégia sugerida: ${strategy.name} — sequência ${strategy.template_sequence.join(" → ")}.`
        : "Nenhuma estratégia configurada para o segmento; usar configuração padrão.",
    );
    if (strategy?.requires_human_review) {
      explanation.push("A estratégia exige revisão humana: nenhum contato automático será feito.");
    }

    out.push({
      client_id: seg.client_id,
      client_name: seg.client_name,
      segment: seg.segment,
      segment_label: seg.segment_label,
      priority_score: seg.priority_score,
      priority_label:
        seg.priority_score >= 70 ? "Alta" : seg.priority_score >= 40 ? "Média" : "Baixa",
      needs_attention: attentionReasons.length > 0,
      attention_reasons: attentionReasons,
      recovery_potential: potential,
      recovery_potential_label: POTENTIAL_LABELS[potential],
      recovery_probability_pct: probability,
      best_contact: { weekday, window, basis },
      strategy: {
        segment: seg.segment,
        name: strategy?.name ?? "Padrão",
        channels: strategy?.channels ?? ["whatsapp"],
        template_sequence: strategy?.template_sequence ?? ["before_due", "on_due"],
        requires_human_review: strategy?.requires_human_review === true,
        rationale: strategy?.description ?? "Estratégia padrão da régua de cobrança.",
      },
      negotiation_priority: seg.priority_score,
      explanation,
      disclaimer:
        "Recomendação consultiva baseada apenas em dados de pagamento da própria empresa. Não envia mensagens, não altera cobranças e não negocia valores.",
    });
  }

  return out.sort((a, b) => b.priority_score - a.priority_score);
}

export function recoverySummary(recommendations: RecoveryRecommendation[], today: string) {
  const attention = recommendations.filter((r) => r.needs_attention).length;
  const high = recommendations.filter((r) => r.recovery_potential === "alta").length;
  const medium = recommendations.filter((r) => r.recovery_potential === "media").length;
  const low = recommendations.filter((r) => r.recovery_potential === "baixa").length;
  const undefinedCount = recommendations.filter((r) => r.recovery_potential === "indefinida").length;
  return {
    clients: recommendations.length,
    needs_attention: attention,
    high_potential: high,
    medium_potential: medium,
    low_potential: low,
    undefined_potential: undefinedCount,
    generated_for: today,
  };
}
