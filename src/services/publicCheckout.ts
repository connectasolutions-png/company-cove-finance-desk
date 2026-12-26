export interface PublicCheckoutResult {
  mode: "trial" | "checkout";
  purchase_id: string;
  access_token: string;
  plan_slug: string;
  plan_name: string;
  billing_type: string;
  amount_cents: number;
  original_amount_cents?: number;
  discount_cents?: number;
  coupon_code?: string;
  partner_code?: string;
  benefit_type?: string;
  benefit_label?: string;
  campaign_id?: string;
  referral_code?: string;
  benefit_notes?: string[];
  pix_qr_code?: string;
  pix_qr_code_base64?: string;
  pix_ticket_url?: string;
  pix_expires_at?: string;
  reused?: boolean;
}

export interface BenefitPreviewResult {
  plan_slug: string;
  original_amount_cents: number;
  discount_cents: number;
  final_amount_cents: number;
  benefit_type: string;
  benefit_label: string;
  campaign_id: string | null;
  referral_code: string;
  notes: string[];
  rejected: Array<{ type: string; label: string; reason: string }>;
}

export interface CouponCheckResult {
  valid: boolean;
  error: string | null;
  code: string;
  discount_type: string;
  discount_value: number;
  original_amount_cents: number;
  discount_cents: number;
  final_amount_cents: number;
}

export interface PublicPurchaseStatus {
  purchase_id: string;
  status: "pending" | "approved" | "rejected" | "cancelled" | "refunded" | "in_process";
  plan_slug: string;
  plan_name: string;
  billing_type: string;
  amount_cents: number;
  paid_at: string | null;
  claimed: boolean;
}

async function request<T>(action: string, options: { method?: "GET" | "POST"; body?: unknown; params?: Record<string, string> } = {}): Promise<T> {
  const query = new URLSearchParams({ action, ...(options.params ?? {}) });
  // Etapa 40 — limite de tempo para o checkout público.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25000);
  let response: Response;
  try {
    response = await fetch(`/api/public/cf-plan-checkout?${query}`, {
      method: options.method ?? "GET",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("O servidor demorou para responder. Tente novamente.");
    }
    throw new Error("Não foi possível conectar ao servidor. Verifique sua conexão.");
  } finally {
    window.clearTimeout(timer);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    throw new Error(payload.error ?? "Não foi possível concluir a compra do plano.");
  }
  return payload.data as T;
}

export interface PartnerOfferCheckResult {
  valid: boolean;
  error: string | null;
  partner_name: string;
  partner_slug: string;
  offer_name: string;
  source: string;
  official_amount_cents: number;
  amount_cents: number;
  discount_cents: number;
}

export const publicCheckoutApi = {
  create: (input: {
    plan_slug: string;
    name: string;
    email: string;
    cpf?: string;
    coupon_code?: string;
    referral_code?: string;
    partner_code?: string;
    offer_code?: string;
  }) => request<PublicCheckoutResult>("create", { method: "POST", body: input }),
  status: (id: string, token: string) =>
    request<PublicPurchaseStatus>("status", { params: { id, token } }),
  coupon: (code: string, planSlug: string) =>
    request<CouponCheckResult>("coupon", { params: { code, plan_slug: planSlug } }),
  partnerOffer: (input: { planSlug: string; partnerCode?: string; offerCode?: string }) =>
    request<PartnerOfferCheckResult>("partner-offer", {
      params: {
        plan_slug: input.planSlug,
        partner_code: input.partnerCode ?? "",
        offer_code: input.offerCode ?? "",
      },
    }),
  benefitPreview: (input: {
    planSlug: string;
    referralCode?: string;
    couponCode?: string;
    email?: string;
  }) =>
    request<BenefitPreviewResult>("benefit-preview", {
      params: {
        plan_slug: input.planSlug,
        referral_code: input.referralCode ?? "",
        coupon_code: input.couponCode ?? "",
        email: input.email ?? "",
      },
    }),
};
