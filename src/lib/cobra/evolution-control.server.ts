import { z } from "zod";
import { validateSafeExternalUrl } from "./validators.server";
import { ResponseError } from "./supabase.server";
export const evolutionForm = z.object({
  base_url: z.string().trim().max(500),
  selected_instance: z
    .string()
    .trim()
    .max(80)
    .regex(/^[\w.-]*$/),
  api_key: z.string().trim().max(4096).optional(),
  auth_token: z.string().trim().max(4096).optional(),
  webhook_url: z.string().trim().max(500).default(""),
  revision: z.number().int().nonnegative(),
});
export function safeEvolutionUrl(value: string) {
  const result = validateSafeExternalUrl(value);
  if (!result.valid) throw new ResponseError(result.error ?? "URL inválida.", 400);
  const url = new URL(result.normalized);
  // Credentials are never embedded in URLs. HTTPS protects the authentication header.
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.hostname.includes(":") ||
    url.hostname.startsWith("[")
  )
    throw new ResponseError("Use uma URL HTTPS pública, sem credenciais ou parâmetros.", 400);
  return result.normalized;
}
export function evolutionApiBaseUrl(value: string) {
  const url = new URL(safeEvolutionUrl(value));
  // The Manager is a web UI, not an API prefix. Preserve reverse-proxy prefixes.
  url.pathname = url.pathname.replace(/\/manager\/?$/i, "").replace(/\/+$/, "");
  return url.toString().replace(/\/+$/, "");
}
export function safeEvolutionConfig(row: Record<string, unknown> | null) {
  return {
    base_url: String(row?.base_url ?? ""),
    selected_instance: String(row?.selected_instance ?? ""),
    has_api_key: Boolean(row?.api_key_ciphertext),
    has_auth_token: Boolean(row?.auth_token_ciphertext),
    api_version: "2",
    connection_status: String(row?.connection_status ?? "not_configured"),
    last_checked_at: row?.last_checked_at ?? null,
    last_error: row?.last_error ?? null,
    webhook_url: String(row?.webhook_url ?? ""),
    revision: Number(row?.revision ?? 0),
  };
}
export async function evolutionControl(
  baseUrl: string,
  instance: string,
  credential: string,
  action: string,
) {
  const base = evolutionApiBaseUrl(baseUrl);
  if (!instance || !credential)
    throw new ResponseError("Salve o nome da instância e uma credencial antes de verificar.", 400);
  const endpoint =
    action === "qr" ? "connect" : action === "disconnect" ? "logout" : "connectionState";
  const response = await fetch(`${base}/instance/${endpoint}/${encodeURIComponent(instance)}`, {
    method: action === "disconnect" ? "DELETE" : "GET",
    redirect: "error",
    headers: { apikey: credential, Accept: "application/json" },
    signal: AbortSignal.timeout(12000),
  });
  // Do not echo provider bodies: some installations return credentials in errors.
  if (!response.ok)
    throw new ResponseError(
      `Evolution API retornou HTTP ${response.status}. Verifique URL, instância e credenciais.`,
      502,
    );
  const raw = (await response.json()) as Record<string, unknown>;
  if (action === "disconnect") {
    if (raw.error !== false || raw.status !== "SUCCESS")
      throw new ResponseError("O servidor não confirmou a desconexão.", 502);
    return { state: "close", qr_code: null };
  }
  if (action === "qr") {
    // Pairing data is intentionally returned only for this explicit administrative action.
    const code = typeof raw.code === "string" && raw.code.length <= 4096 ? raw.code : null;
    if (!code)
      throw new ResponseError(
        "Esta instalação não retornou um QR Code. Consulte o estado da instância.",
        502,
      );
    return { state: "connecting", qr_code: code };
  }
  const item = raw.instance as Record<string, unknown> | undefined;
  const state = item?.state;
  if (!["open", "close", "connecting"].includes(String(state)) || item?.instanceName !== instance)
    throw new ResponseError("O servidor retornou um estado de instância não reconhecido.", 502);
  return { state: String(state), qr_code: null };
}

/**
 * Verifica a infraestrutura central da plataforma (sem instância única): valida URL e API Key
 * consultando a lista de instâncias. As instâncias são criadas por empresa no modo plataforma.
 */
export async function evolutionPlatformProbe(baseUrl: string, credential: string) {
  const base = evolutionApiBaseUrl(baseUrl);
  if (!credential)
    throw new ResponseError("Salve a API Key da Evolution API central antes de verificar.", 400);
  const response = await fetch(`${base}/instance/fetchInstances`, {
    method: "GET",
    redirect: "error",
    headers: { apikey: credential, Accept: "application/json" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok)
    throw new ResponseError(
      `Evolution API retornou HTTP ${response.status}. Verifique URL e API Key da infraestrutura central.`,
      502,
    );
  const raw = (await response.json().catch(() => null)) as unknown;
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as Record<string, unknown> | null)?.["instances"])
      ? ((raw as Record<string, unknown>)["instances"] as unknown[])
      : [];
  return { state: "open", qr_code: null, instances: list.length };
}
