/**
 * Etapa 19 — Regras puras da operação comercial de parceiros, revenda e White Label.
 * Sem dependências de servidor: usadas pelo backend e pelos testes.
 */

export type PartnerModel = "referral" | "reseller" | "white_label" | "sub_reseller";

export interface PartnerModelRule {
  key: PartnerModel;
  label: string;
  summary: string;
  canSetPrices: boolean;
  canCreateOffers: boolean;
  canCreateSubResellers: boolean;
  canUseOwnDomain: boolean;
  commissionEligible: boolean;
  defaultCommissionPct: number;
  defaultMaxDiscountPct: number;
}

export const PARTNER_MODELS: Record<PartnerModel, PartnerModelRule> = {
  referral: {
    key: "referral",
    label: "Indicação com comissão",
    summary:
      "Indica empresas usando um link próprio. Não cria ofertas nem altera preços; recebe comissão sobre pagamentos aprovados.",
    canSetPrices: false,
    canCreateOffers: false,
    canCreateSubResellers: false,
    canUseOwnDomain: false,
    commissionEligible: true,
    defaultCommissionPct: 15,
    defaultMaxDiscountPct: 0,
  },
  reseller: {
    key: "reseller",
    label: "Revenda autorizada",
    summary:
      "Revende os planos oficiais com ofertas próprias dentro do piso de preço definido pelo administrador global.",
    canSetPrices: true,
    canCreateOffers: true,
    canCreateSubResellers: false,
    canUseOwnDomain: false,
    commissionEligible: true,
    defaultCommissionPct: 20,
    defaultMaxDiscountPct: 10,
  },
  white_label: {
    key: "white_label",
    label: "White Label",
    summary:
      "Opera com marca própria (nome, logotipo, cores, textos, portal e domínio verificado) e ofertas de revenda.",
    canSetPrices: true,
    canCreateOffers: true,
    canCreateSubResellers: false,
    canUseOwnDomain: true,
    commissionEligible: true,
    defaultCommissionPct: 25,
    defaultMaxDiscountPct: 15,
  },
  sub_reseller: {
    key: "sub_reseller",
    label: "Sub-revenda",
    summary:
      "Sub-revendedor vinculado a um parceiro principal. Herda o piso de preço e a comissão do parceiro, sem alterar regras.",
    canSetPrices: false,
    canCreateOffers: false,
    canCreateSubResellers: false,
    canUseOwnDomain: false,
    commissionEligible: true,
    defaultCommissionPct: 10,
    defaultMaxDiscountPct: 0,
  },
};

export const PARTNER_MODEL_KEYS: PartnerModel[] = ["referral", "reseller", "white_label", "sub_reseller"];

export function isPartnerModel(value: unknown): value is PartnerModel {
  return typeof value === "string" && (PARTNER_MODEL_KEYS as string[]).includes(value);
}

export function partnerModelLabel(value: unknown): string {
  return isPartnerModel(value) ? PARTNER_MODELS[value].label : "Indicação com comissão";
}

/** Um parceiro só pode vender/atribuir quando está ativo E aprovado pelo administrador global. */
export function isPartnerOperational(input: { status: string; approval_status?: string | null }): boolean {
  return input.status === "active" && (input.approval_status ?? "approved") === "approved";
}

export interface OfferCheckInput {
  active: boolean;
  expiresAt: string | null;
  maxRedemptions: number;
  redemptionsCount: number;
  planSlug: string;
  priceCents: number;
  officialPriceCents: number | null;
  allowedPlanSlugs: string[];
  licenseCostCents: number;
  maxDiscountPct: number;
  canSetPrices: boolean;
  canCreateOffers: boolean;
}

export interface OfferCheckResult {
  ok: boolean;
  error: string | null;
}

/** Valida a oferta no momento da compra (ativa, vigente, dentro do piso e do limite de usos). */
export function validateOfferForCheckout(input: OfferCheckInput, nowMs: number): OfferCheckResult {
  if (!input.active) return { ok: false, error: "Esta oferta não está mais ativa." };
  if (input.expiresAt && new Date(input.expiresAt).getTime() < nowMs) {
    return { ok: false, error: "Esta oferta expirou." };
  }
  if (input.maxRedemptions > 0 && input.redemptionsCount >= input.maxRedemptions) {
    return { ok: false, error: "Esta oferta atingiu o limite de contratações." };
  }
  if (!input.canCreateOffers) {
    return { ok: false, error: "Este parceiro não está autorizado a vender ofertas." };
  }
  if (!input.allowedPlanSlugs.includes(input.planSlug)) {
    return { ok: false, error: "Este plano não está liberado para o parceiro." };
  }
  if (input.officialPriceCents === null) return { ok: false, error: "Plano oficial não encontrado." };
  if (!Number.isFinite(input.priceCents) || input.priceCents <= 0) {
    return { ok: false, error: "Preço da oferta inválido." };
  }
  if (!input.canSetPrices) {
    if (input.priceCents !== input.officialPriceCents) {
      return { ok: false, error: "Esta oferta não corresponde ao preço oficial do plano." };
    }
    return { ok: true, error: null };
  }
  const floorByDiscount = Math.ceil(
    input.officialPriceCents * (1 - Math.max(0, Math.min(100, input.maxDiscountPct)) / 100),
  );
  const floor = Math.max(input.licenseCostCents, floorByDiscount);
  if (input.priceCents < floor) {
    return { ok: false, error: "O preço da oferta está abaixo do piso comercial autorizado." };
  }
  if (input.priceCents > input.officialPriceCents) {
    return { ok: false, error: "O preço da oferta não pode ser superior ao preço oficial do plano." };
  }
  return { ok: true, error: null };
}

export interface CommissionInput {
  baseCents: number;
  partnerPct: number;
  offerPctOverride?: number | null;
  holdDays?: number;
  paidAtMs: number;
}

export interface CommissionResult {
  baseCents: number;
  pct: number;
  amountCents: number;
  availableAt: string;
  rule: string;
}

/**
 * Comissão automática: sempre em centavos inteiros, arredondada para baixo,
 * limitada a 100% e com janela de liquidação (hold) antes de ficar disponível.
 */
export function computeAutomaticCommission(input: CommissionInput): CommissionResult {
  const base = Math.max(0, Math.round(Number(input.baseCents) || 0));
  const override =
    input.offerPctOverride === null || input.offerPctOverride === undefined
      ? null
      : Math.max(0, Math.min(100, Number(input.offerPctOverride) || 0));
  const partnerPct = Math.max(0, Math.min(100, Number(input.partnerPct) || 0));
  const pct = override !== null ? override : partnerPct;
  const amount = Math.floor((base * pct) / 100);
  const hold = Math.max(0, Math.min(180, Math.round(Number(input.holdDays) || 0)));
  const availableAt = new Date(input.paidAtMs + hold * 86400_000).toISOString();
  const rule =
    override !== null
      ? `Comissão da oferta (${pct.toFixed(2)}% sobre o valor pago)`
      : `Comissão contratual do parceiro (${pct.toFixed(2)}% sobre o valor pago)`;
  return { baseCents: base, pct, amountCents: amount, availableAt, rule };
}

/** Saldo disponível para repasse: somente comissões aprovadas, liberadas e não estornadas. */
export function availableForPayout(
  rows: Array<{ status: string; amount_cents: number; available_at?: string | null }>,
  nowMs: number,
): number {
  let total = 0;
  for (const row of rows) {
    if (row.status !== "approved") continue;
    if (row.available_at && new Date(row.available_at).getTime() > nowMs) continue;
    total += Math.max(0, Math.round(Number(row.amount_cents) || 0));
  }
  return total;
}

/** Taxa de conversão (0–100) entre atribuições registradas e vendas confirmadas. */
export function conversionRate(attributions: number, converted: number): number {
  if (attributions <= 0) return 0;
  return Math.round((Math.max(0, converted) / attributions) * 1000) / 10;
}

/** Evita ciclo hierárquico ao vincular um sub-revendedor a um parceiro. */
export function wouldCreateCycle(
  rows: Array<{ id: string; parent_partner_id: string | null }>,
  childId: string,
  parentId: string,
): boolean {
  if (childId === parentId) return true;
  const byId = new Map(rows.map((r) => [r.id, r.parent_partner_id]));
  let cursor: string | null | undefined = parentId;
  const seen = new Set<string>();
  while (cursor) {
    if (cursor === childId) return true;
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    cursor = byId.get(cursor) ?? null;
  }
  return false;
}
