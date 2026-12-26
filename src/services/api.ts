import { renewPrivateMedia } from "./privateMedia";
import { supabaseAuthClient, supabasePublishableKey, supabaseUrl } from "./supabaseClient";
import {
  DEMO_AI_CONFIG,
  DEMO_APPOINTMENTS,
  DEMO_CHARGES,
  DEMO_CLIENTS,
  DEMO_EVOLUTION_CONFIG,
  DEMO_KNOWLEDGE,
  DEMO_LEADS,
  DEMO_MESSAGES,
  DEMO_MP_CONFIG,
  DEMO_TRANSACTIONS,
  DEMO_USER,
  DEMO_WORKFLOW,
  DEMO_WORKSPACE,
} from "./demoData";
import type {
  AiAgentConfig,
  Appointment,
  Charge,
  Client,
  EvolutionConfig,
  EvolutionInstance,
  FinancialTransaction,
  KnowledgeArticle,
  Lead,
  MercadoPagoConfig,
  MessageLog,
  PaginatedResult,
  UserProfile,
  WorkflowConfig,
  Workspace,
} from "../types";
import { clampAntiBanSettings } from "../utils/antiban";
import { formatCurrencyBRL, isValidCpf, sanitizePhoneNumber } from "../utils/validators";

// ── Fase 52 — tipos do PIX robusto ───────────────────────────────────────────
export interface PixSettingsPayload {
  workspace_id: string;
  expiration_minutes: number;
  allow_regeneration: boolean;
  max_regenerations: number;
  auto_reconcile_enabled: boolean;
  reconcile_interval_minutes: number;
  enabled: boolean;
  max_charges_per_client_day: number;
  max_amount_cents_per_client_day: number;
  max_pix_attempts_per_hour: number;
}

export interface PixDashboardPayload {
  generated_at: string;
  period_days: number;
  totals: {
    pix_issued: number;
    paid_count: number;
    paid_cents: number;
    pending_count: number;
    pending_cents: number;
    expired_local_count: number;
    recovered_automatically: number;
    fees_psp_cents: number;
    net_psp_cents: number;
    inconsistent_count: number;
    reconciliation_success_rate: number;
    confirmed_by_reconciliation: number;
    open_alerts: number;
    open_disputes: number;
    open_disputes_cents: number;
  };
}

export interface PixFeeReportItem {
  charge_id: string;
  charge_code: string;
  title: string;
  client_name: string;
  mp_payment_id: string;
  paid_at: string | null;
  settlement_date: string | null;
  payment_method: string;
  gross_cents: number;
  fee_cents: number;
  net_cents: number;
  effective_pct: number;
  source: "psp" | "estimate";
}

export interface PixFeeReportPayload {
  items: PixFeeReportItem[];
  summary: {
    total_transactions: number;
    psp_informed_count: number;
    estimated_count: number;
    gross_cents: number;
    fee_cents_psp: number;
    fee_cents_estimated: number;
    net_cents_psp: number;
    net_cents_estimated: number;
    effective_pct_psp: number;
  };
}

export interface PixReconcileResult {
  checked: number;
  confirmed: number;
  recovered: number;
  still_pending: number;
  divergent: number;
  failed: number;
  expired_local: number;
}

const DEMO_PIX_SETTINGS: PixSettingsPayload = {
  workspace_id: "demo",
  expiration_minutes: 30,
  allow_regeneration: true,
  max_regenerations: 3,
  auto_reconcile_enabled: true,
  reconcile_interval_minutes: 15,
  enabled: true,
  max_charges_per_client_day: 20,
  max_amount_cents_per_client_day: 5_000_000,
  max_pix_attempts_per_hour: 30,
};

const DEMO_PIX_DASHBOARD: PixDashboardPayload = {
  generated_at: new Date().toISOString(),
  period_days: 30,
  totals: {
    pix_issued: 0,
    paid_count: 0,
    paid_cents: 0,
    pending_count: 0,
    pending_cents: 0,
    expired_local_count: 0,
    recovered_automatically: 0,
    fees_psp_cents: 0,
    net_psp_cents: 0,
    inconsistent_count: 0,
    reconciliation_success_rate: 100,
    confirmed_by_reconciliation: 0,
    open_alerts: 0,
    open_disputes: 0,
    open_disputes_cents: 0,
  },
};

const DEMO_PIX_FEE_SUMMARY: PixFeeReportPayload["summary"] = {
  total_transactions: 0,
  psp_informed_count: 0,
  estimated_count: 0,
  gross_cents: 0,
  fee_cents_psp: 0,
  fee_cents_estimated: 0,
  net_cents_psp: 0,
  net_cents_estimated: 0,
  effective_pct_psp: 0,
};

// Stateful in-memory store used EXCLUSIVELY in Demonstration Mode
class DemoStore {
  workspace: Workspace = structuredClone(DEMO_WORKSPACE);
  clients: Client[] = structuredClone(DEMO_CLIENTS);
  charges: Charge[] = structuredClone(DEMO_CHARGES);
  transactions: FinancialTransaction[] = structuredClone(DEMO_TRANSACTIONS);
  leads: Lead[] = structuredClone(DEMO_LEADS);
  appointments: Appointment[] = structuredClone(DEMO_APPOINTMENTS);
  evolution: EvolutionConfig = structuredClone(DEMO_EVOLUTION_CONFIG);
  mp: MercadoPagoConfig = structuredClone(DEMO_MP_CONFIG);
  ai: AiAgentConfig = structuredClone(DEMO_AI_CONFIG);
  knowledge: KnowledgeArticle[] = structuredClone(DEMO_KNOWLEDGE);
  workflow: WorkflowConfig = structuredClone(DEMO_WORKFLOW);
  messages: MessageLog[] = structuredClone(DEMO_MESSAGES);

  reset() {
    this.workspace = structuredClone(DEMO_WORKSPACE);
    this.clients = structuredClone(DEMO_CLIENTS);
    this.charges = structuredClone(DEMO_CHARGES);
    this.transactions = structuredClone(DEMO_TRANSACTIONS);
    this.leads = structuredClone(DEMO_LEADS);
    this.appointments = structuredClone(DEMO_APPOINTMENTS);
    this.evolution = structuredClone(DEMO_EVOLUTION_CONFIG);
    this.mp = structuredClone(DEMO_MP_CONFIG);
    this.ai = structuredClone(DEMO_AI_CONFIG);
    this.knowledge = structuredClone(DEMO_KNOWLEDGE);
    this.workflow = structuredClone(DEMO_WORKFLOW);
    this.messages = structuredClone(DEMO_MESSAGES);
  }
}

export const demoStore = new DemoStore();

let demoModeActive = false;

export function setApiDemoMode(enabled: boolean) {
  demoModeActive = enabled;
  if (enabled) demoStore.reset();
}

export function isApiDemoMode(): boolean {
  return demoModeActive;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function getAccessToken(): Promise<string> {
  const { data } = await supabaseAuthClient.auth.getSession();
  return data.session?.access_token ?? "";
}

async function invokeEdge<T>(
  fnName: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    query?: Record<string, string | undefined>;
    body?: unknown;
    formData?: FormData;
  } = {},
): Promise<T> {
  const token = await getAccessToken();
  const prefix = fnName.startsWith("cf-webhook") ? "/api/public/" : "/api/";
  const url = new URL(`${prefix}${fnName}`, window.location.origin);
  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== "") url.searchParams.set(k, v);
    }
  }

  const headers: Record<string, string> = {
    apikey: supabasePublishableKey,
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (!options.formData && options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  // Etapa 40 — limite de tempo para requisições: evita telas presas em carregamento.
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
      throw new ApiError("O servidor demorou para responder. Tente novamente.", 408);
    }
    // Etapa 69 — fila offline do PWA: ações de escrita sem internet ficam guardadas
    // em IndexedDB e são reenviadas automaticamente quando a conexão volta.
    const method = (options.method ?? "GET").toUpperCase();
    if (method !== "GET" && !options.formData && typeof navigator !== "undefined" && navigator.onLine === false) {
      // Etapa 72 — o modo offline do PWA só funciona se o recurso pwa_offline estiver liberado no plano.
      const { cachedFeatureEnabled } = await import("@/hooks/useMemberAccess");
      if (!cachedFeatureEnabled("pwa_offline")) {
        throw new ApiError(
          "Sem conexão. O modo offline não está incluído no seu plano atual; conecte-se para concluir a ação.",
          0,
        );
      }
      const { enqueueAction } = await import("@/lib/offlineQueue");
      await enqueueAction({
        label: `${fnName}${options.query?.["resource"] ? ` · ${options.query["resource"]}` : ""}`,
        url: url.toString(),
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      throw new ApiError(
        "Sem conexão. A ação foi salva na fila offline e será enviada automaticamente quando a internet voltar.",
        0,
      );
    }
    throw new ApiError("Não foi possível conectar ao servidor. Verifique sua conexão.", 0);
  } finally {
    window.clearTimeout(timer);
  }

  const payload = (await resp
    .json()
    .catch(() => ({ data: null, error: "Resposta inválida do servidor." }))) as {
    data: T;
    error: string | null;
  };

  if (!resp.ok || payload.error) {
    if (resp.status === 402 && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("cf:limit-reached", {
          detail: payload.error || "Limite do plano atingido.",
        }),
      );
    }
    throw new ApiError(payload.error || `Erro HTTP ${resp.status}`, resp.status);
  }
  return renewPrivateMedia(payload.data);
}

function slicePaginated<T>(all: T[], page: number, limit: number): PaginatedResult<T> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 10));
  const total = all.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const safePage = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);
  const start = (safePage - 1) * safeLimit;
  return {
    items: all.slice(start, start + safeLimit),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages,
  };
}

function normalizePaginated<T>(
  raw: PaginatedResult<T> | T[],
  page: number,
  limit: number,
): PaginatedResult<T> {
  if (Array.isArray(raw)) {
    return slicePaginated(raw, page, limit);
  }
  return {
    items: Array.isArray(raw?.items) ? raw.items : [],
    total: Number(raw?.total ?? 0),
    page: Number(raw?.page ?? page),
    limit: Number(raw?.limit ?? limit),
    totalPages: Math.max(1, Number(raw?.totalPages ?? 1)),
  };
}

export const api = {
  // ── Auth & Workspace ───────────────────────────────────────────────────────
  async bootstrapWorkspace(
    workspaceName: string,
    displayName: string,
  ): Promise<{ workspace: Workspace }> {
    if (demoModeActive) {
      demoStore.workspace.name = workspaceName;
      return { workspace: demoStore.workspace };
    }
    return invokeEdge("cf-auth", {
      method: "POST",
      query: { action: "bootstrap" },
      body: { workspace_name: workspaceName, display_name: displayName },
    });
  },

  async getSessionProfile(): Promise<{ user: UserProfile; workspace: Workspace }> {
    if (demoModeActive) {
      return { user: DEMO_USER, workspace: demoStore.workspace };
    }
    return invokeEdge("cf-auth", { method: "GET" });
  },

  async updateWorkspace(patch: Partial<Workspace>): Promise<Workspace> {
    if (demoModeActive) {
      demoStore.workspace = { ...demoStore.workspace, ...patch };
      return demoStore.workspace;
    }
    return invokeEdge("cf-auth", { method: "PUT", body: patch });
  },

  // ── Dashboard ──────────────────────────────────────────────────────────────
  async getDashboard(): Promise<{
    clients: Client[];
    charges: Charge[];
    transactions: FinancialTransaction[];
    leads: Lead[];
    appointments: Appointment[];
    messages: MessageLog[];
    contracts?: Array<Record<string, unknown>>;
    scheduled_messages?: Array<Record<string, unknown>>;
    payments?: Array<Record<string, unknown>>;
  }> {
    if (demoModeActive) {
      return {
        clients: [...demoStore.clients],
        charges: [...demoStore.charges],
        transactions: [...demoStore.transactions],
        leads: [...demoStore.leads],
        appointments: [...demoStore.appointments],
        messages: [...demoStore.messages],
        contracts: [],
        scheduled_messages: [],
        payments: [],
      };
    }
    return invokeEdge("cf-api", { query: { resource: "dashboard" } });
  },

  // ── Clients ────────────────────────────────────────────────────────────────
  async listClients(): Promise<Client[]> {
    if (demoModeActive) return [...demoStore.clients];
    return invokeEdge("cf-api", { query: { resource: "clients" } });
  },

  async listClientsPage(params: {
    page: number;
    limit: number;
    status?: string;
    search?: string;
  }): Promise<PaginatedResult<Client>> {
    if (demoModeActive) {
      const q = (params.search ?? "").trim().toLowerCase();
      const filtered = demoStore.clients.filter((c) => {
        if (params.status && params.status !== "all" && c.status !== params.status) return false;
        if (q) {
          return (
            c.name.toLowerCase().includes(q) ||
            c.company_name.toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q) ||
            c.phone_sanitized.includes(q.replace(/\D/g, ""))
          );
        }
        return true;
      });
      return slicePaginated(filtered, params.page, params.limit);
    }
    const raw = await invokeEdge<PaginatedResult<Client> | Client[]>("cf-api", {
      method: "POST",
      body: { search: params.search?.trim() ?? "" },
      query: {
        action: "search",
        resource: "clients",
        page: String(params.page),
        limit: String(params.limit),
        status: params.status && params.status !== "all" ? params.status : undefined,
      },
    });
    return normalizePaginated(raw, params.page, params.limit);
  },

  async createClient(input: {
    name: string;
    email?: string;
    cpf?: string;
    cnpj?: string;
    person_type?: "pf" | "pj";
    phone_raw: string;
    company_name?: string;
    address?: string;
    city?: string;
    state?: string;
    postal_code?: string;
    neighborhood?: string;
    complement?: string;
    notes?: string;
    tags?: string[];
    avatar_url?: string;
    document_url?: string;
  }): Promise<Client> {
    if (demoModeActive) {
      const check = sanitizePhoneNumber(input.phone_raw);
      if (!check.valid || !check.sanitized) throw new Error(check.error || "WhatsApp inválido.");
      const cleanCpf = (input.cpf ?? "").replace(/\D/g, "");
      if (cleanCpf.length > 0 && !isValidCpf(cleanCpf)) {
        throw new Error("CPF inválido. Verifique os 11 dígitos.");
      }
      const created: Client = {
        id: `cl-${Date.now()}`,
        workspace_id: demoStore.workspace.id,
        name: input.name.trim(),
        email: input.email?.trim() ?? "",
        cpf_masked:
          cleanCpf.length === 11 ? `${cleanCpf.slice(0, 3)}.***.***-${cleanCpf.slice(9)}` : "",
        has_cpf: cleanCpf.length === 11,
        phone_raw: input.phone_raw,
        phone_sanitized: check.sanitized,
        company_name: input.company_name?.trim() ?? "",
        address: input.address?.trim() ?? "",
        city: input.city?.trim() ?? "",
        notes: input.notes?.trim() ?? "",
        tags: input.tags ?? [],
        avatar_url: input.avatar_url ?? "",
        document_url: input.document_url ?? "",
        status: "active",
        total_billed_cents: 0,
        total_paid_cents: 0,
        created_at: new Date().toISOString(),
        person_type: input.person_type ?? "pf",
        cnpj_masked: input.cnpj ? input.cnpj.replace(/\D/g, "") : "",
        state: input.state ?? "",
        postal_code: input.postal_code ?? "",
        neighborhood: input.neighborhood ?? "",
        complement: input.complement ?? "",
      };
      demoStore.clients = [created, ...demoStore.clients];
      return created;
    }
    return invokeEdge("cf-api", { method: "POST", query: { resource: "clients" }, body: input });
  },

  async updateClient(id: string, patch: Partial<Client> & { cpf?: string; cnpj?: string }): Promise<Client> {
    if (demoModeActive) {
      const cleanCpf = (patch.cpf ?? "").replace(/\D/g, "");
      if (cleanCpf.length > 0 && !isValidCpf(cleanCpf)) {
        throw new Error("CPF inválido. Verifique os 11 dígitos.");
      }
      demoStore.clients = demoStore.clients.map((c) => {
        if (c.id !== id) return c;
        const { cpf: _ignored, ...rest } = patch;
        return {
          ...c,
          ...rest,
          ...(cleanCpf.length === 11
            ? {
                cpf_masked: `${cleanCpf.slice(0, 3)}.***.***-${cleanCpf.slice(9)}`,
                has_cpf: true,
              }
            : {}),
        };
      });
      return demoStore.clients.find((c) => c.id === id)!;
    }
    return invokeEdge("cf-api", {
      method: "PATCH",
      query: { resource: "clients", id },
      body: patch,
    });
  },

  async deleteClient(id: string): Promise<void> {
    if (demoModeActive) {
      demoStore.clients = demoStore.clients.filter((c) => c.id !== id);
      return;
    }
    await invokeEdge("cf-api", { method: "DELETE", query: { resource: "clients", id } });
  },

  // ── Charges & PIX ──────────────────────────────────────────────────────────
  async listCharges(): Promise<Charge[]> {
    if (demoModeActive) return [...demoStore.charges];
    return invokeEdge("cf-api", { query: { resource: "charges" } });
  },

  async listChargesPage(params: {
    page: number;
    limit: number;
    status?: string;
    search?: string;
  }): Promise<PaginatedResult<Charge>> {
    if (demoModeActive) {
      const todayIso = new Date().toISOString().slice(0, 10);
      const q = (params.search ?? "").trim().toLowerCase();
      const filtered = demoStore.charges.filter((ch) => {
        const overdue =
          ch.status === "overdue" ||
          (ch.status === "pending" && ch.due_date.slice(0, 10) < todayIso);
        if (params.status === "pending" && (ch.status !== "pending" || overdue)) return false;
        if (params.status === "overdue" && !overdue) return false;
        if (params.status === "paid" && ch.status !== "paid") return false;
        if (q) {
          return (
            ch.title.toLowerCase().includes(q) ||
            ch.charge_code.toLowerCase().includes(q) ||
            (ch.cf_clients?.name ?? "").toLowerCase().includes(q)
          );
        }
        return true;
      });
      return slicePaginated(filtered, params.page, params.limit);
    }
    const raw = await invokeEdge<PaginatedResult<Charge> | Charge[]>("cf-api", {
      query: {
        resource: "charges",
        page: String(params.page),
        limit: String(params.limit),
        status: params.status && params.status !== "all" ? params.status : undefined,
        search: params.search?.trim() || undefined,
      },
    });
    return normalizePaginated(raw, params.page, params.limit);
  },

  async createCharge(input: {
    client_id: string;
    title: string;
    description?: string;
    amount_cents: number;
    due_date: string;
    payment_method?: "pix" | "boleto" | "cartao" | "dinheiro";
    installment_total?: number;
    auto_send_whatsapp?: boolean;
    notes?: string;
  }): Promise<Charge | Charge[]> {
    if (demoModeActive) {
      const client = demoStore.clients.find((c) => c.id === input.client_id);
      if (!client) throw new Error("Cliente não encontrado.");
      const totalInst = Math.max(1, Math.min(24, input.installment_total ?? 1));
      const createdList: Charge[] = [];
      for (let i = 0; i < totalInst; i++) {
        const d = new Date(`${input.due_date}T12:00:00Z`);
        d.setUTCMonth(d.getUTCMonth() + i);
        const ch: Charge = {
          id: `ch-${Date.now()}-${i}`,
          workspace_id: demoStore.workspace.id,
          client_id: client.id,
          charge_code: `CF-${Math.floor(10000 + Math.random() * 89999)}`,
          title: totalInst > 1 ? `${input.title} (${i + 1}/${totalInst})` : input.title,
          description: input.description ?? "",
          amount_cents: input.amount_cents,
          due_date: d.toISOString().slice(0, 10),
          status: "pending",
          payment_method: input.payment_method ?? "pix",
          installment_number: i + 1,
          installment_total: totalInst,
          mp_payment_id: null,
          mp_external_reference: null,
          mp_status_detail: null,
          mp_last_checked_at: null,
          pix_qr_code: "",
          pix_qr_code_base64: "",
          pix_ticket_url: "",
          pix_expires_at: null,
          paid_at: null,
          whatsapp_sent_at: null,
          whatsapp_send_count: 0,
          auto_send_whatsapp: input.auto_send_whatsapp !== false,
          attachment_url: "",
          notes: input.notes ?? "",
          created_at: new Date().toISOString(),
          cf_clients: {
            id: client.id,
            name: client.name,
            email: client.email,
            phone_sanitized: client.phone_sanitized,
            cpf_masked: client.cpf_masked,
            has_cpf: Boolean(client.has_cpf || client.cpf_masked),
            company_name: client.company_name,
          },
        };
        createdList.push(ch);
      }
      demoStore.charges = [...createdList, ...demoStore.charges];
      return totalInst === 1 ? createdList[0] : createdList;
    }
    return invokeEdge("cf-api", { method: "POST", query: { resource: "charges" }, body: input });
  },

  async updateChargeStatus(id: string, status: Charge["status"]): Promise<Charge> {
    if (demoModeActive) {
      const target = demoStore.charges.find((c) => c.id === id);
      if (!target) throw new Error("Cobrança não encontrada.");
      const prevStatus = target.status;
      target.status = status;
      if (status === "paid" && prevStatus !== "paid") {
        target.paid_at = new Date().toISOString();
        target.mp_status_detail = "accredited";
        demoStore.transactions = [
          {
            id: `tx-pay-${Date.now()}`,
            workspace_id: demoStore.workspace.id,
            charge_id: target.id,
            client_id: target.client_id,
            type: "income",
            category: "Cobrança PIX",
            description: `${target.title} (#${target.charge_code})`,
            amount_cents: target.amount_cents,
            status: "confirmed",
            occurred_at: new Date().toISOString().slice(0, 10),
            payment_method: "pix",
            attachment_url: "",
            notes: "Baixa confirmada",
            created_at: new Date().toISOString(),
          },
          ...demoStore.transactions,
        ];
      }
      return { ...target };
    }
    return invokeEdge("cf-api", {
      method: "PATCH",
      query: { resource: "charges", id },
      body: { status },
    });
  },

  async deleteCharge(id: string): Promise<void> {
    if (demoModeActive) {
      demoStore.charges = demoStore.charges.filter((c) => c.id !== id);
      return;
    }
    await invokeEdge("cf-api", { method: "DELETE", query: { resource: "charges", id } });
  },

  async generateChargePix(input: {
    charge_id: string;
    payer_name: string;
    payer_email: string;
    payer_cpf?: string;
    send_whatsapp?: boolean;
  }): Promise<{ charge: Charge; whatsapp: Record<string, unknown> | null }> {
    if (demoModeActive) {
      const ch = demoStore.charges.find((c) => c.id === input.charge_id);
      if (!ch) throw new Error("Cobrança não encontrada.");
      const client = demoStore.clients.find((c) => c.id === ch.client_id);
      const rawCpf = (input.payer_cpf ?? "").replace(/\D/g, "");
      if (rawCpf.length > 0) {
        if (!isValidCpf(rawCpf))
          throw new Error("CPF do pagador inválido. Informe 11 dígitos válidos.");
        const masked = `${rawCpf.slice(0, 3)}.***.***-${rawCpf.slice(9)}`;
        if (client) {
          client.cpf_masked = masked;
          client.has_cpf = true;
        }
        if (ch.cf_clients) {
          ch.cf_clients.cpf_masked = masked;
          ch.cf_clients.has_cpf = true;
        }
      } else if (!client?.has_cpf && !ch.cf_clients?.has_cpf && !ch.cf_clients?.cpf_masked) {
        throw new Error("CPF do pagador é obrigatório para gerar cobrança PIX no Mercado Pago.");
      }

      const reais = (ch.amount_cents / 100).toFixed(2);
      const mpId = String(Math.floor(1390000000 + Math.random() * 90000000));
      ch.mp_payment_id = mpId;
      ch.mp_external_reference = `cf_${ch.id}`;
      ch.mp_status_detail = "pending_waiting_transfer";
      ch.mp_last_checked_at = new Date().toISOString();
      ch.pix_qr_code = `00020126580014BR.GOV.BCB.PIX0136CobrarPix-demo-mp-${mpId}5204000053039865406${reais}5802BR5925VERTICE DIGITAL CONSULTOR6009SAO PAULO62150511${ch.charge_code}6304E2F9`;
      ch.pix_ticket_url = `https://www.mercadopago.com.br/payments/${mpId}/ticket`;
      ch.pix_expires_at = new Date(Date.now() + 30 * 60 * 1000).toISOString();

      let whatsappRes: Record<string, unknown> | null = null;
      if (input.send_whatsapp) {
        whatsappRes = await this.sendChargePixWhatsApp(ch.id);
      }
      return { charge: { ...ch }, whatsapp: whatsappRes };
    }
    return invokeEdge("cf-pix", { method: "POST", query: { action: "create" }, body: input });
  },

  async verifyChargePix(chargeId: string): Promise<{
    charge: Charge;
    mp_status: string;
    mp_status_detail: string;
    transitioned_to_paid: boolean;
  }> {
    if (demoModeActive) {
      const ch = demoStore.charges.find((c) => c.id === chargeId);
      if (!ch) throw new Error("Cobrança não encontrada.");
      ch.mp_last_checked_at = new Date().toISOString();
      return {
        charge: { ...ch },
        mp_status: ch.status === "paid" ? "approved" : "pending",
        mp_status_detail: ch.mp_status_detail || "pending_waiting_transfer",
        transitioned_to_paid: false,
      };
    }
    return invokeEdge("cf-pix", {
      method: "POST",
      query: { action: "verify" },
      body: { charge_id: chargeId },
    });
  },

  async sendChargePixWhatsApp(
    chargeId: string,
    customMessage?: string,
  ): Promise<Record<string, unknown>> {
    if (demoModeActive) {
      const ch = demoStore.charges.find((c) => c.id === chargeId);
      if (!ch) throw new Error("Cobrança não encontrada.");
      ch.whatsapp_sent_at = new Date().toISOString();
      ch.whatsapp_send_count += 1;
      const phone = ch.cf_clients?.phone_sanitized || "5511999990000";
      const log: MessageLog = {
        id: `m-${Date.now()}`,
        client_id: ch.client_id,
        charge_id: ch.id,
        direction: "outbound",
        event_type: "charge_pix",
        message:
          customMessage ||
          `Olá ${ch.cf_clients?.name ?? "Cliente"}! Sua cobrança #${ch.charge_code} (${formatCurrencyBRL(ch.amount_cents)}) com QR Code e PIX Copia e Cola foi enviada.`,
        media_sent: true,
        phone_sanitized: phone,
        instance_name: demoStore.evolution.selected_instance || "financeiro-principal",
        status: "sent",
        error_detail: null,
        delay_applied_ms: 1850,
        antiban_reason: null,
        attempts: 1,
        created_at: new Date().toISOString(),
      };
      demoStore.messages = [log, ...demoStore.messages];
      demoStore.evolution.usage.sent_last_hour += 1;
      demoStore.evolution.usage.sent_today += 1;
      return { ok: true, status: "sent", messageId: log.id, phoneSanitized: phone };
    }
    return invokeEdge("cf-pix", {
      method: "POST",
      query: { action: "send-whatsapp" },
      body: { charge_id: chargeId, custom_message: customMessage },
    });
  },

  // ── Financial Transactions (Entradas e Saídas) ─────────────────────────────
  async listTransactions(): Promise<FinancialTransaction[]> {
    if (demoModeActive) return [...demoStore.transactions];
    return invokeEdge("cf-api", { query: { resource: "transactions" } });
  },

  async listTransactionsPage(params: {
    page: number;
    limit: number;
    type?: string;
    search?: string;
  }): Promise<PaginatedResult<FinancialTransaction>> {
    if (demoModeActive) {
      const q = (params.search ?? "").trim().toLowerCase();
      const filtered = demoStore.transactions.filter((t) => {
        if (params.type && params.type !== "all" && t.type !== params.type) return false;
        if (q) {
          return t.description.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
        }
        return true;
      });
      return slicePaginated(filtered, params.page, params.limit);
    }
    const raw = await invokeEdge<PaginatedResult<FinancialTransaction> | FinancialTransaction[]>(
      "cf-api",
      {
        query: {
          resource: "transactions",
          page: String(params.page),
          limit: String(params.limit),
          type: params.type && params.type !== "all" ? params.type : undefined,
          search: params.search?.trim() || undefined,
        },
      },
    );
    return normalizePaginated(raw, params.page, params.limit);
  },

  async createTransaction(input: {
    type: "income" | "expense";
    category: string;
    description: string;
    amount_cents: number;
    occurred_at: string;
    payment_method: string;
    status?: "confirmed" | "pending";
    notes?: string;
    attachment_url?: string;
  }): Promise<FinancialTransaction> {
    if (demoModeActive) {
      const tx: FinancialTransaction = {
        id: `tx-${Date.now()}`,
        workspace_id: demoStore.workspace.id,
        charge_id: null,
        client_id: null,
        type: input.type,
        category: input.category,
        description: input.description,
        amount_cents: input.amount_cents,
        status: input.status ?? "confirmed",
        occurred_at: input.occurred_at,
        payment_method: input.payment_method,
        attachment_url: input.attachment_url ?? "",
        notes: input.notes ?? "",
        created_at: new Date().toISOString(),
      };
      demoStore.transactions = [tx, ...demoStore.transactions];
      return tx;
    }
    return invokeEdge("cf-api", {
      method: "POST",
      query: { resource: "transactions" },
      body: input,
    });
  },

  async deleteTransaction(id: string): Promise<void> {
    if (demoModeActive) {
      demoStore.transactions = demoStore.transactions.filter((t) => t.id !== id);
      return;
    }
    await invokeEdge("cf-api", { method: "DELETE", query: { resource: "transactions", id } });
  },

  // ── CRM & Leads ────────────────────────────────────────────────────────────
  async listLeads(): Promise<Lead[]> {
    if (demoModeActive) return [...demoStore.leads];
    return invokeEdge("cf-api", { query: { resource: "leads" } });
  },

  async createLead(input: {
    name: string;
    company?: string;
    email?: string;
    phone_raw?: string;
    stage?: Lead["stage"];
    estimated_value_cents?: number;
    source?: Lead["source"];
    temperature?: Lead["temperature"];
    notes?: string;
  }): Promise<Lead> {
    if (demoModeActive) {
      const phoneCheck = input.phone_raw
        ? sanitizePhoneNumber(input.phone_raw)
        : { valid: true, sanitized: "" };
      if (input.phone_raw && !phoneCheck.valid)
        throw new Error(phoneCheck.error || "WhatsApp inválido.");
      const lead: Lead = {
        id: `ld-${Date.now()}`,
        workspace_id: demoStore.workspace.id,
        client_id: null,
        name: input.name.trim(),
        company: input.company?.trim() ?? "",
        email: input.email?.trim() ?? "",
        phone_raw: input.phone_raw?.trim() ?? "",
        phone_sanitized: phoneCheck.sanitized ?? "",
        stage: input.stage ?? "novo",
        estimated_value_cents: input.estimated_value_cents ?? 0,
        source: input.source ?? "manual",
        temperature: input.temperature ?? "morno",
        next_follow_up: null,
        notes: input.notes?.trim() ?? "",
        created_at: new Date().toISOString(),
      };
      demoStore.leads = [lead, ...demoStore.leads];
      return lead;
    }
    return invokeEdge("cf-api", { method: "POST", query: { resource: "leads" }, body: input });
  },

  async updateLead(id: string, patch: Partial<Lead>): Promise<Lead> {
    if (demoModeActive) {
      demoStore.leads = demoStore.leads.map((l) => (l.id === id ? { ...l, ...patch } : l));
      return demoStore.leads.find((l) => l.id === id)!;
    }
    return invokeEdge("cf-api", { method: "PATCH", query: { resource: "leads", id }, body: patch });
  },

  async convertLeadToClient(id: string): Promise<{ client: Client }> {
    if (demoModeActive) {
      const lead = demoStore.leads.find((l) => l.id === id);
      if (!lead) throw new Error("Lead não encontrado.");
      const client = await this.createClient({
        name: lead.name,
        email: lead.email,
        phone_raw: lead.phone_raw || "11999991234",
        company_name: lead.company,
        notes: lead.notes,
        tags: ["Convertido CRM"],
      });
      lead.stage = "ganho";
      lead.client_id = client.id;
      return { client };
    }
    return invokeEdge("cf-api", {
      method: "POST",
      query: { resource: "leads", id, action: "convert" },
    });
  },

  async deleteLead(id: string): Promise<void> {
    if (demoModeActive) {
      demoStore.leads = demoStore.leads.filter((l) => l.id !== id);
      return;
    }
    await invokeEdge("cf-api", { method: "DELETE", query: { resource: "leads", id } });
  },

  // ── Agenda (Appointments) ──────────────────────────────────────────────────
  async listAppointments(): Promise<Appointment[]> {
    if (demoModeActive) return [...demoStore.appointments];
    return invokeEdge("cf-api", { query: { resource: "appointments" } });
  },

  async listAppointmentsPage(params: {
    page: number;
    limit: number;
    status?: string;
  }): Promise<PaginatedResult<Appointment>> {
    if (demoModeActive) {
      const filtered = demoStore.appointments.filter(
        (a) => !params.status || params.status === "all" || a.status === params.status,
      );
      return slicePaginated(filtered, params.page, params.limit);
    }
    const raw = await invokeEdge<PaginatedResult<Appointment> | Appointment[]>("cf-api", {
      query: {
        resource: "appointments",
        page: String(params.page),
        limit: String(params.limit),
        status: params.status && params.status !== "all" ? params.status : undefined,
      },
    });
    return normalizePaginated(raw, params.page, params.limit);
  },

  async createAppointment(input: {
    title: string;
    description?: string;
    scheduled_at: string;
    duration_minutes?: number;
    type?: Appointment["type"];
    lead_id?: string | null;
    client_id?: string | null;
    reminder_whatsapp?: boolean;
    location?: string;
  }): Promise<Appointment> {
    if (demoModeActive) {
      const lead = input.lead_id ? demoStore.leads.find((l) => l.id === input.lead_id) : null;
      const client = input.client_id
        ? demoStore.clients.find((c) => c.id === input.client_id)
        : null;
      const appt: Appointment = {
        id: `ap-${Date.now()}`,
        workspace_id: demoStore.workspace.id,
        lead_id: input.lead_id ?? null,
        client_id: input.client_id ?? null,
        title: input.title,
        description: input.description ?? "",
        scheduled_at: input.scheduled_at,
        duration_minutes: input.duration_minutes ?? 30,
        type: input.type ?? "retorno",
        status: "agendado",
        reminder_whatsapp: input.reminder_whatsapp !== false,
        reminder_sent_at: null,
        location: input.location ?? "",
        created_at: new Date().toISOString(),
        cf_leads: lead
          ? { id: lead.id, name: lead.name, phone_sanitized: lead.phone_sanitized }
          : null,
        cf_clients: client
          ? { id: client.id, name: client.name, phone_sanitized: client.phone_sanitized }
          : null,
      };
      demoStore.appointments = [appt, ...demoStore.appointments].sort((a, b) =>
        a.scheduled_at.localeCompare(b.scheduled_at),
      );
      return appt;
    }
    return invokeEdge("cf-api", {
      method: "POST",
      query: { resource: "appointments" },
      body: input,
    });
  },

  async updateAppointment(id: string, patch: Partial<Appointment>): Promise<Appointment> {
    if (demoModeActive) {
      demoStore.appointments = demoStore.appointments.map((a) =>
        a.id === id ? { ...a, ...patch } : a,
      );
      return demoStore.appointments.find((a) => a.id === id)!;
    }
    return invokeEdge("cf-api", {
      method: "PATCH",
      query: { resource: "appointments", id },
      body: patch,
    });
  },

  async deleteAppointment(id: string): Promise<void> {
    if (demoModeActive) {
      demoStore.appointments = demoStore.appointments.filter((a) => a.id !== id);
      return;
    }
    await invokeEdge("cf-api", { method: "DELETE", query: { resource: "appointments", id } });
  },

  // ── Integrations: Mercado Pago ─────────────────────────────────────────────
  async getMercadoPagoConfig(): Promise<MercadoPagoConfig> {
    if (demoModeActive) return { ...demoStore.mp };
    return invokeEdge("cf-pix", { query: { action: "config" } });
  },

  async saveMercadoPagoConfig(input: {
    public_key: string;
    access_token?: string;
    webhook_secret?: string;
    clear_webhook_secret?: boolean;
    environment: "sandbox" | "production";
    pix_enabled: boolean;
  }): Promise<Record<string, unknown>> {
    if (demoModeActive) {
      demoStore.mp = {
        ...demoStore.mp,
        public_key: input.public_key,
        environment: input.environment,
        pix_enabled: input.pix_enabled,
        ...(input.access_token
          ? {
              has_access_token: true,
              access_token_masked: `••••••••${input.access_token.slice(-4)}`,
            }
          : {}),
        ...(input.clear_webhook_secret
          ? { has_webhook_secret: false, webhook_secret_masked: "" }
          : input.webhook_secret
            ? {
                has_webhook_secret: true,
                webhook_secret_masked: `••••••••${input.webhook_secret.slice(-4)}`,
              }
            : {}),
        updated_at: new Date().toISOString(),
      };
      return { saved: true };
    }
    return invokeEdge("cf-pix", { method: "PUT", query: { action: "config" }, body: input });
  },

  async testMercadoPagoConnection(): Promise<{
    connected: boolean;
    account_id: string;
    nickname: string;
    email: string;
    site_id: string;
    environment: string;
  }> {
    if (demoModeActive) {
      return {
        connected: true,
        account_id: "184920112",
        nickname: "VERTICE_DIGITAL_MP",
        email: "financeiro@verticedigital.com.br",
        site_id: "MLB",
        environment: demoStore.mp.environment,
      };
    }
    return invokeEdge("cf-pix", { method: "POST", query: { action: "test" } });
  },

  // ── Fase 52 — PIX robusto: configurações, conciliação, taxas, antifraude e disputas ──
  async getPixSettings(): Promise<PixSettingsPayload> {
    if (demoModeActive) return { ...DEMO_PIX_SETTINGS };
    return invokeEdge("cf-pix", { query: { action: "pix-settings" } });
  },

  async savePixSettings(input: Partial<PixSettingsPayload>): Promise<PixSettingsPayload> {
    if (demoModeActive) return { ...DEMO_PIX_SETTINGS, ...input };
    return invokeEdge("cf-pix", { method: "PUT", query: { action: "pix-settings" }, body: input });
  },

  async getPixDashboard(): Promise<PixDashboardPayload> {
    if (demoModeActive) return DEMO_PIX_DASHBOARD;
    return invokeEdge("cf-pix", { query: { action: "pix-dashboard" } });
  },

  async getPixFeeReport(params: { from?: string; to?: string } = {}): Promise<PixFeeReportPayload> {
    if (demoModeActive) return { items: [], summary: DEMO_PIX_FEE_SUMMARY };
    return invokeEdge("cf-pix", { query: { action: "pix-fee-report", from: params.from, to: params.to } });
  },

  async runPixReconciliation(chargeId?: string): Promise<PixReconcileResult> {
    if (demoModeActive) {
      return { checked: 0, confirmed: 0, recovered: 0, still_pending: 0, divergent: 0, failed: 0, expired_local: 0 };
    }
    return invokeEdge("cf-pix", { method: "POST", query: { action: "pix-reconcile" }, body: { charge_id: chargeId } });
  },

  async listPixReconciliation(status?: string): Promise<Array<Record<string, unknown>>> {
    if (demoModeActive) return [];
    return invokeEdge("cf-pix", { query: { action: "pix-reconciliation-list", status } });
  },

  async reprocessPixReconciliation(chargeId: string): Promise<PixReconcileResult> {
    if (demoModeActive) {
      return { checked: 1, confirmed: 0, recovered: 0, still_pending: 1, divergent: 0, failed: 0, expired_local: 0 };
    }
    return invokeEdge("cf-pix", {
      method: "POST",
      query: { action: "pix-reconciliation-reprocess" },
      body: { charge_id: chargeId },
    });
  },

  async regenerateChargePix(chargeId: string): Promise<Charge> {
    if (demoModeActive) {
      const ch = demoStore.charges.find((c) => c.id === chargeId);
      if (!ch) throw new ApiError("Cobrança não encontrada.", 404);
      return { ...ch };
    }
    return invokeEdge("cf-pix", { method: "POST", query: { action: "pix-regenerate" }, body: { charge_id: chargeId } });
  },

  async getAntifraudData(): Promise<{ blocks: Array<Record<string, unknown>>; alerts: Array<Record<string, unknown>> }> {
    if (demoModeActive) return { blocks: [], alerts: [] };
    return invokeEdge("cf-pix", { query: { action: "antifraud-list" } });
  },

  async createAntifraudBlock(input: {
    scope: string;
    target_key: string;
    target_label?: string;
    reason: string;
  }): Promise<Record<string, unknown>> {
    if (demoModeActive) return { id: "demo-block", ...input, status: "active" };
    return invokeEdge("cf-pix", { method: "POST", query: { action: "antifraud-block" }, body: input });
  },

  async releaseAntifraudBlock(id: string, reason?: string): Promise<Record<string, unknown>> {
    if (demoModeActive) return { id, status: "released" };
    return invokeEdge("cf-pix", { method: "POST", query: { action: "antifraud-release" }, body: { id, reason } });
  },

  async reviewAntifraudAlert(id: string, status: string, note?: string): Promise<Record<string, unknown>> {
    if (demoModeActive) return { id, status };
    return invokeEdge("cf-pix", {
      method: "POST",
      query: { action: "antifraud-alert-review" },
      body: { id, status, note },
    });
  },

  async getDisputes(): Promise<{ disputes: Array<Record<string, unknown>>; events: Array<Record<string, unknown>> }> {
    if (demoModeActive) return { disputes: [], events: [] };
    return invokeEdge("cf-pix", { query: { action: "disputes" } });
  },

  async saveDispute(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (demoModeActive) return { id: "demo-dispute", ...input };
    return invokeEdge("cf-pix", { method: "POST", query: { action: "dispute-save" }, body: input });
  },

  async addDisputeEvent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (demoModeActive) return { id: "demo-event", ...input };
    return invokeEdge("cf-pix", { method: "POST", query: { action: "dispute-event" }, body: input });
  },

  async syncDisputes(): Promise<{ imported: number }> {
    if (demoModeActive) return { imported: 0 };
    return invokeEdge("cf-pix", { method: "POST", query: { action: "dispute-sync" }, body: {} });
  },

  // ── Integrations: Evolution API + Messages ─────────────────────────────────
  async configureEvolutionWebhook(): Promise<{ configured: boolean }> {
    if (demoModeActive) throw new ApiError("Configure o webhook somente no ambiente real.", 400);
    return invokeEdge("cf-evolution", { method: "POST", query: { action: "configure_webhook" } });
  },

  async controlEvolution(
    action: "verify" | "status" | "qr" | "disconnect",
  ): Promise<{ state: string; qr_code: string | null }> {
    if (demoModeActive) throw new ApiError("Verifique a conexão somente no ambiente real.", 400);
    return invokeEdge("cf-evolution", { method: "POST", query: { action } });
  },

  async getEvolutionConfig(): Promise<EvolutionConfig> {
    if (demoModeActive) return { ...demoStore.evolution, usage: { ...demoStore.evolution.usage } };
    return invokeEdge("cf-evolution", { query: { action: "config" } });
  },

  async saveEvolutionConfig(
    input: Partial<EvolutionConfig> & { api_key?: string; auth_token?: string },
  ): Promise<Record<string, unknown>> {
    if (demoModeActive) {
      const clamped = clampAntiBanSettings(input);
      demoStore.evolution = {
        ...demoStore.evolution,
        ...input,
        ...clamped,
        ...(input.api_key ? { has_api_key: true, api_key_masked: "Configurada" } : {}),
      };
      return { saved: true };
    }
    return invokeEdge("cf-evolution", { method: "PUT", query: { action: "config" }, body: input });
  },

  async listEvolutionInstances(baseUrl?: string, apiKey?: string): Promise<EvolutionInstance[]> {
    if (demoModeActive) {
      return [
        {
          instanceName: "financeiro-principal",
          status: "open",
          ownerJid: "5511984227100@s.whatsapp.net",
          profileName: "Vértice Financeiro",
        },
        {
          instanceName: "comercial-leads",
          status: "open",
          ownerJid: "5511984227101@s.whatsapp.net",
          profileName: "Vértice Comercial",
        },
      ];
    }
    const res = await invokeEdge<{ instances: EvolutionInstance[] }>("cf-evolution", {
      method: "POST",
      query: { action: "list_instances" },
      body: { base_url: baseUrl, api_key: apiKey },
    });
    return res.instances ?? [];
  },

  async sendWhatsAppMessage(input: {
    phone: string;
    message: string;
    recipient_name?: string;
    client_id?: string;
    charge_id?: string;
    event_type?: "manual" | "bulk";
    delay_applied_ms?: number;
    retries?: number;
  }): Promise<Record<string, unknown>> {
    if (demoModeActive) {
      const check = sanitizePhoneNumber(input.phone);
      if (!check.valid || !check.sanitized) throw new Error(check.error || "Telefone inválido.");
      const log: MessageLog = {
        id: `m-${Date.now()}`,
        client_id: input.client_id ?? null,
        charge_id: input.charge_id ?? null,
        direction: "outbound",
        event_type: input.event_type ?? "manual",
        message: input.message.replace(/\{\{nome\}\}/g, input.recipient_name || "Cliente"),
        media_sent: false,
        phone_sanitized: check.sanitized,
        instance_name: demoStore.evolution.selected_instance || "financeiro-principal",
        status: "sent",
        error_detail: null,
        delay_applied_ms: input.delay_applied_ms ?? 1400,
        antiban_reason: null,
        attempts: 1,
        created_at: new Date().toISOString(),
      };
      demoStore.messages = [log, ...demoStore.messages];
      demoStore.evolution.usage.sent_last_hour += 1;
      demoStore.evolution.usage.sent_today += 1;
      return { status: "sent", phone_sanitized: check.sanitized, message_id: log.id };
    }
    return invokeEdge("cf-evolution", { method: "POST", query: { action: "send" }, body: input });
  },

  async runAutoReminders(): Promise<{ processed: number; dispatched: number; skipped: number }> {
    if (demoModeActive) {
      const due = demoStore.charges
        .filter((c) => c.status === "overdue" || c.status === "pending")
        .slice(0, 2);
      for (const ch of due) {
        await this.sendChargePixWhatsApp(ch.id);
      }
      return { processed: due.length, dispatched: due.length, skipped: 0 };
    }
    return invokeEdge("cf-evolution", { method: "POST", query: { action: "run_reminders" } });
  },

  async listMessages(): Promise<MessageLog[]> {
    if (demoModeActive) return [...demoStore.messages];
    return invokeEdge("cf-api", { query: { resource: "messages" } });
  },

  async listMessagesPage(params: {
    page: number;
    limit: number;
  }): Promise<PaginatedResult<MessageLog>> {
    if (demoModeActive) {
      return slicePaginated(demoStore.messages, params.page, params.limit);
    }
    const raw = await invokeEdge<PaginatedResult<MessageLog> | MessageLog[]>("cf-api", {
      query: {
        resource: "messages",
        page: String(params.page),
        limit: String(params.limit),
      },
    });
    return normalizePaginated(raw, params.page, params.limit);
  },

  // ── AI Agent, Knowledge Base, Workflow 5 Nodes & Simulator ─────────────────
  async getAiConfig(): Promise<AiAgentConfig> {
    if (demoModeActive) return { ...demoStore.ai };
    return invokeEdge("cf-api", { query: { resource: "ai-config" } });
  },

  async saveAiConfig(
    input: Partial<AiAgentConfig> & { openai_api_key?: string },
  ): Promise<Record<string, unknown>> {
    if (demoModeActive) {
      demoStore.ai = {
        ...demoStore.ai,
        ...input,
        ...(input.openai_api_key
          ? {
              has_openai_key: true,
              openai_key_masked: `sk-••••••••${input.openai_api_key.slice(-4)}`,
            }
          : {}),
      };
      return { saved: true };
    }
    return invokeEdge("cf-api", { method: "PUT", query: { resource: "ai-config" }, body: input });
  },

  async listKnowledge(): Promise<KnowledgeArticle[]> {
    if (demoModeActive) return [...demoStore.knowledge];
    return invokeEdge("cf-api", { query: { resource: "knowledge" } });
  },

  async createKnowledge(input: {
    title: string;
    category: KnowledgeArticle["category"];
    content: string;
  }): Promise<KnowledgeArticle> {
    if (demoModeActive) {
      const art: KnowledgeArticle = {
        id: `kb-${Date.now()}`,
        title: input.title,
        category: input.category,
        content: input.content,
        is_active: true,
        created_at: new Date().toISOString(),
      };
      demoStore.knowledge = [art, ...demoStore.knowledge];
      return art;
    }
    return invokeEdge("cf-api", { method: "POST", query: { resource: "knowledge" }, body: input });
  },

  async toggleKnowledge(id: string, isActive: boolean): Promise<KnowledgeArticle> {
    if (demoModeActive) {
      demoStore.knowledge = demoStore.knowledge.map((k) =>
        k.id === id ? { ...k, is_active: isActive } : k,
      );
      return demoStore.knowledge.find((k) => k.id === id)!;
    }
    return invokeEdge("cf-api", {
      method: "PATCH",
      query: { resource: "knowledge", id },
      body: { is_active: isActive },
    });
  },

  async deleteKnowledge(id: string): Promise<void> {
    if (demoModeActive) {
      demoStore.knowledge = demoStore.knowledge.filter((k) => k.id !== id);
      return;
    }
    await invokeEdge("cf-api", { method: "DELETE", query: { resource: "knowledge", id } });
  },

  async getWorkflow(): Promise<WorkflowConfig> {
    if (demoModeActive) return structuredClone(demoStore.workflow);
    return invokeEdge("cf-api", { query: { resource: "workflow" } });
  },

  async saveWorkflow(wf: WorkflowConfig): Promise<WorkflowConfig> {
    if (demoModeActive) {
      demoStore.workflow = structuredClone(wf);
      return structuredClone(wf);
    }
    return invokeEdge("cf-api", { method: "PUT", query: { resource: "workflow" }, body: wf });
  },

  async simulateAiAgent(
    message: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
  ): Promise<{
    reply: string;
    extracted_lead: Record<string, unknown> | null;
    charges_loaded: number;
    knowledge_items_loaded: number;
  }> {
    if (demoModeActive) {
      const lower = message.toLowerCase();
      const openCharge = demoStore.charges.find(
        (c) => c.status === "pending" || c.status === "overdue",
      );
      let reply = `Olá! Sou ${demoStore.ai.agent_name}. Como posso ajudar com sua cobrança PIX ou agendamento hoje?`;
      let extractedLead: Record<string, unknown> | null = null;

      if (
        lower.includes("pix") ||
        lower.includes("boleto") ||
        lower.includes("fatura") ||
        lower.includes("2") ||
        lower.includes("pagar")
      ) {
        reply = openCharge
          ? `Encontrei sua cobrança #${openCharge.charge_code} (${openCharge.title}) no valor de ${formatCurrencyBRL(openCharge.amount_cents)}. Aqui está o PIX Copia e Cola oficial:\n\n${openCharge.pix_qr_code || "Código PIX pronto para emissão."}\n\nAssim que pagar, a baixa é automática em até 30 segundos.`
          : "Não localizei cobranças pendentes neste momento. Posso ajudar com mais alguma dúvida?";
      } else if (
        lower.includes("contratar") ||
        lower.includes("agendar") ||
        lower.includes("orçamento") ||
        lower.includes("reuni")
      ) {
        reply =
          "Excelente! Registrei seu interesse comercial em nosso CRM e nossa equipe vai confirmar o melhor horário na agenda. Qual dia da semana fica melhor para você?";
        extractedLead = {
          name: "Contato Simulado",
          company: "Empresa Interessada",
          estimated_value_cents: 290000,
          notes: message,
        };
      }
      return {
        reply,
        extracted_lead: extractedLead,
        charges_loaded: demoStore.charges.filter((c) => c.status !== "paid").length,
        knowledge_items_loaded: demoStore.knowledge.filter((k) => k.is_active).length,
      };
    }
    return invokeEdge("cf-webhook-evo", {
      method: "POST",
      query: { action: "simulate" },
      body: { message, history },
    });
  },

  // ── Media Upload (Supabase Storage Bucket cf-media) ────────────────────────
  async uploadMedia(
    file: File,
    folder: "logos" | "clients" | "charges" | "receipts" | "support" | "portal-requests",
    chargeId?: string,
  ): Promise<{
    path: string;
    public_url: string;
  }> {
    if (demoModeActive) {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(new Error("Erro ao ler arquivo."));
        reader.readAsDataURL(file);
      });
      return { path: `demo/${folder}/${file.name}`, public_url: dataUrl };
    }
    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", folder);
    if (chargeId) formData.append("charge_id", chargeId);
    return invokeEdge("cf-upload", { method: "POST", formData });
  },
};
