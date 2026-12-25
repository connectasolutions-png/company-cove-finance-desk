/**
 * Fase 52 — Regras puras do PIX robusto (sem I/O, testáveis).
 * Backoff exponencial, expiração configurável, taxas, antifraude e decisão de conciliação.
 */

export const PIX_EXPIRATION_OPTIONS = [15, 30, 60, 120, 1440] as const;
export const PIX_EXPIRATION_MIN = 5;
export const PIX_EXPIRATION_MAX = 1440;

export function normalizeExpirationMinutes(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return 30;
  return Math.max(PIX_EXPIRATION_MIN, Math.min(PIX_EXPIRATION_MAX, n));
}

/** Backoff exponencial em minutos: 1, 2, 4, 8, 16, 32, 60 (teto). */
export function backoffMinutes(attempts: number): number {
  const a = Math.max(0, Math.floor(Number(attempts) || 0));
  const raw = Math.pow(2, Math.min(a, 6));
  return Math.min(60, Math.max(1, raw));
}

export function nextCheckAt(attempts: number, now: Date = new Date()): string {
  return new Date(now.getTime() + backoffMinutes(attempts) * 60_000).toISOString();
}

/** Limite de tentativas de polling antes de marcar como falha definitiva. */
export const MAX_RECONCILE_ATTEMPTS = 12;

export interface MpPaymentSnapshot {
  status: string;
  status_detail: string;
  transaction_amount: number;
  currency_id: string;
  external_reference: string;
  collector_id: string;
  payment_method_id: string;
  fee_amount?: number | null;
  net_received_amount?: number | null;
  date_approved?: string | null;
  date_of_expiration?: string | null;
  payment_type_id?: string | null;
}

export type ReconcileDecision =
  | { kind: "confirm_paid"; nextStatus: "paid" }
  | { kind: "refunded"; nextStatus: "refunded" }
  | { kind: "cancelled"; nextStatus: "cancelled" }
  | { kind: "still_pending"; nextStatus: "pending" | "overdue" }
  | { kind: "divergent"; reason: string };

/**
 * Decide o que fazer com a resposta oficial do PSP.
 * Nunca confirma pagamento com dados incompletos ou divergentes.
 */
export function decideReconcile(params: {
  snapshot: Partial<MpPaymentSnapshot> | null;
  expectedAmountCents: number;
  expectedExternalRef: string;
  expectedCollectorId: string;
  dueDateIso?: string | null;
  now?: Date;
}): ReconcileDecision {
  const s = params.snapshot;
  if (!s || typeof s !== "object") {
    return { kind: "divergent", reason: "Resposta vazia do provedor." };
  }
  const status = String(s.status ?? "").toLowerCase();
  if (!status) {
    return { kind: "divergent", reason: "Status ausente na resposta do provedor." };
  }
  const method = String(s.payment_method_id ?? "").toLowerCase();
  if (method && method !== "pix") {
    return { kind: "divergent", reason: "Método de pagamento diferente de PIX." };
  }
  const currency = String(s.currency_id ?? "BRL").toUpperCase();
  if (currency !== "BRL") {
    return { kind: "divergent", reason: "Moeda divergente (esperado BRL)." };
  }
  const amountCents = Math.round(Number(s.transaction_amount ?? 0) * 100);
  if (status === "approved" || status === "refunded" || status === "charged_back") {
    if (amountCents !== params.expectedAmountCents) {
      return { kind: "divergent", reason: "Valor confirmado diverge do valor da cobrança." };
    }
    const extRef = String(s.external_reference ?? "");
    if (params.expectedExternalRef && extRef !== params.expectedExternalRef) {
      return { kind: "divergent", reason: "Referência externa divergente." };
    }
    const collector = String(s.collector_id ?? "").trim();
    if (!collector) {
      return { kind: "divergent", reason: "Pagamento sem collector_id." };
    }
    if (params.expectedCollectorId && collector !== params.expectedCollectorId) {
      return { kind: "divergent", reason: "Recebedor divergente da conta da empresa." };
    }
  }
  if (status === "approved") return { kind: "confirm_paid", nextStatus: "paid" };
  if (status === "refunded" || status === "charged_back") {
    return { kind: "refunded", nextStatus: "refunded" };
  }
  if (status === "cancelled" || status === "rejected") {
    return { kind: "cancelled", nextStatus: "cancelled" };
  }
  // pending / in_process / authorized / in_mediation
  const now = params.now ?? new Date();
  const due = params.dueDateIso ? String(params.dueDateIso).slice(0, 10) : "";
  const today = now.toISOString().slice(0, 10);
  return { kind: "still_pending", nextStatus: due && due < today ? "overdue" : "pending" };
}

/** Expiração local: nunca confundir com cancelamento bancário. */
export function isLocallyExpired(expiresAtIso: string | null | undefined, now: Date = new Date()): boolean {
  if (!expiresAtIso) return false;
  const t = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(t)) return false;
  return t <= now.getTime();
}

export interface FeeBreakdown {
  gross_cents: number;
  fee_cents: number;
  net_cents: number;
  effective_pct: number;
  source: "psp" | "estimate";
}

/**
 * Taxas: usa dados oficiais do PSP quando existirem; caso contrário marca como estimativa.
 * Nunca apresenta estimativa como valor efetivamente cobrado.
 */
export function computeFeeBreakdown(params: {
  grossCents: number;
  pspFeeCents?: number | null;
  pspNetCents?: number | null;
  estimatedPct?: number;
}): FeeBreakdown {
  const gross = Math.max(0, Math.round(Number(params.grossCents) || 0));
  const hasPspFee = params.pspFeeCents !== null && params.pspFeeCents !== undefined && Number.isFinite(Number(params.pspFeeCents));
  const hasPspNet = params.pspNetCents !== null && params.pspNetCents !== undefined && Number.isFinite(Number(params.pspNetCents));
  if (hasPspFee || hasPspNet) {
    const fee = hasPspFee
      ? Math.max(0, Math.round(Number(params.pspFeeCents)))
      : Math.max(0, gross - Math.round(Number(params.pspNetCents)));
    const net = hasPspNet ? Math.round(Number(params.pspNetCents)) : Math.max(0, gross - fee);
    return {
      gross_cents: gross,
      fee_cents: fee,
      net_cents: net,
      effective_pct: gross > 0 ? Number(((fee / gross) * 100).toFixed(2)) : 0,
      source: "psp",
    };
  }
  const pct = Number.isFinite(Number(params.estimatedPct)) ? Number(params.estimatedPct) : 0.99;
  const fee = Math.round((gross * pct) / 100);
  return {
    gross_cents: gross,
    fee_cents: fee,
    net_cents: Math.max(0, gross - fee),
    effective_pct: Number(pct.toFixed(2)),
    source: "estimate",
  };
}

export interface AntifraudSettings {
  enabled: boolean;
  maxChargesPerClientDay: number;
  maxAmountCentsPerClientDay: number;
  maxPixAttemptsPerHour: number;
}

export interface AntifraudContext {
  clientChargesToday: number;
  clientAmountCentsToday: number;
  pixAttemptsLastHour: number;
  chargeAmountCents: number;
  blocked: boolean;
  blockReason?: string;
}

export interface AntifraudVerdict {
  action: "allow" | "flag" | "block";
  ruleKey: string;
  severity: "info" | "warn" | "critical";
  message: string;
}

/** Avalia regras configuráveis. Nunca bloqueia de forma indiscriminada: só bloqueia em lista ou limite excedido. */
export function evaluateAntifraud(settings: AntifraudSettings, ctx: AntifraudContext): AntifraudVerdict {
  if (ctx.blocked) {
    return {
      action: "block",
      ruleKey: "blocklist",
      severity: "critical",
      message: ctx.blockReason || "Cliente em lista de bloqueio.",
    };
  }
  if (!settings.enabled) {
    return { action: "allow", ruleKey: "disabled", severity: "info", message: "Antifraude desativado." };
  }
  if (settings.maxChargesPerClientDay > 0 && ctx.clientChargesToday >= settings.maxChargesPerClientDay) {
    return {
      action: "block",
      ruleKey: "max_charges_per_client_day",
      severity: "critical",
      message: `Limite de ${settings.maxChargesPerClientDay} cobranças por cliente/dia atingido.`,
    };
  }
  if (
    settings.maxAmountCentsPerClientDay > 0 &&
    ctx.clientAmountCentsToday + ctx.chargeAmountCents > settings.maxAmountCentsPerClientDay
  ) {
    return {
      action: "block",
      ruleKey: "max_amount_per_client_day",
      severity: "critical",
      message: "Limite de valor por cliente no período excedido.",
    };
  }
  if (settings.maxPixAttemptsPerHour > 0 && ctx.pixAttemptsLastHour >= settings.maxPixAttemptsPerHour) {
    return {
      action: "block",
      ruleKey: "max_pix_attempts_per_hour",
      severity: "critical",
      message: `Limite de ${settings.maxPixAttemptsPerHour} emissões de PIX por hora atingido.`,
    };
  }
  if (settings.maxChargesPerClientDay > 0 && ctx.clientChargesToday >= Math.ceil(settings.maxChargesPerClientDay * 0.8)) {
    return {
      action: "flag",
      ruleKey: "near_charge_limit",
      severity: "warn",
      message: "Cliente próximo do limite diário de cobranças.",
    };
  }
  if (settings.maxPixAttemptsPerHour > 0 && ctx.pixAttemptsLastHour >= Math.ceil(settings.maxPixAttemptsPerHour * 0.8)) {
    return {
      action: "flag",
      ruleKey: "repeated_attempts",
      severity: "warn",
      message: "Tentativas repetidas de emissão de PIX detectadas.",
    };
  }
  return { action: "allow", ruleKey: "ok", severity: "info", message: "Sem anomalia detectada." };
}

export function canRegeneratePix(params: {
  allowRegeneration: boolean;
  regenerationCount: number;
  maxRegenerations: number;
  chargeStatus: string;
  hasActivePayment: boolean;
}): { allowed: boolean; reason: string } {
  if (params.chargeStatus === "paid") return { allowed: false, reason: "Cobrança já paga." };
  if (params.chargeStatus === "refunded") return { allowed: false, reason: "Cobrança estornada." };
  if (params.chargeStatus === "cancelled") return { allowed: false, reason: "Cobrança cancelada." };
  if (!params.allowRegeneration) return { allowed: false, reason: "Regeneração desativada nas configurações." };
  if (params.hasActivePayment) {
    return { allowed: false, reason: "Já existe um PIX ativo e não expirado para esta cobrança." };
  }
  if (params.regenerationCount >= params.maxRegenerations) {
    return { allowed: false, reason: `Limite de ${params.maxRegenerations} regenerações atingido.` };
  }
  return { allowed: true, reason: "Regeneração permitida." };
}
