import type { SupabaseClient } from "@supabase/supabase-js";
import { evolutionApiBaseUrl } from "./evolution-control.server";
import { openIntegration } from "./integration-secrets.server";
import { ResponseError } from "./supabase.server";
const callbackOrigin = "https://project--4c418358-5c00-42fc-8911-45a03fd11d02.lovable.app";
export async function installEvolutionWebhook(admin: SupabaseClient, workspaceId: string) {
  const [config, company] = await Promise.all([
    admin
      .from("cf_evolution_config")
      .select("base_url,selected_instance,auth_token_ciphertext,api_key_ciphertext")
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    admin.from("cf_workspaces").select("slug,webhook_secret").eq("id", workspaceId).maybeSingle(),
  ]);
  if (config.error || company.error || !config.data || !company.data)
    throw new ResponseError("Configuração da empresa não encontrada.", 400);
  const c = config.data;
  const base = evolutionApiBaseUrl(c.base_url);
  const credential = await openIntegration(String(c.auth_token_ciphertext || c.api_key_ciphertext));
  if (!credential || !c.selected_instance)
    throw new ResponseError("Salve a credencial e a instância primeiro.", 400);
  const callback = new URL("/api/public/cf-webhook-evo", callbackOrigin);
  callback.searchParams.set("tenant", company.data.slug);
  callback.searchParams.set("secret", company.data.webhook_secret);
  const response = await fetch(`${base}/webhook/set/${encodeURIComponent(c.selected_instance)}`, {
    method: "POST",
    redirect: "error",
    headers: { apikey: credential, "Content-Type": "application/json" },
    body: JSON.stringify({
      enabled: true,
      url: callback.toString(),
      webhookByEvents: false,
      webhookBase64: false,
      events: ["MESSAGES_UPSERT"],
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
