import { supabaseAuthClient } from "./supabaseClient";
export async function adminRequest<T>(
  action: string,
  options: {
    method?: string;
    body?: unknown;
    workspaceId?: string;
    page?: number;
    query?: Record<string, string>;
  } = {},
): Promise<T> {
  const { data } = await supabaseAuthClient.auth.getSession();
  const query = new URLSearchParams({ action });
  if (options.workspaceId) query.set("workspace_id", options.workspaceId);
  if (options.page) query.set("page", String(options.page));
  for (const [k, v] of Object.entries(options.query ?? {})) query.set(k, v);
  const response = await fetch(`/api/cf-admin?${query}`, {
    method: options.method ?? "GET",
    headers: {
      Authorization: `Bearer ${data.session?.access_token ?? ""}`,
      "Content-Type": "application/json",
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const payload = await response.json();
  if (!response.ok || payload.error)
    throw new Error(payload.error ?? "Não foi possível concluir a operação.");
  return payload.data;
}
export interface EvolutionAdminConfig {
  base_url: string;
  selected_instance: string;
  has_api_key: boolean;
  has_auth_token: boolean;
  api_version: string;
  connection_status: string;
  last_checked_at: string | null;
  last_error: string | null;
  webhook_url: string;
  revision: number;
}
export interface AdminRow {
  id: string;
  [key: string]: unknown;
}
export interface AdminList {
  items: AdminRow[];
  total: number;
  page: number;
}

// Fase 16 — Central Administrativa avançada
export interface CentralDashboard {
  generated_at: string;
  total_companies: number;
  active_companies: number;
  suspended_companies: number;
  partners_active: number;
  partners_pending: number;
  active_subscriptions: number;
  trial_subscriptions: number;
  overdue_subscriptions: number;
  cancelled_subscriptions: number;
  mrr_cents: number;
  revenue_by_plan: Array<{ plan: string; active: number; mrr_cents: number }>;
  new_companies_30d: number;
  new_companies_month: number;
  new_companies_prev_month: number;
  monthly_growth_pct: number;
  cancellations_30d: number;
  conversion_rate: number;
  platform_revenue_cents: number;
  platform_revenue_30d_cents: number;
  note: string;
}

export interface CentralCompanyRow {
  id: string;
  name: string;
  slug: string;
  email: string;
  phone: string;
  document_cnpj: string;
  created_at: string;
  admin_status: string;
  suspended_reason: string;
  subscription_status: string | null;
  plan_name: string;
  price_cents: number;
  next_due_at: string | null;
  partner_id: string | null;
  partner_name: string;
}

export interface CentralCompanyDetail {
  workspace: Record<string, unknown>;
  members: Array<Record<string, unknown>>;
  subscription: Record<string, unknown> | null;
  plan: Record<string, unknown> | null;
  partner: { id: string; commercial_name: string; kind: string; status: string } | null;
  support_history: Array<Record<string, unknown>>;
  admin_actions: Array<Record<string, unknown>>;
  usage: { members: number; clients: number; charges_total: number };
  financial: { open_cents: number; paid_cents: number; charges_count: number; note: string };
}

export interface CentralSubscriptionRow extends Record<string, unknown> {
  id: string;
  workspace_id: string;
  plan_id: string;
  status: string;
  workspace_name: string;
  workspace_email: string;
  workspace_admin_status: string;
  plan_name: string;
  overdue: boolean;
  last_payment: Record<string, unknown> | null;
}

export interface CentralFinance {
  subscription_revenue_cents: number;
  subscription_revenue_count: number;
  revenue_by_partner: Array<{
    partner_id: string;
    partner_name: string;
    revenue_cents: number;
    commissions_pending_cents: number;
    commissions_paid_cents: number;
  }>;
  commissions_pending_cents: number;
  commissions_paid_cents: number;
  payouts: Array<Record<string, unknown>>;
  cancellations_count: number;
  platform_delinquency_count: number;
  platform_delinquency_cents: number;
  note: string;
}

export interface CentralDomainHealth {
  partner_domains_total: number;
  partner_domains_live: number;
  partner_domains_pending_ssl: number;
  partner_domains_pending_dns: number;
  workspace_domains_total: number;
  workspace_domains_live: number;
  workspace_domains_pending_ssl: number;
  workspace_domains_pending_dns: number;
  checked_at: string;
}

export interface CentralWhiteLabel {
  workspace_brands: Array<Record<string, unknown>>;
  workspace_domains: Array<Record<string, unknown>>;
  partner_domains: Array<Record<string, unknown>>;
  partners: Array<Record<string, unknown>>;
  domain_health: CentralDomainHealth | null;
  verification_logs: Array<Record<string, unknown>>;
}

export interface CentralOpsHub {
  support_open: number;
  privacy_open: number;
  webhook_failures_24h: number;
  scheduled_overdue: number;
  alerts_open: number;
  ai_errors_24h: number;
  evolution_configured: number;
  mercadopago_configured: boolean;
  mercadopago_environment: string;
  portal_requests_open: number;
  active_webhooks: number;
}

// Etapa 31 — Prontidão para publicação (go-live)
export interface LaunchAutoItem {
  key: string;
  area: string;
  label: string;
  status: "ok" | "attention" | "blocked" | "manual";
  blocking: boolean;
  detail: string;
  owner: string;
}

export interface LaunchManualItem {
  key: string;
  area: string;
  label: string;
  hint: string;
  blocking: boolean;
  status: string;
  notes: string;
  evidence: string;
  checked_at: string | null;
  updated_at: string | null;
}

export interface LaunchPayload {
  generated_at: string;
  auto: LaunchAutoItem[];
  manual: LaunchManualItem[];
  summary: {
    auto_total: number;
    auto_ok: number;
    auto_attention: number;
    auto_blocked: number;
    manual_total: number;
    manual_ok: number;
    manual_pending: number;
    manual_blocked: number;
    blocking_pending: string[];
    ready: boolean;
  };
}

export const centralApi = {
  dashboard: () => adminRequest<CentralDashboard>("central-dashboard"),
  companies: (q: string) =>
    adminRequest<{ items: CentralCompanyRow[]; total: number }>("central-companies", {
      query: q ? { q } : undefined,
    }),
  companyDetail: (workspaceId: string, justification: string) =>
    adminRequest<CentralCompanyDetail>("central-company-detail", {
      workspaceId,
      query: { justification },
    }),
  setCompanyStatus: (body: { workspace_id: string; status: "active" | "suspended"; reason: string }) =>
    adminRequest<{ workspace_id: string; admin_status: string }>("central-company-status", {
      method: "POST",
      body,
    }),
  subscriptions: () =>
    adminRequest<{ items: CentralSubscriptionRow[]; plans: Array<Record<string, unknown>> }>(
      "central-subscriptions",
    ),
  updateSubscription: (body: {
    workspace_id: string;
    plan_id: string;
    status: string;
    reason: string;
  }) => adminRequest<{ saved: boolean }>("central-subscription-update", { method: "POST", body }),
  finance: () => adminRequest<CentralFinance>("central-finance"),
  whiteLabel: () => adminRequest<CentralWhiteLabel>("central-whitelabel"),
  setWorkspaceDomainSsl: (body: { domain_id: string; ssl_status: string }) =>
    adminRequest<Record<string, unknown>>("central-workspace-domain-ssl", { method: "POST", body }),
  opsHub: () => adminRequest<CentralOpsHub>("central-ops-hub"),
  accessLogs: () =>
    adminRequest<Array<Record<string, unknown>>>("central-access-logs"),
  launch: () => adminRequest<LaunchPayload>("central-launch"),
  saveLaunchCheck: (body: {
    check_key: string;
    status: string;
    notes?: string;
    evidence?: string;
  }) => adminRequest<LaunchPayload>("central-launch-check", { method: "POST", body }),
};
