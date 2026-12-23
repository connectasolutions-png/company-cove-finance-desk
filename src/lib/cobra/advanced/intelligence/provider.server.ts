import { decryptSecret, encryptSecret, maskLast4 } from "../../crypto.server";
import type { AdvCtx } from "../context";

export interface AiProviderConfig {
  enabled: boolean;
  provider: "openai" | "gemini" | "anthropic";
  model: string;
  api_key_last4: string;
  monthly_request_limit: number;
  cache_ttl_minutes: number;
  has_key: boolean;
  generative_assistant_enabled: boolean;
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
  last_verified_at: null,
  last_verified_status: "",
  last_verified_message: "",
};

const SECRET_DOMAIN = "cf_ai_provider";

export async function loadProviderConfig(ctx: AdvCtx): Promise<AiProviderConfig> {
  const { data } = await ctx.admin
    .from("cf_ai_provider_config")
    .select("*")
    .eq("workspace_id", ctx.auth.workspaceId)
    .maybeSingle();
  if (!data) return { ...DEFAULT_CONFIG };
  return {
    enabled: data.enabled === true,
    provider: (data.provider as AiProviderConfig["provider"]) ?? "openai",
    model: String(data.model ?? DEFAULT_CONFIG.model),
    api_key_last4: String(data.api_key_last4 ?? ""),
    monthly_request_limit: Number(data.monthly_request_limit ?? 300),
    cache_ttl_minutes: Number(data.cache_ttl_minutes ?? 30),
    has_key: Boolean(data.api_key_ciphertext),
    generative_assistant_enabled: data.generative_assistant_enabled === true,
    last_verified_at: data.last_verified_at ? String(data.last_verified_at) : null,
    last_verified_status: String(data.last_verified_status ?? ""),
    last_verified_message: String(data.last_verified_message ?? ""),
  };
}

export async function saveProviderConfig(
  ctx: AdvCtx,
  input: Record<string, unknown>,
): Promise<AiProviderConfig> {
  const current = await loadProviderConfig(ctx);
  const provider = ["openai", "gemini", "anthropic"].includes(String(input.provider))
    ? (String(input.provider) as AiProviderConfig["provider"])
    : current.provider;
  const model = String(input.model ?? current.model).trim().slice(0, 80) || current.model;
  const enabled = input.enabled === true;
  const limit = Math.max(0, Math.min(100000, Math.round(Number(input.monthly_request_limit ?? current.monthly_request_limit))));
  const ttl = Math.max(0, Math.min(1440, Math.round(Number(input.cache_ttl_minutes ?? current.cache_ttl_minutes))));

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
    updated_by: ctx.auth.userId,
    updated_at: new Date().toISOString(),
  };

  const rawKey = typeof input.api_key === "string" ? input.api_key.trim() : "";
  if (rawKey) {
    patch.api_key_ciphertext = await encryptSecret(rawKey, SECRET_DOMAIN);
    patch.api_key_last4 = maskLast4(rawKey.slice(-4));
  } else if (input.clear_key === true) {
    patch.api_key_ciphertext = "";
    patch.api_key_last4 = "";
  }

  await ctx.admin.from("cf_ai_provider_config").upsert(patch, { onConflict: "workspace_id" });
  return loadProviderConfig(ctx);
}

export async function resolveApiKey(ctx: AdvCtx): Promise<string> {
  const { data } = await ctx.admin
    .from("cf_ai_provider_config")
    .select("api_key_ciphertext")
    .eq("workspace_id", ctx.auth.workspaceId)
    .maybeSingle();
  const cipher = String(data?.api_key_ciphertext ?? "");
  if (!cipher) return "";
  try {
    return await decryptSecret(cipher, SECRET_DOMAIN);
  } catch {
    return "";
  }
}

export async function logUsage(
  ctx: AdvCtx,
  entry: {
    feature: string;
    provider: string;
    model: string;
    status: "ok" | "cached" | "error" | "blocked" | "disabled";
    prompt_tokens?: number;
    completion_tokens?: number;
    latency_ms?: number;
    cache_key?: string;
    error_message?: string;
    data_sent_summary?: Record<string, unknown>;
  },
): Promise<void> {
  await ctx.admin.from("cf_ai_usage_logs").insert({
    workspace_id: ctx.auth.workspaceId,
    feature: entry.feature,
    provider: entry.provider,
    model: entry.model,
    status: entry.status,
    prompt_tokens: entry.prompt_tokens ?? 0,
    completion_tokens: entry.completion_tokens ?? 0,
    latency_ms: entry.latency_ms ?? 0,
    cache_key: entry.cache_key ?? "",
    error_message: entry.error_message ?? "",
    data_sent_summary: entry.data_sent_summary ?? {},
    created_by: ctx.auth.userId,
  });
  if (entry.status === "error") {
    const { recordOpsEvent } = await import("../ops.server");
    await recordOpsEvent(ctx.admin, {
      workspaceId: ctx.auth.workspaceId,
      category: "ai",
      severity: "warn",
      source: `ai.${entry.feature}`,
      message: `Falha na chamada de IA (${entry.provider}/${entry.model}): ${entry.error_message ?? "erro"}`,
      durationMs: entry.latency_ms ?? 0,
      dedupeKey: `ai_error_${ctx.auth.workspaceId}_${new Date().toISOString().slice(0, 13)}`,
    });
  }
}

export async function monthlyUsageCount(ctx: AdvCtx): Promise<number> {
  const start = new Date();
  const monthStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)).toISOString();
  const { count } = await ctx.admin
    .from("cf_ai_usage_logs")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", ctx.auth.workspaceId)
    .in("status", ["ok", "cached"])
    .gte("created_at", monthStart);
  return count ?? 0;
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
