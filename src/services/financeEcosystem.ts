import { supabaseAuthClient, supabasePublishableKey } from "./supabaseClient";

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseAuthClient.auth.getSession();
  const headers: Record<string, string> = { apikey: supabasePublishableKey };
  if (data.session?.access_token) headers["Authorization"] = `Bearer ${data.session.access_token}`;
  return headers;
}

async function call<T>(
  sub: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    query?: Record<string, string | undefined>;
    body?: unknown;
  } = {},
): Promise<T> {
  const url = new URL("/api/cf-collection", window.location.origin);
  url.searchParams.set("resource", "advanced");
  url.searchParams.set("sub", sub);
  for (const [k, v] of Object.entries(options.query ?? {})) {
    if (v !== undefined && v !== "") url.searchParams.set(k, v);
  }
  const headers = await authHeaders();
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 30000);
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
  if (!resp.ok || payload.error) throw new Error(payload.error ?? `Erro na requisição (${resp.status}).`);
  return payload.data as T;
}

// ── Tipos ────────────────────────────────────────────────────────────────────

export interface BankAccount {
  id: string;
  name: string;
  bank_name: string;
  bank_code: string;
  agency: string;
  account_number: string;
  account_type: string;
  initial_balance_cents: number;
  is_active: boolean;
  notes: string;
}

export interface BankSummary {
  accounts_count: number;
  initial_balance_cents: number;
  imported_balance_cents: number;
  received_cents: number;
  reconciled_cents: number;
  pending_cents: number;
  divergent_cents: number;
  fees_cents: number;
  refunds_cents: number;
  unidentified_count: number;
  duplicate_count: number;
  movements_count: number;
}

export interface BankMovement {
  id: string;
  bank_account_id: string;
  movement_date: string;
  amount_cents: number;
  direction: "credit" | "debit";
  kind: string;
  description: string;
  document: string;
  bank_reference: string;
  status: string;
  matched_charge_id: string | null;
  match_confidence: number;
  match_reason: string;
  cf_bank_accounts?: { name?: string; bank_name?: string } | null;
}

export interface BankStatement {
  id: string;
  bank_account_id: string;
  source: string;
  file_name: string;
  period_start: string | null;
  period_end: string | null;
  total_rows: number;
  imported_rows: number;
  duplicate_rows: number;
  error_rows: number;
  status: string;
  created_at: string;
}

export interface BankOverview {
  accounts: BankAccount[];
  summary: BankSummary;
  statements: BankStatement[];
}

export interface FiscalSettings {
  provider: string;
  environment: string;
  cnpj: string;
  razao_social: string;
  inscricao_municipal: string;
  inscricao_estadual: string;
  regime_tributario: string;
  codigo_servico: string;
  natureza_operacao: string;
  serie: string;
  auto_issue_enabled: boolean;
  auto_issue_rules: Record<string, unknown>;
  credentials_configured?: boolean;
}

export interface FiscalDocument {
  id: string;
  charge_id: string | null;
  doc_type: string;
  provider: string;
  environment: string;
  status: string;
  amount_cents: number;
  number: string;
  series: string;
  protocol: string;
  pdf_url: string;
  xml_url: string;
  error: string;
  attempts: number;
  issued_at: string | null;
  cancelled_at: string | null;
  created_at: string;
}

export interface IntegrationConnection {
  id: string;
  provider: string;
  category: string;
  name: string;
  status: string;
  config: Record<string, unknown>;
  is_active: boolean;
  last_sync_at: string | null;
  last_error: string;
  last_test_at?: string | null;
  last_test_ok?: boolean | null;
  last_test_message?: string;
  events?: string[];
}

export interface InboundEndpointRow {
  id: string;
  provider: string;
  endpoint_key: string;
  allowed_events: string[];
  is_active: boolean;
  last_received_at: string | null;
  received_count: number;
  last_error: string;
  created_at: string;
}

export interface IntegrationEvent {
  id: string;
  provider: string;
  event: string;
  direction: string;
  status: string;
  attempts: number;
  error: string;
  duration_ms: number | null;
  created_at: string;
  processed_at: string | null;
}

export interface IntegrationMonitor {
  active: number;
  disconnected: number;
  processed: number;
  pending: number;
  failed: number;
  avg_duration_ms: number;
  success_rate: number | null;
  last_execution_at: string | null;
}

export interface HomologationRow {
  key: string;
  label: string;
  category: string;
  category_label: string;
  source: string;
  status: string;
  status_label: string;
  technical_connected: boolean;
  functional_homologated: boolean;
  configured: boolean;
  enabled: boolean;
  environment: string;
  last_verified_at: string | null;
  last_verified_message: string;
  last_sync_at: string | null;
  last_error: string;
  last_test_at: string | null;
  last_test_ok: boolean | null;
  last_test_message: string;
  last_test_code: string;
  missing_credentials: string[];
  external_requirement: string;
  limitations: string;
  docs_url: string;
  evidence: Record<string, unknown>;
}

export interface HomologationPayload {
  rows: HomologationRow[];
  summary: {
    total: number;
    homologated: number;
    connected: number;
    pending_homologation: number;
    not_configured: number;
    errors: number;
  };
}

export interface CredentialFieldDef {
  key: string;
  label: string;
  secret?: boolean;
  placeholder?: string;
}

export interface CredentialRow {
  key: string;
  label: string;
  category: string;
  category_label: string;
  source: string;
  status: string;
  status_label: string;
  configured: boolean;
  enabled: boolean;
  environment: string;
  last4: Record<string, string>;
  config: Record<string, unknown>;
  oauth_authorize_url: string;
  oauth_callback_url: string;
  company_identifier: string;
  last_test_at: string | null;
  last_test_ok: boolean | null;
  last_test_message: string;
  last_test_code: string;
  last_sync_at: string | null;
  last_error: string;
  missing_credentials: string[];
  external_requirement: string;
  limitations: string;
  docs_url: string;
  credential_fields: CredentialFieldDef[];
  config_fields: CredentialFieldDef[];
  environment_options: string[];
  oauth_authorize_hint: string;
  oauth_callback_hint: string;
  notes: string;
}

export interface PaymentHomologationRow {
  provider: string;
  provider_label: string;
  resource: string;
  resource_label: string;
  implemented: boolean;
  connection_status: string;
  homologation_status: string;
  last_test_at: string | null;
  last_test_ok: boolean | null;
  last_test_message: string;
  pending_external: string;
}

export interface PaymentHomologationPayload {
  rows: PaymentHomologationRow[];
  summary: { total: number; implemented: number; homologated: number; pending: number; not_implemented: number };
}

export interface OpenFinanceConnection {
  id: string;
  provider: string;
  item_id: string;
  institution_name: string;
  status: string;
  consent_url: string;
  last_sync_at: string | null;
  last_error: string;
}

export interface ErpConnection {
  id: string;
  provider: string;
  name: string;
  status: string;
  sync_enabled: boolean;
  last_sync_at: string | null;
  last_error: string;
}

export interface BiIndicator {
  key: string;
  label: string;
  value_cents?: number;
  value_pct?: number | null;
  formula: string;
}

export interface BiPayload {
  executive: {
    period: { from: string; to: string };
    revenue: {
      billed_cents: number;
      received_cents: number;
      pending_cents: number;
      overdue_cents: number;
      other_income_cents: number;
      total_received_cents: number;
    };
    expenses: { total_cents: number; paid_cents: number; open_cents: number; other_expense_cents: number };
    result: { operational_cents: number; cash_cents: number };
    receivables_cents: number;
    payables_cents: number;
    recurring: { mrr_cents: number; arr_cents: number; active_contracts: number };
    indicators: {
      ticket_cents: number;
      delinquency_rate_pct: number;
      conversion_rate_pct: number;
      overdue_charges: number;
      charges_count: number;
      paid_count: number;
    };
  };
  cashflow: {
    rows: Array<{
      month: string;
      confirmed_in_cents: number;
      confirmed_out_cents: number;
      projected_in_cents: number;
      projected_out_cents: number;
      confirmed_net_cents: number;
      projected_net_cents: number;
      cumulative_cents: number;
      is_projection: boolean;
    }>;
    totals: {
      confirmed_in_cents: number;
      confirmed_out_cents: number;
      projected_in_cents: number;
      projected_out_cents: number;
    };
    assumptions: string[];
  };
  indicators: { period: { from: string; to: string }; indicators: BiIndicator[]; disclaimer: string };
  expenses_by_category: Array<{ category: string; amount_cents: number }>;
}

export interface AiInsight {
  id: string;
  kind: string;
  period_start: string | null;
  period_end: string | null;
  summary: string;
  provider: string;
  model: string;
  created_at: string;
}

// ── Cliente ──────────────────────────────────────────────────────────────────

export const financeEcosystemApi = {
  bank: {
    overview: () => call<BankOverview>("bank"),
    summary: (bank_account_id?: string) => call<BankSummary>("bank", { query: { action: "summary", bank_account_id } }),
    movements: (query: { status?: string; bank_account_id?: string; from?: string; to?: string } = {}) =>
      call<BankMovement[]>("bank", { query: { action: "movements", ...query } }),
    createAccount: (payload: Record<string, unknown>) =>
      call<BankAccount>("bank", { method: "POST", query: { action: "create-account" }, body: payload }),
    updateAccount: (id: string, payload: Record<string, unknown>) =>
      call<BankAccount>("bank", { method: "PATCH", query: { id }, body: payload }),
    importStatement: (payload: { bank_account_id: string; content: string; format?: string; file_name?: string }) =>
      call<{
        statement_id: string;
        format: string;
        layout: string | null;
        bank_code?: string;
        bank_name?: string;
        purpose?: string;
        total: number;
        imported: number;
        duplicates: number;
        errors: string[];
        line_errors?: Array<{ line: number; message: string }>;
        already_imported?: boolean;
      }>(
        "bank",
        { method: "POST", query: { action: "import" }, body: payload },
      ),
    history: (movement_id?: string) =>
      call<Array<{ id: string; movement_id: string; charge_id: string | null; action: string; previous_status: string; new_status: string; reason: string; created_at: string }>>("bank", {
        query: { action: "history", movement_id },
      }),
    divergences: () => call<Array<Record<string, unknown>>>("bank", { query: { action: "divergences" } }),
    autoReconcile: (bank_account_id?: string) =>
      call<{ linked: number; suggestions: number; duplicates: number; unidentified: number; remaining_pending: number }>("bank", {
        method: "POST",
        query: { action: "auto-reconcile" },
        body: { bank_account_id },
      }),
    manualMatch: (movement_id: string, charge_id: string, justification: string) =>
      call<{ matched: boolean; status: string; difference_cents: number }>("bank", {
        method: "POST",
        query: { action: "manual-match" },
        body: { movement_id, charge_id, justification },
      }),
    unmatch: (movement_id: string) =>
      call<{ unlinked: boolean }>("bank", { method: "POST", query: { action: "unmatch" }, body: { movement_id } }),
    ignore: (movement_id: string, notes?: string) =>
      call<{ ignored: boolean }>("bank", { method: "POST", query: { action: "ignore" }, body: { movement_id, notes } }),
  },
  fiscal: {
    get: () => call<{ settings: FiscalSettings | null; providers: Array<{ key: string; label: string; docs: string[] }> }>("fiscal"),
    save: (payload: Record<string, unknown>) => call<FiscalSettings>("fiscal", { method: "PUT", body: payload }),
    documents: () => call<FiscalDocument[]>("fiscal", { query: { action: "documents" } }),
    issue: (payload: { charge_id?: string; doc_type?: string; amount_cents?: number; force?: boolean }) =>
      call<FiscalDocument>("fiscal", { method: "POST", query: { action: "issue" }, body: payload }),
    cancel: (document_id: string, reason: string) =>
      call<{ cancelled: boolean }>("fiscal", { method: "POST", query: { action: "cancel" }, body: { document_id, reason } }),
    retry: (document_id: string) =>
      call<FiscalDocument>("fiscal", { method: "POST", query: { action: "retry" }, body: { document_id } }),
  },
  integrations: {
    hub: () =>
      call<{
        connections: IntegrationConnection[];
        catalog: Array<{ provider: string; label: string; category: string; description: string }>;
        events: string[];
      }>("integrations"),
    save: (payload: Record<string, unknown>) => call<IntegrationConnection>("integrations", { method: "PUT", body: payload }),
    test: (connection_id: string) =>
      call<{ ok: boolean; error: string }>("integrations", { method: "POST", query: { action: "test" }, body: { connection_id } }),
    events: () => call<IntegrationEvent[]>("integrations", { query: { action: "events" } }),
    monitor: () => call<IntegrationMonitor>("integrations", { query: { action: "monitor" } }),
    dispatch: (event: string, payload: Record<string, unknown>) =>
      call<{ delivered: number; failed: number; skipped: number }>("integrations", {
        method: "POST",
        query: { action: "dispatch" },
        body: { event, payload },
      }),
    reprocess: (event_id: string) =>
      call<{ delivered: number; failed: number; skipped: number }>("integrations", {
        method: "POST",
        query: { action: "reprocess" },
        body: { event_id },
      }),
    createInbound: (provider: string, allowed_events: string[]) =>
      call<{ id: string; endpoint_key: string; url: string; secret: string; note: string }>("integrations", {
        method: "POST",
        query: { action: "inbound-endpoint" },
        body: { provider, allowed_events },
      }),
    inboundEndpoints: () =>
      call<InboundEndpointRow[]>("integrations", { query: { action: "inbound-endpoints" } }),
    toggleInbound: (endpoint_id: string, is_active: boolean) =>
      call<InboundEndpointRow>("integrations", {
        method: "POST",
        query: { action: "inbound-endpoint-toggle" },
        body: { endpoint_id, is_active },
      }),
    openFinance: () =>
      call<{ connections: OpenFinanceConnection[]; providers: Array<{ key: string; label: string }> }>("integrations", {
        query: { section: "open-finance" },
      }),
    connectOpenFinance: (payload: Record<string, unknown>) =>
      call<{ id: string; provider: string; status: string; consent_url: string }>("integrations", {
        method: "POST",
        query: { section: "open-finance", action: "connect" },
        body: payload,
      }),
    syncOpenFinance: (connection_id: string) =>
      call<{ synced: number; accounts_created: number }>("integrations", {
        method: "POST",
        query: { section: "open-finance", action: "sync" },
        body: { connection_id },
      }),
    revokeOpenFinance: (connection_id: string) =>
      call<{ revoked: boolean }>("integrations", {
        method: "POST",
        query: { section: "open-finance", action: "revoke" },
        body: { connection_id },
      }),
    erp: () =>
      call<{ connections: ErpConnection[]; providers: Array<{ key: string; label: string }> }>("integrations", {
        query: { section: "erp" },
      }),
    saveErp: (payload: Record<string, unknown>) =>
      call<ErpConnection>("integrations", { method: "PUT", query: { section: "erp" }, body: payload }),
    testErp: (connection_id: string) =>
      call<{ ok: boolean; error: string }>("integrations", {
        method: "POST",
        query: { section: "erp", action: "test" },
        body: { connection_id },
      }),
    syncErp: (connection_id: string, entity: string) =>
      call<{ status: string; total: number; synced: number; skipped: number; failed: number; error: string }>("integrations", {
        method: "POST",
        query: { section: "erp", action: "sync" },
        body: { connection_id, entity },
      }),
    erpLogs: () => call<Array<Record<string, unknown>>>("integrations", { query: { section: "erp", action: "logs" } }),
  },
  homologation: {
    status: () => call<HomologationPayload>("homologation"),
    test: (provider: string) =>
      call<{ provider: string; ok: boolean; status: string; message: string; code: string; tested_at: string }>("homologation", {
        method: "POST",
        query: { action: "homologate-test" },
        body: { provider },
      }),
  },
  credentials: {
    list: () => call<{ rows: CredentialRow[]; categories: Record<string, string> }>("credentials"),
    save: (payload: {
      provider: string;
      credentials?: Record<string, string>;
      config?: Record<string, unknown>;
      clear_fields?: string[];
      environment?: string;
      is_enabled?: boolean;
      oauth_authorize_url?: string;
      oauth_callback_url?: string;
      company_identifier?: string;
    }) => call<{ provider: string; saved: boolean; fields_changed: string[]; last4: Record<string, string> }>("credentials", { method: "PUT", body: payload }),
    clear: (provider: string) =>
      call<{ provider: string; cleared: boolean }>("credentials", { method: "POST", query: { action: "clear" }, body: { provider } }),
    test: (provider: string) =>
      call<{ provider: string; ok: boolean; status: string; status_label: string; message: string; code: string; tested_at: string }>("credentials", {
        method: "POST",
        query: { action: "test" },
        body: { provider },
      }),
    events: () =>
      call<Array<{ id: string; provider: string; action: string; fields_changed: string[]; environment: string; ok: boolean | null; message: string; created_at: string }>>("credentials", {
        query: { action: "events" },
      }),
  },
  paymentHomologation: {
    status: () => call<PaymentHomologationPayload>("payment-homologation"),
    run: (provider: string, resource: string) =>
      call<{ provider: string; resource: string; ok: boolean; status: string; message: string; code: string; executed_at: string }>("payment-homologation", {
        method: "POST",
        query: { action: "run" },
        body: { provider, resource },
      }),
  },
  bi: {
    get: (from?: string, to?: string) => call<BiPayload>("bi", { query: { from, to } }),
    insights: () => call<AiInsight[]>("bi", { query: { action: "insights" } }),
    analyze: (from?: string, to?: string) =>
      call<AiInsight>("bi", { method: "POST", query: { action: "analyze", from, to }, body: { kind: "executive_summary" } }),
  },
  // Etapa 61 — eliminação de pendências técnicas das integrações.
  etapa61: {
    pendencies: () => call<PendenciesPayload>("etapa61", { query: { section: "pendencies" } }),
    oauth: () => call<{ tokens: OAuthTokenRow[]; flows: Array<{ key: string; label: string; rotates_refresh_token: boolean }> }>("etapa61", { query: { section: "oauth" } }),
    oauthLogs: () => call<Array<Record<string, unknown>>>("etapa61", { query: { section: "oauth", action: "logs" } }),
    oauthRefresh: (provider: string, connection_ref = "") =>
      call<{ provider: string; refreshed: boolean; needs_reauth: boolean; error: string }>("etapa61", {
        method: "POST",
        query: { section: "oauth", action: "refresh" },
        body: { provider, connection_ref },
      }),
    oauthReconnect: (payload: { provider: string; connection_ref?: string; access_token: string; refresh_token?: string; expires_in?: number }) =>
      call<{ provider: string; reconnected: boolean }>("etapa61", { method: "POST", query: { section: "oauth", action: "reconnect" }, body: payload }),
    whatsappTemplates: () => call<WhatsappTemplateRow[]>("etapa61", { query: { section: "whatsapp-templates" } }),
    whatsappBindings: () => call<Array<Record<string, unknown>>>("etapa61", { query: { section: "whatsapp-templates", action: "bindings" } }),
    whatsappSaveTemplate: (payload: Record<string, unknown>) =>
      call<WhatsappTemplateRow>("etapa61", { method: "PUT", query: { section: "whatsapp-templates" }, body: payload }),
    whatsappSubmitTemplate: (id: string) =>
      call<{ id: string; status: string; meta_template_id: string }>("etapa61", { method: "POST", query: { section: "whatsapp-templates", action: "submit" }, body: { id } }),
    whatsappSyncStatus: () =>
      call<{ checked: number; updated: number }>("etapa61", { method: "POST", query: { section: "whatsapp-templates", action: "sync-status" }, body: {} }),
    whatsappBind: (template_id: string, rule_key: string) =>
      call<{ bound: boolean }>("etapa61", { method: "POST", query: { section: "whatsapp-templates", action: "bind" }, body: { template_id, rule_key } }),
    fiscalCertificates: () => call<{ certificates: FiscalCertificateRow[] }>("etapa61", { query: { section: "fiscal-certificates" } }),
    fiscalSaveCertificate: (payload: { filename: string; content: string; password?: string; format: "pem" | "p12" }) =>
      call<FiscalCertificateRow>("etapa61", { method: "POST", query: { section: "fiscal-certificates" }, body: payload }),
    fiscalRevalidateCertificate: (id: string) =>
      call<FiscalCertificateRow>("etapa61", { method: "POST", query: { section: "fiscal-certificates", action: "revalidate" }, body: { id } }),
    pixAutoRecurrences: () => call<Array<Record<string, unknown>>>("etapa61", { query: { section: "pix-auto" } }),
    pixAutoGenerate: () => call<Record<string, unknown>>("etapa61", { method: "POST", query: { section: "pix-auto", action: "generate" }, body: {} }),
    splitReport: () => call<Array<Record<string, unknown>>>("etapa61", { query: { section: "split", action: "report" } }),
    splitValidate: (sample_amount_cents?: number) =>
      call<{ valid: boolean; errors: string[]; total_percentage: number; total_fixed_cents: number }>("etapa61", {
        method: "POST",
        query: { section: "split", action: "validate" },
        body: { sample_amount_cents },
      }),
    openFinanceConsents: () => call<{ consents: Array<Record<string, unknown>>; expired_now: number }>("etapa61", { query: { section: "open-finance-consents" } }),
    aiHealth: () => call<Array<Record<string, unknown>>>("etapa61", { query: { section: "ai", action: "health" } }),
    aiSaveFallback: (payload: Record<string, unknown>) =>
      call<Record<string, unknown>>("etapa61", { method: "POST", query: { section: "ai", action: "save-fallback" }, body: payload }),
    aiTestFallback: () =>
      call<{ ok: boolean; provider: string; model: string; status: number; latency_ms: number; message: string }>("etapa61", {
        method: "POST",
        query: { section: "ai", action: "test-fallback" },
        body: {},
      }),
    emailSummary: () => call<Array<Record<string, unknown>>>("etapa61", { query: { section: "email", action: "summary" } }),
    connectionEvents: (provider?: string) => call<Array<Record<string, unknown>>>("etapa61", { query: { section: "connection-events", provider } }),
  },
};

export interface PendencyItem {
  key: string;
  label: string;
  category: string;
  category_label: string;
  status: string;
  status_label: string;
  configured: boolean;
  enabled: boolean;
  technical_connected: boolean;
  functional_homologated: boolean;
  missing: string[];
  owner: string;
  technical_pending: string;
  external_requirement: string;
  limitations: string;
  docs_url: string;
  last_test_at: string | null;
  last_test_ok: boolean | null;
  last_test_message: string;
  last_test_code: string;
  last_sync_at: string | null;
  last_error: string;
}

export interface PendenciesPayload {
  items: PendencyItem[];
  summary: {
    total: number;
    homologated: number;
    connected: number;
    awaiting_client: number;
    auth_error: number;
    not_implemented: number;
    pending_homologation: number;
  };
  certificate: Record<string, unknown> | null;
}

export interface OAuthTokenRow {
  id: string;
  provider: string;
  connection_ref: string;
  token_type: string;
  scope: string;
  expires_at: string | null;
  next_refresh_at: string | null;
  last_refresh_at: string | null;
  last_refresh_error: string;
  needs_reauth: boolean;
  status: string;
  refresh_attempts: number;
  updated_at: string;
}

export interface WhatsappTemplateRow {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  header_text: string;
  body_text: string;
  footer_text: string;
  variables: string[];
  sample_values: Record<string, string>;
  meta_template_id: string;
  rejection_reason: string;
  submitted_at: string | null;
  approved_at: string | null;
  updated_at: string;
}

export interface FiscalCertificateRow {
  id: string;
  filename: string;
  format: string;
  subject: string;
  issuer: string;
  serial_number: string;
  cnpj: string;
  valid_from: string | null;
  valid_until: string | null;
  validity_checked: boolean;
  status: string;
  last_checked_at: string | null;
  created_at: string;
}
