import type { SupabaseClient } from "@supabase/supabase-js";
import { evolutionApiBaseUrl } from "./evolution-control.server";
import { openIntegration } from "./integration-secrets.server";
import { ResponseError } from "./supabase.server";
// Etapa 32 — a origem do callback vem da configuração pública (PUBLIC_APP_URL / VITE_SITE_URL),
// nunca de um endereço fixo. Sem origem pública configurada, a instalação é recusada.
function resolveCallbackOrigin(requestOrigin?: string): string {
  const candidates = [
    typeof process !== "undefined" ? process.env?.["PUBLIC_APP_URL"] : undefined,
    typeof process !== "undefined" ? process.env?.["VITE_SITE_URL"] : undefined,
    requestOrigin,
  ];
  for (const candidate of candidates) {
    const clean = String(candidate ?? "").trim().replace(/\/+$/, "");
    if (!clean) continue;
    try {
      const parsed = new URL(clean);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.origin;
    } catch {
      // tenta o próximo candidato
    }
  }
  return "";
}
export async function installEvolutionWebhook(
  admin: SupabaseClient,
  workspaceId: string,
  requestOrigin?: string,
) {
  const callbackOrigin = resolveCallbackOrigin(requestOrigin);
  if (!callbackOrigin)
    throw new ResponseError(
      "Endereço público não configurado (PUBLIC_APP_URL). Configure a variável antes de instalar o webhook.",
      400,
    );
  const [config, company] = await Promise.all([
    admin
      .from("cf_evolution_config")
      .select("base_url,selected_instance,auth_token_ciphertext,api_key_ciphertext")
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    admin.from("cf_workspaces").select("slug,webhook_secret").eq("id", workspaceId).maybeSingle(),
  ]);
  if (config.error || company.error || !company.data)
    throw new ResponseError("Configuração da empresa não encontrada.", 400);
  const c = config.data;
  let base = "";
  let credential = "";
  let instance = "";
  let events = ["MESSAGES_UPSERT"];
  if (c?.base_url && c?.selected_instance && (c.auth_token_ciphertext || c.api_key_ciphertext)) {
    base = evolutionApiBaseUrl(c.base_url);
    credential = await openIntegration(String(c.auth_token_ciphertext || c.api_key_ciphertext));
    instance = String(c.selected_instance);
  } else {
    // Etapa 67 — empresa cliente de comprador White Label (modo plataforma ou Evolution própria):
    // instala o webhook na instância lógica exclusiva da empresa, com eventos de conexão.
    const { loadEvolutionCredentials } = await import("./evolution.server");
    const creds = await loadEvolutionCredentials(admin, workspaceId).catch(() => null);
    if (!creds)
      throw new ResponseError(
        "Salve a credencial e a instância primeiro (ou configure a Evolution API do parceiro).",
        400,
      );
    base = creds.baseUrl;
    credential = creds.apiKey;
    instance = creds.selectedInstance;
    events = ["MESSAGES_UPSERT", "CONNECTION_UPDATE", "QRCODE_UPDATED"];
  }
  if (!credential || !instance)
    throw new ResponseError("Salve a credencial e a instância primeiro.", 400);
  const callback = new URL("/api/public/cf-webhook-evo", callbackOrigin);
  callback.searchParams.set("tenant", company.data.slug);
  callback.searchParams.set("secret", company.data.webhook_secret);
  const response = await fetch(`${base}/webhook/set/${encodeURIComponent(instance)}`, {
    method: "POST",
    redirect: "error",
    headers: { apikey: credential, "Content-Type": "application/json" },
    body: JSON.stringify({
      enabled: true,
      url: callback.toString(),
      webhookByEvents: false,
      webhookBase64: false,
      events,
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok)
    throw new ResponseError(
      `Evolution API retornou HTTP ${response.status} ao configurar o webhook.`,
      502,
    );
  const raw = await response.json();
  const saved = raw.webhook ?? raw;
  if (
    saved.enabled !== true ||
    saved.url !== callback.toString() ||
    !Array.isArray(saved.events) ||
    !saved.events.includes("MESSAGES_UPSERT")
  )
    throw new ResponseError("O servidor não confirmou a configuração do webhook.", 502);
  // Never return the provider response or authenticated callback URL.
  return { configured: true };
}
