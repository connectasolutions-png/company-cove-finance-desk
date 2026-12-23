import { supabaseAuthClient } from "./supabaseClient";

export interface SubscriptionPlanInfo {
  planName: string;
  planSlug: string;
  billingType: "trial" | "monthly" | "lifetime";
  status: string;
  memberLimit: number | null;
  clientLimit: number | null;
  chargeLimit: number | null;
  messageLimit: number | null;
  trialEndsAt: string | null;
}

export interface SubscriptionPaymentRow {
  id: string;
  plan_slug: string;
  plan_name: string;
  billing_type: string;
  amount_cents: number;
  status: string;
  mp_payment_id: string | null;
  mp_status_detail: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface SubscriptionSummary {
  plan: SubscriptionPlanInfo;
  subscription: {
    id: string;
    status: string;
    starts_at: string;
    ends_at: string | null;
    next_due_at: string | null;
    cancelled_at: string | null;
    billing_type: string;
    price_cents: number;
    updated_at: string;
  } | null;
  usage: { clients: number; charges: number; messages: number; members: number };
  payments: SubscriptionPaymentRow[];
}

export interface CheckoutResult {
  mode: "trial" | "checkout";
  trial_ends_at?: string;
  payment_id?: string;
  mp_payment_id?: string;
  plan_slug?: string;
  plan_name?: string;
  billing_type?: string;
  amount_cents?: number;
  original_amount_cents?: number;
  discount_cents?: number;
  coupon_code?: string;
  pix_qr_code?: string;
  pix_qr_code_base64?: string;
  pix_ticket_url?: string;
  pix_expires_at?: string;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseAuthClient.auth.getSession();
  return {
    Authorization: `Bearer ${data.session?.access_token ?? ""}`,
    "Content-Type": "application/json",
  };
}

async function request<T>(
  action: string,
  options: { method?: "GET" | "POST"; body?: unknown; params?: Record<string, string> } = {},
): Promise<T> {
  const query = new URLSearchParams({ action, ...(options.params ?? {}) });
  const response = await fetch(`/api/cf-subscription?${query}`, {
    method: options.method ?? "GET",
    headers: await authHeaders(),
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) {
    throw new Error(payload.error ?? "Não foi possível concluir a operação de assinatura.");
  }
  return payload.data as T;
}

export const subscriptionApi = {
  summary: () => request<SubscriptionSummary>("summary"),
  checkout: (planSlug: string, cpf?: string, couponCode?: string) =>
    request<CheckoutResult>("checkout", {
      method: "POST",
      body: { plan_slug: planSlug, cpf, coupon_code: couponCode || undefined },
    }),
  verify: (paymentId: string) =>
    request<SubscriptionSummary & { payment: SubscriptionPaymentRow | null }>("verify", {
      params: { payment_id: paymentId },
    }),
  cancel: () => request<SubscriptionSummary>("cancel", { method: "POST" }),
  claim: (purchaseId: string, accessToken: string) =>
    request<SubscriptionSummary>("claim", {
      method: "POST",
      body: { purchase_id: purchaseId, access_token: accessToken },
    }),
};
