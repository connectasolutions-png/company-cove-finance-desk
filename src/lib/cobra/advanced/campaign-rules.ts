/**
 * Etapa 49 — Regras puras de campanhas promocionais, descontos por plano e programa de indicação.
 * Sem dependências de servidor: usadas pelo backend, pelos componentes e pelos testes.
 */
import { OFFICIAL_PLANS } from "@/lib/plans";

export type CampaignStatus = "draft" | "scheduled" | "active" | "paused" | "ended";
export type DiscountType = "percent" | "fixed";
export type RewardModel =
  | "next_invoice_percent"
  | "fixed_credit"
  | "tiered_period"
  | "progressive";
export type ReferralLifecycle =
  | "visitor_identified"
  | "signup_started"
  | "purchase_pending"
  | "awaiting_confirmation"
  | "approved"
  | "reward_released"
  | "rejected"
  | "cancelled"
  | "refunded";
export type BenefitType =
  | "campaign"
  | "referral_new_customer"
  | "referral_reward"
  | "manual_coupon"
  | "partner_offer"
  | "none";

export const CAMPAIGN_STATUS_LABEL: Record<CampaignStatus, string> = {
  draft: "Rascunho",
  scheduled: "Programada",
  active: "Ativa",
  paused: "Pausada",
  ended: "Encerrada",
};

export const REWARD_MODEL_LABEL: Record<RewardModel, string> = {
  next_invoice_percent: "Modelo A — Desconto na próxima mensalidade",
  fixed_credit: "Modelo B — Valor fixo de crédito promocional",
  tiered_period: "Modelo C — Percentual por período",
  progressive: "Modelo D — Desconto progressivo por metas",
};

export const LIFECYCLE_LABEL: Record<ReferralLifecycle, string> = {
  visitor_identified: "Visitante identificado",
  signup_started: "Cadastro iniciado",
  purchase_pending: "Compra pendente",
  awaiting_confirmation: "Aguardando confirmação",
  approved: "Aprovada",
  reward_released: "Recompensa liberada",
  rejected: "Recusada",
  cancelled: "Cancelada",
  refunded: "Estornada",
};

export const BENEFIT_TYPE_LABEL: Record<BenefitType, string> = {
  campaign: "Campanha promocional",
  referral_new_customer: "Desconto de indicação (novo cliente)",
  referral_reward: "Recompensa de indicação (indicador)",
  manual_coupon: "Cupom promocional manual",
  partner_offer: "Oferta de parceiro/revenda",
  none: "Sem desconto",
};

export interface ProgressiveTier {
  referrals: number;
  percent: number;
}

export interface PlanDiscountRule {
  plan_slug: string;
  participates: boolean;
  discount_type: DiscountType;
  discount_value: number;
  promo_text: string;
}

export interface PlanPriceResult {
  planSlug: string;
  originalCents: number;
  finalCents: number;
  discountCents: number;
  savedPct: number;
  label: string;
  eligible: boolean;
}

export function sanitizeColor(raw: unknown, fallback = "#2563eb"): string {
  const value = String(raw ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

export function sanitizeUrl(raw: unknown): string {
  const value = String(raw ?? "").trim().slice(0, 500);
  if (!value) return "";
  if (value.startsWith("/")) return value.replace(/[<>"]/g, "");
  if (/^https:\/\//i.test(value)) return value;
  return "";
}

export function clampPct(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
}

export function nonNegativeInt(raw: unknown): number {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function officialPlanPriceCents(slug: string): number {
  return OFFICIAL_PLANS.find((p) => p.slug === slug)?.priceCents ?? 0;
}

export function officialPlanBillingType(slug: string): string {
  return OFFICIAL_PLANS.find((p) => p.slug === slug)?.billingType ?? "monthly";
}

/**
 * Calcula o desconto de uma regra sobre o preço oficial do plano.
 * Nunca zera a cobrança: o valor final mínimo é R$ 1,00 quando o preço original é maior que R$ 1,00.
 */
export function computePlanDiscount(
  originalCents: number,
  type: DiscountType,
  value: number,
): { discountCents: number; finalCents: number; savedPct: number } {
  const base = Math.max(0, Math.round(originalCents));
  if (base <= 0) return { discountCents: 0, finalCents: 0, savedPct: 0 };
  let discount =
    type === "percent"
      ? Math.floor((base * clampPct(value)) / 100)
      : Math.max(0, Math.round(Number(value) || 0));
  const minFinal = base > 100 ? 100 : base;
  discount = Math.max(0, Math.min(discount, base - minFinal));
  const finalCents = base - discount;
  const savedPct = base > 0 ? Math.round((discount / base) * 10000) / 100 : 0;
  return { discountCents: discount, finalCents, savedPct };
}

export function discountLabel(type: DiscountType, value: number): string {
  if (type === "percent") return `${clampPct(value)}% OFF`;
  const cents = nonNegativeInt(value);
  return `${(cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} OFF`;
}

export function evaluatePlanRule(rule: PlanDiscountRule): PlanPriceResult {
  const originalCents = officialPlanPriceCents(rule.plan_slug);
  const billing = officialPlanBillingType(rule.plan_slug);
  const eligible =
    rule.participates && originalCents > 0 && billing !== "trial" && nonNegativeInt(rule.discount_value) > 0;
  if (!eligible) {
    return {
      planSlug: rule.plan_slug,
      originalCents,
      finalCents: originalCents,
      discountCents: 0,
      savedPct: 0,
      label: "",
      eligible: false,
    };
  }
  const calc = computePlanDiscount(originalCents, rule.discount_type, rule.discount_value);
  return {
    planSlug: rule.plan_slug,
    originalCents,
    finalCents: calc.finalCents,
    discountCents: calc.discountCents,
    savedPct: calc.savedPct,
    label: discountLabel(rule.discount_type, rule.discount_value),
    eligible: calc.discountCents > 0,
  };
}

export interface CampaignWindow {
  status: CampaignStatus;
  starts_at?: string | null;
  ends_at?: string | null;
}

/** Status efetivo considerando a janela de datas (programada/ativa/encerrada). */
export function effectiveCampaignStatus(campaign: CampaignWindow, now = new Date()): CampaignStatus {
  if (campaign.status === "draft" || campaign.status === "paused" || campaign.status === "ended") {
    return campaign.status;
  }
  const t = now.getTime();
  const start = campaign.starts_at ? new Date(campaign.starts_at).getTime() : null;
  const end = campaign.ends_at ? new Date(campaign.ends_at).getTime() : null;
  if (end !== null && Number.isFinite(end) && t > end) return "ended";
  if (start !== null && Number.isFinite(start) && t < start) return "scheduled";
  return "active";
}

export function isCampaignLive(campaign: CampaignWindow, now = new Date()): boolean {
  return effectiveCampaignStatus(campaign, now) === "active";
}

export function daysRemaining(endsAt: string | null | undefined, now = new Date()): number | null {
  if (!endsAt) return null;
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(end)) return null;
  return Math.max(0, Math.ceil((end - now.getTime()) / 86400000));
}

export function parseProgressiveTiers(raw: unknown): ProgressiveTier[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: ProgressiveTier[] = [];
  for (const item of list) {
    const rec = (item ?? {}) as Record<string, unknown>;
    const referrals = nonNegativeInt(rec["referrals"]);
    const percent = clampPct(rec["percent"]);
    if (referrals > 0 && percent > 0) out.push({ referrals, percent });
  }
  out.sort((a, b) => a.referrals - b.referrals);
  return out;
}

/** Meta progressiva atingida pelo número de indicações aprovadas. */
export function currentProgressiveTier(
  tiers: ProgressiveTier[],
  approvedCount: number,
): { current: ProgressiveTier | null; next: ProgressiveTier | null } {
  let current: ProgressiveTier | null = null;
  let next: ProgressiveTier | null = null;
  for (const tier of tiers) {
    if (approvedCount >= tier.referrals) current = tier;
    else if (!next) next = tier;
  }
  return { current, next };
}

export interface RewardRule {
  reward_model: RewardModel;
  reward_percent: number;
  reward_fixed_cents: number;
  reward_duration_days: number;
  reward_validity_days: number;
  reward_max_discount_pct: number;
  progressive_tiers: ProgressiveTier[];
}

export interface RewardComputation {
  kind: "percent_next_invoice" | "fixed_credit" | "tiered_period" | "progressive";
  percent: number;
  amountCents: number;
  durationDays: number;
  note: string;
}

/**
 * Calcula a recompensa de quem indicou quando uma indicação é aprovada.
 * `approvedCount` é o total de indicações aprovadas do indicador (incluindo a atual).
 */
export function computeReferralReward(rule: RewardRule, approvedCount: number): RewardComputation | null {
  const cap = clampPct(rule.reward_max_discount_pct || 100);
  if (rule.reward_model === "fixed_credit") {
    const cents = nonNegativeInt(rule.reward_fixed_cents);
    if (cents <= 0) return null;
    return {
      kind: "fixed_credit",
      percent: 0,
      amountCents: cents,
      durationDays: 0,
      note: "Crédito promocional por indicação aprovada.",
    };
  }
  if (rule.reward_model === "progressive") {
    const tiers = parseProgressiveTiers(rule.progressive_tiers);
    const { current } = currentProgressiveTier(tiers, approvedCount);
    if (!current) return null;
    const percent = Math.min(cap, current.percent);
    if (percent <= 0) return null;
    return {
      kind: "progressive",
      percent,
      amountCents: 0,
      durationDays: nonNegativeInt(rule.reward_duration_days) || 30,
      note: `Meta progressiva: ${current.referrals} indicação(ões) aprovada(s) — ${percent}% de desconto.`,
    };
  }
  const percent = Math.min(cap, clampPct(rule.reward_percent));
  if (percent <= 0) return null;
  if (rule.reward_model === "tiered_period") {
    return {
      kind: "tiered_period",
      percent,
      amountCents: 0,
      durationDays: nonNegativeInt(rule.reward_duration_days) || 30,
      note: `${percent}% de desconto por ${nonNegativeInt(rule.reward_duration_days) || 30} dias.`,
    };
  }
  return {
    kind: "percent_next_invoice",
    percent,
    amountCents: 0,
    durationDays: 0,
    note: `${percent}% de desconto na próxima mensalidade.`,
  };
}

export interface ReferredBenefitRule {
  referred_discount_type: DiscountType;
  referred_discount_value: number;
  referred_plan_slugs: string[];
  referred_valid_until?: string | null;
  referred_first_purchase_only: boolean;
  referred_new_companies_only: boolean;
  referred_auto_apply: boolean;
  referred_promo_code: string;
  referred_max_uses: number;
  referred_used_count: number;
}

export interface ReferredBenefitResult {
  eligible: boolean;
  reason: string;
  discountCents: number;
  finalCents: number;
  label: string;
}

/** Benefício do indicado para um plano, validado no servidor. */
export function evaluateReferredBenefit(
  rule: ReferredBenefitRule,
  planSlug: string,
  originalCents: number,
  now = new Date(),
): ReferredBenefitResult {
  const base = Math.max(0, Math.round(originalCents));
  const deny = (reason: string): ReferredBenefitResult => ({
    eligible: false,
    reason,
    discountCents: 0,
    finalCents: base,
    label: "",
  });
  if (officialPlanBillingType(planSlug) === "trial" || base <= 0) {
    return deny("O plano gratuito não recebe desconto promocional.");
  }
  if (rule.referred_valid_until && new Date(rule.referred_valid_until).getTime() < now.getTime()) {
    return deny("A oferta de indicação expirou.");
  }
  const plans = Array.isArray(rule.referred_plan_slugs) ? rule.referred_plan_slugs : [];
  if (plans.length > 0 && !plans.includes(planSlug)) {
    return deny("A oferta de indicação não é válida para este plano.");
  }
  if (rule.referred_max_uses > 0 && rule.referred_used_count >= rule.referred_max_uses) {
    return deny("A oferta de indicação atingiu o limite de utilizações.");
  }
  if (nonNegativeInt(rule.referred_discount_value) <= 0) {
    return deny("Nenhum desconto de indicação configurado.");
  }
  const calc = computePlanDiscount(base, rule.referred_discount_type, rule.referred_discount_value);
  if (calc.discountCents <= 0) return deny("Desconto de indicação indisponível para este plano.");
  return {
    eligible: true,
    reason: "",
    discountCents: calc.discountCents,
    finalCents: calc.finalCents,
    label: discountLabel(rule.referred_discount_type, rule.referred_discount_value),
  };
}

export interface BenefitCandidate {
  type: BenefitType;
  label: string;
  discountCents: number;
  finalCents: number;
  campaignId?: string | null;
  referralId?: string | null;
  couponId?: string | null;
}

export interface BenefitSelection {
  applied: BenefitCandidate | null;
  rejected: Array<{ type: BenefitType; label: string; reason: string }>;
  finalCents: number;
  discountCents: number;
}

/**
 * Regra de convivência entre benefícios: por padrão NÃO acumula descontos sobre a mesma compra.
 * Aplica o de maior prioridade configurada pelo administrador e informa claramente qual foi usado.
 */
export function selectBestBenefit(
  candidates: BenefitCandidate[],
  priorityOrder: string[],
  allowStacking: boolean,
  originalCents: number,
): BenefitSelection {
  const base = Math.max(0, Math.round(originalCents));
  const valid = candidates.filter((c) => c.discountCents > 0);
  if (valid.length === 0) {
    return { applied: null, rejected: [], finalCents: base, discountCents: 0 };
  }
  const order = priorityOrder.length
    ? priorityOrder
    : ["campaign", "referral_new_customer", "referral_reward", "manual_coupon"];
  const rank = (type: BenefitType): number => {
    const idx = order.indexOf(type);
    return idx === -1 ? 99 : idx;
  };
  const sorted = [...valid].sort((a, b) => {
    const diff = rank(a.type) - rank(b.type);
    if (diff !== 0) return diff;
    return b.discountCents - a.discountCents;
  });
  const winner = sorted[0]!;
  if (allowStacking) {
    // Acúmulo explícito: soma os descontos respeitando o piso de R$ 1,00.
    const totalDiscount = Math.min(
      sorted.reduce((sum, c) => sum + c.discountCents, 0),
      base > 100 ? base - 100 : base,
    );
    const combined: BenefitCandidate = {
      ...winner,
      label: sorted.map((c) => c.label).join(" + "),
      discountCents: totalDiscount,
      finalCents: base - totalDiscount,
    };
    return {
      applied: combined,
      rejected: [],
      finalCents: combined.finalCents,
      discountCents: totalDiscount,
    };
  }
  const rejected = sorted.slice(1).map((c) => ({
    type: c.type,
    label: c.label,
    reason: `Não acumulado: benefício de maior prioridade aplicado (${winner.label}).`,
  }));
  return {
    applied: winner,
    rejected,
    finalCents: winner.finalCents,
    discountCents: winner.discountCents,
  };
}

/** Normaliza documento (CPF/CNPJ) para comparação antifraude. */
export function normalizeDocument(raw: unknown): string {
  return String(raw ?? "").replace(/\D/g, "").slice(0, 14);
}

export function normalizeReferralCode(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32);
}

export interface FraudCheckInput {
  referrerWorkspaceId: string;
  referrerEmail: string;
  referrerDocument: string;
  referredEmail: string;
  referredDocument: string;
  referredWorkspaceId?: string | null;
  existingReferralForPurchase?: boolean;
  existingReferralForEmail?: boolean;
}

export interface FraudCheckResult {
  blocked: boolean;
  reason: string;
}

/** Regras antifraude de indicação (autoindicação, duplicidade de e-mail, documento e compra). */
export function checkReferralFraud(input: FraudCheckInput): FraudCheckResult {
  const refEmail = input.referrerEmail.trim().toLowerCase();
  const refDoc = normalizeDocument(input.referrerDocument);
  const newEmail = input.referredEmail.trim().toLowerCase();
  const newDoc = normalizeDocument(input.referredDocument);
  if (input.referredWorkspaceId && input.referredWorkspaceId === input.referrerWorkspaceId) {
    return { blocked: true, reason: "Autoindicação não é permitida (mesma empresa)." };
  }
  if (refEmail && newEmail && refEmail === newEmail) {
    return { blocked: true, reason: "Autoindicação não é permitida (mesmo e-mail)." };
  }
  if (refDoc && newDoc && refDoc === newDoc) {
    return { blocked: true, reason: "Autoindicação não é permitida (mesmo CPF/CNPJ)." };
  }
  if (input.existingReferralForPurchase) {
    return { blocked: true, reason: "Esta compra já possui uma indicação atribuída." };
  }
  if (input.existingReferralForEmail) {
    return { blocked: true, reason: "Este e-mail já foi indicado por este código." };
  }
  return { blocked: false, reason: "" };
}

/** Reversão de recompensa quando o pagamento é estornado/cancelado. */
export function rewardStatusAfterReversal(current: string): "reversed" | "cancelled" {
  return current === "applied" ? "reversed" : "cancelled";
}

export function referralLifecycleAfterPayment(
  paymentStatus: string,
  current: ReferralLifecycle,
): ReferralLifecycle {
  if (paymentStatus === "approved") return "approved";
  if (paymentStatus === "refunded") return "refunded";
  if (paymentStatus === "rejected" || paymentStatus === "cancelled") return "cancelled";
  if (paymentStatus === "in_process" || paymentStatus === "pending") return "awaiting_confirmation";
  return current;
}
