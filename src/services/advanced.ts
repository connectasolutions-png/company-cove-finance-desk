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
  // Etapa 40 — limite de tempo para requisições do módulo avançado.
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
  /** Etapa 33 — recursos efetivos (plano + liberações da empresa + permissão do usuário). */
  features?: Record<string, boolean>;
  feature_details?: Record<
    string,
    {
      key: string;
      label: string;
      category: string;
      special: boolean;
      planState: string;
      override: string | null;
      userEffect: string | null;
      enabled: boolean;
      reason: string;
    }
  >;
  plan_slug?: string;
  plan_name?: string;
  suspended?: boolean;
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

export interface PortalRequestSettings {
  allow_discount_requests: boolean;
  max_discount_pct: number;
  allow_installments: boolean;
  max_installments: number;
  allow_due_date_change: boolean;
  allow_agreement: boolean;
  allow_attachment: boolean;
}

export interface PortalRequestAdminRow {
  id: string;
  workspace_id: string;
  client_id: string;
  charge_id: string;
  kind: "discount" | "installment" | "due_date_change" | "agreement";
  status: "received" | "in_review" | "needs_info" | "approved" | "rejected" | "cancelled";
  original_amount_cents: number;
  open_amount_cents: number;
  requested_discount_cents: number;
  requested_installments: number;
  requested_due_date: string | null;
  requested_total_cents: number;
  justification: string;
  payment_proposal: string;
  attachment_name: string;
  decided_discount_cents: number;
  decided_final_cents: number;
  decided_installments: number;
  decided_first_due_date: string | null;
  decision_reason: string;
  info_request: string;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
  client?: { id?: string; name?: string; email?: string; phone_sanitized?: string; company_name?: string } | null;
  charge?: {
    id?: string;
    charge_code?: string;
    title?: string;
    amount_cents?: number;
    paid_amount_cents?: number;
    due_date?: string;
    status?: string;
  } | null;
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
  approved_role?: string;
  accepted_at?: string | null;
  accepted_by_name?: string;
  acceptance_channel?: string;
  acceptance_note?: string;
  cf_charges?: {
    charge_code?: string;
    title?: string;
    due_date?: string;
    status?: string;
    cf_clients?: { name?: string } | null;
  } | null;
}

export interface NegotiationProposalRow {
  id: string;
  negotiation_id: string;
  version: number;
  discount_pct: number;
  discount_cents: number;
  installments: number;
  installment_cents: number;
  negotiated_total_cents: number;
  first_due_date: string;
  last_due_date: string | null;
  status: "pending" | "approved" | "rejected" | "superseded" | "accepted";
  requires_approval: boolean;
  decision_note: string;
  decided_at: string | null;
  created_at: string;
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
    management_note?: string;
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
    proposals: (negotiation_id: string) =>
      request<NegotiationProposalRow[]>("negotiations", {
        query: { action: "proposals", negotiation_id },
      }),
    propose: (payload: {
      negotiation_id: string;
      discount_pct: number;
      installments: number;
      first_due_date: string;
    }) =>
      request<{ proposal: NegotiationProposalRow; schedule: Array<Record<string, unknown>> }>(
        "negotiations",
        { method: "POST", query: { action: "propose" }, body: payload },
      ),
    decideProposal: (proposal_id: string, decision: "approve" | "reject", note?: string) =>
      request<{ proposal: NegotiationProposalRow }>("negotiations", {
        method: "POST",
        query: { action: "decide-proposal" },
        body: { proposal_id, decision, note },
      }),
    accept: (payload: { negotiation_id: string; accepted_by_name?: string; channel?: string; note?: string }) =>
      request<{ negotiation: NegotiationRow }>("negotiations", {
        method: "POST",
        query: { action: "accept" },
        body: payload,
      }),
  },

  portalRequests: {
    list: (filters?: { status?: string; kind?: string; charge_id?: string }) =>
      request<{
        requests: PortalRequestAdminRow[];
        settings: PortalRequestSettings;
      }>("portal-requests", { query: filters }),
    detail: (request_id: string) =>
      request<{
        request: PortalRequestAdminRow;
        history: Array<Record<string, unknown>>;
        client: Record<string, unknown> | null;
        charge: Record<string, unknown> | null;
        attachment_url: string;
      }>("portal-requests", { query: { action: "detail", request_id } }),
    settings: () => request<PortalRequestSettings>("portal-requests", { query: { action: "settings" } }),
    saveSettings: (payload: Partial<PortalRequestSettings>) =>
      request<PortalRequestSettings>("portal-requests", {
        method: "POST",
        query: { action: "settings" },
        body: payload,
      }),
    startReview: (request_id: string) =>
      request<{ request: PortalRequestAdminRow }>("portal-requests", {
        method: "POST",
        query: { action: "start-review" },
        body: { request_id },
      }),
    requestInfo: (request_id: string, message: string) =>
      request<{ request: PortalRequestAdminRow }>("portal-requests", {
        method: "POST",
        query: { action: "request-info" },
        body: { request_id, message },
      }),
    approve: (payload: {
      request_id: string;
      discount_cents?: number;
      installments?: number;
      first_due_date?: string;
      reason?: string;
    }) =>
      request<{
        request: PortalRequestAdminRow;
        created_charges: number;
        schedule: Array<{ number: number; due_date: string; amount_cents: number }>;
      }>("portal-requests", { method: "POST", query: { action: "approve" }, body: payload }),
    reject: (request_id: string, reason: string) =>
      request<{ request: PortalRequestAdminRow }>("portal-requests", {
        method: "POST",
        query: { action: "reject" },
        body: { request_id, reason },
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
    retryDelivery: (delivery_id: string) =>
      request<{ delivered: boolean; status_code: number; error: string | null; attempts: number }>(
        "developer",
        {
          method: "POST",
          query: { section: "webhooks", action: "retry" },
          body: { delivery_id },
        },
      ),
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

  helpAgent: {
    ask: (
      question: string,
      history?: Array<{ role: "user" | "assistant"; content: string }>,
    ) =>
      request<HelpAgentAnswer>("help-agent", {
        method: "POST",
        body: { question, history: history ?? [] },
      }),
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
    patterns: () => request<IntelPatterns>("intelligence", { query: { section: "patterns" } }),
    provider: () =>
      request<{ config: IntelProviderConfig; monthly_used: number; consent: IntelConsentSummary }>("intelligence", {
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
    indicators: () =>
      request<IntelIndicators>("intelligence", { query: { section: "indicators" } }),
    behavior: () =>
      request<IntelBehavior>("intelligence", { query: { section: "behavior" } }),
    testProvider: () =>
      request<{ config: IntelProviderConfig; status: string; message: string }>("intelligence", {
        method: "POST",
        query: { section: "provider-test" },
        body: {},
      }),
  },

  planning: {
    budgets: (budget_id?: string) =>
      request<PlanningBudgetsPayload>("planning", { query: { section: "budgets", budget_id } }),
    createBudget: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("planning", {
        method: "POST",
        query: { section: "budgets" },
        body: payload,
      }),
    updateBudget: (id: string, payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("planning", {
        method: "PATCH",
        query: { section: "budgets", id },
        body: payload,
      }),
    duplicateBudget: (budget_id: string, payload: Record<string, unknown> = {}) =>
      request<Record<string, unknown>>("planning", {
        method: "POST",
        query: { section: "budgets", action: "duplicate" },
        body: { budget_id, ...payload },
      }),
    closeBudget: (budget_id: string) =>
      request<Record<string, unknown>>("planning", {
        method: "POST",
        query: { section: "budgets", action: "close" },
        body: { budget_id },
      }),
    deleteBudget: (id: string) =>
      request<{ deleted: boolean }>("planning", {
        method: "DELETE",
        query: { section: "budgets", id },
      }),
    costCenterResults: (from: string, to: string) =>
      request<PlanningCostCenterPayload>("planning", {
        query: { section: "cost-centers", action: "results", from, to },
      }),
    allocations: (transaction_id: string) =>
      request<Array<Record<string, unknown>>>("planning", {
        query: { section: "cost-centers", action: "allocations", transaction_id },
      }),
    allocate: (transaction_id: string, allocations: Array<{ cost_center_id: string; share_pct: number }>) =>
      request<{ saved: boolean; count: number }>("planning", {
        method: "POST",
        query: { section: "cost-centers", action: "allocate" },
        body: { transaction_id, allocations },
      }),
    categories: () =>
      request<Array<Record<string, unknown>>>("planning", { query: { section: "categories" } }),
    createCategory: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("planning", {
        method: "POST",
        query: { section: "categories" },
        body: payload,
      }),
    updateCategory: (id: string, payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("planning", {
        method: "PATCH",
        query: { section: "categories", id },
        body: payload,
      }),
    deleteCategory: (id: string) =>
      request<{ deleted: boolean }>("planning", {
        method: "DELETE",
        query: { section: "categories", id },
      }),
    rules: () =>
      request<Array<Record<string, unknown>>>("planning", {
        query: { section: "categories", action: "rules" },
      }),
    createRule: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("planning", {
        method: "POST",
        query: { section: "categories", action: "rules" },
        body: payload,
      }),
    deleteRule: (id: string) =>
      request<{ deleted: boolean }>("planning", {
        method: "DELETE",
        query: { section: "categories", action: "rules", id },
      }),
    applyRules: (dry_run: boolean) =>
      request<{ dry_run: boolean; matched: number; changes: Array<Record<string, unknown>> }>(
        "planning",
        { method: "POST", query: { section: "categories", action: "apply-rules" }, body: { dry_run } },
      ),
    classificationHistory: () =>
      request<Array<Record<string, unknown>>>("planning", {
        query: { section: "categories", action: "history" },
      }),
    goals: () => request<PlanningGoalsPayload>("planning", { query: { section: "goals" } }),
    budgetRule: (month?: string) =>
      request<PlanningBudgetRulePayload>("planning", {
        query: { section: "budget-rule", month },
      }),
    saveBudgetRule: (payload: Record<string, unknown>, month?: string) =>
      request<PlanningBudgetRulePayload>("planning", {
        method: "POST",
        query: { section: "budget-rule", month },
        body: payload,
      }),
    createGoal: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("planning", {
        method: "POST",
        query: { section: "goals" },
        body: payload,
      }),
    updateGoal: (id: string, payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("planning", {
        method: "PATCH",
        query: { section: "goals", id },
        body: payload,
      }),
    deleteGoal: (id: string) =>
      request<{ deleted: boolean }>("planning", {
        method: "DELETE",
        query: { section: "goals", id },
      }),
    profitability: (from: string, to: string) =>
      request<PlanningProfitability>("planning", {
        query: { section: "profitability", from, to },
      }),
    scenarios: () =>
      request<Array<Record<string, unknown>>>("planning", { query: { section: "scenarios" } }),
    simulateScenario: (params: Record<string, unknown>, horizon_months: number) =>
      request<PlanningScenarioResult>("planning", {
        method: "POST",
        query: { section: "scenarios", action: "simulate" },
        body: { params, horizon_months },
      }),
    saveScenario: (name: string, params: Record<string, unknown>, horizon_months: number) =>
      request<Record<string, unknown>>("planning", {
        method: "POST",
        query: { section: "scenarios" },
        body: { name, params, horizon_months },
      }),
    deleteScenario: (id: string) =>
      request<{ deleted: boolean }>("planning", {
        method: "DELETE",
        query: { section: "scenarios", id },
      }),
    report: (kind: string, from: string, to: string) =>
      request<IntelReport>("planning", { query: { section: "reports", kind, from, to } }),
  },

  automation: {
    overview: () => request<AutomationOverview>("automation", { query: { section: "overview" } }),
    segments: () => request<AutomationSegmentsPayload>("automation", { query: { section: "segments" } }),
    ai: () => request<AutomationAiPayload>("automation", { query: { section: "ai" } }),
    strategies: () =>
      request<{ strategies: AutomationStrategy[] }>("automation", { query: { section: "strategies" } }),
    saveStrategy: (payload: Record<string, unknown>, id?: string) =>
      request<{ strategy: AutomationStrategy }>("automation", {
        method: id ? "PATCH" : "POST",
        query: { section: "strategies", id },
        body: payload,
      }),
    disableStrategy: (id: string) =>
      request<{ disabled: boolean }>("automation", {
        method: "DELETE",
        query: { section: "strategies", id },
      }),
    campaigns: () =>
      request<{ campaigns: AutomationCampaign[] }>("automation", { query: { section: "campaigns" } }),
    createCampaign: (payload: Record<string, unknown>) =>
      request<{ campaign: AutomationCampaign }>("automation", {
        method: "POST",
        query: { section: "campaigns", action: "create" },
        body: payload,
      }),
    submitCampaign: (campaign_id: string) =>
      request<{ campaign: AutomationCampaign }>("automation", {
        method: "POST",
        query: { section: "campaigns", action: "submit" },
        body: { campaign_id },
      }),
    approveCampaign: (campaign_id: string) =>
      request<{ campaign: AutomationCampaign }>("automation", {
        method: "POST",
        query: { section: "campaigns", action: "approve" },
        body: { campaign_id },
      }),
    activateCampaign: (campaign_id: string) =>
      request<{ campaign: AutomationCampaign; queued: number; skipped: number; scheduled_for: string; note: string }>(
        "automation",
        { method: "POST", query: { section: "campaigns", action: "activate" }, body: { campaign_id } },
      ),
    campaignAction: (campaign_id: string, action: "pause" | "cancel" | "complete") =>
      request<{ campaign: AutomationCampaign }>("automation", {
        method: "POST",
        query: { section: "campaigns", action },
        body: { campaign_id },
      }),
    deleteCampaign: (id: string) =>
      request<{ deleted: boolean }>("automation", {
        method: "DELETE",
        query: { section: "campaigns", id },
      }),
    recovery: (status?: string, kind?: string) =>
      request<AutomationRecoveryPayload>("automation", {
        query: { section: "recovery", status, kind },
      }),
    scanRecovery: () =>
      request<{ detected: number; created: number; updated: number }>("automation", {
        method: "POST",
        query: { section: "recovery", action: "scan" },
        body: {},
      }),
    reprocessRecovery: (event_id: string) =>
      request<Record<string, unknown>>("automation", {
        method: "POST",
        query: { section: "recovery", action: "reprocess" },
        body: { event_id },
      }),
    resolveRecovery: (event_id: string, action: "resolve" | "ignore", note?: string) =>
      request<{ event: Record<string, unknown> }>("automation", {
        method: "POST",
        query: { section: "recovery", action },
        body: { event_id, note },
      }),
    monitor: () => request<AutomationMonitorPayload>("automation", { query: { section: "monitor" } }),
    pauseAutomation: (reason: string) =>
      request<{ control: AutomationControl }>("automation", {
        method: "POST",
        query: { section: "monitor", action: "pause" },
        body: { reason },
      }),
    resumeAutomation: () =>
      request<{ control: AutomationControl }>("automation", {
        method: "POST",
        query: { section: "monitor", action: "resume" },
        body: {},
      }),
    retryFailed: () =>
      request<{ requeued: number }>("automation", {
        method: "POST",
        query: { section: "monitor", action: "retry-failed" },
        body: {},
      }),
    cancelPending: (charge_id: string) =>
      request<{ cancelled: number }>("automation", {
        method: "POST",
        query: { section: "monitor", action: "cancel-pending" },
        body: { charge_id },
      }),
  },

  crm: {
    overview: () => request<CrmOverview>("crm", { query: { section: "overview" } }),
    updateClient: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("crm", { method: "POST", query: { section: "client" }, body: payload }),
    contacts: (client_id?: string) =>
      request<CrmContact[]>("crm", { query: { section: "contacts", client_id } }),
    addContact: (payload: Record<string, unknown>) =>
      request<CrmContact>("crm", { method: "POST", query: { section: "contacts" }, body: payload }),
    deleteContact: (id: string) =>
      request<{ deleted: boolean }>("crm", { method: "DELETE", query: { section: "contacts", id } }),
    journey: (client_id?: string) =>
      request<CrmJourneyRow[]>("crm", { query: { section: "journey", client_id } }),
    moveStage: (payload: { client_id: string; to_stage: string; note?: string }) =>
      request<{ client_id: string; lifecycle_stage: string }>("crm", {
        method: "POST",
        query: { section: "journey" },
        body: payload,
      }),
    stages: () =>
      request<{ stages: CrmStage[] }>("crm", { query: { section: "stages" } }),
    saveStage: (payload: Record<string, unknown>) =>
      request<{ stages: CrmStage[] }>("crm", { method: "POST", query: { section: "stages" }, body: payload }),
    tags: () => request<CrmTag[]>("crm", { query: { section: "tags" } }),
    saveTag: (payload: { name: string; color?: string }) =>
      request<CrmTag>("crm", { method: "POST", query: { section: "tags" }, body: payload }),
    deleteTag: (id: string) =>
      request<{ deleted: boolean }>("crm", { method: "DELETE", query: { section: "tags", id } }),
    timeline: (client_id: string) =>
      request<CrmTimeline>("crm", { query: { section: "timeline", client_id } }),
    convertLead: (lead_id: string) =>
      request<{ client_id: string; linked_existing: boolean; created: boolean }>("crm", {
        method: "POST",
        query: { section: "convert-lead" },
        body: { lead_id },
      }),
  },

  contracts: {
    templates: () => request<ContractTemplate[]>("contracts", { query: { section: "templates" } }),
    saveTemplate: (payload: Record<string, unknown>, id?: string) =>
      request<ContractTemplate>("contracts", {
        method: id ? "PATCH" : "POST",
        query: { section: "templates", id },
        body: payload,
      }),
    deleteTemplate: (id: string) =>
      request<{ deleted: boolean }>("contracts", { method: "DELETE", query: { section: "templates", id } }),
    document: (contract_id: string) =>
      request<{ contract_id: string; template_name: string; rendered: string; vars: Record<string, string> }>(
        "contracts",
        { query: { section: "document", contract_id } },
      ),
    versions: (contract_id: string) =>
      request<ContractVersion[]>("contracts", { query: { section: "versions", contract_id } }),
    snapshotVersion: (contract_id: string, change_note?: string) =>
      request<ContractVersion>("contracts", {
        method: "POST",
        query: { section: "versions" },
        body: { contract_id, change_note },
      }),
    signatures: (contract_id: string) =>
      request<{ signatures: ContractSignature[]; providers: Array<{ key: string; label: string }>; configured: boolean; note: string }>(
        "contracts",
        { query: { section: "signature", contract_id } },
      ),
    registerSignature: (payload: Record<string, unknown>) =>
      request<ContractSignature>("contracts", { method: "POST", query: { section: "signature" }, body: payload }),
    lifecycle: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("contracts", { method: "POST", query: { section: "lifecycle" }, body: payload }),
  },

  service: {
    list: (client_id?: string) =>
      request<ServicePayload>("service", { query: { section: "list", client_id } }),
    update: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("service", { method: "POST", query: { section: "update" }, body: payload }),
    reply: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("service", { method: "POST", query: { section: "reply" }, body: payload }),
    attachments: (request_id: string) =>
      request<Array<Record<string, unknown>>>("service", { query: { section: "attachments", request_id } }),
    addAttachment: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("service", { method: "POST", query: { section: "attachments" }, body: payload }),
    deleteAttachment: (id: string) =>
      request<{ deleted: boolean }>("service", { method: "DELETE", query: { section: "attachments", id } }),
  },

  ops: {
    overview: (hours?: number) =>
      request<OpsOverview>("ops", { query: { hours: hours ? String(hours) : undefined } }),
  },

  // Etapa 36 — Central de saúde das integrações (visão da empresa)
  health: {
    overview: () => request<WorkspaceHealthPayload>("health"),
    check: () => request<WorkspaceHealthPayload>("health", { method: "POST", query: { action: "check" } }),
    reprocessWebhook: (delivery_id: string) =>
      request<{ delivery_id: string; retried: number; delivered: number; failed: number }>("health", {
        method: "POST",
        query: { action: "reprocess-webhook" },
        body: { delivery_id },
      }),
  },

  privacy: {
    list: () => request<PrivacyPayload>("privacy"),
    create: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("privacy", { method: "POST", body: payload }),
    update: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("privacy", { method: "PATCH", body: payload }),
    verify: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("privacy", {
        method: "POST",
        body: { action: "verify", ...payload },
      }),
    exportClient: (client_id: string, request_id?: string) =>
      request<PrivacyClientExport>("privacy", {
        method: "POST",
        body: { action: "export-client", client_id, request_id },
      }),
    saveDocument: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("privacy", {
        method: "POST",
        body: { action: "save-document", ...payload },
      }),
    publishDocument: (payload: Record<string, unknown>) =>
      request<Record<string, unknown>>("privacy", {
        method: "POST",
        body: { action: "publish-document", ...payload },
      }),
    saveSettings: (payload: Record<string, unknown>) =>
      request<PrivacySettings>("privacy", {
        method: "POST",
        body: { action: "save-settings", ...payload },
      }),
    // Etapa 69 — LGPD self-service (portabilidade e solicitação de exclusão pelo próprio usuário).
    selfExport: () =>
      request<Record<string, unknown>>("privacy", {
        method: "POST",
        body: { action: "self-export" },
      }),
    selfDeletion: () =>
      request<{ id: string; protocol: string; status: string; due_at: string; created_at: string }>(
        "privacy",
        { method: "POST", body: { action: "self-deletion" } },
      ),
  },

  // Etapa 62 — White Label (3 níveis), inteligência preditiva, cobrança inteligente e centro de comando.
  whiteLabel: {
    overview: (partner_id: string) =>
      request<WlOverview>("white-label", { query: { partner_id } }),
    saveLicense: (payload: Record<string, unknown>) =>
      request<{ saved: boolean }>("white-label", { method: "POST", query: { action: "license" }, body: payload }),
    saveModule: (payload: Record<string, unknown>) =>
      request<{ saved: boolean }>("white-label", { method: "POST", query: { action: "module" }, body: payload }),
    saveWorkspaceModule: (payload: Record<string, unknown>) =>
      request<{ saved: boolean }>("white-label", { method: "POST", query: { action: "workspace-module" }, body: payload }),
    audit: () => request<Array<Record<string, unknown>>>("white-label", { query: { action: "audit" } }),
    // Etapa 63 — catálogo de módulos, planos, adicionais e licenciamento.
    catalog: () =>
      request<WlCatalogPayload>("white-label", { query: { action: "catalog" } }),
    entitlement: (partner_id: string) =>
      request<WlEntitlementPayload>("white-label", { query: { action: "entitlement", partner_id } }),
    savePlan: (payload: Record<string, unknown>) =>
      request<{ saved: boolean; id: string }>("white-label", { method: "POST", query: { action: "plan-save" }, body: payload }),
    togglePlan: (payload: { id: string; active: boolean }) =>
      request<{ saved: boolean }>("white-label", { method: "POST", query: { action: "plan-toggle" }, body: payload }),
    saveAddon: (payload: Record<string, unknown>) =>
      request<{ saved: boolean; id: string }>("white-label", { method: "POST", query: { action: "addon-save" }, body: payload }),
    toggleAddon: (payload: { id: string; active: boolean }) =>
      request<{ saved: boolean }>("white-label", { method: "POST", query: { action: "addon-toggle" }, body: payload }),
    licenseAddon: (payload: { partner_id: string; addon_id: string; contract: boolean; reason?: string }) =>
      request<{ saved: boolean }>("white-label", { method: "POST", query: { action: "license-addon" }, body: payload }),
    licenseStatus: (payload: { partner_id: string; status: string; reason: string; trial_days?: number; expires_at?: string | null }) =>
      request<{ saved: boolean; status: string }>("white-label", { method: "POST", query: { action: "license-status" }, body: payload }),
  },
  predictive: {
    get: () => request<PredictivePayload>("predictive"),
    ask: (question: string) =>
      request<{
        question: string;
        answer: string;
        criteria: string;
        kind: string;
        insufficient_data: boolean;
        ai_answer: string | null;
        ai_provider: string;
        ai_model: string;
      }>("predictive", { method: "POST", query: { action: "ask" }, body: { question } }),
  },
  smartCollection: {
    settings: () => request<{ settings: SmartCollectionSettings; access_level: string }>("smart-collection", { query: { action: "settings" } }),
    saveSettings: (settings: SmartCollectionSettings) =>
      request<{ saved: boolean; settings: SmartCollectionSettings }>("smart-collection", {
        method: "POST",
        query: { action: "settings" },
        body: { settings },
      }),
    intelligence: () => request<SmartCollectionIntel>("smart-collection", { query: { action: "intelligence" } }),
    reports: () => request<SmartCollectionReports>("smart-collection", { query: { action: "reports" } }),
    registerEvent: (payload: Record<string, unknown>) =>
      request<{ saved: boolean }>("smart-collection", { method: "POST", query: { action: "event" }, body: payload }),
    validateNegotiation: (payload: { open_cents: number; discount_pct: number; installments: number }) =>
      request<{ allowed: boolean; errors: string[]; total_cents: number; installment_cents: number }>("smart-collection", {
        method: "POST",
        query: { action: "validate-negotiation" },
        body: payload,
      }),
    dunningPlan: (charge_id: string) =>
      request<{ charge_id: string; due_date: string; plan: Array<{ day_offset: number; date: string; kind: string; channel: string }> }>(
        "smart-collection",
        { query: { action: "dunning-plan", charge_id } },
      ),
  },
  executiveCommand: {
    get: (params: { period?: string; from?: string; to?: string } = {}) =>
      request<ExecutiveCommandPayload>("executive-command", { query: params }),
    preferences: () =>
      request<{ visible_indicators: string[]; default_period: string; available: string[] }>("executive-command", {
        query: { action: "preferences" },
      }),
    savePreferences: (payload: { visible_indicators: string[]; default_period: string }) =>
      request<{ saved: boolean; visible_indicators: string[] }>("executive-command", {
        method: "POST",
        query: { action: "preferences" },
        body: payload,
      }),
    consolidated: (params: { period?: string; from?: string; to?: string; workspace_id?: string } = {}) =>
      request<{
        period: { from: string; to: string; label: string };
        companies: Array<Record<string, unknown>>;
        totals: Record<string, number> | null;
        traceability?: string;
        note?: string;
      }>("executive-command", { query: { action: "consolidated", ...params } }),
  },

  // Etapa 64 — Relatórios automáticos: modelos, agendamentos, execução, histórico e download.
  reportsAuto: {
    meta: () => request<ReportsAutoMeta>("reports-auto", { query: { action: "meta" } }),
    templates: () => request<Array<Record<string, unknown>>>("reports-auto", { query: { action: "templates" } }),
    saveTemplate: (payload: Record<string, unknown>, id?: string) =>
      request<{ saved: boolean; id: string }>("reports-auto", {
        method: "POST",
        query: { action: "template-save", id },
        body: payload,
      }),
    schedules: () => request<ReportScheduleRow[]>("reports-auto", { query: { action: "schedules" } }),
    saveSchedule: (payload: Record<string, unknown>, id?: string) =>
      request<{ saved: boolean; id: string; next_run_at: string }>("reports-auto", {
        method: "POST",
        query: { action: "schedule-save", id },
        body: payload,
      }),
    toggleSchedule: (id: string, enabled: boolean) =>
      request<{ saved: boolean; enabled: boolean; next_run_at: string | null }>("reports-auto", {
        method: "POST",
        query: { action: "schedule-toggle", id },
        body: { enabled },
      }),
    deleteSchedule: (id: string) =>
      request<{ deleted: boolean }>("reports-auto", { method: "DELETE", query: { id } }),
    runNow: (id: string) =>
      request<{ run_id: string; status: string; sent: number; failed: number }>("reports-auto", {
        method: "POST",
        query: { action: "run-now", id },
        body: {},
      }),
    retryRun: (id: string) =>
      request<{ retried: number; sent: number; failed: number }>("reports-auto", {
        method: "POST",
        query: { action: "retry-run", id },
        body: {},
      }),
    runs: () => request<ReportRunRow[]>("reports-auto", { query: { action: "runs" } }),
    deliveries: (run_id: string) =>
      request<ReportDeliveryRow[]>("reports-auto", { query: { action: "deliveries", id: run_id } }),
    preview: (kind: string, from: string, to: string) =>
      request<ReportPreview>("reports-auto", { query: { action: "preview", kind, from, to } }),
    downloadUrl: (artifactId: string) => {
      const url = new URL("/api/cf-collection", window.location.origin);
      url.searchParams.set("resource", "advanced");
      url.searchParams.set("sub", "reports-auto");
      url.searchParams.set("action", "download");
      url.searchParams.set("id", artifactId);
      return url.toString();
    },
    downloadArtifact: async (artifactId: string, filename: string) => {
      const url = new URL("/api/cf-collection", window.location.origin);
      url.searchParams.set("resource", "advanced");
      url.searchParams.set("sub", "reports-auto");
      url.searchParams.set("action", "download");
      url.searchParams.set("id", artifactId);
      const resp = await fetch(url.toString(), { headers: await authHeaders() });
      if (!resp.ok) throw new Error("Não foi possível baixar o arquivo do relatório.");
      const blob = await resp.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
    },
  },

  // Etapa 65 — Indicadores de desempenho e metas empresariais.
  goalsIntel: {
    overview: () => request<GoalsIntelOverview>("goals-intel", { query: { action: "overview" } }),
    save: (payload: Record<string, unknown>, id?: string) =>
      request<{ saved: boolean; id: string }>("goals-intel", {
        method: "POST",
        query: { action: "save", id },
        body: payload,
      }),
    evaluate: () =>
      request<{ evaluated: number; alerts: number }>("goals-intel", {
        method: "POST",
        query: { action: "evaluate" },
        body: {},
      }),
    ackAlert: (id: string) =>
      request<{ acknowledged: boolean }>("goals-intel", {
        method: "POST",
        query: { action: "ack-alert", id },
        body: {},
      }),
    history: (goal_id: string) =>
      request<Array<{ goal_id: string; snapshot_date: string; current_value: number; target_value: number; progress_pct: number }>>(
        "goals-intel",
        { query: { action: "history", id: goal_id } },
      ),
  },

  // Etapa 66 — Integração geral da inteligência financeira.
  intelligenceHub: {
    get: (from?: string, to?: string) =>
      request<IntelligenceHubPayload>("intelligence-hub", { query: { from, to } }),
  },
};

export interface OpsOverview {
  generated_at: string;
  window_hours: number;
  events: Array<Record<string, unknown>>;
  counts_by_category: Record<string, number>;
  counts_by_severity: Record<string, number>;
  webhook_failures: number;
  pending_messages_overdue: number;
  ai_usage_month: number;
  ai_errors_month: number;
  slow_requests: Array<Record<string, unknown>>;
  availability: { status: "ok" | "degraded" | "critical"; reason: string };
}

// Etapa 36 — Central de saúde das integrações
export type HealthStatus =
  | "operational"
  | "attention"
  | "failure"
  | "not_configured"
  | "unverified";

export interface HealthComponent {
  key: string;
  label: string;
  group: string;
  status: HealthStatus;
  detail: string;
  evidence: Record<string, unknown>;
  checked_at: string;
  latency_ms?: number | null;
}

export interface HealthAlert {
  key: string;
  component: string;
  severity: "info" | "warn" | "error" | "critical";
  title: string;
  detail: string;
  link: string;
}

export interface HealthCronRun {
  id: string;
  trigger: string;
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
  duration_ms: number;
  details: Record<string, unknown>;
  created_at: string;
}

export interface HealthInboundWebhook {
  id: string;
  provider: string;
  event_id: string;
  event_type: string;
  status: string;
  signature_valid: boolean | null;
  attempts: number;
  last_error: string;
  received_at: string;
  processed_at: string | null;
}

export interface HealthFailedDelivery {
  id: string;
  event: string;
  status: string;
  attempts: number;
  last_error: string;
  last_status_code: number | null;
  next_attempt_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceHealthPayload {
  generated_at: string;
  scope: "workspace";
  overall: HealthStatus;
  components: HealthComponent[];
  alerts: HealthAlert[];
  cron: {
    last_run: HealthCronRun | null;
    next_run_estimated: string | null;
    schedule_confirmed: boolean;
    history: HealthCronRun[];
    totals_24h: { runs: number; processed: number; sent: number; failed: number; skipped: number };
  };
  webhooks: {
    configured: number;
    active: number;
    outbound: { delivered: number; failed: number; pending: number };
    inbound: {
      received: number;
      processed: number;
      rejected: number;
      duplicate: number;
      failed: number;
      signature_failures: number;
      reprocess_attempts: number;
    };
    recent_inbound: HealthInboundWebhook[];
    recent_failed: HealthFailedDelivery[];
  };
}

export interface PrivacySettings {
  dpo_name: string;
  dpo_email: string;
  contact_channel: string;
  response_days: number;
  retention_years: number;
  legal_hold_default: boolean;
}

export interface PrivacyDocument {
  id?: string;
  doc_key: string;
  title: string;
  version: string;
  content: string;
  status: string;
  requires_legal_review: boolean;
  published_at?: string | null;
  updated_at?: string | null;
}

export interface PrivacyEvent {
  id: string;
  request_id: string;
  event_type: string;
  note: string;
  created_at: string;
}

export interface PrivacyRetention {
  retention_years: number;
  cutoff: string;
  candidates: Record<string, number>;
  total: number;
  note: string;
}

export interface PrivacyClientExport {
  found: boolean;
  generated_at?: string;
  client?: Record<string, unknown>;
  charges?: Array<Record<string, unknown>>;
  payments?: Array<Record<string, unknown>>;
  contracts?: Array<Record<string, unknown>>;
  portal_requests?: Array<Record<string, unknown>>;
  scheduled_messages?: Array<Record<string, unknown>>;
  portal_tokens?: Array<Record<string, unknown>>;
}

export interface PrivacyPayload {
  requests: Array<Record<string, unknown>>;
  summary: { total: number; open: number; completed: number; rejected: number; overdue?: number };
  types: string[];
  statuses: string[];
  notice: string;
  settings?: PrivacySettings;
  documents?: PrivacyDocument[];
  events?: PrivacyEvent[];
  retention?: PrivacyRetention | null;
  clients?: Array<{ id: string; name: string }>;
}

// ── Tipos da Fase 9 (CRM avançado, contratos e relacionamento) ───────────────
export interface CrmStage {
  stage_key: string;
  label: string;
  color: string;
  sort_order: number;
  is_active: boolean;
}
export interface CrmTag {
  id: string;
  name: string;
  color: string;
}
export interface CrmRelationship {
  client_id: string;
  relationship_months: number;
  charges_total: number;
  paid_count: number;
  overdue_count: number;
  overdue_cents: number;
  late_rate_pct: number;
  avg_delay_days: number;
  last_payment_at: string | null;
  days_since_last_payment: number | null;
  contacts_count: number;
  last_contact_at: string | null;
  days_since_last_contact: number | null;
  open_tickets: number;
  active_contracts: number;
  mrr_cents: number;
  health_score: number;
  health_label: "saudavel" | "atencao" | "risco";
  churn_risk: "low" | "medium" | "high";
  churn_reasons: string[];
  next_action: string;
  next_action_reason: string;
}
export interface CrmRecommendation {
  client_id: string;
  client_name: string;
  priority: "alta" | "media" | "baixa";
  action: string;
  reason: string;
  factors: string[];
  risk: "low" | "medium" | "high";
  health_score: number;
}
export interface CrmRetention {
  total_clients: number;
  active_clients: number;
  inactive_clients: number;
  at_risk_clients: number;
  renewals_next_60d: number;
  renewals_value_cents: number;
  cancelled_contracts: number;
  cancellation_reasons: Array<{ reason: string; count: number }>;
  avg_relationship_months: number;
  churn_rate_pct: number;
  retention_rate_pct: number;
  mrr_cents: number;
  by_stage: Array<{ stage: string; label: string; count: number }>;
}
export interface CrmOverview {
  today: string;
  stages: CrmStage[];
  retention: CrmRetention;
  relationships: CrmRelationship[];
  recommendations: CrmRecommendation[];
  clients: Array<{
    id: string;
    name: string;
    company_name: string;
    email: string;
    phone_sanitized: string;
    lifecycle_stage: string;
    owner_user_id: string | null;
    tags: string[];
    internal_notes: string;
    churn_reason: string;
    relationship_started_at: string | null;
  }>;
  tags: CrmTag[];
  owners: Array<{ id: string; name: string; email: string }>;
  disclaimer: string;
}
export interface CrmContact {
  id: string;
  client_id: string;
  kind: string;
  title: string;
  description: string;
  occurred_at: string;
  follow_up_at: string | null;
  owner_user_id: string | null;
  created_at: string;
}
export interface CrmJourneyRow {
  id: string;
  client_id: string;
  from_stage: string;
  to_stage: string;
  note: string;
  created_at: string;
}
export interface CrmTimeline {
  contacts: CrmContact[];
  journey: CrmJourneyRow[];
  charges: Array<Record<string, unknown>>;
  contracts: Array<Record<string, unknown>>;
  support: Array<Record<string, unknown>>;
  messages: Array<Record<string, unknown>>;
}
export interface ContractTemplate {
  id: string;
  name: string;
  description: string;
  body: string;
  is_default: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
export interface ContractVersion {
  id: string;
  contract_id: string;
  version: number;
  snapshot: Record<string, unknown>;
  change_note: string;
  created_at: string;
}
export interface ContractSignature {
  id: string;
  contract_id: string;
  provider: string;
  external_id: string;
  status: string;
  evidence: Record<string, unknown>;
  note: string;
  created_at: string;
}
export interface ServicePayload {
  requests: Array<Record<string, unknown>>;
  replies: Array<Record<string, unknown>>;
  attachments: Array<Record<string, unknown>>;
  indicators: {
    total: number;
    open: number;
    overdue: number;
    resolved: number;
    resolution_rate_pct: number;
    avg_first_response_hours: number;
    avg_resolution_hours: number;
    by_priority: Array<{ priority: string; count: number }>;
  };
}

// ── Tipos da Fase 8 (Automação inteligente e recuperação) ────────────────────
export type AutomationSegmentKey =
  | "pontual"
  | "ocasionais"
  | "recorrentes"
  | "divida_elevada"
  | "sem_historico";

export interface AutomationStrategy {
  segment_key: AutomationSegmentKey;
  name: string;
  description: string;
  channels: string[];
  allowed_days: number[];
  allowed_start: string;
  allowed_end: string;
  min_interval_hours: number;
  max_contacts_per_charge: number;
  max_contacts_per_week: number;
  template_sequence: string[];
  requires_human_review: boolean;
  is_active: boolean;
  id?: string;
}

export interface AutomationSegmentRow {
  client_id: string;
  client_name: string;
  segment: AutomationSegmentKey;
  segment_label: string;
  charges_total: number;
  paid_on_time: number;
  paid_late: number;
  overdue_count: number;
  overdue_cents: number;
  open_cents: number;
  billed_cents: number;
  late_rate_pct: number;
  avg_delay_days: number;
  max_delay_days: number;
  relationship_days: number;
  relationship_months: number;
  recurrence: string;
  recurrence_label: string;
  active_contracts: number;
  risk_level: "low" | "attention" | "high";
  risk_score: number;
  priority_score: number;
  explanation: string[];
}

export interface AutomationSegmentSummaryRow {
  segment: AutomationSegmentKey;
  label: string;
  clients: number;
  overdue_cents: number;
}

export interface AutomationSegmentsPayload {
  today: string;
  summary: AutomationSegmentSummaryRow[];
  segments: AutomationSegmentRow[];
  strategies: AutomationStrategy[];
}

export interface AutomationRecommendation {
  client_id: string;
  client_name: string;
  segment: AutomationSegmentKey;
  segment_label: string;
  priority_score: number;
  priority_label: string;
  needs_attention: boolean;
  attention_reasons: string[];
  recovery_potential: "alta" | "media" | "baixa" | "indefinida";
  recovery_potential_label: string;
  recovery_probability_pct: number | null;
  best_contact: { weekday: string; window: string; basis: string };
  strategy: {
    segment: AutomationSegmentKey;
    name: string;
    channels: string[];
    template_sequence: string[];
    requires_human_review: boolean;
    rationale: string;
  };
  negotiation_priority: number;
  explanation: string[];
  disclaimer: string;
}

export interface AutomationAiPayload {
  today: string;
  summary: {
    clients: number;
    needs_attention: number;
    high_potential: number;
    medium_potential: number;
    low_potential: number;
    undefined_potential: number;
    generated_for: string;
  };
  recommendations: AutomationRecommendation[];
  disclaimer: string;
}

export interface AutomationControl {
  paused: boolean;
  reason: string;
  paused_by: string | null;
  paused_at: string | null;
  resumed_by: string | null;
  resumed_at: string | null;
}

export interface AutomationOverview {
  today: string;
  control: AutomationControl;
  segment_summary: AutomationSegmentSummaryRow[];
  recovery_summary: AutomationAiPayload["summary"];
  strategies: AutomationStrategy[];
  top_recommendations: AutomationRecommendation[];
}

export interface AutomationCampaign {
  id: string;
  name: string;
  objective: string;
  segment_key: AutomationSegmentKey;
  strategy_id: string | null;
  template_key: string;
  channel: string;
  period_start: string;
  period_end: string;
  max_contacts: number;
  status: string;
  notes: string;
  submitted_at: string | null;
  approved_at: string | null;
  activated_at: string | null;
  paused_at: string | null;
  created_at: string;
  metrics?: { total: number; queued: number; sent: number; skipped: number; failed: number; cancelled: number } | null;
}

export interface AutomationRecoveryEvent {
  id: string;
  kind: string;
  charge_id: string | null;
  client_id: string | null;
  transaction_id: string | null;
  delivery_id: string | null;
  dedupe_key: string;
  status: string;
  attempts: number;
  last_error: string;
  resolution_note: string;
  payload: Record<string, unknown>;
  last_checked_at: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface AutomationRecoveryPayload {
  events: AutomationRecoveryEvent[];
  counts: Record<string, number>;
}

export interface AutomationMonitorPayload {
  today: string;
  control: AutomationControl;
  summary: {
    scheduled_total: number;
    pending: number;
    overdue_pending: number;
    sent: number;
    failed: number;
    skipped: number;
    attempts_total: number;
    messages_sent: number;
    messages_failed: number;
    messages_queued: number;
    duplicate_events: number;
    last_run_at: string | null;
    next_run_at: string | null;
  };
  duplicates: Array<{ key: string; count: number }>;
  scheduled: Array<Record<string, unknown>>;
  runs: Array<Record<string, unknown>>;
  campaigns: Array<{
    campaign_id: string;
    name: string;
    status: string;
    total: number;
    queued: number;
    sent: number;
    skipped: number;
    failed: number;
  }>;
  failures: Array<Record<string, unknown>>;
}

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

export interface HelpAgentAnswer {
  answer: string;
  steps: string[];
  links: Array<{ label: string; to: string }>;
  topic: string;
  source: "knowledge_base" | "ai";
  suggestions: string[];
  generated_at: string;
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
  generative?: {
    used: boolean;
    provider: string;
    model: string;
    reason: string;
    data_sent: Record<string, unknown>;
  };
}

export interface IntelIndicatorCard {
  key: string;
  label: string;
  value_cents?: number;
  value_pct?: number;
  value_text?: string;
  confidence: "low" | "medium" | "high";
  explanation: string;
  data_used: string[];
  period: { from: string; to: string };
  insufficient_data: boolean;
}

export interface IntelIndicators {
  generated_at: string;
  today: string;
  period: { from: string; to: string };
  confidence: "low" | "medium" | "high";
  confidence_reason: string;
  cards: IntelIndicatorCard[];
  receivables_forecast: Array<{ horizon_days: number; expected_cents: number; at_risk_cents: number; confidence: "low" | "medium" | "high" }>;
  delinquency_forecast: { expected_rate_pct: number; expected_overdue_cents: number; confidence: "low" | "medium" | "high"; basis: string };
  recovery: { rate_pct: number; recovered_cents: number; due_cents: number; sample: number };
  revenue_evolution: Array<{ month: string; label: string; received_cents: number; variation_pct: number | null }>;
  charge_performance: { paid_rate_pct: number; overdue_rate_pct: number; open_rate_pct: number; total: number };
  cash_projection: Array<{ horizon_days: number; conservative_cents: number; probable_cents: number; optimistic_cents: number }>;
  notes: string[];
  disclaimer: string;
  cached?: boolean;
}

export interface IntelBehavior {
  generated_at: string;
  today: string;
  period: { from: string; to: string };
  data_used: string[];
  sufficient_data: boolean;
  notes: string[];
  frequent_late_clients: Array<{
    client_id: string;
    client_name: string;
    charges_total: number;
    late_count: number;
    late_rate_pct: number;
    avg_delay_days: number;
    overdue_cents: number;
    pattern: string;
  }>;
  payment_weekdays: Array<{ weekday: number; label: string; paid_count: number; paid_cents: number; share_pct: number }>;
  best_payment_weekday: { weekday: number; label: string; paid_count: number; paid_cents: number; share_pct: number } | null;
  response_hours: Array<{ hour: number; sent: number; paid_within_7d: number; conversion_pct: number }>;
  best_response_hour: { hour: number; sent: number; paid_within_7d: number; conversion_pct: number } | null;
  charge_performance: Array<{ group: string; total: number; paid: number; overdue: number; open_cents: number; conversion_pct: number; avg_ticket_cents: number }>;
  cancellation_risk: Array<{
    client_id: string;
    client_name: string;
    score: number;
    level: "low" | "attention" | "high";
    reasons: string[];
    active_contracts: number;
    ending_contracts: number;
    last_payment_days: number | null;
    overdue_cents: number;
  }>;
  disclaimer: string;
  cached?: boolean;
}

export interface IntelPatterns {
  generated_at: string;
  today: string;
  best_hours: {
    sample_size: number;
    sufficient_data: boolean;
    best_hour: number | null;
    best_conversion_pct: number;
    hours: Array<{ hour: number; sent: number; paid_within_7d: number; conversion_pct: number }>;
    note: string;
  };
  unusual_receipts: {
    months_analyzed: number;
    sufficient_data: boolean;
    items: Array<{
      month: string;
      received_cents: number;
      average_cents: number;
      deviation_pct: number;
      direction: "above" | "below";
    }>;
  };
  disclaimer: string;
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
  generative_assistant_enabled: boolean;
  whatsapp_agent_enabled: boolean;
  consent_granted: boolean;
  consent_granted_at: string | null;
  consent_version: string;
  feature_limits: Record<string, number>;
  input_cost_per_1m_cents: number;
  output_cost_per_1m_cents: number;
  last_verified_at: string | null;
  last_verified_status: string;
  last_verified_message: string;
}

export interface IntelConsentSummary {
  version: string;
  granted: boolean;
  granted_at: string | null;
  provider: string;
  data_sent: string[];
  data_not_sent: string[];
}

// ── Tipos da Fase 7 (Planejamento e Gestão Financeira Avançada) ──────────────
export interface PlanningBudgetRow {
  id: string;
  name: string;
  period_type: string;
  period_start: string;
  period_end: string;
  status: string;
  version: number;
  parent_budget_id: string | null;
  notes: string;
  created_at: string;
  closed_at: string | null;
}

export interface PlanningBudgetLineRow {
  id: string;
  budget_id: string;
  kind: string;
  category: string;
  cost_center_id: string | null;
  planned_cents: number;
  alert_pct: number;
}

export interface PlanningBudgetComparisonLine {
  kind: string;
  category: string;
  cost_center_id: string | null;
  cost_center_name: string;
  planned_cents: number;
  actual_cents: number;
  variance_cents: number;
  variance_pct: number | null;
  usage_pct: number | null;
  alert_pct: number;
  status: "ok" | "warning" | "over";
}

export interface PlanningBudgetsPayload {
  budgets: PlanningBudgetRow[];
  selected_budget_id: string | null;
  lines: PlanningBudgetLineRow[];
  comparison: {
    lines: PlanningBudgetComparisonLine[];
    totals: {
      planned_income_cents: number;
      actual_income_cents: number;
      planned_expense_cents: number;
      actual_expense_cents: number;
      planned_result_cents: number;
      actual_result_cents: number;
      over_budget_count: number;
      warning_count: number;
    };
    alerts: Array<{
      kind: string;
      category: string;
      cost_center_name: string;
      usage_pct: number;
      over_cents: number;
    }>;
  } | null;
  cost_centers: Array<{ id: string; name: string; code: string; is_active: boolean }>;
  categories: Array<{
    id: string;
    kind: string;
    name: string;
    parent_id: string | null;
    color: string;
    is_active: boolean;
  }>;
}

export interface PlanningCostCenterPayload {
  period: { from: string; to: string };
  centers: Array<{
    cost_center_id: string;
    name: string;
    code: string;
    is_active: boolean;
    income_cents: number;
    expense_cents: number;
    result_cents: number;
    tx_count: number;
  }>;
  unassigned: {
    name: string;
    income_cents: number;
    expense_cents: number;
    result_cents: number;
    tx_count: number;
  };
  top_expense_center: string | null;
}

export interface PlanningGoalRow {
  id: string;
  kind: string;
  label: string;
  title: string;
  target_cents: number;
  target_pct: number;
  period_start: string;
  period_end: string;
  status: string;
  notes: string;
  current_value: number;
  target_value: number;
  unit: "cents" | "pct";
  higher_is_better: boolean;
  progress_pct: number;
  remaining: number;
  days_left: number;
  achieved: boolean;
}

export interface PlanningGoalsPayload {
  goals: PlanningGoalRow[];
  kinds: Array<{ key: string; label: string }>;
  history: Array<{ month: string; income_cents: number; expense_cents: number; result_cents: number }>;
}

// ── Etapa 80 — Regra 50/30/20 e ajuda para economizar ──
export type BudgetRuleBucketKey = "needs" | "wants" | "savings";

export interface PlanningBudgetRuleBucket {
  key: BudgetRuleBucketKey;
  label: string;
  description: string;
  target_pct: number;
  target_cents: number;
  actual_cents: number;
  actual_pct: number;
  diff_cents: number;
  status: "ok" | "warn" | "over" | "below" | "no_base";
}

export interface PlanningBudgetRuleCategory {
  category: string;
  total_cents: number;
  bucket: BudgetRuleBucketKey;
  share_pct: number;
  overridden: boolean;
}

export interface PlanningBudgetRulePayload {
  config: {
    needs_pct: number;
    wants_pct: number;
    savings_pct: number;
    income_target_cents: number;
    category_overrides: Record<string, BudgetRuleBucketKey>;
    notes: string;
  };
  month: string;
  month_label: string;
  base_cents: number;
  base_source: "income" | "target" | "none";
  income_cents: number;
  expense_cents: number;
  leftover_cents: number;
  buckets: PlanningBudgetRuleBucket[];
  categories: PlanningBudgetRuleCategory[];
  history: Array<{
    month: string;
    label: string;
    income_cents: number;
    needs_cents: number;
    wants_cents: number;
    savings_cents: number;
    needs_pct: number;
    wants_pct: number;
    savings_pct: number;
  }>;
  tips: string[];
  score: number;
  score_label: string;
  rule_reference: string;
  disclaimer: string;
}

export interface PlanningProfitRow {
  key: string;
  name: string;
  revenue_cents: number;
  cost_cents: number;
  margin_cents: number;
  margin_pct: number | null;
  charges_count: number;
  paid_count: number;
  open_cents: number;
}

export interface PlanningProfitability {
  period: { from: string; to: string };
  by_client: PlanningProfitRow[];
  by_contract: PlanningProfitRow[];
  by_service: PlanningProfitRow[];
  recurring: {
    mrr_cents: number;
    active_contracts: number;
    recurring_revenue_cents: number;
    recurring_share_pct: number | null;
  };
  totals: { revenue_cents: number; cost_cents: number; margin_cents: number; margin_pct: number | null };
  disclaimer: string;
}

export interface PlanningScenarioResult {
  generated_at: string;
  today: string;
  horizon_months: number;
  params: Record<string, number>;
  baseline: { monthly_income_cents: number; monthly_expense_cents: number; current_balance_cents: number };
  months: Array<{
    month: string;
    label: string;
    baseline_income_cents: number;
    baseline_expense_cents: number;
    simulated_income_cents: number;
    simulated_expense_cents: number;
    simulated_net_cents: number;
    cumulative_cents: number;
  }>;
  totals: {
    simulated_income_cents: number;
    simulated_expense_cents: number;
    simulated_net_cents: number;
    projected_balance_cents: number;
    delta_vs_baseline_cents: number;
  };
  assumptions: string[];
  disclaimer: string;
}

// ── Etapa 62 — White Label, inteligência preditiva, cobrança inteligente e centro de comando ──
export interface WlModuleRow {
  key: string;
  label: string;
  description: string;
  feature: string;
  license_allowed: boolean;
  enabled: boolean;
  limits: Record<string, unknown>;
  reason: string;
}

export interface WlCatalogItemRow {
  module_key: string;
  label: string;
  category: string;
  description: string;
  dependencies: string[];
  requirements: string[];
  commercially_available: boolean;
  is_addon: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface WlPlanRow {
  id: string;
  code: string;
  name: string;
  description: string;
  price_cents: number;
  periodicity: string;
  trial_days: number;
  limits: Record<string, unknown>;
  included_modules: string[];
  active: boolean;
  sort_order: number;
  updated_at?: string;
}

export interface WlAddonRow {
  id: string;
  code: string;
  name: string;
  description: string;
  price_cents: number;
  periodicity: string;
  module_key: string;
  extra_companies: number;
  extra_users: number;
  extra_ai_requests_month: number;
  extra_module_grants: Record<string, number>;
  active: boolean;
  updated_at?: string;
}

export interface WlCatalogPayload {
  catalog: WlCatalogItemRow[];
  plans: WlPlanRow[];
  addons: WlAddonRow[];
  module_keys: string[];
}

export interface WlEntitlementPayload {
  entitlement: {
    license_active: boolean;
    license_status: string;
    plan_code: string;
    plan_name: string;
    periodicity: string;
    price_cents: number;
    trial_days: number;
    trial_ends_at: string | null;
    expires_at: string | null;
    max_companies: number;
    max_users: number;
    max_ai_requests_month: number;
    allowed_modules: string[];
    addon_modules: string[];
    addon_companies: number;
    addon_users: number;
    addon_ai_requests_month: number;
    module_grants: Record<string, number>;
    effective_modules: string[];
    reasons: Record<string, string>;
  };
  partner_addons: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>;
}

export interface WlOverview {
  partner_id: string;
  access_level: string;
  license: {
    exists: boolean;
    partner_id: string;
    license_code: string;
    plan_name: string;
    status: string;
    max_companies: number;
    max_users: number;
    max_ai_requests_month: number;
    allowed_modules: string[];
    expires_at: string | null;
    notes: string;
  };
  modules: WlModuleRow[];
  companies: Array<{
    workspace_id: string;
    name: string;
    slug: string;
    email: string;
    grants: Record<string, { enabled: boolean; limits: Record<string, unknown> }>;
  }>;
  usage: { companies: number; max_companies: number; within_limit: boolean };
}

export interface PredictivePayload {
  generated_at: string;
  today: string;
  sufficient_data: boolean;
  current_balance_cents: number;
  forecast: {
    generated_at: string;
    today: string;
    current_balance_cents: number;
    confidence: "low" | "medium" | "high";
    confidence_reason: string;
    historical_late_rate_pct: number;
    historical_avg_delay_days: number;
    horizons: Array<{
      days: number;
      from: string;
      to: string;
      scenarios: Record<string, { label: string; inflow_cents: number; outflow_cents: number; net_cents: number; projected_balance_cents: number }>;
      commitments_cents: number;
      at_risk_cents: number;
      assumptions: string[];
    }>;
    disclaimer: string;
  };
  short_horizons: Array<{
    days: number;
    from: string;
    to: string;
    inflow_cents: number;
    outflow_cents: number;
    net_cents: number;
    projected_balance_cents: number;
    confidence: string;
    assumptions: string[];
  }>;
  seasonality: Array<{ month: string; label: string; income_cents: number; expense_cents: number; net_cents: number }>;
  recurring_expenses: Array<{ description: string; category: string; amount_cents: number; recurrence: string; occurrences: number }>;
  comparison: {
    current_month: string;
    previous_month: string;
    income: { current_cents: number; previous_cents: number; change_pct: number | null };
    expense: { current_cents: number; previous_cents: number; change_pct: number | null };
    result: { current_cents: number; previous_cents: number };
    revenue_decline: boolean;
  };
  delinquency: {
    overdue_count: number;
    overdue_cents: number;
    delinquency_rate_pct: number;
    historical_late_rate_pct: number;
    historical_avg_delay_days: number;
    aging: Record<string, number>;
  };
  top_risks: Array<{ client_id: string; client_name: string; level: string; level_label: string; score: number; overdue_cents: number; explanation: string[] }>;
  alerts: Array<{ severity: string; title: string; detail: string }>;
  disclaimer: string;
}

export interface SmartCollectionSettings {
  classification: { attention_days: number; high_days: number; critical_days: number };
  dunning: {
    before_due_days: number[];
    on_due: boolean;
    after_due_days: number[];
    last_attempt_day: number;
    negotiation_day: number;
    send_window_start: number;
    send_window_end: number;
    max_attempts_per_charge: number;
    respect_opt_out: boolean;
  };
  negotiation: { max_discount_pct: number; max_installments: number; min_installment_cents: number; allow_ai_discount: boolean };
  channels: { whatsapp: boolean; email: boolean; sms: boolean };
  ai: { enabled: boolean; prioritize: boolean };
}

export interface SmartCollectionIntel {
  today: string;
  settings: SmartCollectionSettings;
  items: Array<{
    charge_id: string;
    charge_code: string;
    title: string;
    client_id: string | null;
    client_name: string;
    due_date: string;
    days_overdue: number;
    open_cents: number;
    classification: string;
    classification_label: string;
    priority_score: number;
  }>;
  summary: { total_open_cents: number; by_classification: Record<string, { count: number; cents: number }> };
  events: Array<Record<string, unknown>>;
}

export interface SmartCollectionReports {
  total_overdue_cents: number;
  total_recovered_cents: number;
  recovery_rate_pct: number;
  overdue_clients: number;
  agreements_total: number;
  agreements_fulfilled: number;
  by_channel: Record<string, { attempts: number; recovered_cents: number }>;
  recovery_cost_cents: number;
  note: string;
}

export interface ExecutiveCommandPayload {
  generated_at: string;
  today: string;
  period: { from: string; to: string; label: string };
  previous_period: { from: string; to: string };
  access_level: string;
  indicators: Record<string, { value_cents?: number; previous_cents?: number; change_pct?: number | null; value_pct?: number | null }>;
  alerts: Array<{ severity: string; title: string; detail: string }>;
  reports: Array<{ key: string; label: string }>;
}

// Etapa 64 — Relatórios automáticos
export interface ReportsAutoMeta {
  kinds: Array<{ key: string; label: string; description: string; default_period: string }>;
  indicators: Array<{ key: string; label: string }>;
  branding: { company_name: string; primary_color: string; logo_url: string };
}

export interface ReportScheduleRow {
  id: string;
  template_id: string | null;
  name: string;
  report_kind: string;
  frequency: "daily" | "weekly" | "monthly";
  weekday: number;
  day_of_month: number;
  send_time: string;
  timezone: string;
  period_mode: string;
  format: "pdf" | "csv" | "xlsx";
  recipients: Array<{ email: string; name?: string }>;
  indicators: string[];
  enabled: boolean;
  next_run_at: string | null;
  last_run_at: string | null;
  last_status: string;
  last_error: string;
  created_at: string;
}

export interface ReportRunRow {
  id: string;
  schedule_id: string | null;
  report_kind: string;
  format: string;
  period_from: string;
  period_to: string;
  status: string;
  recipients_total: number;
  recipients_sent: number;
  recipients_failed: number;
  error: string;
  triggered_by: string;
  created_at: string;
  finished_at: string | null;
  artifact_id: string | null;
}

export interface ReportDeliveryRow {
  id: string;
  run_id: string;
  recipient_email: string;
  recipient_name: string;
  status: string;
  attempts: number;
  last_error: string;
  sent_at: string | null;
  created_at: string;
}

export interface ReportPreview {
  title: string;
  subtitle: string;
  summary: string;
  sections: Array<{ heading: string; lines: string[] }>;
  columns: string[];
  rows: Array<Record<string, string | number>>;
}

// Etapa 65 — Metas e indicadores empresariais
export interface GoalIntelRow {
  id: string;
  kind: string;
  label: string;
  description: string;
  title: string;
  target_cents: number;
  target_pct: number;
  period_start: string;
  period_end: string;
  status: string;
  notes: string;
  scope_type: string;
  scope_ref: string;
  responsible_user_id: string | null;
  alert_threshold_pct: number;
  alert_enabled: boolean;
  baseline_cents: number;
  current_value: number;
  target_value: number;
  unit: "cents" | "pct";
  higher_is_better: boolean;
  progress_pct: number;
  expected_pct: number;
  remaining: number;
  days_left: number;
  achieved: boolean;
  at_risk: boolean;
  mrr_cents: number;
}

export interface GoalAlertRow {
  id: string;
  goal_id: string;
  alert_type: string;
  severity: string;
  message: string;
  metadata: Record<string, unknown>;
  acknowledged_at: string | null;
  created_at: string;
}

export interface GoalsIntelOverview {
  goals: GoalIntelRow[];
  kinds: Array<{ key: string; label: string; unit: string; higher_is_better: boolean; description: string }>;
  alerts: GoalAlertRow[];
  history: Array<{ goal_id: string; snapshot_date: string; current_value: number; target_value: number; progress_pct: number }>;
  scopes: Array<{ type: string; ref: string; label: string }>;
  members: Array<{ user_id: string; display_name: string; role: string }>;
  generated_at: string;
}

// Etapa 66 — Integração geral da inteligência financeira
export interface IntelligenceHubPayload {
  generated_at: string;
  data_loaded_at: string;
  period: { from: string; to: string };
  kpis: {
    balance_cents: number;
    received_cents: number;
    forecast_revenue_cents: number;
    expenses_cents: number;
    result_cents: number;
    delinquency_rate_pct: number;
    overdue_cents: number;
    recovered_cents: number;
    mrr_cents: number;
    margin_cents: number;
    margin_pct: number | null;
  };
  forecast: {
    confidence: string;
    confidence_reason: string;
    disclaimer: string;
    horizons: Array<{ days: number; conservative_cents: number; probable_cents: number; optimistic_cents: number; at_risk_cents: number }>;
  };
  indicators: {
    confidence: string;
    confidence_reason: string;
    cards: Array<{ key: string; label: string; value_cents?: number; value_pct?: number; value_text?: string; confidence: string; insufficient_data: boolean }>;
  };
  collection: { overdue_count: number; overdue_cents: number; recovered_cents: number; recovery_rate_pct: number | null };
  budget: { id: string; name: string; planned_cents: number; actual_cents: number; usage_pct: number | null; over_budget_count: number } | null;
  goals: Array<{ id: string; kind: string; title: string; progress_pct: number; achieved: boolean; at_risk: boolean; days_left: number }>;
  alerts: Array<{ id: string; alert_type: string; severity: string; message: string; created_at: string }>;
  recent_reports: Array<{ id: string; report_kind: string; status: string; created_at: string; period_from: string; period_to: string }>;
  shortcuts: Array<{ key: string; label: string; to: string; hint: string }>;
  consistency: Array<{ key: string; label: string; ok: boolean; detail: string }>;
  empty: boolean;
}
