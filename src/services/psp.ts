import { supabaseAuthClient, supabasePublishableKey } from "./supabaseClient";

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseAuthClient.auth.getSession();
  const headers: Record<string, string> = { apikey: supabasePublishableKey };
  if (data.session?.access_token) headers["Authorization"] = `Bearer ${data.session.access_token}`;
  return headers;
}

async function request<T>(
  action: string,
  options: { method?: "GET" | "POST" | "PUT"; query?: Record<string, string | undefined>; body?: unknown } = {},
): Promise<T> {
  const url = new URL("/api/cf-collection", window.location.origin);
  url.searchParams.set("resource", "advanced");
  url.searchParams.set("sub", "psp");
  url.searchParams.set("action", action);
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
  if (!resp.ok || payload.error) throw new Error(payload.error ?? `Erro na requisição (${resp.status}).`);
  return payload.data as T;
}

export interface PspMeta {
  key: string;
  label: string;
  description: string;
  operations: string[];
  methods: string[];
  credentialFields: Array<{ key: string; label: string; secret?: boolean; placeholder?: string }>;
  configFields: Array<{ key: string; label: string; placeholder?: string }>;
  docsUrl: string;
  implemented: boolean;
}

export interface PspProviderRow {
  id: string;
  psp_key: string;
  is_enabled: boolean;
  is_primary: boolean;
  is_secondary: boolean;
  environment: string;
  supported_methods: string[];
  has_credentials: boolean;
  credentials_last4: string;
  status: string;
  last_verified_at: string | null;
  last_verified_message: string;
  last_error: string;
  priority: number;
  updated_at: string;
}

export interface PspDashboard {
  totals: {
    gross_cents: number;
    fee_cents: number;
    net_cents: number;
    paid_count: number;
    pending_count: number;
    failed_count: number;
    refunded_count: number;
    fee_estimated_cents: number;
  };
  by_psp: Array<{
    psp_key: string;
    gross_cents: number;
    fee_cents: number;
    net_cents: number;
    paid_count: number;
    failed_count: number;
    approval_rate_pct: number | null;
  }>;
  by_method: Array<{ method: string; count: number; gross_cents: number; paid_count: number }>;
  recent: Array<Record<string, unknown>>;
}

export const pspApi = {
  catalog: () => request<PspMeta[]>("psp-catalog"),
  providers: () => request<PspProviderRow[]>("psp-providers"),
  saveProvider: (body: Record<string, unknown>) =>
    request<PspProviderRow>("psp-providers", { method: "PUT", body }),
  verifyProvider: (psp_key: string) =>
    request<{ ok: boolean; message: string }>("psp-provider-verify", { method: "POST", body: { psp_key } }),
  dashboard: (query: Record<string, string | undefined> = {}) => request<PspDashboard>("psp-dashboard", { query }),
  charges: (query: Record<string, string | undefined> = {}) =>
    request<Array<Record<string, unknown>>>("psp-charges", { query }),
  createCharge: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("psp-create-charge", { method: "POST", body }),
  sync: (record_id: string) => request<Record<string, unknown>>("psp-sync", { method: "POST", body: { record_id } }),
  refund: (record_id: string, amount_cents?: number) =>
    request<Record<string, unknown>>("psp-refund", { method: "POST", body: { record_id, amount_cents } }),
  pixAutoList: () => request<Array<Record<string, unknown>>>("pix-auto-list"),
  pixAutoCreate: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("pix-auto-create", { method: "POST", body }),
  pixAutoStatus: (id: string, status: string, reason?: string) =>
    request<Record<string, unknown>>("pix-auto-status", { method: "POST", body: { id, status, reason } }),
  splitRecipients: () => request<Array<Record<string, unknown>>>("split-recipients"),
  createSplitRecipient: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("split-recipients", { method: "POST", body }),
  splitRules: () => request<Array<Record<string, unknown>>>("split-rules"),
  createSplitRule: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("split-rules", { method: "POST", body }),
  splitTransfers: () => request<Array<Record<string, unknown>>>("split-transfers"),
  webhooks: () => request<Array<Record<string, unknown>>>("psp-webhooks"),
};
