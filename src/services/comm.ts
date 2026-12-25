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
  url.searchParams.set("sub", "comm");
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

export interface CommProviderMeta {
  key: string;
  channel: string;
  label: string;
  description: string;
  credentialFields: Array<{ key: string; label: string; secret?: boolean; placeholder?: string }>;
  configFields: Array<{ key: string; label: string; placeholder?: string }>;
  defaultCostCents: number;
  supportsDeliveryStatus: boolean;
  supportsOpenTracking: boolean;
  docsUrl: string;
}

export interface CommProviderRow {
  id: string;
  channel: string;
  provider_key: string;
  is_enabled: boolean;
  is_default: boolean;
  priority: number;
  environment: string;
  config: Record<string, unknown>;
  has_credentials: boolean;
  credentials_last4: string;
  status: string;
  last_verified_at: string | null;
  last_verified_message: string;
  last_error: string;
  updated_at: string;
}

export interface CommStats {
  totals: {
    sent: number;
    delivered: number;
    failed: number;
    opened: number;
    clicked: number;
    skipped: number;
    cost_cents: number;
  };
  by_channel: Array<{
    channel: string;
    sent: number;
    delivered: number;
    failed: number;
    opened: number;
    clicked: number;
    cost_cents: number;
  }>;
  by_provider: Array<{ provider_key: string; channel: string; sent: number; failed: number; cost_cents: number }>;
  recovery: { recovered_count: number; recovered_cents: number; recovery_rate_pct: number | null };
  campaigns: Array<Record<string, unknown>>;
}

export const commApi = {
  catalog: () => request<{ providers: CommProviderMeta[]; templates: Array<Record<string, unknown>> }>("comm-catalog"),
  providers: () => request<CommProviderRow[]>("comm-providers"),
  saveProvider: (body: Record<string, unknown>) =>
    request<CommProviderRow>("comm-providers", { method: "PUT", body }),
  verifyProvider: (provider_key: string) =>
    request<{ ok: boolean; message: string }>("comm-provider-verify", { method: "POST", body: { provider_key } }),
  templates: () => request<Array<Record<string, unknown>>>("comm-templates"),
  saveTemplate: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("comm-templates", { method: "PUT", body }),
  send: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("comm-send", { method: "POST", body }),
  messages: (query: Record<string, string | undefined> = {}) =>
    request<Array<Record<string, unknown>>>("comm-messages", { query }),
  stats: (query: Record<string, string | undefined> = {}) => request<CommStats>("comm-stats", { query }),
  consents: () => request<Array<Record<string, unknown>>>("comm-consents"),
  saveConsent: (body: Record<string, unknown>) =>
    request<{ saved: boolean }>("comm-consents", { method: "POST", body }),
  dunningSteps: () => request<Array<Record<string, unknown>>>("dunning-steps"),
  saveDunningStep: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("dunning-steps", { method: "PUT", body }),
  deleteDunningStep: (id: string) =>
    request<{ deleted: boolean }>("dunning-step-delete", { method: "POST", body: { id } }),
  campaigns: () => request<Array<Record<string, unknown>>>("recovery-campaigns"),
  createCampaign: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("recovery-campaigns", { method: "POST", body }),
  previewCampaign: (campaign_id: string) =>
    request<Record<string, unknown>>("recovery-campaign-preview", { method: "POST", body: { campaign_id } }),
  approveCampaign: (campaign_id: string, review_note?: string) =>
    request<Record<string, unknown>>("recovery-campaign-approve", { method: "POST", body: { campaign_id, review_note } }),
  runCampaign: (campaign_id: string) =>
    request<Record<string, unknown>>("recovery-campaign-run", { method: "POST", body: { campaign_id } }),
  cancelCampaign: (campaign_id: string) =>
    request<Record<string, unknown>>("recovery-campaign-cancel", { method: "POST", body: { campaign_id } }),
};
