/**
 * Fase 14 — Regras puras de parceiros/revendedores (sem dependências de servidor).
 * Usadas pelo backend (partner.server.ts / admin-partners.server.ts) e pelos testes.
 */

export type PartnerKind = "partner" | "sub_reseller";
export type PartnerStatus = "active" | "suspended" | "cancelled";
export type PartnerMemberRole = "owner" | "manager" | "viewer";
export type DomainStatus = "pending" | "verified" | "failed" | "disabled";
export type SslStatus = "not_configured" | "pending" | "issued" | "failed";

export const PARTNER_KIND_LABEL: Record<PartnerKind, string> = {
  partner: "Parceiro / revendedor",
  sub_reseller: "Sub-revendedor",
};

export const PARTNER_STATUS_LABEL: Record<PartnerStatus, string> = {
  active: "Ativo",
  suspended: "Suspenso",
  cancelled: "Cancelado",
};

export const PARTNER_ROLE_LABEL: Record<PartnerMemberRole, string> = {
  owner: "Proprietário do parceiro",
  manager: "Gestor",
  viewer: "Somente leitura",
};

export const DOMAIN_STATUS_LABEL: Record<DomainStatus, string> = {
  pending: "Aguardando verificação",
  verified: "Domínio verificado",
  failed: "Falha na verificação",
  disabled: "Desativado",
};

export const SSL_STATUS_LABEL: Record<SslStatus, string> = {
  not_configured: "SSL não configurado",
  pending: "SSL pendente",
  issued: "SSL emitido",
  failed: "SSL com falha",
};

export function sanitizeDomain(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/[^a-z0-9.-]/g, "")
    .slice(0, 120);
}

export function isValidDomain(domain: string): boolean {
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) && domain.length <= 120;
}

export function sanitizeColor(raw: unknown, fallback: string): string {
  const value = String(raw ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

export function sanitizeHttpsUrl(raw: unknown): string {
  const value = String(raw ?? "").trim().slice(0, 500);
  if (!value) return "";
  if (value.startsWith("/")) return value;
  return /^https:\/\/[^\s]+$/i.test(value) ? value : "";
}

export function sanitizeSlug(raw: unknown): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** Um parceiro suspenso ou cancelado não opera o painel nem a carteira. */
export function isPartnerActive(status: string): boolean {
  return status === "active";
}

/** Escrita no painel do parceiro: somente proprietário ou gestor do parceiro. */
export function canManagePartner(role: string): boolean {
  return role === "owner" || role === "manager";
}

/** Sub-revendedor só pode ser criado por parceiro autorizado e que seja parceiro principal. */
export function canCreateSubReseller(input: {
  kind: string;
  status: string;
  can_create_sub_resellers: boolean;
  role: string;
}): boolean {
  return (
    input.kind === "partner" &&
    isPartnerActive(input.status) &&
    input.can_create_sub_resellers === true &&
    canManagePartner(input.role)
  );
}

/**
 * Um domínio só é considerado ativo (marca resolvida no servidor) quando a
 * propriedade foi verificada E o certificado SSL foi emitido.
 */
export function isDomainLive(input: {
  status: string;
  ownership_verified: boolean;
  ssl_status: string;
}): boolean {
  return input.status === "verified" && input.ownership_verified === true && input.ssl_status === "issued";
}

export interface OfferValidationInput {
  planSlug: string;
  priceCents: number;
  officialPriceCents: number | null;
  allowedPlanSlugs: string[];
  licenseCostCents: number;
  maxDiscountPct: number;
  canSetPrices: boolean;
  canCreateOffers: boolean;
}

export interface OfferValidationResult {
  ok: boolean;
  error: string | null;
}

/**
 * Valida a oferta comercial do parceiro:
 * - o plano precisa estar liberado pelo administrador global;
 * - sem permissão de preço próprio, o valor precisa ser igual ao preço oficial;
 * - com permissão, o valor não pode ficar abaixo do custo de licença nem
 *   abaixo do desconto máximo contratual sobre o preço oficial.
 */
export function validateOffer(input: OfferValidationInput): OfferValidationResult {
  if (!input.canCreateOffers) {
    return { ok: false, error: "Este parceiro não está autorizado a criar ofertas comerciais." };
  }
  if (!input.planSlug) return { ok: false, error: "Selecione um plano oficial." };
  if (!input.allowedPlanSlugs.includes(input.planSlug)) {
    return { ok: false, error: "Este plano não está liberado para o parceiro." };
  }
  if (input.officialPriceCents === null) {
    return { ok: false, error: "Plano oficial não encontrado." };
  }
  if (!Number.isFinite(input.priceCents) || input.priceCents < 0) {
    return { ok: false, error: "Informe um preço válido." };
  }
  if (!input.canSetPrices) {
    if (input.priceCents !== input.officialPriceCents) {
      return {
        ok: false,
        error: "Este parceiro não pode alterar preços: use o valor oficial do plano.",
      };
    }
    return { ok: true, error: null };
  }
  const floorByDiscount = Math.ceil(
    input.officialPriceCents * (1 - Math.max(0, Math.min(100, input.maxDiscountPct)) / 100),
  );
  const floor = Math.max(input.licenseCostCents, floorByDiscount);
  if (input.priceCents < floor) {
    return {
      ok: false,
      error: `O preço não pode ficar abaixo de R$ ${(floor / 100).toFixed(2)} (custo de licença e desconto máximo contratual).`,
    };
  }
  return { ok: true, error: null };
}

/** Comissão em centavos, limitada a 100% e arredondada para baixo. */
export function computeCommissionCents(baseCents: number, pct: number): number {
  const base = Math.max(0, Math.round(Number(baseCents) || 0));
  const safePct = Math.max(0, Math.min(100, Number(pct) || 0));
  return Math.floor((base * safePct) / 100);
}

export interface PortfolioCompanyRow {
  workspace_id: string;
  status: string;
  subscription_status?: string | null;
  price_cents?: number | null;
}

export interface PortfolioSummary {
  total: number;
  active: number;
  suspended: number;
  mrr_cents: number;
  active_subscriptions: number;
}

/** Consolida a carteira do parceiro (somente empresas ativas entram no MRR). */
export function summarizePortfolio(rows: PortfolioCompanyRow[]): PortfolioSummary {
  let active = 0;
  let suspended = 0;
  let mrr = 0;
  let activeSubs = 0;
  for (const row of rows) {
    if (row.status === "active") active += 1;
    else suspended += 1;
    const subActive = row.subscription_status === "active" || row.subscription_status === "trial";
    if (row.status === "active" && subActive) {
      activeSubs += 1;
      mrr += Math.max(0, Number(row.price_cents ?? 0));
    }
  }
  return { total: rows.length, active, suspended, mrr_cents: mrr, active_subscriptions: activeSubs };
}

export interface CommissionRowLike {
  status: string;
  amount_cents: number;
}

export function summarizeCommissions(rows: CommissionRowLike[]): {
  pending_cents: number;
  approved_cents: number;
  paid_cents: number;
  total_cents: number;
} {
  const out = { pending_cents: 0, approved_cents: 0, paid_cents: 0, total_cents: 0 };
  for (const row of rows) {
    const amount = Math.max(0, Number(row.amount_cents ?? 0));
    if (row.status === "pending") out.pending_cents += amount;
    else if (row.status === "approved") out.approved_cents += amount;
    else if (row.status === "paid") out.paid_cents += amount;
    if (row.status !== "cancelled") out.total_cents += amount;
  }
  return out;
}

/** Limite de empresas clientes: 0 significa sem limite definido pelo administrador. */
export function withinCompanyLimit(currentCount: number, maxClientCompanies: number): boolean {
  if (!maxClientCompanies || maxClientCompanies <= 0) return true;
  return currentCount < maxClientCompanies;
}
