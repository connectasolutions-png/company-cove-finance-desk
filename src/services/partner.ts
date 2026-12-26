import { supabaseAuthClient } from "./supabaseClient";

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseAuthClient.auth.getSession();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (data.session?.access_token) headers["Authorization"] = `Bearer ${data.session.access_token}`;
  return headers;
}

async function request<T>(
  path: string,
  options: { method?: "GET" | "POST" | "PUT" | "DELETE"; query?: Record<string, string | undefined>; body?: unknown } = {},
): Promise<T> {
  const url = new URL(path, window.location.origin);
  for (const [k, v] of Object.entries(options.query ?? {})) {
    if (v !== undefined && v !== "") url.searchParams.set(k, v);
  }
  // Etapa 40 — limite de tempo para requisições do painel de parceiros.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25000);
  let resp: Response;
  try {
    resp = await fetch(url.toString(), {
      method: options.method ?? "GET",
      headers: await authHeaders(),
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
  if (!resp.ok || payload.error) throw new Error(payload.error ?? `Erro na requisição (${resp.status}).`);
  return payload.data as T;
}

export interface PartnerBranding {
  id: string;
  parent_partner_id: string | null;
  kind: "partner" | "sub_reseller";
  legal_name: string;
  commercial_name: string;
  slug: string;
  contact_email: string;
  status: string;
  license_cost_cents: number;
  commission_pct: number;
  max_discount_pct: number;
  can_set_prices: boolean;
  can_create_offers: boolean;
  can_create_sub_resellers: boolean;
  allowed_plan_slugs: string[];
  max_client_companies: number;
  logo_url: string;
  favicon_url: string;
  primary_color: string;
  accent_color: string;
  surface_color: string;
  institutional_headline: string;
  institutional_text: string;
  plans_headline: string;
  email_sender_name: string;
  email_footer: string;
  portal_title: string;
  portal_welcome: string;
  portal_logo_url: string;
}

export interface PartnerCompanyRow {
  link_id: string;
  partner_id: string;
  workspace_id: string;
  status: string;
  notes: string;
  created_at: string;
  company_name: string;
  company_slug: string;
  company_email: string;
  subscription_status: string | null;
  price_cents: number;
  billing_type: string | null;
  next_due_at: string | null;
  plan_name: string;
  plan_slug: string;
}

export interface PartnerDomainRow {
  id: string;
  partner_id: string;
  domain: string;
  verification_token: string;
  status: string;
  ssl_status: string;
  ownership_verified: boolean;
  is_primary: boolean;
  last_checked_at: string | null;
  last_error: string;
  created_at: string;
}

export interface PartnerOfferRow {
  id: string;
  partner_id: string;
  name: string;
  plan_slug: string;
  billing_type: string;
  price_cents: number;
  benefits: string;
  active: boolean;
  offer_code?: string;
  expires_at?: string | null;
  max_redemptions?: number;
  redemptions_count?: number;
  created_at: string;
}

export interface PartnerCommissionRow {
  id: string;
  partner_id: string;
  workspace_id: string | null;
  reference_type: string;
  reference_id?: string;
  base_cents: number;
  gross_cents?: number;
  pct: number;
  amount_cents: number;
  status: string;
  rule?: string;
  transaction_ref?: string;
  available_at?: string | null;
  reversed_at?: string | null;
  reversal_reason?: string;
  reversal_kind?: string;
  hierarchy_level?: "direct" | "upline" | string;
  source_partner_id?: string | null;
  note: string;
  created_at: string;
}

export interface PartnerAttributionRow {
  id: string;
  partner_id: string;
  offer_id: string | null;
  code: string;
  source: string;
  purchase_id: string | null;
  workspace_id: string | null;
  converted: boolean;
  created_at: string;
  converted_at: string | null;
  plan_slug?: string;
  amount_cents?: number;
  offer_code?: string;
  partner_code?: string;
  status?: string;
  reversed_at?: string | null;
  reversal_reason?: string;
}

export interface PartnerPayoutRow {
  id: string;
  partner_id: string;
  amount_cents: number;
  commissions_count: number;
  method: string;
  reference: string;
  note: string;
  status: string;
  paid_at: string;
  created_at: string;
}

export interface PartnerPayoutRequestRow {
  id: string;
  partner_id: string;
  amount_cents: number;
  status: string;
  method: string;
  external_reference: string;
  receipt_url: string;
  note: string;
  review_note: string;
  reviewed_at: string | null;
  paid_at: string | null;
  created_at: string;
  approved_at?: string | null;
  receipt_confirmed_at?: string | null;
  transfer_reference?: string;
}

export interface PartnerWalletSummary {
  attributions: number;
  converted: number;
  conversion_rate: number;
  pending_cents: number;
  approved_cents: number;
  available_cents: number;
  paid_cents: number;
  reversed_cents: number;
}

export interface PartnerInviteRow {
  id: string;
  partner_id: string;
  company_name: string;
  email: string;
  plan_slug: string;
  status: string;
  workspace_id: string | null;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
}

export interface PartnerOverview {
  partner: PartnerBranding;
  role: string;
  can_manage: boolean;
  can_create_sub_resellers: boolean;
  scope_partner_ids: string[];
  official_plans: Array<{ slug: string; name: string; price_cents: number; billing_type: string }>;
  companies: PartnerCompanyRow[];
  portfolio_summary: {
    total: number;
    active: number;
    suspended: number;
    mrr_cents: number;
    active_subscriptions: number;
  };
  domains: PartnerDomainRow[];
  offers: PartnerOfferRow[];
  commissions: PartnerCommissionRow[];
  commission_summary: {
    pending_cents: number;
    approved_cents: number;
    paid_cents: number;
    total_cents: number;
  };
  invites: PartnerInviteRow[];
  sub_resellers: Array<Record<string, unknown>>;
  hierarchy?: {
    parent_partner_id: string | null;
    parent_commission_pct: number;
    max_sub_resellers: number;
    white_label_approved: boolean;
    sub_resellers_count: number;
  };
  attributions?: PartnerAttributionRow[];
  payouts?: PartnerPayoutRow[];
  payout_requests?: PartnerPayoutRequestRow[];
  wallet_summary?: PartnerWalletSummary;
}

export const partnerApi = {
  access: () =>
    request<{ partner: { id: string; commercial_name: string; kind: string; status: string }; role: string }>(
      "/api/cf-partner",
      { query: { section: "access" } },
    ),
  overview: () => request<PartnerOverview>("/api/cf-partner", { query: { section: "overview" } }),
  saveBranding: (body: Record<string, unknown>) =>
    request<PartnerBranding>("/api/cf-partner", { method: "POST", query: { section: "branding" }, body }),
  addDomain: (domain: string) =>
    request<PartnerDomainRow>("/api/cf-partner", { method: "POST", query: { section: "domains" }, body: { domain } }),
  verifyDomain: (domain_id: string) =>
    request<PartnerDomainRow>("/api/cf-partner", {
      method: "POST",
      query: { section: "domains", action: "verify" },
      body: { domain_id },
    }),
  setPrimaryDomain: (domain_id: string) =>
    request<PartnerDomainRow>("/api/cf-partner", {
      method: "POST",
      query: { section: "domains", action: "primary" },
      body: { domain_id },
    }),
  removeDomain: (domain_id: string) =>
    request<{ deleted: boolean }>("/api/cf-partner", {
      method: "POST",
      query: { section: "domains", action: "remove" },
      body: { domain_id },
    }),
  saveOffer: (body: Record<string, unknown>) =>
    request<PartnerOfferRow>("/api/cf-partner", { method: "POST", query: { section: "offers" }, body }),
  removeOffer: (offer_id: string) =>
    request<{ deleted: boolean }>("/api/cf-partner", {
      method: "POST",
      query: { section: "offers", action: "remove" },
      body: { offer_id },
    }),
  inviteCompany: (body: { company_name: string; email: string; plan_slug: string }) =>
    request<{ invite: PartnerInviteRow; email_sent: boolean; invite_link: string }>("/api/cf-partner", {
      method: "POST",
      query: { section: "companies", action: "invite" },
      body,
    }),
  revokeInvite: (invite_id: string) =>
    request<{ revoked: boolean }>("/api/cf-partner", {
      method: "POST",
      query: { section: "companies", action: "revoke-invite" },
      body: { invite_id },
    }),
  setCompanyStatus: (link_id: string, action: "suspend" | "activate") =>
    request<Record<string, unknown>>("/api/cf-partner", {
      method: "POST",
      query: { section: "companies", action },
      body: { link_id },
    }),
  createCommission: (body: { link_id: string; base_cents: number; note: string }) =>
    request<PartnerCommissionRow>("/api/cf-partner", {
      method: "POST",
      query: { section: "companies", action: "commission" },
      body,
    }),
  createSubReseller: (body: { commercial_name: string; contact_email: string }) =>
    request<Record<string, unknown>>("/api/cf-partner", {
      method: "POST",
      query: { section: "sub-resellers" },
      body,
    }),
  acceptInvite: (token: string) =>
    request<{ accepted: boolean; partner_id: string }>("/api/cf-partner-invite", {
      method: "POST",
      body: { token },
    }),
  requestPayout: (body: { amount_cents: number; method?: string; note?: string }) =>
    request<PartnerPayoutRequestRow>("/api/cf-partner", {
      method: "POST",
      query: { section: "payouts" },
      body,
    }),
  cancelPayoutRequest: (request_id: string) =>
    request<PartnerPayoutRequestRow>("/api/cf-partner", {
      method: "POST",
      query: { section: "payouts", action: "cancel" },
      body: { request_id },
    }),
  // Etapa 67 — Evolution API própria do comprador White Label.
  evolutionOverview: () =>
    request<PartnerEvolutionOverview>("/api/cf-partner", { query: { section: "evolution" } }),
  saveEvolutionConfig: (body: Record<string, unknown>) =>
    request<PartnerEvolutionConfig>("/api/cf-partner", {
      method: "POST",
      query: { section: "evolution", action: "save" },
      body,
    }),
  testEvolutionConnection: () =>
    request<{ ok: boolean; status: string; instances: number; error?: string }>("/api/cf-partner", {
      method: "POST",
      query: { section: "evolution", action: "test" },
      body: {},
    }),
  evolutionQr: (workspace_id: string) =>
    request<{ instance: PartnerEvolutionInstance; qr_code: string | null; state: string }>("/api/cf-partner", {
      method: "POST",
      query: { section: "evolution", action: "qr" },
      body: { workspace_id },
    }),
  evolutionStatus: (workspace_id: string) =>
    request<{ instance: PartnerEvolutionInstance }>("/api/cf-partner", {
      method: "POST",
      query: { section: "evolution", action: "status" },
      body: { workspace_id },
    }),
  evolutionDisconnect: (workspace_id: string) =>
    request<{ instance: PartnerEvolutionInstance }>("/api/cf-partner", {
      method: "POST",
      query: { section: "evolution", action: "disconnect" },
      body: { workspace_id },
    }),
  evolutionReconnect: (workspace_id: string) =>
    request<{ instance: PartnerEvolutionInstance; qr_code: string | null; state: string }>("/api/cf-partner", {
      method: "POST",
      query: { section: "evolution", action: "reconnect" },
      body: { workspace_id },
    }),
  evolutionDelete: (workspace_id: string) =>
    request<{ deleted: boolean }>("/api/cf-partner", {
      method: "POST",
      query: { section: "evolution", action: "delete" },
      body: { workspace_id },
    }),
};

export interface PartnerEvolutionConfig {
  partner_id: string;
  mode: "platform" | "own";
  base_url: string;
  has_api_key: boolean;
  webhook_url: string;
  connection_status: string;
  last_checked_at: string | null;
  last_error: string;
  max_instances: number;
  max_messages_month: number;
  allow_client_own_number: boolean;
  active: boolean;
  revision: number;
}

export interface PartnerEvolutionInstance {
  id: string;
  workspace_id: string;
  workspace_name: string;
  instance_name: string;
  status: string;
  phone_number: string;
  profile_name: string;
  connected_at: string | null;
  last_seen_at: string | null;
  last_error: string;
  suspended: boolean;
}

export interface PartnerEvolutionOverview {
  config: PartnerEvolutionConfig;
  instances: PartnerEvolutionInstance[];
  events: Array<{
    id: string;
    workspace_id: string | null;
    instance_name: string;
    event_type: string;
    status: string;
    detail: string;
    created_at: string;
  }>;
  can_manage: boolean;
  companies: Array<{ workspace_id: string; company_name: string }>;
}

export interface AdminPartnerRow extends PartnerBranding {
  companies_count: number;
  active_companies: number;
  suspended_companies: number;
  commission_summary: { pending_cents: number; approved_cents: number; paid_cents: number; total_cents: number };
}

export interface AdminPartnersPayload {
  partners: AdminPartnerRow[];
  members: Array<Record<string, unknown>>;
  links: Array<Record<string, unknown>>;
  domains: PartnerDomainRow[];
  offers: PartnerOfferRow[];
  commissions: PartnerCommissionRow[];
  invites: PartnerInviteRow[];
  payout_requests?: PartnerPayoutRequestRow[];
  attributions?: PartnerAttributionRow[];
  payouts?: PartnerPayoutRow[];
  white_label_approvals?: Array<{
    id: string;
    partner_id: string;
    status: string;
    requirements: Record<string, unknown>;
    note: string;
    reviewed_at: string | null;
    updated_at: string;
  }>;
  partner_models?: Array<{
    key: string;
    label: string;
    summary: string;
    default_commission_pct: number;
    default_max_discount_pct: number;
    can_set_prices: boolean;
    can_create_offers: boolean;
    can_create_sub_resellers: boolean;
    can_use_own_domain: boolean;
  }>;
  official_plans: Array<{ slug: string; name: string; price_cents: number }>;
}

export const adminPartnerApi = {
  list: () => request<AdminPartnersPayload>("/api/cf-admin", { query: { action: "partners" } }),
  create: (body: Record<string, unknown>) =>
    request<PartnerBranding>("/api/cf-admin", { method: "POST", query: { action: "partners" }, body }),
  update: (body: Record<string, unknown>) =>
    request<PartnerBranding>("/api/cf-admin", { method: "PUT", query: { action: "partners" }, body }),
  linkMember: (body: { partner_id: string; email: string; role: string }) =>
    request<Record<string, unknown>>("/api/cf-admin", { method: "POST", query: { action: "partner-member" }, body }),
  removeMember: (id: string) =>
    request<{ removed: boolean }>("/api/cf-admin", { method: "DELETE", query: { action: "partner-member", id } }),
  assignCompany: (body: { partner_id: string; workspace_id: string }) =>
    request<Record<string, unknown>>("/api/cf-admin", {
      method: "POST",
      query: { action: "partner-assign-company" },
      body,
    }),
  transferCompany: (body: { link_id: string; target_partner_id: string }) =>
    request<Record<string, unknown>>("/api/cf-admin", {
      method: "POST",
      query: { action: "partner-transfer-company" },
      body,
    }),
  unassignCompany: (link_id: string) =>
    request<{ removed: boolean }>("/api/cf-admin", {
      method: "POST",
      query: { action: "partner-unassign-company" },
      body: { link_id },
    }),
  addDomain: (body: { partner_id: string; domain: string }) =>
    request<PartnerDomainRow>("/api/cf-admin", { method: "POST", query: { action: "partner-domain-add" }, body }),
  setDomainSsl: (body: { domain_id: string; ssl_status: string }) =>
    request<PartnerDomainRow>("/api/cf-admin", { method: "POST", query: { action: "partner-domain-ssl" }, body }),
  createCommission: (body: Record<string, unknown>) =>
    request<PartnerCommissionRow>("/api/cf-admin", {
      method: "POST",
      query: { action: "partner-commission-create" },
      body,
    }),
  setCommissionStatus: (body: { commission_id: string; status: string }) =>
    request<PartnerCommissionRow>("/api/cf-admin", {
      method: "POST",
      query: { action: "partner-commission-status" },
      body,
    }),
  setApproval: (body: { partner_id: string; decision: "approved" | "rejected" | "pending"; note?: string }) =>
    request<PartnerBranding>("/api/cf-admin", {
      method: "POST",
      query: { action: "partner-approval" },
      body,
    }),
  registerPayout: (body: { partner_id: string; method?: string; reference?: string; note?: string }) =>
    request<Record<string, unknown>>("/api/cf-admin", {
      method: "POST",
      query: { action: "partner-payout" },
      body,
    }),
  reviewPayoutRequest: (body: {
    request_id: string;
    decision: "approved" | "rejected" | "paid";
    note?: string;
    external_reference?: string;
    receipt_url?: string;
    method?: string;
  }) =>
    request<PartnerPayoutRequestRow>("/api/cf-admin", {
      method: "POST",
      query: { action: "partner-payout-request-review" },
      body,
    }),
  // Etapa 37 — hierarquia comercial, estorno tipificado, White Label e comprovante de repasse.
  updateHierarchy: (body: {
    partner_id: string;
    parent_partner_id?: string | null;
    parent_commission_pct?: number;
    max_sub_resellers?: number;
  }) =>
    request<PartnerBranding>("/api/cf-admin", {
      method: "POST",
      query: { action: "partner-hierarchy" },
      body,
    }),
  reverseCommission: (body: { commission_id: string; reason: string; kind?: string }) =>
    request<PartnerCommissionRow>("/api/cf-admin", {
      method: "POST",
      query: { action: "partner-commission-reverse" },
      body,
    }),
  reviewWhiteLabel: (body: { partner_id: string; decision: "approved" | "rejected" | "revoked"; note?: string }) =>
    request<{ partner_id: string; status: string; requirements: { ok: boolean; missing: string[] } }>(
      "/api/cf-admin",
      { method: "POST", query: { action: "partner-white-label-review" }, body },
    ),
  confirmPayoutReceipt: (body: { request_id: string; transfer_reference: string; receipt_url?: string }) =>
    request<PartnerPayoutRequestRow>("/api/cf-admin", {
      method: "POST",
      query: { action: "partner-payout-receipt" },
      body,
    }),
};
