import { handleCorsPreflight, jsonResponse } from "../../cors.server";
import { createAdminClient } from "../../supabase.server";
import { openIntegration } from "../../integration-secrets.server";
import { sha256Hex } from "../../crypto.server";
import { sanitizeErrorText } from "../health-utils";

/**
 * Fase 56 — Webhook de entrada genérico para integrações externas.
 * Segurança: endpoint por chave, segredo HMAC-SHA256, timestamp com proteção contra replay,
 * idempotência por hash do corpo, rate limiting por endpoint, log em cf_integration_events.
 * Nenhum evento externo altera valores financeiros: apenas eventos explicitamente
 * permitidos (ping e cadastro/atualização de cliente) são processados; o restante é
 * registrado como ignorado para análise.
 */

const MAX_SKEW_SECONDS = 300;
const RATE_LIMIT_PER_MIN = 60;
const ALLOWED_EVENTS = ["ping", "client.created", "client.updated"];

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return bytesToHex(new Uint8Array(sig));
}

export async function handleIntegrationWebhook(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  if (req.method !== "POST") {
    return jsonResponse(req, { data: null, error: "Use POST para enviar eventos." }, 405);
  }
  const url = new URL(req.url);
  const endpointKey = (url.searchParams.get("key") ?? "").trim();
  if (!endpointKey) return jsonResponse(req, { data: null, error: "Endpoint não informado." }, 400);
  const admin = await createAdminClient();
  const { data: endpoint } = await admin
    .from("cf_inbound_endpoints")
    .select("id, workspace_id, provider, secret_ciphertext, allowed_events, is_active, received_count")
    .eq("endpoint_key", endpointKey)
    .maybeSingle();
  if (!endpoint || endpoint.is_active !== true) {
    return jsonResponse(req, { data: null, error: "Endpoint inválido ou desativado." }, 404);
  }
  const workspaceId = String(endpoint.workspace_id);
  const provider = String(endpoint.provider ?? "generic");

  // Rate limiting por endpoint (janela de 60 segundos).
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await admin
    .from("cf_integration_events")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("provider", provider)
    .eq("direction", "in")
    .gte("created_at", since);
  if ((count ?? 0) >= RATE_LIMIT_PER_MIN) {
    return jsonResponse(req, { data: null, error: "Limite de eventos por minuto atingido." }, 429);
  }

  const rawBody = await req.text();
  if (rawBody.length > 512_000) {
    return jsonResponse(req, { data: null, error: "Corpo do evento acima de 512 KB." }, 413);
  }
  const signature = (req.headers.get("x-cf-signature") ?? "").trim().toLowerCase();
  const timestamp = (req.headers.get("x-cf-timestamp") ?? "").trim();
  const tsNum = Number(timestamp);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!signature || !timestamp || !Number.isFinite(tsNum)) {
    return jsonResponse(req, { data: null, error: "Headers X-CF-Signature e X-CF-Timestamp são obrigatórios." }, 401);
  }
  if (Math.abs(nowSec - tsNum) > MAX_SKEW_SECONDS) {
    return jsonResponse(req, { data: null, error: "Timestamp fora da janela permitida (replay bloqueado)." }, 401);
  }
  let secret = "";
  try {
    secret = await openIntegration(String(endpoint.secret_ciphertext ?? ""));
  } catch {
    secret = "";
  }
  if (!secret) return jsonResponse(req, { data: null, error: "Segredo do endpoint indisponível." }, 500);
  const expected = await hmacHex(secret, `${timestamp}.${rawBody}`);
  if (!timingSafeEqual(expected, signature)) {
    await admin.from("cf_integration_events").insert({
      workspace_id: workspaceId,
      provider,
      event: "invalid_signature",
      direction: "in",
      status: "failed",
      error: "Assinatura HMAC inválida.",
      payload: {},
    });
    return jsonResponse(req, { data: null, error: "Assinatura inválida." }, 401);
  }

  let payload: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(rawBody) as unknown;
    payload = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : { value: parsed };
  } catch {
    return jsonResponse(req, { data: null, error: "Corpo JSON inválido." }, 400);
  }
  const event = String(payload["event"] ?? payload["type"] ?? "").trim().slice(0, 80);
  if (!event) return jsonResponse(req, { data: null, error: "Informe o campo event." }, 400);
  const allowed = Array.isArray(endpoint.allowed_events) ? (endpoint.allowed_events as string[]) : [];
  if (allowed.length > 0 && !allowed.includes(event) && !allowed.includes("*")) {
    return jsonResponse(req, { data: null, error: `Evento ${event} não permitido neste endpoint.` }, 403);
  }
  const dedupeKey = String(req.headers.get("x-cf-event-id") ?? "").trim().slice(0, 120) || (await sha256Hex(rawBody));
  const { data: existing } = await admin
    .from("cf_integration_events")
    .select("id, status")
    .eq("workspace_id", workspaceId)
    .eq("provider", provider)
    .eq("dedupe_key", dedupeKey)
    .maybeSingle();
  if (existing) {
    return jsonResponse(req, { data: { duplicate: true, event_id: existing.id, status: existing.status }, error: null });
  }

  const started = Date.now();
  let status: "processed" | "ignored" | "failed" = "ignored";
  let error = "";
  let response: Record<string, unknown> = {};
  if (!ALLOWED_EVENTS.includes(event)) {
    error = "Evento registrado, mas não altera dados financeiros automaticamente.";
  } else if (event === "ping") {
    status = "processed";
    response = { pong: true, received_at: new Date().toISOString() };
  } else {
    // client.created / client.updated — cria ou atualiza apenas o cadastro do cliente.
    const data = (payload["data"] ?? payload) as Record<string, unknown>;
    const name = String(data["name"] ?? "").trim().slice(0, 160);
    const phoneRaw = String(data["phone"] ?? data["phone_raw"] ?? "").trim().slice(0, 30);
    const phoneSanitized = phoneRaw.replace(/\D/g, "");
    if (name.length < 2 || phoneSanitized.length < 10) {
      status = "failed";
      error = "Nome e telefone válidos são obrigatórios para cadastro de cliente.";
    } else {
      const { data: existingClient } = await admin
        .from("cf_clients")
        .select("id")
        .eq("workspace_id", workspaceId)
        .eq("phone_sanitized", phoneSanitized)
        .maybeSingle();
      if (existingClient) {
        const { error: updErr } = await admin
          .from("cf_clients")
          .update({
            name,
            email: String(data["email"] ?? "").slice(0, 160),
            company_name: String(data["company_name"] ?? "").slice(0, 160),
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingClient.id)
          .eq("workspace_id", workspaceId);
        status = updErr ? "failed" : "processed";
        error = updErr ? sanitizeErrorText(updErr.message) : "";
        response = { client_id: existingClient.id, action: "updated" };
      } else {
        const { data: created, error: insErr } = await admin
          .from("cf_clients")
          .insert({
            workspace_id: workspaceId,
            name,
            email: String(data["email"] ?? "").slice(0, 160),
            phone_raw: phoneRaw,
            phone_sanitized: phoneSanitized,
            company_name: String(data["company_name"] ?? "").slice(0, 160),
            notes: `Criado via integração ${provider}`,
          })
          .select("id")
          .single();
        status = insErr ? "failed" : "processed";
        error = insErr ? sanitizeErrorText(insErr.message) : "";
        response = created ? { client_id: created.id, action: "created" } : {};
      }
    }
  }
  const { data: inserted } = await admin
    .from("cf_integration_events")
    .insert({
      workspace_id: workspaceId,
      provider,
      event,
      direction: "in",
      status,
      dedupe_key: dedupeKey,
      payload,
      response,
      attempts: 1,
      error: error.slice(0, 400),
      duration_ms: Date.now() - started,
      processed_at: status === "processed" ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  await admin
    .from("cf_inbound_endpoints")
    .update({
      last_received_at: new Date().toISOString(),
      received_count: Number(endpoint.received_count ?? 0) + 1,
      last_error: status === "failed" ? error.slice(0, 300) : "",
      updated_at: new Date().toISOString(),
    })
    .eq("id", endpoint.id);
  return jsonResponse(req, {
    data: { event_id: inserted?.id ?? null, status, detail: error || "Evento processado." },
    error: null,
  });
}
