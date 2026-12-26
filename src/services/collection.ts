import { supabaseAuthClient, supabasePublishableKey } from "./supabaseClient";
import type {
  Charge,
  ChargePayment,
  CollectionRule,
  Contract,
  MessageTemplate,
  ScheduledMessage,
  SupportReply,
  SupportRequest,
} from "../types";

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseAuthClient.auth.getSession();
  const headers: Record<string, string> = { apikey: supabasePublishableKey };
  if (data.session?.access_token) headers["Authorization"] = `Bearer ${data.session.access_token}`;
  return headers;
}

async function request<T>(
  endpoint: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    query?: Record<string, string | undefined>;
    body?: unknown;
    formData?: FormData;
  } = {},
): Promise<T> {
  const url = new URL(endpoint, window.location.origin);
  for (const [k, v] of Object.entries(options.query ?? {})) {
    if (v !== undefined && v !== "") url.searchParams.set(k, v);
  }
  const headers = await authHeaders();
  if (!options.formData && options.body !== undefined) headers["Content-Type"] = "application/json";
  // Etapa 40 — limite de tempo para requisições de cobrança/coleção.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25000);
  let resp: Response;
  try {
    resp = await fetch(url.toString(), {
      method: options.method ?? "GET",
      headers,
      signal: controller.signal,
      body: options.formData
        ? options.formData
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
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

export interface PortalLinkInfo {
  url: string;
  tokenId: string;
  expiresAt: string;
  created: boolean;
  baseUrl: string;
  logs?: Array<{ id: string; action: string; created_at: string }>;
}

export interface ChargeHistoryPayload {
  history: Array<Record<string, unknown>>;
  payments: ChargePayment[];
  scheduled: ScheduledMessage[];
}

export interface ClientHistoryPayload {
  contracts: Contract[];
  charges: Array<Record<string, unknown>>;
  payments: ChargePayment[];
  messages: Array<Record<string, unknown>>;
  negotiations?: Array<Record<string, unknown>>;
  client?: {
    id: string;
    name: string;
    status: string;
    notes: string;
    document_url: string;
    person_type?: string;
    cpf_masked?: string;
    cnpj_masked?: string;
  } | null;
}

export interface RulesPayload {
  rules: CollectionRule[];
  auto_send_enabled: boolean;
  timezone: string;
}

export interface ProcessResult {
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
  autoSendEnabled: boolean;
}

export const collectionApi = {
  // ── Contratos ──────────────────────────────────────────────────────────────
  listContracts(clientId?: string): Promise<Contract[]> {
    return request<Contract[]>("/api/cf-collection", {
      query: { resource: "contracts", client_id: clientId },
    });
  },
  getContract(id: string): Promise<{
    contract: Contract;
    history: Array<Record<string, unknown>>;
    charges: Array<Record<string, unknown>>;
  }> {
    return request("/api/cf-collection", { query: { resource: "contracts", id } });
  },
  createContract(input: Record<string, unknown>): Promise<Contract> {
    return request<Contract>("/api/cf-collection", {
      method: "POST",
      query: { resource: "contracts" },
      body: input,
    });
  },
  updateContract(id: string, patch: Record<string, unknown>): Promise<Contract> {
    return request<Contract>("/api/cf-collection", {
      method: "PATCH",
      query: { resource: "contracts", id },
      body: patch,
    });
  },
  deleteContract(id: string): Promise<{ deleted: boolean }> {
    return request("/api/cf-collection", {
      method: "DELETE",
      query: { resource: "contracts", id },
    });
  },
  generateDueContractCharges(contractId?: string): Promise<{
    contracts_checked: number;
    charges_created: number;
    contracts_advanced: number;
    skipped_existing: number;
    errors: number;
  }> {
    return request("/api/cf-collection", {
      method: "POST",
      query: { resource: "contracts", action: "generate-due" },
      body: contractId ? { contract_id: contractId } : {},
    });
  },

  // ── Ações de cobrança ──────────────────────────────────────────────────────
  chargeHistory(chargeId: string): Promise<ChargeHistoryPayload> {
    return request<ChargeHistoryPayload>("/api/cf-collection", {
      query: { resource: "charge-actions", action: "history", charge_id: chargeId },
    });
  },
  editCharge(chargeId: string, patch: Record<string, unknown>): Promise<{ charge: Charge }> {
    return request("/api/cf-collection", {
      method: "POST",
      query: { resource: "charge-actions", action: "edit" },
      body: { charge_id: chargeId, ...patch },
    });
  },
  cancelCharge(chargeId: string, reason: string): Promise<{ charge: Charge }> {
    return request("/api/cf-collection", {
      method: "POST",
      query: { resource: "charge-actions", action: "cancel" },
      body: { charge_id: chargeId, reason },
    });
  },
  partialPayment(chargeId: string, input: Record<string, unknown>): Promise<{ charge: Charge }> {
    return request("/api/cf-collection", {
      method: "POST",
      query: { resource: "charge-actions", action: "partial-payment" },
      body: { charge_id: chargeId, ...input },
    });
  },
  manualConfirm(chargeId: string, input: Record<string, unknown>): Promise<{ charge: Charge; whatsapp_sent: boolean }> {
    return request("/api/cf-collection", {
      method: "POST",
      query: { resource: "charge-actions", action: "manual-confirm" },
      body: { charge_id: chargeId, ...input },
    });
  },
  secondCopy(chargeId: string): Promise<{
    portal_url: string;
    pix_code: string;
    pix_qr_code_base64: string;
    ticket_url: string;
    amount_cents: number;
    due_date: string;
    amounts?: {
      open_base_cents: number;
      days_late: number;
      fine_cents: number;
      interest_cents: number;
      discount_cents: number;
      total_due_cents: number;
    };
  }> {
    return request("/api/cf-collection", {
      method: "POST",
      query: { resource: "charge-actions", action: "second-copy" },
      body: { charge_id: chargeId },
    });
  },

  // ── Portal do cliente ──────────────────────────────────────────────────────
  getPortalLink(clientId: string): Promise<PortalLinkInfo> {
    return request<PortalLinkInfo>("/api/cf-collection", {
      query: { resource: "portal-link", client_id: clientId },
    });
  },
  revokePortalLink(clientId: string): Promise<{ revoked: number }> {
    return request("/api/cf-collection", {
      method: "POST",
      query: { resource: "portal-link", action: "revoke", client_id: clientId },
    });
  },
  renewPortalLink(clientId: string): Promise<PortalLinkInfo> {
    return request<PortalLinkInfo>("/api/cf-collection", {
      method: "POST",
      query: { resource: "portal-link", action: "renew", client_id: clientId },
    });
  },

  // ── Modelos de mensagem ────────────────────────────────────────────────────
  listTemplates(): Promise<MessageTemplate[]> {
    return request<MessageTemplate[]>("/api/cf-collection", { query: { resource: "templates" } });
  },
  saveTemplate(templateKey: string, content: string, isActive: boolean): Promise<MessageTemplate> {
    return request<MessageTemplate>("/api/cf-collection", {
      method: "POST",
      query: { resource: "templates", action: "save" },
      body: { template_key: templateKey, content, is_active: isActive },
    });
  },
  restoreTemplate(templateKey: string): Promise<MessageTemplate> {
    return request<MessageTemplate>("/api/cf-collection", {
      method: "POST",
      query: { resource: "templates", action: "restore" },
      body: { template_key: templateKey },
    });
  },

  // ── Régua automática ───────────────────────────────────────────────────────
  getRules(): Promise<RulesPayload> {
    return request<RulesPayload>("/api/cf-collection", { query: { resource: "rules" } });
  },
  createRule(input: Record<string, unknown>): Promise<CollectionRule> {
    return request<CollectionRule>("/api/cf-collection", {
      method: "POST",
      query: { resource: "rules" },
      body: input,
    });
  },
  updateRule(id: string, patch: Record<string, unknown>): Promise<CollectionRule> {
    return request<CollectionRule>("/api/cf-collection", {
      method: "PATCH",
      query: { resource: "rules", id },
      body: patch,
    });
  },
  deleteRule(id: string): Promise<{ deleted: boolean }> {
    return request("/api/cf-collection", { method: "DELETE", query: { resource: "rules", id } });
  },
  listScheduled(chargeId?: string): Promise<ScheduledMessage[]> {
    return request<ScheduledMessage[]>("/api/cf-collection", {
      query: { resource: "collection", action: "scheduled", charge_id: chargeId },
    });
  },
  toggleAutoSend(enabled: boolean): Promise<{ auto_send_enabled: boolean }> {
    return request("/api/cf-collection", {
      method: "POST",
      query: { resource: "collection", action: "toggle-auto-send" },
      body: { enabled },
    });
  },
  rescheduleAll(): Promise<{ scheduled: number }> {
    return request("/api/cf-collection", {
      method: "POST",
      query: { resource: "collection", action: "reschedule-all" },
    });
  },
  processNow(force = false): Promise<ProcessResult> {
    return request<ProcessResult>("/api/cf-collection", {
      method: "POST",
      query: { resource: "collection", action: "process" },
      body: { force },
    });
  },

  // ── Histórico do cliente ───────────────────────────────────────────────────
  clientHistory(clientId: string): Promise<ClientHistoryPayload> {
    return request<ClientHistoryPayload>("/api/cf-collection", {
      query: { resource: "client-history", client_id: clientId },
    });
  },

  // ── Sugestões e atendimento ────────────────────────────────────────────────
  listSupport(): Promise<{ requests: SupportRequest[]; replies: SupportReply[] }> {
    return request("/api/cf-support", { query: { action: "list" } });
  },
  createSupport(input: Record<string, unknown>): Promise<{
    request: SupportRequest;
    protocol: string;
    email_notified: boolean;
    email_error: string;
  }> {
    return request("/api/cf-support", {
      method: "POST",
      query: { action: "create" },
      body: input,
    });
  },
  uploadAttachment(file: File): Promise<{ path: string; public_url: string }> {
    const formData = new FormData();
    formData.append("file", file);
    // Etapa 17 — anexos de atendimento vão para a pasta privada `support`.
    formData.append("folder", "support");
    return request("/api/cf-upload", { method: "POST", formData });
  },
};

// ── Portal público (sem sessão) ──────────────────────────────────────────────
export interface PortalBranding {
  commercial_name: string;
  logo_url: string;
  primary_color: string;
  accent_color: string;
  surface_color: string;
  portal_title: string;
  portal_welcome: string;
  document_footer: string;
  receipt_header: string;
}

export interface PortalRequest {
  id: string;
  kind: "discount" | "installment" | "due_date_change" | "agreement";
  status: "received" | "in_review" | "needs_info" | "approved" | "rejected" | "cancelled";
  charge_id: string;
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
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PortalSettings {
  allow_discount_requests: boolean;
  max_discount_pct: number;
  allow_installments: boolean;
  max_installments: number;
  allow_due_date_change: boolean;
  allow_agreement: boolean;
  allow_attachment: boolean;
}

export interface PortalNotification {
  id: string;
  request_id: string | null;
  event: string;
  channel: string;
  status: string;
  message: string;
  created_at: string;
}

export interface PortalData {
  workspace: { name: string; phone: string; email: string; pix_key_label: string };
  branding?: PortalBranding | null;
  client: {
    id: string;
    name: string;
    email: string;
    phone_sanitized: string;
    cpf_masked: string;
    company_name: string;
    person_type: string;
  };
  charges: Array<Record<string, unknown>>;
  contracts: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  requests?: PortalRequest[];
  request_history?: Array<Record<string, unknown>>;
  notifications?: PortalNotification[];
  settings?: PortalSettings | null;
  payment_methods?: { pix: boolean; card: boolean; boleto: boolean };
  features?: { charges?: boolean; contracts: boolean; receipts: boolean; payments: boolean; support: boolean };
}

export async function fetchPortal(token: string): Promise<PortalData> {
  const url = new URL("/api/public/cf-portal", window.location.origin);
  url.searchParams.set("token", token);
  // Etapa 40 — limite de tempo: o portal não pode ficar preso em carregamento.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25000);
  let resp: Response;
  try {
    resp = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("O portal demorou para responder. Tente novamente.");
    }
    throw new Error("Não foi possível conectar ao portal. Verifique sua conexão.");
  } finally {
    window.clearTimeout(timer);
  }
  const payload = (await resp.json().catch(() => ({}))) as { data?: PortalData; error?: string };
  if (!resp.ok || payload.error) throw new Error(payload.error ?? "Não foi possível abrir o portal.");
  return payload.data as PortalData;
}

export async function uploadPortalReceipt(
  token: string,
  chargeId: string,
  file: File,
): Promise<{ message: string }> {
  const url = new URL("/api/public/cf-portal", window.location.origin);
  url.searchParams.set("token", token);
  url.searchParams.set("action", "upload-receipt");
  const formData = new FormData();
  formData.append("charge_id", chargeId);
  formData.append("file", file);
  const resp = await fetch(url.toString(), { method: "POST", body: formData });
  const payload = (await resp.json().catch(() => ({}))) as { data?: { message: string }; error?: string };
  if (!resp.ok || payload.error) throw new Error(payload.error ?? "Falha ao enviar comprovante.");
  return payload.data as { message: string };
}

export async function requestPortalSupport(
  token: string,
  subject: string,
  description: string,
): Promise<{ protocol: string; email_notified: boolean }> {
  const url = new URL("/api/public/cf-portal", window.location.origin);
  url.searchParams.set("token", token);
  url.searchParams.set("action", "request-support");
  const resp = await fetch(url.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subject, description }),
  });
  const payload = (await resp.json().catch(() => ({}))) as {
    data?: { protocol: string; email_notified: boolean };
    error?: string;
  };
  if (!resp.ok || payload.error) throw new Error(payload.error ?? "Falha ao solicitar atendimento.");
  return payload.data as { protocol: string; email_notified: boolean };
}

// ── Fase 15: autoatendimento do portal ───────────────────────────────────────
async function portalPost<T>(token: string, action: string, body: unknown): Promise<T> {
  const url = new URL("/api/public/cf-portal", window.location.origin);
  url.searchParams.set("token", token);
  url.searchParams.set("action", action);
  const resp = await fetch(url.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await resp.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!resp.ok || payload.error) throw new Error(payload.error ?? "Não foi possível concluir a ação.");
  return payload.data as T;
}

export function generatePortalPix(
  token: string,
  chargeId: string,
  payerCpf?: string,
): Promise<{ charge: Record<string, unknown>; reused: boolean }> {
  return portalPost(token, "generate-pix", { charge_id: chargeId, payer_cpf: payerCpf ?? "" });
}

export function verifyPortalPix(
  token: string,
  chargeId: string,
): Promise<{ charge: Record<string, unknown>; mp_status: string; paid: boolean }> {
  return portalPost(token, "verify-pix", { charge_id: chargeId });
}

export async function uploadPortalRequestAttachment(
  token: string,
  file: File,
): Promise<{ path: string; name: string; message: string }> {
  const url = new URL("/api/public/cf-portal", window.location.origin);
  url.searchParams.set("token", token);
  url.searchParams.set("action", "upload-request-attachment");
  const formData = new FormData();
  formData.append("file", file);
  const resp = await fetch(url.toString(), { method: "POST", body: formData });
  const payload = (await resp.json().catch(() => ({}))) as {
    data?: { path: string; name: string; message: string };
    error?: string;
  };
  if (!resp.ok || payload.error) throw new Error(payload.error ?? "Falha ao enviar o anexo.");
  return payload.data as { path: string; name: string; message: string };
}

export function createPortalRequest(
  token: string,
  input: {
    charge_id: string;
    kind: "discount" | "installment" | "due_date_change" | "agreement";
    requested_discount_cents?: number;
    requested_installments?: number;
    requested_due_date?: string;
    justification: string;
    payment_proposal?: string;
    attachment_path?: string;
    attachment_name?: string;
  },
): Promise<{ request: PortalRequest; message: string }> {
  return portalPost(token, "create-request", input);
}
