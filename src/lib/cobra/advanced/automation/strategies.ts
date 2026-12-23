import type { SegmentKey } from "./segments";

export interface StrategyConfig {
  segment_key: SegmentKey;
  name: string;
  description: string;
  channels: string[];
  allowed_days: number[];
  allowed_start: string;
  allowed_end: string;
  min_interval_hours: number;
  max_contacts_per_charge: number;
  max_contacts_per_week: number;
  template_sequence: string[];
  requires_human_review: boolean;
  is_active: boolean;
}

export const DEFAULT_STRATEGIES: StrategyConfig[] = [
  {
    segment_key: "pontual",
    name: "Lembrete preventivo",
    description:
      "Cliente que paga em dia recebe apenas um lembrete antes do vencimento, sem cobrança após o vencimento.",
    channels: ["whatsapp"],
    allowed_days: [1, 2, 3, 4, 5],
    allowed_start: "09:00",
    allowed_end: "18:00",
    min_interval_hours: 48,
    max_contacts_per_charge: 1,
    max_contacts_per_week: 1,
    template_sequence: ["before_due"],
    requires_human_review: false,
    is_active: true,
  },
  {
    segment_key: "ocasionais",
    name: "Comunicação antecipada e amigável",
    description:
      "Cliente com atrasos ocasionais recebe lembrete antecipado, aviso no vencimento e um acompanhamento amigável.",
    channels: ["whatsapp"],
    allowed_days: [1, 2, 3, 4, 5],
    allowed_start: "09:00",
    allowed_end: "18:00",
    min_interval_hours: 24,
    max_contacts_per_charge: 3,
    max_contacts_per_week: 2,
    template_sequence: ["before_due", "on_due", "after_due"],
    requires_human_review: false,
    is_active: true,
  },
  {
    segment_key: "recorrentes",
    name: "Sequência de acompanhamento",
    description:
      "Cliente com atrasos recorrentes recebe uma sequência completa de acompanhamento, respeitando intervalo mínimo e limite semanal.",
    channels: ["whatsapp"],
    allowed_days: [1, 2, 3, 4, 5],
    allowed_start: "09:00",
    allowed_end: "17:00",
    min_interval_hours: 24,
    max_contacts_per_charge: 4,
    max_contacts_per_week: 3,
    template_sequence: ["before_due", "on_due", "after_due", "second_overdue"],
    requires_human_review: false,
    is_active: true,
  },
  {
    segment_key: "divida_elevada",
    name: "Priorização para análise humana",
    description:
      "Cliente com dívida elevada é priorizado para análise humana: a automação não envia sequência e a negociação é conduzida por uma pessoa.",
    channels: ["whatsapp"],
    allowed_days: [1, 2, 3, 4, 5],
    allowed_start: "09:00",
    allowed_end: "17:00",
    min_interval_hours: 72,
    max_contacts_per_charge: 1,
    max_contacts_per_week: 1,
    template_sequence: ["after_due"],
    requires_human_review: true,
    is_active: true,
  },
  {
    segment_key: "sem_historico",
    name: "Primeiro contato",
    description:
      "Cliente sem histórico de pagamento recebe apenas lembrete antes do vencimento e no dia do vencimento.",
    channels: ["whatsapp"],
    allowed_days: [1, 2, 3, 4, 5],
    allowed_start: "09:00",
    allowed_end: "18:00",
    min_interval_hours: 24,
    max_contacts_per_charge: 2,
    max_contacts_per_week: 2,
    template_sequence: ["before_due", "on_due"],
    requires_human_review: false,
    is_active: true,
  },
];

export function normalizeStrategy(raw: Record<string, unknown>): StrategyConfig {
  const segment = String(raw.segment_key ?? "ocasionais") as SegmentKey;
  const fallback =
    DEFAULT_STRATEGIES.find((s) => s.segment_key === segment) ?? DEFAULT_STRATEGIES[1]!;
  const days = Array.isArray(raw.allowed_days)
    ? (raw.allowed_days as unknown[])
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    : fallback.allowed_days;
  const seq = Array.isArray(raw.template_sequence)
    ? (raw.template_sequence as unknown[]).map((t) => String(t)).filter(Boolean)
    : fallback.template_sequence;
  const channels = Array.isArray(raw.channels)
    ? (raw.channels as unknown[]).map((c) => String(c)).filter(Boolean)
    : fallback.channels;
  const time = (v: unknown, fb: string) =>
    typeof v === "string" && /^\d{2}:\d{2}$/.test(v) ? v : fb;
  return {
    segment_key: segment,
    name: String(raw.name ?? fallback.name).slice(0, 120) || fallback.name,
    description: String(raw.description ?? fallback.description).slice(0, 600),
    channels: channels.length > 0 ? channels : fallback.channels,
    allowed_days: days.length > 0 ? days : fallback.allowed_days,
    allowed_start: time(raw.allowed_start, fallback.allowed_start),
    allowed_end: time(raw.allowed_end, fallback.allowed_end),
    min_interval_hours: Math.max(
      0,
      Math.min(720, Math.round(Number(raw.min_interval_hours ?? fallback.min_interval_hours)) || 0),
    ),
    max_contacts_per_charge: Math.max(
      0,
      Math.min(30, Math.round(Number(raw.max_contacts_per_charge ?? fallback.max_contacts_per_charge)) || 0),
    ),
    max_contacts_per_week: Math.max(
      0,
      Math.min(30, Math.round(Number(raw.max_contacts_per_week ?? fallback.max_contacts_per_week)) || 0),
    ),
    template_sequence: seq.length > 0 ? seq : fallback.template_sequence,
    requires_human_review: raw.requires_human_review === true,
    is_active: raw.is_active !== false,
  };
}

const BRASILIA_OFFSET_MS = 3 * 60 * 60 * 1000;

function brasiliaParts(now: Date) {
  const d = new Date(now.getTime() - BRASILIA_OFFSET_MS);
  return {
    weekday: d.getUTCDay(),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
    dateIso: d.toISOString().slice(0, 10),
  };
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((v) => Number(v) || 0);
  return (h || 0) * 60 + (m || 0);
}

/** Próximo instante permitido pela estratégia (horário de Brasília, UTC-3). */
export function nextAllowedMoment(strategy: StrategyConfig, now: Date): string {
  const start = toMinutes(strategy.allowed_start);
  const end = toMinutes(strategy.allowed_end);
  const days = strategy.allowed_days.length > 0 ? strategy.allowed_days : [1, 2, 3, 4, 5];
  const parts = brasiliaParts(now);
  if (days.includes(parts.weekday) && parts.minutes >= start && parts.minutes < end) {
    return now.toISOString();
  }
  for (let offset = 0; offset <= 14; offset += 1) {
    const candidateDay = new Date(now.getTime() - BRASILIA_OFFSET_MS + offset * 86400000);
    const weekday = candidateDay.getUTCDay();
    if (!days.includes(weekday)) continue;
    const dateIso = candidateDay.toISOString().slice(0, 10);
    const candidateMinutes = offset === 0 ? Math.max(start, parts.minutes) : start;
    if (offset === 0 && parts.minutes >= end) continue;
    const utcMs = Date.parse(`${dateIso}T00:00:00Z`) + candidateMinutes * 60000 + BRASILIA_OFFSET_MS;
    if (utcMs > now.getTime()) return new Date(utcMs).toISOString();
  }
  return new Date(now.getTime() + 86400000).toISOString();
}

export interface ContactGuardInput {
  strategy: StrategyConfig | null;
  now: Date;
  lastContactAt: string | null;
  contactsForCharge: number;
  contactsLastWeek: number;
  clientOptOut: boolean;
  clientConsent: boolean;
  chargeStatus: string;
  automationPaused: boolean;
  autoSendEnabled: boolean;
  requiresPortalLink: boolean;
  hasPortalLink: boolean;
}

export interface ContactGuardResult {
  allowed: boolean;
  action: "send" | "reschedule" | "skip";
  reasons: string[];
  nextAllowedAt: string | null;
}

/**
 * Avalia todas as proteções antes de qualquer contato de cobrança.
 * Nunca envia para cobrança paga/cancelada, cliente sem consentimento,
 * automação pausada/desligada, fora da janela permitida ou acima dos limites.
 */
export function evaluateContactGuard(input: ContactGuardInput): ContactGuardResult {
  const reasons: string[] = [];
  if (input.automationPaused) reasons.push("Automação pausada pelo responsável.");
  if (!input.autoSendEnabled) reasons.push("Envio automático desativado nas configurações da empresa.");
  if (input.chargeStatus === "paid" || input.chargeStatus === "cancelled" || input.chargeStatus === "refunded") {
    reasons.push("Cobrança paga ou cancelada.");
  }
  if (input.clientOptOut) reasons.push("Cliente solicitou não receber mensagens (opt-out).");
  if (!input.clientConsent) reasons.push("Cliente sem consentimento registrado para contato.");
  if (input.requiresPortalLink && !input.hasPortalLink) {
    reasons.push("Link individual do Portal do Cliente indisponível.");
  }
  if (reasons.length > 0) {
    return { allowed: false, action: "skip", reasons, nextAllowedAt: null };
  }

  const strategy = input.strategy;
  if (!strategy || !strategy.is_active) {
    return { allowed: true, action: "send", reasons: [], nextAllowedAt: null };
  }
  if (strategy.requires_human_review) {
    return {
      allowed: false,
      action: "skip",
      reasons: ["Estratégia do segmento exige análise humana antes do contato."],
      nextAllowedAt: null,
    };
  }
  if (strategy.max_contacts_per_charge > 0 && input.contactsForCharge >= strategy.max_contacts_per_charge) {
    return {
      allowed: false,
      action: "skip",
      reasons: [
        `Limite de ${strategy.max_contacts_per_charge} contato(s) por cobrança atingido para este segmento.`,
      ],
      nextAllowedAt: null,
    };
  }
  if (strategy.max_contacts_per_week > 0 && input.contactsLastWeek >= strategy.max_contacts_per_week) {
    return {
      allowed: false,
      action: "reschedule",
      reasons: [
        `Limite de ${strategy.max_contacts_per_week} contato(s) por semana atingido para este segmento.`,
      ],
      nextAllowedAt: nextAllowedMoment(strategy, new Date(input.now.getTime() + 86400000)),
    };
  }
  if (input.lastContactAt && strategy.min_interval_hours > 0) {
    const elapsedHours = (input.now.getTime() - Date.parse(input.lastContactAt)) / 3600000;
    if (Number.isFinite(elapsedHours) && elapsedHours < strategy.min_interval_hours) {
      const next = new Date(
        Date.parse(input.lastContactAt) + strategy.min_interval_hours * 3600000,
      );
      return {
        allowed: false,
        action: "reschedule",
        reasons: [
          `Intervalo mínimo de ${strategy.min_interval_hours}h entre contatos não respeitado.`,
        ],
        nextAllowedAt: nextAllowedMoment(strategy, next),
      };
    }
  }
  const parts = brasiliaParts(input.now);
  const start = toMinutes(strategy.allowed_start);
  const end = toMinutes(strategy.allowed_end);
  if (!strategy.allowed_days.includes(parts.weekday) || parts.minutes < start || parts.minutes >= end) {
    return {
      allowed: false,
      action: "reschedule",
      reasons: [
        `Fora da janela permitida (${strategy.allowed_start}–${strategy.allowed_end}, dias ${strategy.allowed_days.join(",")}).`,
      ],
      nextAllowedAt: nextAllowedMoment(strategy, input.now),
    };
  }
  return { allowed: true, action: "send", reasons: [], nextAllowedAt: null };
}
