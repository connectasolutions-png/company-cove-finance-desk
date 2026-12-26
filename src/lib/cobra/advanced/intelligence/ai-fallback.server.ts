/**
 * Etapa 61 — Provedor alternativo de IA, fallback automático e monitoramento de disponibilidade.
 * A chave do provedor alternativo é cifrada no backend (mesmo domínio do provedor principal).
 * O teste real só marca disponível após resposta HTTP bem-sucedida do provedor.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret } from "../../crypto.server";
import { sanitizeErrorText } from "../health-utils";

const SECRET_DOMAIN = "cf_ai_provider";
const PROVIDERS = ["openai", "gemini", "anthropic"] as const;
type ProviderName = (typeof PROVIDERS)[number];

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

export interface FallbackConfig {
  fallback_enabled: boolean;
  fallback_provider: string;
  fallback_model: string;
  fallback_api_key_last4: string;
  has_fallback_key: boolean;
  monthly_limit_cents: number;
}

export async function loadFallbackConfig(admin: SupabaseClient, workspaceId: string): Promise<FallbackConfig> {
  const { data } = await admin
    .from("cf_ai_provider_config")
    .select("fallback_enabled, fallback_provider, fallback_model, fallback_api_key_last4, fallback_api_key_ciphertext, monthly_limit_cents")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    fallback_enabled: row["fallback_enabled"] === true,
    fallback_provider: str(row["fallback_provider"]),
    fallback_model: str(row["fallback_model"]),
    fallback_api_key_last4: str(row["fallback_api_key_last4"]),
    has_fallback_key: Boolean(str(row["fallback_api_key_ciphertext"])),
    monthly_limit_cents: Math.round(Number(row["monthly_limit_cents"] ?? 0)),
  };
}

export async function saveFallbackConfig(params: {
  admin: SupabaseClient;
  workspaceId: string;
  userId: string;
  body: Record<string, unknown>;
}): Promise<FallbackConfig> {
  const { admin, workspaceId, body } = params;
  const provider = PROVIDERS.includes(str(body["fallback_provider"]) as ProviderName) ? str(body["fallback_provider"]) : "";
  const patch: Record<string, unknown> = {
    workspace_id: workspaceId,
    fallback_enabled: body["fallback_enabled"] === true,
    fallback_provider: provider,
    fallback_model: str(body["fallback_model"]).trim().slice(0, 80),
    monthly_limit_cents: Math.max(0, Math.round(Number(body["monthly_limit_cents"] ?? 0))),
    updated_by: params.userId,
    updated_at: new Date().toISOString(),
  };
  const rawKey = str(body["fallback_api_key"]).trim();
  if (rawKey) {
    patch["fallback_api_key_ciphertext"] = await encryptSecret(rawKey, SECRET_DOMAIN);
    patch["fallback_api_key_last4"] = rawKey.slice(-4);
  } else if (body["clear_fallback_key"] === true) {
    patch["fallback_api_key_ciphertext"] = "";
    patch["fallback_api_key_last4"] = "";
  }
  await admin.from("cf_ai_provider_config").upsert(patch, { onConflict: "workspace_id" });
  return loadFallbackConfig(admin, workspaceId);
}

export async function resolveFallbackKey(admin: SupabaseClient, workspaceId: string): Promise<string> {
  const { data } = await admin
    .from("cf_ai_provider_config")
    .select("fallback_api_key_ciphertext")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const cipher = str((data as Record<string, unknown> | null)?.["fallback_api_key_ciphertext"]);
  if (!cipher) return "";
  try {
    return await decryptSecret(cipher, SECRET_DOMAIN);
  } catch {
    return "";
  }
}

async function probeProvider(provider: string, model: string, apiKey: string): Promise<{ ok: boolean; status: number; latency: number; message: string }> {
  const started = Date.now();
  try {
    if (provider === "openai") {
      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: model || "gpt-4o-mini", messages: [{ role: "user", content: "Responda apenas: OK" }], max_tokens: 8, temperature: 0 }),
        signal: AbortSignal.timeout(15_000),
      });
      return { ok: resp.ok, status: resp.status, latency: Date.now() - started, message: resp.ok ? "Provedor alternativo respondeu." : `HTTP ${resp.status}` };
    }
    if (provider === "gemini") {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || "gemini-1.5-flash")}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: "Responda apenas: OK" }] }] }),
          signal: AbortSignal.timeout(15_000),
        },
      );
      return { ok: resp.ok, status: resp.status, latency: Date.now() - started, message: resp.ok ? "Provedor alternativo respondeu." : `HTTP ${resp.status}` };
    }
    if (provider === "anthropic") {
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
        body: JSON.stringify({ model: model || "claude-haiku-4-5", max_tokens: 8, messages: [{ role: "user", content: "Responda apenas: OK" }] }),
        signal: AbortSignal.timeout(15_000),
      });
      return { ok: resp.ok, status: resp.status, latency: Date.now() - started, message: resp.ok ? "Provedor alternativo respondeu." : `HTTP ${resp.status}` };
    }
    return { ok: false, status: 0, latency: 0, message: "Provedor alternativo não configurado." };
  } catch (err) {
    return { ok: false, status: 0, latency: Date.now() - started, message: sanitizeErrorText(err instanceof Error ? err.message : "Falha de rede") };
  }
}

export async function testFallbackProvider(params: {
  admin: SupabaseClient;
  workspaceId: string;
  userId: string;
}): Promise<{ ok: boolean; provider: string; model: string; status: number; latency_ms: number; message: string }> {
  const { admin, workspaceId } = params;
  const cfg = await loadFallbackConfig(admin, workspaceId);
  const apiKey = await resolveFallbackKey(admin, workspaceId);
  if (!cfg.fallback_provider || !apiKey) {
    return { ok: false, provider: cfg.fallback_provider, model: cfg.fallback_model, status: 0, latency_ms: 0, message: "Configure o provedor alternativo e a chave de API." };
  }
  const res = await probeProvider(cfg.fallback_provider, cfg.fallback_model, apiKey);
  await admin.from("cf_ai_provider_health").insert({
    workspace_id: workspaceId,
    provider: cfg.fallback_provider,
    model: cfg.fallback_model,
    ok: res.ok,
    http_status: res.status,
    latency_ms: res.latency,
    message: res.message.slice(0, 300),
  });
  return { ok: res.ok, provider: cfg.fallback_provider, model: cfg.fallback_model, status: res.status, latency_ms: res.latency, message: res.message };
}

/** Registra a disponibilidade do provedor principal após cada chamada. */
export async function recordProviderHealth(params: {
  admin: SupabaseClient;
  workspaceId: string;
  provider: string;
  model: string;
  ok: boolean;
  httpStatus?: number;
  latencyMs: number;
  message: string;
}): Promise<void> {
  try {
    await params.admin.from("cf_ai_provider_health").insert({
      workspace_id: params.workspaceId,
      provider: params.provider,
      model: params.model,
      ok: params.ok,
      http_status: params.httpStatus ?? null,
      latency_ms: Math.max(0, Math.round(params.latencyMs)),
      message: params.message.slice(0, 300),
    });
  } catch {
    // observabilidade best-effort
  }
}
