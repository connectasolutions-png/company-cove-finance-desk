/**
 * Etapa 62 — Regras puras (sem banco) da arquitetura White Label, cobrança inteligente
 * e centro de comando executivo. Compartilhadas entre servidor e testes.
 */

export interface WlModuleDef {
  key: string;
  label: string;
  feature: string;
  description: string;
}

export const WL_MODULES: WlModuleDef[] = [
  { key: "financial_intelligence", label: "Inteligência financeira", feature: "int_ai", description: "Indicadores, previsões e análises financeiras." },
  { key: "predictive", label: "Inteligência preditiva", feature: "int_ai", description: "Projeções de fluxo de caixa, sazonalidade e riscos." },
  { key: "smart_collection", label: "Cobrança inteligente", feature: "col_recovery", description: "Régua inteligente, priorização e recuperação de recebíveis." },
  { key: "financial_command", label: "Centro de comando financeiro", feature: "fin_dashboard", description: "Visão executiva consolidada e relatórios." },
  { key: "bank_reconciliation", label: "Conciliação bancária", feature: "fin_reconciliation", description: "Importação CNAB/OFX/CSV e conciliação." },
  { key: "open_finance", label: "Open Finance", feature: "int_external", description: "Consentimentos e sincronização bancária." },
  { key: "erp_integrations", label: "Integrações ERP", feature: "int_external", description: "Conectores ERP e filas de sincronização." },
  { key: "fiscal_integrations", label: "Integrações fiscais", feature: "fin_receipts", description: "Emissão fiscal e certificado digital." },
  { key: "automation", label: "Automação", feature: "col_dunning", description: "Réguas, campanhas e recuperação automática." },
  { key: "advanced_reports", label: "Relatórios avançados", feature: "fin_reports_advanced", description: "Relatórios gerenciais e exportações." },
  { key: "ai", label: "Inteligência artificial", feature: "int_ai", description: "Gateway de IA, limites e consumo." },
  { key: "communication", label: "Comunicação", feature: "col_notifications", description: "WhatsApp, e-mail e notificações." },
  { key: "contracts", label: "Gestão de contratos", feature: "col_contracts", description: "Contratos, documentos e recorrência." },
  { key: "recurrence", label: "Recorrência", feature: "col_recurrence", description: "Cobranças recorrentes e PIX automático." },
  { key: "negotiations", label: "Negociação de débitos", feature: "col_negotiations", description: "Acordos, parcelamentos e descontos autorizados." },
  { key: "portal", label: "Portal do cliente", feature: "portal_basic", description: "Autoatendimento do cliente final." },
];

export const WL_MODULE_KEYS = WL_MODULES.map((m) => m.key);

export type AccessLevel = "global_admin" | "white_label_owner" | "white_label_admin" | "client";

export function isManagerLevel(level: AccessLevel): boolean {
  return level === "global_admin" || level === "white_label_owner" || level === "white_label_admin";
}

/** Nível 3 (cliente final) nunca acessa configurações administrativas, mesmo com URL/API direta. */
export function canAccessAdminArea(level: AccessLevel): boolean {
  return isManagerLevel(level);
}

/** Um módulo só pode ser liberado para empresa cliente se estiver ativo no portfólio do comprador. */
export function canGrantModuleToWorkspace(params: {
  licenseActive: boolean;
  licenseAllows: boolean;
  partnerEnabled: boolean;
}): { allowed: boolean; reason: string } {
  if (!params.licenseActive) return { allowed: false, reason: "Licença White Label inativa ou suspensa." };
  if (!params.licenseAllows) return { allowed: false, reason: "Módulo não incluído na licença contratada." };
  if (!params.partnerEnabled) return { allowed: false, reason: "Módulo desativado pelo proprietário White Label." };
  return { allowed: true, reason: "Disponível." };
}

export interface CollectionIntelSettings {
  classification: { attention_days: number; high_days: number; critical_days: number };
  dunning: {
    before_due_days: number[];
    on_due: boolean;
    after_due_days: number[];
    last_attempt_day: number;
    negotiation_day: number;
    send_window_start: number;
    send_window_end: number;
    max_attempts_per_charge: number;
    respect_opt_out: boolean;
  };
  negotiation: { max_discount_pct: number; max_installments: number; min_installment_cents: number; allow_ai_discount: boolean };
  channels: { whatsapp: boolean; email: boolean; sms: boolean };
  ai: { enabled: boolean; prioritize: boolean };
}

export const DEFAULT_COLLECTION_SETTINGS: CollectionIntelSettings = {
  classification: { attention_days: 3, high_days: 15, critical_days: 30 },
  dunning: {
    before_due_days: [3, 1],
    on_due: true,
    after_due_days: [1, 3, 7, 15],
    last_attempt_day: 21,
    negotiation_day: 30,
    send_window_start: 8,
    send_window_end: 18,
    max_attempts_per_charge: 6,
    respect_opt_out: true,
  },
  negotiation: { max_discount_pct: 20, max_installments: 6, min_installment_cents: 5000, allow_ai_discount: false },
  channels: { whatsapp: true, email: true, sms: false },
  ai: { enabled: false, prioritize: true },
};

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeCollectionSettings(raw: unknown): CollectionIntelSettings {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const cls = (src["classification"] as Record<string, unknown>) ?? {};
  const dun = (src["dunning"] as Record<string, unknown>) ?? {};
  const neg = (src["negotiation"] as Record<string, unknown>) ?? {};
  const ch = (src["channels"] as Record<string, unknown>) ?? {};
  const ai = (src["ai"] as Record<string, unknown>) ?? {};
  const arr = (v: unknown, fallback: number[]) =>
    Array.isArray(v)
      ? v
          .map((n) => Math.max(0, Math.min(120, Math.round(Number(n)))))
          .filter((n) => Number.isFinite(n))
          .slice(0, 12)
      : fallback;
  return {
    classification: {
      attention_days: clampInt(cls["attention_days"], 1, 60, DEFAULT_COLLECTION_SETTINGS.classification.attention_days),
      high_days: clampInt(cls["high_days"], 1, 120, DEFAULT_COLLECTION_SETTINGS.classification.high_days),
      critical_days: clampInt(cls["critical_days"], 1, 240, DEFAULT_COLLECTION_SETTINGS.classification.critical_days),
    },
    dunning: {
      before_due_days: arr(dun["before_due_days"], DEFAULT_COLLECTION_SETTINGS.dunning.before_due_days),
      on_due: dun["on_due"] !== false,
      after_due_days: arr(dun["after_due_days"], DEFAULT_COLLECTION_SETTINGS.dunning.after_due_days),
      last_attempt_day: clampInt(dun["last_attempt_day"], 1, 180, DEFAULT_COLLECTION_SETTINGS.dunning.last_attempt_day),
      negotiation_day: clampInt(dun["negotiation_day"], 1, 240, DEFAULT_COLLECTION_SETTINGS.dunning.negotiation_day),
      send_window_start: clampInt(dun["send_window_start"], 0, 23, DEFAULT_COLLECTION_SETTINGS.dunning.send_window_start),
      send_window_end: clampInt(dun["send_window_end"], 1, 24, DEFAULT_COLLECTION_SETTINGS.dunning.send_window_end),
      max_attempts_per_charge: clampInt(dun["max_attempts_per_charge"], 1, 20, DEFAULT_COLLECTION_SETTINGS.dunning.max_attempts_per_charge),
      respect_opt_out: dun["respect_opt_out"] !== false,
    },
    negotiation: {
      max_discount_pct: clampInt(neg["max_discount_pct"], 0, 100, DEFAULT_COLLECTION_SETTINGS.negotiation.max_discount_pct),
      max_installments: clampInt(neg["max_installments"], 1, 24, DEFAULT_COLLECTION_SETTINGS.negotiation.max_installments),
      min_installment_cents: clampInt(neg["min_installment_cents"], 0, 10_000_000, DEFAULT_COLLECTION_SETTINGS.negotiation.min_installment_cents),
      allow_ai_discount: neg["allow_ai_discount"] === true,
    },
    channels: {
      whatsapp: ch["whatsapp"] !== false,
      email: ch["email"] !== false,
      sms: ch["sms"] === true,
    },
    ai: { enabled: ai["enabled"] === true, prioritize: ai["prioritize"] !== false },
  };
}

export function classifyOverdue(
  daysOverdue: number,
  s: CollectionIntelSettings,
): { level: string; label: string; priority: number } {
  if (daysOverdue >= s.classification.critical_days) return { level: "critical", label: "Crítico", priority: 4 };
  if (daysOverdue >= s.classification.high_days) return { level: "high", label: "Alto", priority: 3 };
  if (daysOverdue >= s.classification.attention_days) return { level: "attention", label: "Atenção", priority: 2 };
  if (daysOverdue > 0) return { level: "mild", label: "Leve", priority: 1 };
  return { level: "current", label: "Em dia", priority: 0 };
}

export function validateNegotiationLimits(params: {
  openCents: number;
  discountPct: number;
  installments: number;
  settings: CollectionIntelSettings;
}): { allowed: boolean; errors: string[]; total_cents: number; installment_cents: number } {
  const { openCents, discountPct, installments, settings } = params;
  const errors: string[] = [];
  if (discountPct > settings.negotiation.max_discount_pct) {
    errors.push(`Desconto de ${discountPct}% excede o limite autorizado de ${settings.negotiation.max_discount_pct}%.`);
  }
  if (installments > settings.negotiation.max_installments) {
    errors.push(`Parcelamento em ${installments}x excede o máximo de ${settings.negotiation.max_installments}x.`);
  }
  const total = Math.round(openCents * (1 - Math.min(100, Math.max(0, discountPct)) / 100));
  const installment = installments > 0 ? Math.round(total / installments) : total;
  if (settings.negotiation.min_installment_cents > 0 && installment < settings.negotiation.min_installment_cents) {
    errors.push(`Parcela de R$ ${(installment / 100).toFixed(2)} abaixo do mínimo permitido.`);
  }
  return { allowed: errors.length === 0, errors, total_cents: total, installment_cents: installment };
}

export function growthPct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function resolveExecutivePeriod(
  preset: string,
  today: string,
  customFrom?: string | null,
  customTo?: string | null,
): { from: string; to: string; label: string } {
  const addDays = (iso: string, days: number) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const addMonths = (iso: string, months: number) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + months);
    return d.toISOString().slice(0, 10);
  };
  if (preset === "custom" && customFrom && customTo) {
    return { from: customFrom, to: customTo, label: "Período personalizado" };
  }
  const d = new Date(`${today}T12:00:00Z`);
  if (preset === "today") return { from: today, to: today, label: "Hoje" };
  if (preset === "week") {
    const dow = d.getUTCDay();
    return { from: addDays(today, -dow), to: today, label: "Semana atual" };
  }
  if (preset === "prev_month") {
    const first = `${addMonths(`${today.slice(0, 7)}-01`, -1).slice(0, 7)}-01`;
    const last = addDays(`${today.slice(0, 7)}-01`, -1);
    return { from: first, to: last, label: "Mês anterior" };
  }
  if (preset === "quarter") {
    const q = Math.floor(d.getUTCMonth() / 3);
    const start = `${d.getUTCFullYear()}-${String(q * 3 + 1).padStart(2, "0")}-01`;
    return { from: start, to: today, label: "Trimestre" };
  }
  if (preset === "year") return { from: `${d.getUTCFullYear()}-01-01`, to: today, label: "Ano" };
  return { from: `${today.slice(0, 7)}-01`, to: today, label: "Mês atual" };
}
