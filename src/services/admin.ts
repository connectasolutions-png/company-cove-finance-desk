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
  // Etapa 40 — limite de tempo e leitura segura da resposta: evita telas presas
  // em carregamento e mensagens genéricas quando o servidor devolve HTML de erro.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25000);
  let response: Response;
  try {
    response = await fetch(`/api/cf-admin?${query}`, {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        "Content-Type": "application/json",
      },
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
  const payload = (await response.json().catch(() => null)) as
    | { data?: T; error?: string | null }
    | null;
  if (!payload) {
    throw new Error(
      response.status === 401 || response.status === 403
        ? "Sessão expirada ou sem permissão para esta ação. Entre novamente."
        : "Resposta inválida do servidor. Tente novamente em instantes.",
    );
  }
  if (!response.ok || payload.error)
    throw new Error(payload.error ?? "Não foi possível concluir a operação.");
  return payload.data as T;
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

// Etapa 36 — Central de saúde das integrações (visão global)
export type PlatformHealthStatus =
  | "operational"
  | "attention"
  | "failure"
  | "not_configured"
  | "unverified";

export interface PlatformHealthComponent {
  key: string;
  label: string;
  group: string;
  status: PlatformHealthStatus;
  detail: string;
  evidence: Record<string, unknown>;
  checked_at: string;
  latency_ms?: number | null;
}

export interface PlatformHealthPayload {
  generated_at: string;
  scope: "platform";
  overall: PlatformHealthStatus;
  components: PlatformHealthComponent[];
  alerts: Array<{
    key: string;
    component: string;
    severity: string;
    title: string;
    detail: string;
    link: string;
  }>;
  cron: {
    last_run: Record<string, unknown> | null;
    next_run_estimated: string | null;
    schedule_confirmed: boolean;
    history: Array<Record<string, unknown>>;
    totals_24h: { runs: number; processed: number; sent: number; failed: number };
  };
  webhooks: {
    active: number;
    total: number;
    failed_24h: number;
    inbound_total: number;
    inbound_failed: number;
    signature_failures: number;
    recent_inbound: Array<{
      id: string;
      workspace_id: string;
      provider: string;
      event_type: string;
      status: string;
      signature_valid: boolean | null;
      attempts: number;
      last_error: string;
      received_at: string;
    }>;
    recent_failed: Array<{
      id: string;
      workspace_id: string;
      event: string;
      attempts: number;
      last_error: string;
      created_at: string;
    }>;
  };
  workspaces: Array<{
    workspace_id: string;
    name: string;
    mp: PlatformHealthStatus;
    whatsapp: PlatformHealthStatus;
    domains: PlatformHealthStatus;
    cron: PlatformHealthStatus;
    overall: PlatformHealthStatus;
  }>;
  /** Etapa 72 — saúde do PWA/Web Push e do rate limit persistente. */
  pwa?: {
    vapid_configured: boolean;
    active_subscriptions: number;
    total_subscriptions: number;
    workspaces_with_push: number;
    sent_24h: number;
  };
  rate_limit?: {
    hits_24h: number;
    buckets_24h: number;
    top_scopes: Array<{ scope: string; hits: number }>;
  };
}
// Etapa 45 — Backup, integridade e recuperação
export interface BackupCheckRow {
  kind: string;
  label: string;
  required: boolean;
  status: string;
  effective_status: string;
  checked_at: string | null;
  age_days: number | null;
  has_evidence: boolean;
  responsible: string;
  frequency: string;
  retention_days: number | null;
  backup_source: string;
  notes: string;
}

export interface BackupReadinessPayload {
  generated_at: string;
  overall: "ready" | "attention" | "blocked" | "unverified";
  summary: { ok: number; pending: number; failed: number; total: number };
  checks: BackupCheckRow[];
  restore_test: Record<string, unknown> | null;
  secrets: {
    total: number;
    verified: number;
    pending: number;
    items: Array<{
      secret_name: string;
      purpose: string;
      storage_location: string;
      recovery_procedure: string;
      rotation_owner: string;
      status: string;
      last_verified_at: string | null;
      notes: string;
      updated_at: string | null;
    }>;
  };
  integrity: Array<{ check_name: string; mismatch_count: number }>;
  storage_references: Array<{ check_name: string; missing_count: number }>;
  storage: Record<string, unknown>;
  history: Array<{
    id: string;
    check_kind: string;
    label: string;
    status: string;
    notes: string;
    evidence: Record<string, unknown>;
    responsible: string;
    frequency: string;
    retention_days: number | null;
    backup_source: string;
    checked_at: string | null;
  }>;
  restore_tests: Array<{
    id: string;
    environment: string;
    destination_environment: string;
    status: string;
    restore_point_at: string | null;
    rto_minutes: number | null;
    rpo_minutes: number | null;
    backup_source: string;
    integrity_result: string;
    problems: string;
    notes: string;
    evidence: Record<string, unknown>;
    authorized_by: string;
    restored_counts: Record<string, unknown>;
    executed_at: string | null;
  }>;
  docs: string[];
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

export interface CentralAiUsageWorkspace {
  workspace_id: string;
  workspace_name: string;
  requests: number;
  cached: number;
  errors: number;
  blocked: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost_cents: number;
  month_requests: number;
  monthly_limit: number;
  provider: string;
  model: string;
  enabled: boolean;
  consent_granted: boolean;
  last_activity_at: string;
}

export interface CentralAiUsage {
  generated_at: string;
  window_days: number;
  totals: {
    requests: number;
    cached: number;
    errors: number;
    blocked: number;
    total_tokens: number;
    estimated_cost_cents: number;
    companies_with_ai: number;
    companies_enabled: number;
    companies_with_consent: number;
  };
  workspaces: CentralAiUsageWorkspace[];
  by_feature: Array<{
    feature: string;
    requests: number;
    errors: number;
    total_tokens: number;
    estimated_cost_cents: number;
  }>;
  by_provider: Array<{
    provider: string;
    requests: number;
    total_tokens: number;
    estimated_cost_cents: number;
  }>;
  by_status: Record<string, number>;
}

export interface CentralAiUsageDetail {
  workspace: { id: string; name: string } | null;
  config: Record<string, unknown> | null;
  history: Array<{
    id: string;
    feature: string;
    provider: string;
    model: string;
    status: string;
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    estimated_cost_cents: number;
    latency_ms: number;
    error_message: string;
    consent_version: string;
    created_at: string;
  }>;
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

// Etapa 39 — Validação de produção e testes controlados
export type ValidationStatus =
  | "approved"
  | "reproved"
  | "partial"
  | "external_pending"
  | "not_tested";

export interface ValidationItem {
  key: string;
  area: string;
  label: string;
  status: ValidationStatus;
  blocking: boolean;
  detail: string;
  evidence: Record<string, unknown>;
}

export interface ControlledTestRow {
  id: string;
  test_key: string;
  area: string;
  status: ValidationStatus;
  detail: string;
  evidence: Record<string, unknown>;
  executed_at: string;
}

export interface TestRecipientRow {
  id: string;
  workspace_id: string;
  phone: string;
  label: string;
  consent_confirmed: boolean;
  active: boolean;
  created_at: string;
}

export interface ValidationPayload {
  generated_at: string;
  items: ValidationItem[];
  summary: {
    total: number;
    counts: Record<ValidationStatus, number>;
    blocking_pending: string[];
    overall: ValidationStatus;
    ready_for_publish: boolean;
  };
  tests: ControlledTestRow[];
  recipients: TestRecipientRow[];
  runs: Array<{ id: string; overall_status: ValidationStatus; executed_at: string }>;
}

// Etapa 46 — Testes funcionais completos
export interface FunctionalTestItem {
  module: string;
  scenario: string;
  expected: string;
  found: string;
  evidence: Record<string, unknown>;
  status: ValidationStatus;
  fix: string;
}
export interface FunctionalPayload {
  generated_at: string;
  run_id: string | null;
  executed_at: string | null;
  overall: ValidationStatus;
  summary: { total: number; counts: Record<ValidationStatus, number> };
  items: FunctionalTestItem[];
  probe: Record<string, unknown>;
  history: Array<{ id: string; overall_status: ValidationStatus; executed_at: string }>;
}

// Etapa 40 — Diagnóstico da versão publicada
export type DiagnosticsCheckStatus = "ok" | "attention" | "blocked" | "external";
export interface DiagnosticsCheck {
  key: string;
  area: string;
  label: string;
  status: DiagnosticsCheckStatus;
  detail: string;
}
export interface DiagnosticsPayload {
  status: DiagnosticsCheckStatus;
  summary: { ok: number; attention: number; blocked: number; external: number };
  checks: DiagnosticsCheck[];
  executed_at: string;
  run_id: string | null;
}
export interface DiagnosticsHistoryRow {
  id: string;
  environment: string;
  app_url: string;
  status: DiagnosticsCheckStatus;
  summary: { ok?: number; attention?: number; blocked?: number; external?: number };
  executed_at: string;
}

export interface PlatformMessageTemplate {
  scope: "collection" | "comm";
  template_key: string;
  channel: string;
  name: string;
  event_type?: string;
  is_collection?: boolean;
  subject: string;
  default_subject?: string;
  body: string;
  default_body: string;
  is_active: boolean;
  customized: boolean;
  updated_at: string | null;
}

export const messageTemplatesApi = {
  list: () =>
    adminRequest<{ collection: PlatformMessageTemplate[]; comm: PlatformMessageTemplate[] }>(
      "message-templates",
    ),
  save: (body: Record<string, unknown>) =>
    adminRequest<{ saved: boolean }>("message-templates", { method: "PUT", body }),
  reset: (body: Record<string, unknown>) =>
    adminRequest<{ restored: boolean }>("message-templates-reset", { method: "POST", body }),
  companyTemplates: (workspaceId: string) =>
    adminRequest<{
      collection: Array<Record<string, unknown>>;
      comm: Array<Record<string, unknown>>;
    }>("company-templates", { workspaceId }),
  saveCompanyTemplate: (workspaceId: string, body: Record<string, unknown>) =>
    adminRequest<{ saved: boolean }>("company-templates", { method: "PUT", workspaceId, body }),
};

export interface ReadinessItem {
  key: string;
  area: string;
  label: string;
  status: "passed" | "failed" | "pending_external" | "warning";
  blocking: boolean;
  detail: string;
  evidence: Record<string, unknown>;
}

export interface FinalAuditItem {
  key: string;
  area: string;
  label: string;
  status: "approved" | "reproved" | "partial" | "external_pending" | "not_tested";
  blocking: boolean;
  detail: string;
  evidence: Record<string, unknown>;
}

export interface FinalAuditPayload {
  generated_at: string;
  overall_status: FinalAuditItem["status"];
  ready_for_production: boolean;
  summary: {
    total: number;
    counts: Record<FinalAuditItem["status"], number>;
    blocking_pending: string[];
    pending_external: string[];
    warnings: string[];
  };
  items: FinalAuditItem[];
  probe: Record<string, unknown>;
  readiness: {
    overall_status: string;
    ready_for_production: boolean;
    summary: Record<string, unknown>;
  };
  history: Array<{
    id: string;
    overall_status: string;
    ready_for_production: boolean;
    summary: Record<string, unknown>;
    executed_at: string;
  }>;
  run_id?: string | null;
  executed_at?: string | null;
}

export interface ReadinessPayload {
  generated_at: string;
  overall_status: "ready" | "ready_with_pending" | "not_ready";
  ready_for_production: boolean;
  summary: {
    total: number;
    passed: number;
    failed: number;
    pending_external: number;
    warning: number;
    blockers: string[];
  };
  items: ReadinessItem[];
  history?: Array<{
    id: string;
    overall_status: string;
    ready_for_production: boolean;
    summary: Record<string, unknown>;
    executed_at: string;
  }>;
  run_id?: string | null;
  executed_at?: string;
}

export interface AdminUserRow {
  user_id: string;
  email: string;
  display_name: string;
  created_at: string;
  last_sign_in_at: string | null;
  email_confirmed: boolean;
  workspace_id: string;
  workspace_name: string;
  workspace_status: string;
  member_role: string;
  member_status: string;
  plan_slug: string;
  plan_name: string;
  subscription_status: string;
  next_due_at: string | null;
}

export interface AdminUsersListPayload {
  items: AdminUserRow[];
  total: number;
  page: number;
  per_page: number;
  plans: Array<Record<string, unknown>>;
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
  // Etapa 41 — Consumo centralizado de Inteligência Artificial
  aiUsage: (days = 30) =>
    adminRequest<CentralAiUsage>("central-ai-usage", { query: { days: String(days) } }),
  aiUsageDetail: (workspaceId: string) =>
    adminRequest<CentralAiUsageDetail>("central-ai-usage-detail", {
      query: { workspace_id: workspaceId },
    }),
  // Etapa 36 — Central de saúde das integrações (visão global da plataforma)
  health: () => adminRequest<PlatformHealthPayload>("central-health"),
  healthCheck: () =>
    adminRequest<PlatformHealthPayload>("central-health-check", { method: "POST", body: {} }),
  healthReprocessWebhook: (delivery_id: string) =>
    adminRequest<{ delivery_id: string; retried: number; delivered: number; failed: number }>(
      "central-health-reprocess",
      { method: "POST", body: { delivery_id } },
    ),
  // Etapa 45 — Backup, integridade e recuperação
  backup: () => adminRequest<BackupReadinessPayload>("central-backup"),
  saveBackupCheck: (body: {
    check_kind: string;
    status: string;
    notes?: string;
    evidence?: Record<string, unknown>;
    responsible?: string;
    frequency?: string;
    retention_days?: number | null;
    backup_source?: string;
  }) => adminRequest<BackupReadinessPayload>("central-backup-check", { method: "POST", body }),
  saveRestoreTest: (body: {
    environment: "separate";
    status: string;
    restore_point_at?: string | null;
    rto_minutes?: number | null;
    rpo_minutes?: number | null;
    backup_source?: string;
    destination_environment?: string;
    integrity_result?: string;
    problems?: string;
    notes?: string;
    evidence?: Record<string, unknown>;
    authorized_by?: string;
    restored_counts?: Record<string, unknown>;
  }) => adminRequest<BackupReadinessPayload>("central-backup-restore-test", { method: "POST", body }),
  verifyBackupSecret: (body: { secret_name: string; status: string; notes?: string }) =>
    adminRequest<BackupReadinessPayload>("central-backup-secret-verify", { method: "POST", body }),
  runBackupIntegrity: () =>
    adminRequest<BackupReadinessPayload>("central-backup-integrity-run", { method: "POST", body: {} }),
  runBackupInventory: () =>
    adminRequest<{ storage: Record<string, unknown>; inventory: Record<string, unknown>; generated_at: string }>(
      "central-backup-inventory",
      { method: "POST", body: {} },
    ),
  accessLogs: () =>
    adminRequest<Array<Record<string, unknown>>>("central-access-logs"),
  launch: () => adminRequest<LaunchPayload>("central-launch"),
  saveLaunchCheck: (body: {
    check_key: string;
    status: string;
    notes?: string;
    evidence?: string;
  }) => adminRequest<LaunchPayload>("central-launch-check", { method: "POST", body }),

  // Etapa 60 — Relatório objetivo de prontidão para produção
  readiness: () => adminRequest<ReadinessPayload>("central-readiness"),
  runReadiness: () =>
    adminRequest<ReadinessPayload>("central-readiness-run", { method: "POST", body: {} }),

  // Etapa 71 — Auditoria final consolidada
  finalAudit: () => adminRequest<FinalAuditPayload>("central-final-audit"),
  runFinalAudit: () =>
    adminRequest<FinalAuditPayload>("central-final-audit-run", { method: "POST", body: {} }),
  finalAuditHistory: () =>
    adminRequest<FinalAuditPayload["history"]>("central-final-audit-history"),

  // Etapa 39 — Validação de produção e testes controlados
  validation: () => adminRequest<ValidationPayload>("central-validation"),
  runValidation: () =>
    adminRequest<ValidationPayload>("central-validation-run", { method: "POST", body: {} }),
  recordValidationTest: (body: {
    test_key: string;
    status: string;
    detail?: string;
    evidence?: Record<string, unknown>;
  }) => adminRequest<ValidationPayload>("central-validation-test", { method: "POST", body }),
  checkValidationDomain: (domain: string) =>
    adminRequest<ValidationPayload>("central-validation-domain", { method: "POST", body: { domain } }),
  saveTestRecipient: (body: {
    workspace_id: string;
    phone: string;
    label?: string;
    consent_confirmed?: boolean;
    remove?: boolean;
  }) => adminRequest<ValidationPayload>("central-validation-recipient", { method: "POST", body }),
  sendControlledTest: (body: { workspace_id: string; phone: string }) =>
    adminRequest<ValidationPayload>("central-validation-send", { method: "POST", body }),

  // Etapa 46 — Testes funcionais completos
  functionalTests: () => adminRequest<FunctionalPayload>("central-functional"),
  runFunctionalTests: () =>
    adminRequest<FunctionalPayload>("central-functional-run", { method: "POST", body: {} }),

  // Etapa 40 — Diagnóstico da versão publicada (somente leitura)
  diagnostics: () => adminRequest<DiagnosticsPayload>("central-diagnostics"),
  diagnosticsHistory: () =>
    adminRequest<DiagnosticsHistoryRow[]>("central-diagnostics-history"),

  // Etapa 33 — Central de Planos e Permissões
  featuresOverview: () => adminRequest<FeaturesOverview>("central-features"),
  featureWorkspaceDetail: (workspaceId: string) =>
    adminRequest<FeatureWorkspaceDetail>("central-features", { query: { workspace_id: workspaceId } }),
  savePlanFeature: (body: {
    plan_slug: string;
    feature_key: string;
    state: string;
    justification: string;
  }) => adminRequest<{ saved: boolean }>("central-features-plan", { method: "POST", body }),
  updatePlan: (body: Record<string, unknown>) =>
    adminRequest<{ saved: boolean }>("central-plan-update", { method: "POST", body }),
  // Etapa 70 — Gestão de usuários e planos pelo administrador global.
  usersList: (params: { page?: number; q?: string } = {}) =>
    adminRequest<AdminUsersListPayload>("central-users-list", {
      page: params.page,
      query: params.q ? { q: params.q } : undefined,
    }),
  createUser: (body: {
    email: string;
    display_name?: string;
    workspace_name?: string;
    plan_slug?: string;
    password?: string;
  }) =>
    adminRequest<{
      user_id: string;
      workspace_id: string;
      email: string;
      password: string;
      plan_slug: string;
      plan_name: string;
    }>("central-create-user", { method: "POST", body }),
  userUpdate: (body: Record<string, unknown>) =>
    adminRequest<{ saved: boolean; password?: string }>("central-user-update", {
      method: "POST",
      body,
    }),
  // Etapa 67 — Evolution API dos compradores White Label (visão do administrador principal)
  partnerEvolutionList: () =>
    adminRequest<{ items: AdminPartnerEvolutionRow[] }>("partner-evolution-list"),
  savePartnerEvolutionLimits: (body: {
    partner_id: string;
    max_instances: number;
    max_messages_month: number;
    active: boolean;
  }) => adminRequest<{ saved: boolean }>("partner-evolution-limits", { method: "POST", body }),
  suspendPartnerEvolutionInstance: (body: { instance_id: string; suspended: boolean }) =>
    adminRequest<{ saved: boolean }>("partner-evolution-suspend", { method: "POST", body }),
  saveCatalogFeature: (body: {
    feature_key: string;
    is_active?: boolean;
    is_special?: boolean;
    depends_on?: string[];
    justification: string;
  }) => adminRequest<{ saved: boolean }>("central-features-catalog", { method: "POST", body }),
  saveWorkspaceFeature: (body: {
    workspace_id: string;
    feature_key: string;
    state: "granted" | "revoked" | "clear";
    justification: string;
    expires_at?: string | null;
  }) => adminRequest<{ saved: boolean }>("central-features-workspace", { method: "POST", body }),
  expireWorkspaceFeatures: (body: { justification: string }) =>
    adminRequest<{ removed: number }>("central-features-expire", { method: "POST", body }),
  saveWorkspaceLimits: (body: {
    workspace_id: string;
    member_limit: number | null;
    client_limit: number | null;
    charge_limit: number | null;
    message_limit: number | null;
    justification: string;
  }) => adminRequest<{ saved: boolean }>("central-features-limits", { method: "POST", body }),
  saveUserFeature: (body: {
    workspace_id: string;
    user_id: string;
    feature_key: string;
    effect: "allow" | "deny" | "clear";
    justification: string;
  }) => adminRequest<{ saved: boolean }>("central-features-user", { method: "POST", body }),
};

// Etapa 33 — tipos da Central de Planos e Permissões
export interface FeatureCatalogRow {
  feature_key: string;
  category: string;
  label: string;
  description: string;
  is_special: boolean;
  is_active: boolean;
  depends_on: string[];
  sort_order: number;
  updated_at: string;
}

export interface AdminPartnerEvolutionRow {
  partner_id: string;
  commercial_name: string;
  partner_status: string;
  mode: string;
  base_url: string;
  connection_status: string;
  last_checked_at: string | null;
  last_error: string;
  max_instances: number;
  max_messages_month: number;
  active: boolean;
  instances_total: number;
  instances_connected: number;
  instances_suspended: number;
}

export interface FeaturePlanRow {
  id: string;
  name: string;
  slug: string;
  description?: string;
  monthly_price_cents: number;
  billing_type: string;
  trial_days: number;
  member_limit: number | null;
  client_limit: number | null;
  charge_limit: number | null;
  monthly_message_limit: number | null;
  is_unlimited: boolean;
  active: boolean;
  max_whatsapp_instances?: number;
  allow_own_evolution?: boolean;
  allow_custom_domain?: boolean;
  allow_white_label?: boolean;
  ai_limit_month?: number;
  sort_order?: number;
}

export interface FeatureOverrideRow {
  id: string;
  workspace_id: string;
  workspace_name: string;
  feature_key: string;
  state: "granted" | "revoked";
  justification: string;
  expires_at: string | null;
  granted_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface FeatureLimitRow {
  workspace_id: string;
  workspace_name: string;
  member_limit: number | null;
  client_limit: number | null;
  charge_limit: number | null;
  message_limit: number | null;
  justification: string;
  updated_at: string;
}

export interface FeatureHistoryRow {
  id: string;
  actor_user_id: string | null;
  scope: string;
  workspace_id: string | null;
  workspace_name: string;
  plan_slug: string;
  feature_key: string;
  previous_state: string;
  new_state: string;
  justification: string;
  created_at: string;
}

export interface FeaturesOverview {
  generated_at: string;
  catalog: FeatureCatalogRow[];
  catalog_keys: string[];
  plans: FeaturePlanRow[];
  plan_matrix: Record<string, Record<string, string>>;
  workspaces: Array<{
    id: string;
    name: string;
    slug: string;
    admin_status: string;
    plan_slug: string;
    plan_name: string;
    subscription_status: string;
  }>;
  overrides: FeatureOverrideRow[];
  limits: FeatureLimitRow[];
  history: FeatureHistoryRow[];
}

export interface EffectiveFeatureRow {
  key: string;
  label: string;
  category: string;
  special: boolean;
  planState: string;
  override: string | null;
  overrideExpiresAt: string | null;
  temporary: boolean;
  userEffect: string | null;
  enabled: boolean;
  reason: string;
}

export interface FeatureWorkspaceDetail {
  workspace: {
    id: string;
    name: string;
    slug: string;
    email: string;
    admin_status: string;
    suspended_reason: string | null;
  };
  subscription: {
    status: string;
    billing_type: string;
    price_cents: number;
    next_due_at: string | null;
    ends_at: string | null;
    plan_name: string;
    plan_slug: string;
  } | null;
  /** Etapa 43 — recursos utilizados pela empresa (consumo atual). */
  usage?: {
    clients: number;
    charges_month: number;
    members: number;
    messages_month: number;
  };
  members: Array<{
    id: string;
    user_id: string;
    display_name: string;
    email: string;
    role: string;
    job_role: string;
    status: string;
  }>;
  overrides: Array<{
    feature_key: string;
    state: "granted" | "revoked";
    justification: string;
    expires_at: string | null;
    granted_by: string | null;
    updated_at: string;
  }>;
  limits: {
    member_limit: number | null;
    client_limit: number | null;
    charge_limit: number | null;
    message_limit: number | null;
    justification: string;
    updated_at: string;
  } | null;
  user_permissions: Array<{
    user_id: string;
    feature_key: string;
    effect: "allow" | "deny";
    justification: string;
    updated_at: string;
  }>;
  history: Array<{
    id: string;
    actor_user_id: string | null;
    scope: string;
    plan_slug: string;
    feature_key: string;
    previous_state: string;
    new_state: string;
    justification: string;
    created_at: string;
  }>;
  effective: EffectiveFeatureRow[];
  suspended: boolean;
}
