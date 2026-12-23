import { supabaseAuthClient, supabasePublishableKey } from "./supabaseClient";

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseAuthClient.auth.getSession();
  const headers: Record<string, string> = { apikey: supabasePublishableKey };
  if (data.session?.access_token) headers["Authorization"] = `Bearer ${data.session.access_token}`;
  return headers;
}

async function request<T>(
  resource: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    query?: Record<string, string | undefined>;
    body?: unknown;
  } = {},
): Promise<T> {
  const url = new URL("/api/cf-collection", window.location.origin);
  url.searchParams.set("resource", "advanced");
  url.searchParams.set("sub", resource);
  for (const [k, v] of Object.entries(options.query ?? {})) {
    if (v !== undefined && v !== "") url.searchParams.set(k, v);
  }
  const headers = await authHeaders();
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const resp = await fetch(url.toString(), {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const payload = (await resp.json().catch(() => ({}))) as { data?: T; error?: string | null };
  if (!resp.ok || payload.error) {
    throw new Error(payload.error ?? `Erro na requisição (${resp.status}).`);
  }
  return payload.data as T;
}

// ── Tipos ────────────────────────────────────────────────────────────────────
export type ModuleKey =
  | "dashboard"
  | "clients"
  | "contracts"
  | "charges"
  | "finance"
  | "reports"
  | "team"
  | "developer"
  | "ai";
export type ActionKey = "view" | "create" | "edit" | "delete" | "approve";
export type JobRole =
  | "proprietario"
  | "administrador"
  | "financeiro"
  | "cobranca"
  | "atendimento"
  | "leitura";

export interface MemberAccess {
  jobRole: JobRole;
  permissions: Record<ModuleKey, ActionKey[]>;
  isOwner: boolean;
  legacyRole: string;
}

export interface Divergence {
  kind: string;
  severity: "info" | "warn" | "critical";
  charge_id?: string;
  transaction_id?: string;
  charge_code?: string;
  client_name?: string;
  expected_cents?: number;
  actual_cents?: number;
  difference_cents?: number;
  message: string;
}

export interface ReconciliationPayload {
  charges: Array<Record<string, unknown>>;
  transactions: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  divergences: Divergence[];
  suggestions: Array<{
    transaction_id: string;
    charge_id: string;
    charge_code: string;
    confidence: number;
    reason: string;
  }>;
  summary: {
    linked_count: number;
    reconciled_count: number;
    pending_reconciliation: number;
    total_linked_cents: number;
    divergent_cents: number;
    divergence_count: number;
    critical_count: number;
  };
}

export interface NegotiationRow {
  id: string;
  charge_id: string;
  client_id: string | null;
  kind: string;
  original_amount_cents: number;
  open_amount_cents: number;
  discount_pct: number;
  discount_cents: number;
  negotiated_total_cents: number;
  installments: number;
  installment_cents: number;
  first_due_date: string;
  last_due_date: string | null;
  status: string;
  notes: string;
  rejection_reason: string;
  created_at: string;
  approved_at: string | null;
  cf_charges?: {
    charge_code?: string;
    title?: string;
    due_date?: string;
    status?: string;
    cf_clients?: { name?: string } | null;
  } | null;
}

export interface OverdueCharge {
  id: string;
  charge_code: string;
  title: string;
  amount_cents: number;
  paid_amount_cents: number;
  open_amount_cents: number;
  due_date: string;
  status: string;
  days_overdue: number;
  cf_clients?: { name?: string; phone_sanitized?: string } | null;
}

export interface PayableRow {
  id: string;
  description: string;
  category: string;
  amount_cents: number;
  due_date: string;
  status: string;
  effective_status: string;
  recurrence: string;
  paid_at: string | null;
  payment_method: string;
  receipt_url: string;
  notes: string;
  supplier_id: string | null;
  cost_center_id: string | null;
  cf_suppliers?: { name?: string } | null;
  cf_cost_centers?: { name?: string } | null;
}

export interface SupplierRow {
  id: string;
  name: string;
  document: string;
  email: string;
  phone: string;
  notes: string;
  status: string;
}

export interface CostCenterRow {
  id: string;
  name: string;
  code: string;
  notes: string;
  is_active: boolean;
}

export interface PayablesPayload {
  payables: PayableRow[];
  suppliers: SupplierRow[];
  cost_centers: CostCenterRow[];
  totals: { pending_cents: number; overdue_cents: number; paid_cents: number; count: number };
}

export interface CashflowPayload {
  cashflow: {
    from: string;
    to: string;
    realized_income_cents: number;
    realized_expense_cents: number;
    realized_net_cents: number;
    forecast_income_cents: number;
    forecast_expense_cents: number;
    projected_balance_cents: number;
    current_balance_cents: number;
    evolution: Array<{
      month: string;
      label: string;
      income_cents: number;
      expense_cents: number;
      net_cents: number;
      forecast_income_cents: number;
      forecast_expense_cents: number;
    }>;
  };
  dre: {
    gross_revenue_cents: number;
    deductions_cents: number;
    net_revenue_cents: number;
    operating_expenses_cents: number;
    result_cents: number;
    margin_pct: number;
    income_lines: Array<{ category: string; amount_cents: number }>;
    expense_lines: Array<{ category: string; amount_cents: number }>;
  };
}

export interface ReportsPayload {
  period: { from: string; to: string };
  cashflow: CashflowPayload["cashflow"];
  dre: CashflowPayload["dre"];
  receipts: {
    count: number;
    total_cents: number;
    items: Array<{
      id: string;
      charge_code: string;
      client_name: string;
      amount_cents: number;
      paid_at: string | null;
      due_date: string;
    }>;
  };
  delinquency: {
    overdue_count: number;
    overdue_cents: number;
    delinquency_rate_pct: number;
    items: Array<{
      id: string;
      charge_code: string;
      client_name: string;
      amount_cents: number;
      paid_amount_cents: number;
      due_date: string;
      status: string;
    }>;
  };
  charges: {
    total: number;
    open_count: number;
    open_cents: number;
    paid_count: number;
    cancelled_count: number;
    by_status: Array<{ status: string; count: number; amount_cents: number }>;
  };
  clients: {
    total: number;
    active: number;
    delinquent: number;
    inactive: number;
    items: Array<{
      id: string;
      name: string;
      status: string;
      total_billed_cents: number;
      total_paid_cents: number;
      created_at: string;
    }>;
  };
  contracts: {
    total: number;
    active: number;
    mrr_cents: number;
    items: Array<{
      id: string;
      name: string;
      client_name: string;
      amount_cents: number;
      periodicity: string;
      status: string;
      next_billing_date: string | null;
    }>;
  };
  expenses: {
    total_cents: number;
    pending_cents: number;
    items: Array<{
      id: string;
      description: string;
      category: string;
      supplier_name: string;
      cost_center_name: string;
      amount_cents: number;
      due_date: string;
      paid_at: string | null;
      status: string;
    }>;
  };
  collection_ruler: {
    sent: number;
    failed: number;
    success_rate_pct: number;
    by_template: Array<{
      template_key: string;
      sent: number;
      failed: number;
      pending: number;
      cancelled: number;
    }>;
  };
  messages: {
    sent: number;
    failed: number;
    total: number;
    by_event: Array<{ event_type: string; count: number }>;
  };
  subscription: {
    status: string;
    plan_name: string;
    billing_type: string;
    starts_at: string | null;
    ends_at: string | null;
    members: number;
  };
}

export interface TeamPayload {
  members: Array<{
    id: string;
    user_id: string;
    display_name: string;
    email: string;
    role: string;
    job_role: JobRole;
    permissions: Record<ModuleKey, ActionKey[]>;
    status: string;
    created_at: string;
  }>;
  invites: Array<{
    id: string;
    email: string;
    job_role: JobRole;
    status: string;
    expires_at: string;
    created_at: string;
    accepted_at: string | null;
  }>;
  roles: Array<{ key: JobRole; label: string; description: string }>;
  modules: Array<{ key: ModuleKey; label: string }>;
  member_limit: number | null;
  member_count: number;
}

export interface ApiKeyRow {
  id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  rate_limit_per_min: number;
  is_active: boolean;
  revoked_at: string | null;
  last_used_at: string | null;
  request_count: number;
  created_at: string;
}

export interface WebhookRow {
  id: string;
  name: string;
  url: string;
  events: string[];
  is_active: boolean;
  created_at: string;
}

export interface DeliveryRow {
  id: string;
  webhook_id: string;
  event: string;
  dedupe_key: string;
  status: string;
  attempts: number;
  last_status_code: number | null;
  last_error: string;
  delivered_at: string | null;
  created_at: string;
}

export interface AiInsight {
  kind: string;
  title: string;
  severity: "info" | "warn" | "critical" | "good";
  summary: string;
  evidence: Array<Record<string, unknown>>;
  recommendation: string;
}

export interface AiPayload {
  period: { from: string; to: string };
  criteria: string;
  narrative: string;
  insights: AiInsight[];
  counts: Record<string, number>;
}

// ── Cliente ──────────────────────────────────────────────────────────────────
export const advancedApi = {
  me: () => request<MemberAccess>("me").catch(() => null),

  reconciliation: {
    get: () => request<ReconciliationPayload>("reconciliation"),
    history: () => request<Array<Record<string, unknown>>>("reconciliation", { query: { action: "history" } }),
    auto: () =>
      request<{ linked: number; suggestions: number; remaining_divergences: number }>("reconciliation", {
        method: "POST",
        query: { action: "auto" },
        body: {},
      }),
    link: (transaction_id: string, charge_id: string, note?: string) =>
      request<{ linked: boolean; divergence_cents: number }>("reconciliation", {
        method: "POST",
        query: { action: "link" },
        body: { transaction_id, charge_id, note },
      }),
    unlink: (transaction_id: string) =>
      request<{ unlinked: boolean }>("reconciliation", {
        method: "POST",
        query: { action: "unlink" },
        body: { transaction_id },
      }),
    markReconciled: (transaction_id: string, note?: string) =>
      request<{ reconciled: boolean }>("reconciliation", {
        method: "POST",
        query: { action: "mark-reconciled" },
        body: { transaction_id, note },
      }),
  },

  negotiations: {
    overdue: () =>
      request<{ overdue: OverdueCharge[]; negotiations: NegotiationRow[] }>("negotiations", {
        query: { action: "overdue" },
      }),
    list: (status?: string) =>
      request<NegotiationRow[]>("negotiations", { query: { status } }),
    history: (negotiation_id: string) =>
      request<Array<Record<string, unknown>>>("negotiations", {
        query: { action: "history", negotiation_id },
      }),
    simulate: (payload: {
      charge_id: string;
      discount_pct: number;
      installments: number;
      first_due_date: string;
    }) =>
      request<{
        charge_id: string;
        open_amount_cents: number;
        discount_pct: number;
        discount_cents: number;
        negotiated_total_cents: number;
        installments: number;
        installment_cents: number;
        first_due_date: string;
        last_due_date: string;
        schedule: Array<{ number: number; due_date: string; amount_cents: number }>;
      }>("negotiations", { method: "POST", query: { action: "simulate" }, body: payload }),
    create: (payload: {
      charge_id: string;
      discount_pct: number;
      installments: number;
      first_due_date: string;
      notes?: string;
    }) =>
      request<{ negotiation: NegotiationRow; schedule: Array<Record<string, unknown>> }>(
        "negotiations",
        { method: "POST", query: { action: "create" }, body: payload },
      ),
    approve: (negotiation_id: string) =>
      request<{ negotiation: NegotiationRow; created_charges: number }>("negotiations", {
        method: "POST",
        query: { action: "approve" },
        body: { negotiation_id },
      }),
    reject: (negotiation_id: string, reason: string) =>
      request<NegotiationRow>("negotiations", {
        method: "POST",
        query: { action: "reject" },
        body: { negotiation_id, reason },
      }),
    cancel: (negotiation_id: string) =>
      request<NegotiationRow>("negotiations", {
        method: "POST",
        query: { action: "cancel" },
        body: { negotiation_id },
      }),
  },

  payables: {
    list: (status?: string) => request<PayablesPayload>("payables", { query: { status } }),
    create: (payload: Record<string, unknown>) =>
      request<{ payable: PayableRow; generated: number }>("payables", {
        method: "POST",
        body: payload,
      }),
    update: (id: string, payload: Record<string, unknown>) =>
      request<PayableRow>("payables", { method: "PATCH", query: { id }, body: payload }),
    pay: (payable_id: string, payload: Record<string, unknown>) =>
      request<PayableRow>("payables", {
        method: "POST",
        query: { action: "pay" },
        body: { payable_id, ...payload },
      }),
    cancel: (payable_id: string) =>
      request<PayableRow>("payables", {
        method: "POST",
        query: { action: "cancel" },
        body: { payable_id },
      }),
    history: (payable_id: string) =>
      request<Array<Record<string, unknown>>>("payables", {
        query: { action: "history", payable_id },
      }),
    suppliers: {
      list: () => request<SupplierRow[]>("payables", { query: { section: "suppliers" } }),
      create: (payload: Record<string, unknown>) =>
        request<SupplierRow>("payables", { method: "POST", query: { section: "suppliers" }, body: payload }),
      update: (id: string, payload: Record<string, unknown>) =>
        request<SupplierRow>("payables", {
          method: "PATCH",
          query: { section: "suppliers", id },
          body: payload,
        }),
      remove: (id: string) =>
        request<{ deleted: boolean }>("payables", {
          method: "DELETE",
          query: { section: "suppliers", id },
        }),
    },
    costCenters: {
      list: () => request<CostCenterRow[]>("payables", { query: { section: "cost-centers" } }),
      create: (payload: Record<string, unknown>) =>
        request<CostCenterRow>("payables", {
          method: "POST",
          query: { section: "cost-centers" },
          body: payload,
        }),
      remove: (id: string) =>
        request<{ deleted: boolean }>("payables", {
          method: "DELETE",
          query: { section: "cost-centers", id },
        }),
    },
  },

  finance: {
    cashflow: (from: string, to: string, months = 6) =>
      request<CashflowPayload>("finance", { query: { action: "cashflow", from, to, months: String(months) } }),
  },

  reports: {
    get: (from: string, to: string) =>
      request<ReportsPayload>("reports", { query: { action: "reports", from, to } }),
    exportRows: (kind: string, from: string, to: string) =>
      request<{ kind: string; from: string; to: string; rows: Array<Record<string, string | number>> }>(
        "reports",
        { query: { action: "export", kind, from, to } },
      ),
  },

  team: {
    get: () => request<TeamPayload>("team"),
    invite: (payload: { email: string; job_role: JobRole; permissions?: Record<string, string[]> }) =>
      request<{
        invite: TeamPayload["invites"][number];
        email_sent: boolean;
        email_error: string | null;
        invite_link: string;
      }>("team", { method: "POST", query: { action: "invite" }, body: payload }),
    revokeInvite: (invite_id: string) =>
      request<{ revoked: boolean }>("team", {
        method: "POST",
        query: { action: "revoke-invite" },
        body: { invite_id },
      }),
    updateMember: (id: string, payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("team", { method: "PATCH", query: { id }, body: payload }),
    removeMember: (id: string) =>
      request<{ removed: boolean }>("team", { method: "DELETE", query: { id } }),
    acceptInfo: (token: string) =>
      request<{ workspace_name: string; email: string; job_role: string; status: string }>("team", {
        query: { action: "accept-info", token },
      }),
    accept: (token: string) =>
      request<{ accepted: boolean; workspace_id: string }>("team", {
        method: "POST",
        query: { action: "accept" },
        body: { token },
      }),
  },

  developer: {
    keys: () =>
      request<{ keys: ApiKeyRow[]; usage: Array<Record<string, unknown>>; scopes: Array<{ key: string; label: string }> }>(
        "developer",
        { query: { section: "keys" } },
      ),
    createKey: (payload: { name: string; scopes: string[]; rate_limit_per_min: number }) =>
      request<{ key: ApiKeyRow; secret: string }>("developer", {
        method: "POST",
        query: { section: "keys" },
        body: payload,
      }),
    revokeKey: (key_id: string) =>
      request<{ revoked: boolean }>("developer", {
        method: "POST",
        query: { section: "keys", action: "revoke" },
        body: { key_id },
      }),
    webhooks: () =>
      request<{ webhooks: WebhookRow[]; deliveries: DeliveryRow[]; events: string[] }>("developer", {
        query: { section: "webhooks" },
      }),
    createWebhook: (payload: { name: string; url: string; events: string[] }) =>
      request<{ webhook: WebhookRow; secret: string }>("developer", {
        method: "POST",
        query: { section: "webhooks" },
        body: payload,
      }),
    updateWebhook: (id: string, payload: Record<string, unknown>) =>
      request<WebhookRow>("developer", { method: "PATCH", query: { section: "webhooks", id }, body: payload }),
    removeWebhook: (id: string) =>
      request<{ deleted: boolean }>("developer", {
        method: "DELETE",
        query: { section: "webhooks", id },
      }),
    testWebhook: (webhook_id: string) =>
      request<{ delivered: boolean; status_code: number; error: string | null }>("developer", {
        method: "POST",
        query: { section: "webhooks", action: "test" },
        body: { webhook_id },
      }),
    openapi: () => request<Record<string, unknown>>("developer", { query: { action: "openapi" } }),
  },

  ai: {
    get: (from: string, to: string) => request<AiPayload>("ai", { query: { from, to } }),
    narrative: (payload: { prompt: string; from: string; to: string }) =>
      request<{ answer: string; model: string; facts: string }>("ai", {
        method: "POST",
        query: { action: "narrative" },
        body: payload,
      }),
    history: () => request<Array<Record<string, unknown>>>("ai", { query: { action: "history" } }),
  },

  intelligence: {
    analytics: (params: { from: string; to: string; client_id?: string; category?: string; status?: string }) =>
      request<IntelAnalytics>("intelligence", { query: { section: "analytics", ...params } }),
    forecast: () => request<IntelForecast>("intelligence", { query: { section: "forecast" } }),
    risk: () => request<IntelRiskPayload>("intelligence", { query: { section: "risk" } }),
    saveRiskSettings: (payload: { attention_score: number; high_score: number }) =>
      request<{ attention_score: number; high_score: number }>("intelligence", {
        method: "POST",
        query: { section: "risk-settings" },
        body: payload,
      }),
    alerts: (status = "active") =>
      request<IntelAlert[]>("intelligence", { query: { section: "alerts", status } }),
    syncAlerts: () =>
      request<{ generated: number }>("intelligence", {
        method: "POST",
        query: { section: "alerts-sync" },
        body: {},
      }),
    alertAction: (alert_id: string, action: "read" | "archive" | "restore") =>
      request<{ updated: boolean }>("intelligence", {
        method: "POST",
        query: { section: "alerts", action },
        body: { alert_id },
      }),
    ask: (question: string) =>
      request<IntelAnswer>("intelligence", {
        method: "POST",
        query: { section: "assistant" },
        body: { question },
      }),
    assistantHistory: () =>
      request<Array<Record<string, unknown>>>("intelligence", { query: { section: "assistant" } }),
    report: (kind: string, from: string, to: string) =>
      request<IntelReport>("intelligence", { query: { section: "reports", kind, from, to } }),
    provider: () =>
      request<{ config: IntelProviderConfig; monthly_used: number }>("intelligence", {
        query: { section: "provider" },
      }),
    saveProvider: (payload: Record<string, unknown>) =>
      request<{ config: IntelProviderConfig }>("intelligence", {
        method: "POST",
        query: { section: "provider" },
        body: payload,
      }),
    usage: () =>
      request<Array<Record<string, unknown>>>("intelligence", { query: { section: "usage" } }),
  },
};

// ── Tipos da Fase 6 (Inteligência Financeira) ────────────────────────────────
export interface IntelAnalytics {
  period: { from: string; to: string };
  kpis: {
    revenue_received_cents: number;
    revenue_forecast_cents: number;
    expenses_cents: number;
    operating_result_cents: number;
    delinquency_rate_pct: number;
    mrr_cents: number;
    mrr_evolution: Array<{ month: string; label: string; mrr_cents: number }>;
    average_ticket_cents: number;
    recovery_rate_pct: number;
    active_contracts: number;
    cancelled_contracts: number;
    growth_trend_pct: number;
  };
  revenue_evolution: Array<{
    month: string;
    label: string;
    received_cents: number;
    forecast_cents: number;
    expenses_cents: number;
    result_cents: number;
  }>;
  top_clients: Array<{ client_id: string; name: string; billed_cents: number; paid_cents: number; open_cents: number }>;
  comparison: { current_received_cents: number; previous_received_cents: number; delta_pct: number | null };
  empty: boolean;
}

export interface IntelForecast {
  generated_at: string;
  today: string;
  current_balance_cents: number;
  confidence: "low" | "medium" | "high";
  confidence_reason: string;
  historical_late_rate_pct: number;
  historical_avg_delay_days: number;
  horizons: Array<{
    days: 30 | 60 | 90;
    from: string;
    to: string;
    scenarios: Record<
      "conservative" | "probable" | "optimistic",
      { label: string; inflow_cents: number; outflow_cents: number; net_cents: number; projected_balance_cents: number }
    >;
    commitments_cents: number;
    at_risk_cents: number;
    assumptions: string[];
  }>;
  disclaimer: string;
}

export interface IntelRiskClient {
  client_id: string;
  client_name: string;
  level: "low" | "attention" | "high";
  level_label: string;
  score: number;
  charges_total: number;
  overdue_count: number;
  overdue_cents: number;
  late_paid_count: number;
  avg_delay_days: number;
  max_delay_days: number;
  agreements_total: number;
  agreements_approved: number;
  agreements_broken: number;
  payment_behavior: string;
  trend: "improving" | "stable" | "worsening";
  explanation: string[];
}

export interface IntelRiskPayload {
  settings: { attention_score: number; high_score: number };
  clients: IntelRiskClient[];
}

export interface IntelAlert {
  id: string;
  kind: string;
  severity: "info" | "warn" | "critical" | "good";
  title: string;
  reason: string;
  impact_cents: number;
  period_start: string | null;
  period_end: string | null;
  recommendation: string;
  status: "active" | "read" | "archived";
  last_seen_at: string;
}

export interface IntelAnswer {
  intent: string;
  question: string;
  answer: string;
  criteria: string;
  period: { from: string; to: string };
  kind: "realized" | "forecast" | "estimated" | "mixed";
  tables: Array<{ title: string; columns: string[]; rows: Array<Array<string | number>> }>;
  chart: { type: "bar" | "line"; label: string; points: Array<{ label: string; value: number }> } | null;
  insufficient_data: boolean;
  generated_at: string;
}

export interface IntelReport {
  kind: string;
  title: string;
  period: { from: string; to: string };
  generated_at: string;
  summary: string;
  sections: Array<{ heading: string; lines: string[] }>;
  rows: Array<Record<string, string | number>>;
  columns: string[];
}

export interface IntelProviderConfig {
  enabled: boolean;
  provider: "openai" | "gemini" | "anthropic";
  model: string;
  api_key_last4: string;
  monthly_request_limit: number;
  cache_ttl_minutes: number;
  has_key: boolean;
}
