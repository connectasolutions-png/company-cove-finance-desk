import { supabaseAuthClient, supabasePublishableKey } from "./supabaseClient";

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseAuthClient.auth.getSession();
  const headers: Record<string, string> = { apikey: supabasePublishableKey };
  if (data.session?.access_token) headers["Authorization"] = `Bearer ${data.session.access_token}`;
  return headers;
}

async function request<T>(
  options: {
    method?: "GET" | "POST";
    query?: Record<string, string | undefined>;
    body?: unknown;
  } = {},
): Promise<T> {
  const url = new URL("/api/cf-collection", window.location.origin);
  url.searchParams.set("resource", "advanced");
  url.searchParams.set("sub", "commercial");
  for (const [k, v] of Object.entries(options.query ?? {})) {
    if (v !== undefined && v !== "") url.searchParams.set(k, v);
  }
  const headers = await authHeaders();
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  // Etapa 40 — limite de tempo para requisições da central comercial.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25000);
  let resp: Response;
  try {
    resp = await fetch(url.toString(), {
      method: options.method ?? "GET",
      headers,
      signal: controller.signal,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("O servidor demorou para responder. Tente novamente.");
    }
    throw new Error("Não foi possível conectar ao servidor. Verifique sua conexão.");
  } finally {
    window.clearTimeout(timer);
  }
  const payload = (await resp.json().catch(() => ({}))) as { data?: T; error?: string | null };
  if (!resp.ok || payload.error) {
    throw new Error(payload.error ?? `Erro na requisição (${resp.status}).`);
  }
  return payload.data as T;
}

export interface CommercialSettings {
  referralProgramEnabled: boolean;
  referralCommissionPct: number;
  referralBenefitDays: number;
  referralBenefitCents: number;
  referralRules: string;
  couponsEnabled: boolean;
}

export interface ReferralRow {
  id: string;
  referral_code: string;
  referred_email: string;
  status: string;
  fraud_flag: boolean;
  fraud_reason: string;
  converted_at: string | null;
  created_at: string;
  lifecycle_status?: string;
  referred_plan_slug?: string;
  approved_at?: string | null;
  reward_released_at?: string | null;
}

export interface ReferralProgramInfo {
  enabled: boolean;
  client_area_enabled: boolean;
  reward_model: string;
  reward_percent: number;
  reward_fixed_cents: number;
  reward_duration_days: number;
  reward_validity_days: number;
  reward_max_discount_pct: number;
  progressive_tiers: Array<{ referrals: number; percent: number }>;
  referred_discount_type: string;
  referred_discount_value: number;
  referred_plan_slugs: string[];
  referred_valid_until: string | null;
  referred_auto_apply: boolean;
  referred_promo_code: string;
}

export interface ReferralRewardRow {
  id: string;
  referral_id: string | null;
  kind: string;
  percent: number;
  amount_cents: number;
  duration_days: number;
  status: string;
  note: string;
  expires_at: string | null;
  applied_at: string | null;
  created_at: string;
  // Etapa 51 — recompensa de período (Modelo C) e histórico de aplicações.
  uses_total?: number;
  uses_remaining?: number;
  period_ends_at?: string | null;
  last_applied_at?: string | null;
  applications_count?: number;
}

export interface RewardApplicationRow {
  id: string;
  reward_id: string;
  payment_id: string | null;
  plan_slug: string;
  percent: number;
  original_amount_cents: number;
  discount_cents: number;
  final_amount_cents: number;
  status: string;
  note: string;
  applied_at: string;
  reversed_at: string | null;
}

export interface PromoNoticeRow {
  id: string;
  title: string;
  body: string;
  image_url: string;
  accent_color: string;
  button_label: string;
  button_url: string;
  pages: string[];
  referral_program: boolean;
}

export interface ReferralBenefitRow {
  id: string;
  kind: string;
  amount_cents: number;
  days: number;
  status: string;
  note: string;
  created_at: string;
  applied_at: string | null;
}

export interface BrandingRow {
  workspace_id: string;
  commercial_name: string;
  logo_url: string;
  primary_color: string;
  accent_color: string;
  surface_color: string;
  portal_title: string;
  portal_welcome: string;
  document_footer: string;
  message_signature: string;
  receipt_header: string;
}

export interface DomainRow {
  id: string;
  domain: string;
  verification_token: string;
  status: string;
  ssl_status: string;
  ownership_verified: boolean;
  last_checked_at: string | null;
  last_error: string;
  created_at: string;
}

export interface SubscriptionEventRow {
  id: string;
  event_type: string;
  from_plan_slug: string;
  to_plan_slug: string;
  amount_cents: number;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface PurchaseRow {
  id: string;
  plan_slug: string;
  plan_name: string;
  amount_cents: number;
  status: string;
  payer_email: string;
  created_at: string;
  updated_at: string;
}

export interface UsageWarningRow {
  key: string;
  label: string;
  used: number;
  limit: number | null;
  pct: number | null;
  warning: boolean;
}

export interface CommercialOverview {
  settings: CommercialSettings;
  referral_code: string | null;
  referral_active: boolean;
  referrals: ReferralRow[];
  referral_stats: { total: number; converted: number; conversion_pct: number; blocked: number };
  program?: ReferralProgramInfo;
  rewards?: ReferralRewardRow[];
  reward_applications?: RewardApplicationRow[];
  benefits: ReferralBenefitRow[];
  branding: BrandingRow | null;
  domains: DomainRow[];
  subscription_events: SubscriptionEventRow[];
  purchases: PurchaseRow[];
  abandoned_checkouts: PurchaseRow[];
  usage_warnings: UsageWarningRow[];
}

export const commercialApi = {
  overview: () => request<CommercialOverview>(),
  promoNotices: () => request<{ notices: PromoNoticeRow[] }>({ query: { section: "promo-notices" } }),
  ensureReferralCode: (is_active?: boolean) =>
    request<{ code: string }>({
      method: "POST",
      query: { section: "referral-code" },
      body: is_active === undefined ? {} : { is_active },
    }),
  saveBranding: (payload: Partial<BrandingRow>) =>
    request<BrandingRow>({ method: "POST", query: { section: "branding" }, body: payload }),
  addDomain: (domain: string) =>
    request<DomainRow>({ method: "POST", query: { section: "domains" }, body: { domain } }),
  verifyDomain: (domain_id: string) =>
    request<DomainRow>({ method: "POST", query: { section: "domains", action: "verify" }, body: { domain_id } }),
  removeDomain: (domain_id: string) =>
    request<{ deleted: boolean }>({
      method: "POST",
      query: { section: "domains", action: "remove" },
      body: { domain_id },
    }),
  recoverCheckout: (purchase_id: string) =>
    request<{ recovered: boolean; plan_slug: string; checkout_url: string }>({
      method: "POST",
      query: { section: "recover-checkout" },
      body: { purchase_id },
    }),
};

export interface AdminCommercialPayload {
  settings: CommercialSettings;
  coupons: Array<Record<string, unknown>>;
  campaigns: Array<Record<string, unknown>>;
  redemptions: Array<Record<string, unknown>>;
  referrals: Array<Record<string, unknown>>;
  benefits: Array<Record<string, unknown>>;
  metrics: {
    companies: number;
    active_subscriptions: number;
    trial_subscriptions: number;
    cancelled_subscriptions: number;
    plan_distribution: Record<string, number>;
    platform_revenue_cents: number;
    failed_payments: number;
    referrals_total: number;
    referrals_converted: number;
    referral_conversion_pct: number;
    coupons_total: number;
    coupon_redemptions: number;
    coupon_discount_cents: number;
  };
  note: string;
}
