/**
 * Etapa 61 — Renovação automática de tokens OAuth.
 * Cada provedor tem seu próprio fluxo (endpoint, formato do corpo e campos de resposta).
 * Controle de concorrência por "lease" no banco (cf_oauth_tokens.refresh_lease_until),
 * backoff progressivo, histórico em cf_oauth_refresh_logs e notificação ao administrador
 * quando o refresh token é revogado/expirado (needs_reauth).
 * Nunca simula renovação: só marca como renovado após resposta real do provedor.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { openIntegration, sealIntegration } from "../../integration-secrets.server";
import { sanitizeErrorText } from "../health-utils";

export interface OAuthProviderFlow {
  key: string;
  label: string;
  tokenUrl: string;
  /** Como o client se autentica: corpo (client_id/client_secret) ou Basic Auth. */
  clientAuth: "body" | "basic";
  scope: string;
  /** Campos extras exigidos no corpo da renovação. */
  extraBody?: Record<string, string>;
  /** Nome do campo do refresh token na resposta (alguns provedores não rotacionam). */
  rotatesRefreshToken: boolean;
}

export const OAUTH_FLOWS: Record<string, OAuthProviderFlow> = {
  google: {
    key: "google",
    label: "Google Workspace",
    tokenUrl: "https://oauth2.googleapis.com/token",
    clientAuth: "body",
    scope: "https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/spreadsheets",
    rotatesRefreshToken: false,
  },
  microsoft: {
    key: "microsoft",
    label: "Microsoft 365",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    clientAuth: "body",
    scope: "offline_access Calendars.ReadWrite Mail.Send",
    rotatesRefreshToken: true,
  },
  conta_azul: {
    key: "conta_azul",
    label: "Conta Azul",
    tokenUrl: "https://auth.contaazul.com/oauth2/token",
    clientAuth: "basic",
    scope: "openid profile aws.cognito.signin.user.admin",
    rotatesRefreshToken: true,
  },
  bling: {
    key: "bling",
    label: "Bling",
    tokenUrl: "https://www.bling.com.br/Api/v3/oauth/token",
    clientAuth: "basic",
    scope: "",
    rotatesRefreshToken: true,
  },
  rd_station: {
    key: "rd_station",
    label: "RD Station",
    tokenUrl: "https://api.rd.services/auth/token",
    clientAuth: "body",
    scope: "",
    rotatesRefreshToken: true,
  },
  pipedrive: {
    key: "pipedrive",
    label: "Pipedrive",
    tokenUrl: "https://oauth.pipedrive.com/oauth/token",
    clientAuth: "basic",
    scope: "",
    rotatesRefreshToken: true,
  },
  hubspot: {
    key: "hubspot",
    label: "HubSpot",
    tokenUrl: "https://api.hubapi.com/oauth/v1/token",
    clientAuth: "body",
    scope: "",
    rotatesRefreshToken: true,
  },
};

export interface OAuthTokenRow {
  id: string;
  workspace_id: string;
  provider: string;
  connection_ref: string;
  access_token_ciphertext: string;
  refresh_token_ciphertext: string;
  token_type: string;
  scope: string;
  expires_at: string | null;
  refresh_lease_until: string | null;
  refresh_attempts: number;
  next_refresh_at: string | null;
  last_refresh_at: string | null;
  last_refresh_error: string;
  needs_reauth: boolean;
  status: string;
}

const LEASE_SECONDS = 90;
const EARLY_REFRESH_MINUTES = 10;
const MAX_BACKOFF_MINUTES = 240;

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

async function readSealed(sealed: unknown): Promise<Record<string, string>> {
  const raw = str(sealed);
  if (!raw) return {};
  try {
    return JSON.parse(await openIntegration(raw)) as Record<string, string>;
  } catch {
    return {};
  }
}

async function logRefresh(
  admin: SupabaseClient,
  row: Pick<OAuthTokenRow, "workspace_id" | "provider" | "connection_ref">,
  outcome: "success" | "failed" | "skipped" | "reauth_required",
  attempt: number,
  httpStatus: number | null,
  message: string,
  expiresAt: string | null,
) {
  await admin.from("cf_oauth_refresh_logs").insert({
    workspace_id: row.workspace_id,
    provider: row.provider,
    connection_ref: row.connection_ref,
    outcome,
    attempt,
    http_status: httpStatus,
    message: message.slice(0, 400),
    expires_at: expiresAt,
  });
}

/**
 * Notifica os administradores da empresa quando é necessária nova autorização OAuth.
 * A Central de Notificações deriva o aviso de cf_oauth_tokens (needs_reauth = true);
 * aqui registramos também o evento operacional e o histórico da conexão.
 */
async function notifyReauth(admin: SupabaseClient, row: OAuthTokenRow, reason: string) {
  const flow = OAUTH_FLOWS[row.provider];
  const body = `A autorização OAuth de ${flow?.label ?? row.provider} expirou ou foi revogada (${reason}). Reconecte a integração para retomar a sincronização.`;
  await admin.from("cf_integration_connection_events").insert({
    workspace_id: row.workspace_id,
    provider: row.provider,
    event_type: "auth",
    ok: false,
    message: body.slice(0, 400),
    metadata: { connection_ref: row.connection_ref, reason },
  });
  const { recordOpsEvent } = await import("../ops.server");
  await recordOpsEvent(admin, {
    workspaceId: row.workspace_id,
    category: "integration",
    severity: "warn",
    source: "oauth.refresh",
    message: body,
    context: { provider: row.provider, connection_ref: row.connection_ref },
    dedupeKey: `oauth_reauth_${row.workspace_id}_${row.provider}_${row.connection_ref}`,
  });
}

/** Salva/atualiza os tokens de uma conexão OAuth (sempre cifrados). */
export async function upsertOAuthTokens(params: {
  admin: SupabaseClient;
  workspaceId: string;
  provider: string;
  connectionRef?: string;
  accessToken: string;
  refreshToken?: string;
  tokenType?: string;
  scope?: string;
  expiresAt?: string | null;
}): Promise<OAuthTokenRow | null> {
  const { admin, workspaceId, provider } = params;
  const ref = params.connectionRef ?? "";
  const now = new Date();
  const expiresAt = params.expiresAt ?? null;
  const nextRefresh = expiresAt
    ? new Date(new Date(expiresAt).getTime() - EARLY_REFRESH_MINUTES * 60_000).toISOString()
    : null;
  const patch: Record<string, unknown> = {
    workspace_id: workspaceId,
    provider,
    connection_ref: ref,
    access_token_ciphertext: params.accessToken ? await sealIntegration(params.accessToken) : "",
    token_type: params.tokenType ?? "Bearer",
    scope: params.scope ?? "",
    expires_at: expiresAt,
    next_refresh_at: nextRefresh,
    refresh_attempts: 0,
    last_refresh_error: "",
    needs_reauth: false,
    status: "active",
    updated_at: now.toISOString(),
  };
  if (params.refreshToken) patch["refresh_token_ciphertext"] = await sealIntegration(params.refreshToken);
  const { data, error } = await admin
    .from("cf_oauth_tokens")
    .upsert(patch, { onConflict: "workspace_id,provider,connection_ref" })
    .select("*")
    .single();
  if (error || !data) return null;
  return data as OAuthTokenRow;
}

/** Retorna o access token válido, renovando antecipadamente quando necessário. */
export async function getValidAccessToken(params: {
  admin: SupabaseClient;
  workspaceId: string;
  provider: string;
  connectionRef?: string;
}): Promise<{ token: string; refreshed: boolean; needsReauth: boolean; error: string }> {
  const { admin, workspaceId, provider } = params;
  const ref = params.connectionRef ?? "";
  const { data } = await admin
    .from("cf_oauth_tokens")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("provider", provider)
    .eq("connection_ref", ref)
    .maybeSingle();
  if (!data) return { token: "", refreshed: false, needsReauth: false, error: "Conexão OAuth não encontrada." };
  const row = data as OAuthTokenRow;
  if (row.needs_reauth || row.status === "revoked") {
    return { token: "", refreshed: false, needsReauth: true, error: row.last_refresh_error || "Reconexão necessária." };
  }
  const now = Date.now();
  const expiresMs = row.expires_at ? new Date(row.expires_at).getTime() : 0;
  const stillValid = expiresMs > now + EARLY_REFRESH_MINUTES * 60_000;
  if (stillValid) {
    const token = await openIntegration(row.access_token_ciphertext).catch(() => "");
    return { token, refreshed: false, needsReauth: false, error: token ? "" : "Token ilegível." };
  }
  const res = await refreshOAuthToken({ admin, row });
  return { token: res.token, refreshed: res.refreshed, needsReauth: res.needsReauth, error: res.error };
}

/**
 * Renova o token usando Refresh Token com trava de concorrência.
 * Se outra execução já estiver renovando (lease ativo), aguarda e relê o token.
 */
export async function refreshOAuthToken(params: {
  admin: SupabaseClient;
  row: OAuthTokenRow;
}): Promise<{ token: string; refreshed: boolean; needsReauth: boolean; error: string }> {
  const { admin, row } = params;
  const flow = OAUTH_FLOWS[row.provider];
  if (!flow) return { token: "", refreshed: false, needsReauth: false, error: "Provedor sem fluxo OAuth suportado." };

  const nowIso = new Date().toISOString();
  const leaseUntil = new Date(Date.now() + LEASE_SECONDS * 1000).toISOString();
  // Trava atômica: só assume a renovação se o lease estiver livre ou vencido.
  const { data: claimed } = await admin
    .from("cf_oauth_tokens")
    .update({ refresh_lease_until: leaseUntil, updated_at: nowIso })
    .eq("id", row.id)
    .or(`refresh_lease_until.is.null,refresh_lease_until.lt.${nowIso}`)
    .select("*")
    .maybeSingle();
  if (!claimed) {
    // Outra execução está renovando: relê o token após breve espera.
    await new Promise((r) => setTimeout(r, 1200));
    const { data: fresh } = await admin.from("cf_oauth_tokens").select("*").eq("id", row.id).maybeSingle();
    const freshRow = fresh as OAuthTokenRow | null;
    if (freshRow && freshRow.expires_at && new Date(freshRow.expires_at).getTime() > Date.now() + 60_000) {
      const token = await openIntegration(freshRow.access_token_ciphertext).catch(() => "");
      return { token, refreshed: false, needsReauth: false, error: "" };
    }
    await logRefresh(admin, row, "skipped", row.refresh_attempts, null, "Renovação em andamento por outra execução.", row.expires_at);
    return { token: "", refreshed: false, needsReauth: false, error: "Renovação em andamento." };
  }

  const current = claimed as OAuthTokenRow;
  const refreshToken = await openIntegration(current.refresh_token_ciphertext).catch(() => "");
  if (!refreshToken) {
    await admin
      .from("cf_oauth_tokens")
      .update({ refresh_lease_until: null, needs_reauth: true, status: "needs_reauth", last_refresh_error: "Refresh token ausente.", updated_at: nowIso })
      .eq("id", row.id);
    await logRefresh(admin, row, "reauth_required", current.refresh_attempts + 1, null, "Refresh token ausente.", null);
    await notifyReauth(admin, row, "refresh token ausente");
    return { token: "", refreshed: false, needsReauth: true, error: "Refresh token ausente." };
  }

  // Credenciais do cliente OAuth ficam na tabela de origem (hub/erp) — nunca duplicadas aqui.
  const clientCreds = await loadClientCredentials(admin, row);
  if (!clientCreds.client_id || !clientCreds.client_secret) {
    await admin.from("cf_oauth_tokens").update({ refresh_lease_until: null, updated_at: nowIso }).eq("id", row.id);
    await logRefresh(admin, row, "failed", current.refresh_attempts + 1, null, "Client ID/Secret ausentes.", null);
    return { token: "", refreshed: false, needsReauth: false, error: "Client ID/Secret ausentes." };
  }

  const body = new URLSearchParams();
  body.set("grant_type", "refresh_token");
  body.set("refresh_token", refreshToken);
  if (flow.scope) body.set("scope", flow.scope);
  for (const [k, v] of Object.entries(flow.extraBody ?? {})) body.set(k, v);
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };
  if (flow.clientAuth === "basic") {
    headers["Authorization"] = `Basic ${btoa(`${clientCreds.client_id}:${clientCreds.client_secret}`)}`;
  } else {
    body.set("client_id", clientCreds.client_id);
    body.set("client_secret", clientCreds.client_secret);
  }

  let httpStatus = 0;
  let payload: Record<string, unknown> = {};
  let netError = "";
  try {
    const resp = await fetch(flow.tokenUrl, { method: "POST", headers, body: body.toString(), signal: AbortSignal.timeout(15_000) });
    httpStatus = resp.status;
    const text = await resp.text();
    try {
      payload = JSON.parse(text) as Record<string, unknown>;
    } catch {
      payload = { raw: text.slice(0, 200) };
    }
  } catch (err) {
    netError = sanitizeErrorText(err instanceof Error ? err.message : "Falha de rede");
  }

  const accessToken = str(payload["access_token"]);
  if (httpStatus >= 200 && httpStatus < 300 && accessToken) {
    const expiresIn = Number(payload["expires_in"] ?? 3600);
    const expiresAt = new Date(Date.now() + (Number.isFinite(expiresIn) ? expiresIn : 3600) * 1000).toISOString();
    const nextRefresh = new Date(new Date(expiresAt).getTime() - EARLY_REFRESH_MINUTES * 60_000).toISOString();
    const newRefresh = flow.rotatesRefreshToken ? str(payload["refresh_token"]) || refreshToken : refreshToken;
    await admin
      .from("cf_oauth_tokens")
      .update({
        access_token_ciphertext: await sealIntegration(accessToken),
        refresh_token_ciphertext: await sealIntegration(newRefresh),
        token_type: str(payload["token_type"]) || "Bearer",
        scope: str(payload["scope"]) || current.scope,
        expires_at: expiresAt,
        next_refresh_at: nextRefresh,
        refresh_lease_until: null,
        refresh_attempts: 0,
        last_refresh_at: nowIso,
        last_refresh_error: "",
        needs_reauth: false,
        status: "active",
        updated_at: nowIso,
      })
      .eq("id", row.id);
    await logRefresh(admin, row, "success", current.refresh_attempts + 1, httpStatus, "Token renovado.", expiresAt);
    return { token: accessToken, refreshed: true, needsReauth: false, error: "" };
  }

  const errCode = str(payload["error"]);
  const errDesc = str(payload["error_description"]) || str(payload["error_message"]) || netError || `HTTP ${httpStatus}`;
  const revoked = ["invalid_grant", "invalid_token", "unauthorized_client", "access_denied"].includes(errCode) || httpStatus === 400 || httpStatus === 401;
  const attempts = current.refresh_attempts + 1;
  if (revoked) {
    await admin
      .from("cf_oauth_tokens")
      .update({
        refresh_lease_until: null,
        refresh_attempts: attempts,
        needs_reauth: true,
        status: "needs_reauth",
        last_refresh_error: errDesc.slice(0, 400),
        updated_at: nowIso,
      })
      .eq("id", row.id);
    await logRefresh(admin, row, "reauth_required", attempts, httpStatus || null, errDesc, null);
    await notifyReauth(admin, row, errDesc);
    return { token: "", refreshed: false, needsReauth: true, error: errDesc };
  }
  // Falha transitória: backoff progressivo (2, 4, 8... minutos, limitado a 4h).
  const backoffMinutes = Math.min(MAX_BACKOFF_MINUTES, 2 ** Math.min(attempts, 7));
  const nextAttempt = new Date(Date.now() + backoffMinutes * 60_000).toISOString();
  await admin
    .from("cf_oauth_tokens")
    .update({
      refresh_lease_until: null,
      refresh_attempts: attempts,
      next_refresh_at: nextAttempt,
      last_refresh_error: errDesc.slice(0, 400),
      updated_at: nowIso,
    })
    .eq("id", row.id);
  await logRefresh(admin, row, "failed", attempts, httpStatus || null, errDesc, null);
  return { token: "", refreshed: false, needsReauth: false, error: errDesc };
}

/** Busca client_id/client_secret na tabela de origem (hub ou ERP). */
async function loadClientCredentials(admin: SupabaseClient, row: OAuthTokenRow): Promise<{ client_id: string; client_secret: string }> {
  // O hub usa chaves como google_calendar/google_sheets/outlook_calendar; o ERP usa o próprio nome.
  const hubAliases: Record<string, string[]> = {
    google: ["google_calendar", "google_sheets"],
    microsoft: ["outlook_calendar"],
  };
  const hubProviders = hubAliases[row.provider] ?? [row.provider];
  let creds: Record<string, string> = {};
  for (const p of hubProviders) {
    const { data: hub } = await admin
      .from("cf_integration_connections")
      .select("credentials_ciphertext")
      .eq("workspace_id", row.workspace_id)
      .eq("provider", p)
      .maybeSingle();
    const c = await readSealed(hub?.["credentials_ciphertext"]);
    if (c.client_id && c.client_secret) {
      creds = c;
      break;
    }
  }
  if (!creds.client_id) {
    const { data: erp } = await admin
      .from("cf_erp_connections")
      .select("credentials_ciphertext")
      .eq("workspace_id", row.workspace_id)
      .eq("provider", row.provider)
      .maybeSingle();
    creds = await readSealed(erp?.["credentials_ciphertext"]);
  }
  return { client_id: str(creds.client_id), client_secret: str(creds.client_secret) };
}

/** Processa todas as renovações vencidas de uma empresa (chamado pelo cron). */
export async function processDueOAuthRefreshes(params: {
  admin: SupabaseClient;
  workspaceId: string;
  limit?: number;
}): Promise<{ checked: number; refreshed: number; failed: number; reauth_required: number }> {
  const { admin, workspaceId } = params;
  const nowIso = new Date().toISOString();
  const { data } = await admin
    .from("cf_oauth_tokens")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .eq("needs_reauth", false)
    .lte("next_refresh_at", nowIso)
    .order("next_refresh_at", { ascending: true })
    .limit(params.limit ?? 20);
  const rows = (data ?? []) as OAuthTokenRow[];
  let refreshed = 0;
  let failed = 0;
  let reauth = 0;
  for (const row of rows) {
    const res = await refreshOAuthToken({ admin, row });
    if (res.refreshed) refreshed += 1;
    else if (res.needsReauth) reauth += 1;
    else if (res.error) failed += 1;
  }
  return { checked: rows.length, refreshed, failed, reauth_required: reauth };
}

/** Lista o estado dos tokens OAuth da empresa (sem expor segredos). */
export async function listOAuthTokens(admin: SupabaseClient, workspaceId: string) {
  const { data } = await admin
    .from("cf_oauth_tokens")
    .select("id, provider, connection_ref, token_type, scope, expires_at, next_refresh_at, last_refresh_at, last_refresh_error, needs_reauth, status, refresh_attempts, updated_at")
    .eq("workspace_id", workspaceId)
    .order("updated_at", { ascending: false });
  return (data ?? []) as Array<Record<string, unknown>>;
}

/** Reconecta (substitui tokens) sem perder configurações existentes da integração. */
export async function reconnectOAuth(params: {
  admin: SupabaseClient;
  workspaceId: string;
  provider: string;
  connectionRef?: string;
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  scope?: string;
}): Promise<OAuthTokenRow | null> {
  const expiresAt = params.expiresInSeconds ? new Date(Date.now() + params.expiresInSeconds * 1000).toISOString() : null;
  const row = await upsertOAuthTokens({
    admin: params.admin,
    workspaceId: params.workspaceId,
    provider: params.provider,
    connectionRef: params.connectionRef,
    accessToken: params.accessToken,
    refreshToken: params.refreshToken,
    expiresAt,
    scope: params.scope,
  });
  await params.admin.from("cf_integration_connection_events").insert({
    workspace_id: params.workspaceId,
    provider: params.provider,
    event_type: "reconnect",
    ok: Boolean(row),
    message: row ? "Conexão OAuth restabelecida." : "Falha ao reconectar OAuth.",
    metadata: { connection_ref: params.connectionRef ?? "" },
  });
  return row;
}
