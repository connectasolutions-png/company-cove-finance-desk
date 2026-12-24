import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret } from "../../crypto.server";
import type { AdvCtx } from "../context";

export type AiProviderName = "openai" | "gemini" | "anthropic";

export const AI_CONSENT_VERSION = "1.0";

export interface AiProviderConfig {
  enabled: boolean;
  provider: AiProviderName;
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

const DEFAULT_CONFIG: AiProviderConfig = {
  enabled: false,
  provider: "openai",
  model: "gpt-4o-mini",
  api_key_last4: "",
  monthly_request_limit: 300,
  cache_ttl_minutes: 30,
  has_key: false,
  generative_assistant_enabled: false,
  whatsapp_agent_enabled: false,
  consent_granted: false,
  consent_granted_at: null,
  consent_version: "",
  feature_limits: {},
  input_cost_per_1m_cents: 0,
  output_cost_per_1m_cents: 0,
  last_verified_at: null,
  last_verified_status: "",
  last_verified_message: "",
};

const SECRET_DOMAIN = "cf_ai_provider";
const LEGACY_AGENT_DOMAIN = "openai";

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampMoney(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1_000_000, Math.round(n * 10000) / 10000));
}

export function parseFeatureLimits(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = String(key).trim().slice(0, 40);
    if (!cleanKey) continue;
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) continue;
    out[cleanKey] = Math.max(0, Math.min(100000, n));
  }
  return out;
}

export async function loadProviderSettings(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<AiProviderConfig> {
  const { data } = await admin
    .from("cf_ai_provider_config")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) return { ...DEFAULT_CONFIG, feature_limits: {} };
  const row = data as Record<string, unknown>;
  const provider = ["openai", "gemini", "anthropic"].includes(String(row["provider"]))
    ? (String(row["provider"]) as AiProviderName)
    : "openai";
  return {
    enabled: row["enabled"] === true,
    provider,
    model: String(row["model"] ?? DEFAULT_CONFIG.model),
    api_key_last4: String(row["api_key_last4"] ?? ""),
    monthly_request_limit: clampInt(row["monthly_request_limit"], 0, 100000, 300),
    cache_ttl_minutes: clampInt(row["cache_ttl_minutes"], 0, 1440, 30),
    has_key: Boolean(row["api_key_ciphertext"]),
    generative_assistant_enabled: row["generative_assistant_enabled"] === true,
    whatsapp_agent_enabled: row["whatsapp_agent_enabled"] === true,
    consent_granted: row["consent_granted"] === true,
    consent_granted_at: row["consent_granted_at"] ? String(row["consent_granted_at"]) : null,
    consent_version: String(row["consent_version"] ?? ""),
    feature_limits: parseFeatureLimits(row["feature_limits"]),
    input_cost_per_1m_cents: clampMoney(row["input_cost_per_1m_cents"], 0),
    output_cost_per_1m_cents: clampMoney(row["output_cost_per_1m_cents"], 0),
    last_verified_at: row["last_verified_at"] ? String(row["last_verified_at"]) : null,
    last_verified_status: String(row["last_verified_status"] ?? ""),
    last_verified_message: String(row["last_verified_message"] ?? ""),
  };
}

export async function loadProviderConfig(ctx: AdvCtx): Promise<AiProviderConfig> {
  return loadProviderSettings(ctx.admin, ctx.auth.workspaceId);
}

export async function saveProviderConfig(
  ctx: AdvCtx,
  input: Record<string, unknown>,
): Promise<AiProviderConfig> {
  const current = await loadProviderConfig(ctx);
  const provider = ["openai", "gemini", "anthropic"].includes(String(input.provider))
    ? (String(input.provider) as AiProviderName)
    : current.provider;
  const model = String(input.model ?? current.model).trim().slice(0, 80) || current.model;
  const enabled = input.enabled === true;
  const limit = clampInt(input.monthly_request_limit, 0, 100000, current.monthly_request_limit);
  const ttl = clampInt(input.cache_ttl_minutes, 0, 1440, current.cache_ttl_minutes);
  const now = new Date().toISOString();

  const consentGranted =
    input.consent_granted === undefined ? current.consent_granted : input.consent_granted === true;

  const patch: Record<string, unknown> = {
    workspace_id: ctx.auth.workspaceId,
    enabled,
    provider,
    model,
    monthly_request_limit: limit,
    cache_ttl_minutes: ttl,
    generative_assistant_enabled:
      input.generative_assistant_enabled === undefined
        ? current.generative_assistant_enabled
        : input.generative_assistant_enabled === true,
    whatsapp_agent_enabled:
      input.whatsapp_agent_enabled === undefined
        ? current.whatsapp_agent_enabled
        : input.whatsapp_agent_enabled === true,
    consent_granted: consentGranted,
    consent_granted_at: consentGranted
      ? current.consent_granted_at ?? now
      : null,
    consent_granted_by: consentGranted ? ctx.auth.userId : null,
    consent_version: consentGranted ? AI_CONSENT_VERSION : "",
    feature_limits:
      input.feature_limits === undefined
        ? current.feature_limits
        : parseFeatureLimits(input.feature_limits),
    input_cost_per_1m_cents:
      input.input_cost_per_1m_cents === undefined
        ? current.input_cost_per_1m_cents
        : clampMoney(input.input_cost_per_1m_cents, current.input_cost_per_1m_cents),
    output_cost_per_1m_cents:
      input.output_cost_per_1m_cents === undefined
        ? current.output_cost_per_1m_cents
        : clampMoney(input.output_cost_per_1m_cents, current.output_cost_per_1m_cents),
    updated_by: ctx.auth.userId,
    updated_at: now,
  };

  const rawKey = typeof input.api_key === "string" ? input.api_key.trim() : "";
  if (rawKey) {
    patch.api_key_ciphertext = await encryptSecret(rawKey, SECRET_DOMAIN);
    patch.api_key_last4 = rawKey.slice(-4);
  } else if (input.clear_key === true) {
    patch.api_key_ciphertext = "";
    patch.api_key_last4 = "";
  }

  await ctx.admin.from("cf_ai_provider_config").upsert(patch, { onConflict: "workspace_id" });
  return loadProviderConfig(ctx);
}

export async function resolveApiKeyForWorkspace(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<string> {
  const { data } = await admin
    .from("cf_ai_provider_config")
    .select("api_key_ciphertext")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const cipher = String((data as Record<string, unknown> | null)?.["api_key_ciphertext"] ?? "");
  if (cipher) {
    try {
      const key = await decryptSecret(cipher, SECRET_DOMAIN);
      if (key) return key;
    } catch {
      // segue para a chave legada do agente de WhatsApp
    }
  }
  // Compatibilidade: empresas que já usavam o agente de WhatsApp com chave própria
  // continuam funcionando, mas agora sob o controle central (limite, consentimento, registro).
  const legacy = await resolveLegacyAgentKey(admin, workspaceId);
  return legacy.apiKey;
}

/** Chave legada do agente de WhatsApp (cf_ai_agent_config), usada apenas como compatibilidade. */
export async function resolveLegacyAgentKey(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<{ apiKey: string; model: string }> {
  const { data } = await admin
    .from("cf_ai_agent_config")
    .select("openai_key_ciphertext, model")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const row = (data ?? null) as Record<string, unknown> | null;
  const cipher = String(row?.["openai_key_ciphertext"] ?? "");
  if (!cipher) return { apiKey: "", model: "" };
  try {
    const apiKey = await decryptSecret(cipher, LEGACY_AGENT_DOMAIN);
    return { apiKey, model: String(row?.["model"] ?? "gpt-4o-mini") };
  } catch {
    return { apiKey: "", model: "" };
  }
}

export async function resolveApiKey(ctx: AdvCtx): Promise<string> {
  return resolveApiKeyForWorkspace(ctx.admin, ctx.auth.workspaceId);
}

export interface AiUsageEntry {
  feature: string;
  provider: string;
  model: string;
  status: "ok" | "cached" | "error" | "blocked" | "disabled";
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  estimated_cost_cents?: number;
  latency_ms?: number;
  cache_key?: string;
  request_hash?: string;
  consent_version?: string;
  error_message?: string;
  data_sent_summary?: Record<string, unknown>;
}

export async function logUsageForWorkspace(
  admin: SupabaseClient,
  workspaceId: string,
  userId: string | null,
  entry: AiUsageEntry,
): Promise<void> {
  const promptTokens = Math.max(0, Math.round(entry.prompt_tokens ?? 0));
  const completionTokens = Math.max(0, Math.round(entry.completion_tokens ?? 0));
  const totalTokens = Math.max(
    0,
    Math.round(entry.total_tokens ?? promptTokens + completionTokens),
  );
  const cost = Math.max(0, Number(entry.estimated_cost_cents ?? 0));
  try {
    await admin.from("cf_ai_usage_logs").insert({
      workspace_id: workspaceId,
      feature: entry.feature,
      provider: entry.provider,
      model: entry.model,
      status: entry.status,
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: totalTokens,
      estimated_cost_cents: Number.isFinite(cost) ? Math.round(cost * 10000) / 10000 : 0,
      latency_ms: Math.max(0, Math.round(entry.latency_ms ?? 0)),
      cache_key: entry.cache_key ?? "",
      request_hash: entry.request_hash ?? "",
      consent_version: entry.consent_version ?? "",
      error_message: (entry.error_message ?? "").slice(0, 300),
      data_sent_summary: entry.data_sent_summary ?? {},
      created_by: userId,
    });
  } catch {
    // Registro de consumo é best-effort: nunca interrompe a operação principal.
  }
  if (entry.status === "error") {
    const { recordOpsEvent } = await import("../ops.server");
    await recordOpsEvent(admin, {
      workspaceId,
      category: "ai",
      severity: "warn",
      source: `ai.${entry.feature}`,
      message: `Falha na chamada de IA (${entry.provider}/${entry.model}): ${entry.error_message ?? "erro"}`,
      durationMs: entry.latency_ms ?? 0,
      dedupeKey: `ai_error_${workspaceId}_${new Date().toISOString().slice(0, 13)}`,
    });
  }
}

export async function logUsage(ctx: AdvCtx, entry: AiUsageEntry): Promise<void> {
  await logUsageForWorkspace(ctx.admin, ctx.auth.workspaceId, ctx.auth.userId, entry);
}

function monthStartIso(): string {
  const start = new Date();
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)).toISOString();
}

/** Requisições efetivamente enviadas ao provedor no mês corrente (status "ok"). */
export async function monthlyUsageCountForWorkspace(
  admin: SupabaseClient,
  workspaceId: string,
  feature?: string,
): Promise<number> {
  let query = admin
    .from("cf_ai_usage_logs")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("status", "ok")
    .gte("created_at", monthStartIso());
  if (feature) query = query.eq("feature", feature);
  const { count } = await query;
  return count ?? 0;
}

export async function monthlyUsageCount(ctx: AdvCtx): Promise<number> {
  return monthlyUsageCountForWorkspace(ctx.admin, ctx.auth.workspaceId);
}

export async function findCachedAnswer(
  ctx: AdvCtx,
  cacheKey: string,
  ttlMinutes: number,
): Promise<string | null> {
  if (ttlMinutes <= 0) return null;
  const since = new Date(Date.now() - ttlMinutes * 60000).toISOString();
  const { data } = await ctx.admin
    .from("cf_ai_usage_logs")
    .select("id, created_at")
    .eq("workspace_id", ctx.auth.workspaceId)
    .eq("cache_key", cacheKey)
    .in("status", ["ok", "cached"])
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? "hit" : null;
}
