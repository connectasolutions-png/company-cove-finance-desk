/**
 * Etapa 67 — Evolution API própria por comprador White Label.
 * Cada parceiro configura a sua própria infraestrutura Evolution API (URL + API Key cifrada).
 * As credenciais nunca saem do backend; cada empresa cliente recebe uma instância lógica
 * exclusiva, com isolamento por workspace e por parceiro.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { openIntegration, sealIntegration } from "../integration-secrets.server";
import { ResponseError } from "../supabase.server";
import {
  buildInstanceName,
  extractPhoneNumber,
  extractQrCode,
  mapEvolutionState,
  normalizeEvolutionMode,
  validateEvolutionBaseUrl,
  withinInstanceLimit,
  type EvolutionMode,
  type InstanceStatus,
} from "./evolution-wl-rules";

export interface PartnerEvolutionConfigSafe {
  partner_id: string;
  mode: EvolutionMode;
  base_url: string;
  has_api_key: boolean;
  webhook_url: string;
  connection_status: string;
  last_checked_at: string | null;
  last_error: string;
  max_instances: number;
  max_messages_month: number;
  allow_client_own_number: boolean;
  active: boolean;
  revision: number;
}

export interface PartnerEvolutionCredentials {
  mode: EvolutionMode;
  baseUrl: string;
  apiKey: string;
  partnerId: string;
}

function safeConfig(row: Record<string, unknown> | null, partnerId: string): PartnerEvolutionConfigSafe {
  return {
    partner_id: partnerId,
    mode: normalizeEvolutionMode(row?.["mode"]),
    base_url: String(row?.["base_url"] ?? ""),
    has_api_key: Boolean(row?.["api_key_ciphertext"]),
    webhook_url: String(row?.["webhook_url"] ?? ""),
    connection_status: String(row?.["connection_status"] ?? "not_configured"),
    last_checked_at: row?.["last_checked_at"] ? String(row["last_checked_at"]) : null,
    last_error: String(row?.["last_error"] ?? ""),
    max_instances: Number(row?.["max_instances"] ?? 0),
    max_messages_month: Number(row?.["max_messages_month"] ?? 0),
    allow_client_own_number: row?.["allow_client_own_number"] === true,
    active: row?.["active"] !== false,
    revision: Number(row?.["revision"] ?? 0),
  };
}

export async function loadPartnerEvolutionConfig(
  admin: SupabaseClient,
  partnerId: string,
): Promise<PartnerEvolutionConfigSafe> {
  const { data, error } = await admin
    .from("cf_partner_evolution_config")
    .select("*")
    .eq("partner_id", partnerId)
    .maybeSingle();
  if (error) throw new ResponseError("Não foi possível carregar a configuração Evolution do parceiro.", 500);
  return safeConfig((data ?? null) as Record<string, unknown> | null, partnerId);
}

/** Credenciais efetivas do parceiro: própria (own) ou infraestrutura central da plataforma. */
export async function resolvePartnerEvolutionCredentials(
  admin: SupabaseClient,
  partnerId: string,
): Promise<PartnerEvolutionCredentials | null> {
  const { data } = await admin
    .from("cf_partner_evolution_config")
    .select("*")
    .eq("partner_id", partnerId)
    .maybeSingle();
  const row = (data ?? null) as Record<string, unknown> | null;
  if (row && row["active"] === false) return null;
  const mode = normalizeEvolutionMode(row?.["mode"]);
  if (mode === "own") {
    const urlCheck = validateEvolutionBaseUrl(row?.["base_url"]);
    if (!urlCheck.valid) return null;
    let apiKey = "";
    try {
      apiKey = await openIntegration(String(row?.["api_key_ciphertext"] ?? ""));
    } catch {
      return null;
    }
    if (!apiKey) return null;
    return { mode: "own", baseUrl: urlCheck.normalized, apiKey, partnerId };
  }
  // Modo plataforma (padrão): usa a infraestrutura central configurada pelo administrador principal.
  const central = await loadCentralEvolutionCredentials(admin);
  if (!central) return null;
  return { mode: "platform", baseUrl: central.baseUrl, apiKey: central.apiKey, partnerId };
}

/** Credenciais fixadas por secrets do servidor (EVOLUTION_API_URL / EVOLUTION_API_KEY). */
function envCentralEvolution(): { baseUrl: string; apiKey: string } | null {
  if (typeof process === "undefined") return null;
  const rawUrl = String(
    process.env["EVOLUTION_API_URL"] ?? process.env["EVOLUTION_BASE_URL"] ?? "",
  ).trim();
  const apiKey = String(
    process.env["EVOLUTION_API_KEY"] ?? process.env["EVOLUTION_APIKEY"] ?? "",
  ).trim();
  if (!rawUrl || !apiKey) return null;
  const check = validateEvolutionBaseUrl(rawUrl);
  if (!check.valid) return null;
  return { baseUrl: check.normalized, apiKey };
}

/**
 * Credenciais da Evolution API central da plataforma.
 * Prioridade: configuração cifrada salva pelo administrador principal em
 * cf_platform_evolution_config (id = 'global'); se ausente, usa os secrets fixados
 * EVOLUTION_API_URL / EVOLUTION_API_KEY. Nunca é exposta ao frontend.
 */
export async function loadCentralEvolutionCredentials(
  admin: SupabaseClient,
): Promise<{ baseUrl: string; apiKey: string } | null> {
  const { data: globalRow } = await admin
    .from("cf_platform_evolution_config")
    .select("base_url, api_key_ciphertext, auth_token_ciphertext")
    .eq("id", "global")
    .maybeSingle();
  const g = (globalRow ?? null) as Record<string, unknown> | null;
  const urlCheck = validateEvolutionBaseUrl(g?.["base_url"]);
  if (urlCheck.valid) {
    try {
      const apiKey = await openIntegration(
        String(g?.["api_key_ciphertext"] || g?.["auth_token_ciphertext"] || ""),
      );
      if (apiKey) return { baseUrl: urlCheck.normalized, apiKey };
    } catch {
      /* credencial do banco indisponível: tenta os secrets fixados */
    }
  }
  return envCentralEvolution();
}

/** Indica se a infraestrutura central está pronta para uso no modo plataforma. */
export async function centralEvolutionAvailable(admin: SupabaseClient): Promise<boolean> {
  return Boolean(await loadCentralEvolutionCredentials(admin));
}

export async function savePartnerEvolutionConfig(
  admin: SupabaseClient,
  partnerId: string,
  userId: string,
  body: Record<string, unknown>,
): Promise<PartnerEvolutionConfigSafe> {
  const { data: existing } = await admin
    .from("cf_partner_evolution_config")
    .select("*")
    .eq("partner_id", partnerId)
    .maybeSingle();
  const current = (existing ?? null) as Record<string, unknown> | null;
  const revision = Number(current?.["revision"] ?? 0);
  if (body["revision"] !== undefined && Number(body["revision"]) !== revision) {
    throw new ResponseError("A configuração mudou. Atualize a página antes de salvar.", 409);
  }
  const mode = normalizeEvolutionMode(body["mode"] ?? current?.["mode"]);
  let baseUrl = String(body["base_url"] ?? current?.["base_url"] ?? "").trim();
  if (mode === "own") {
    const check = validateEvolutionBaseUrl(baseUrl);
    if (!check.valid) throw new ResponseError(check.error ?? "URL inválida.", 400);
    baseUrl = check.normalized;
  }
  const values: Record<string, unknown> = {
    partner_id: partnerId,
    mode,
    base_url: baseUrl,
    api_key_ciphertext: current?.["api_key_ciphertext"] ?? "",
    webhook_url: String(body["webhook_url"] ?? current?.["webhook_url"] ?? "").trim().slice(0, 500),
    max_instances: Math.max(0, Math.round(Number(body["max_instances"] ?? current?.["max_instances"] ?? 0))),
    max_messages_month: Math.max(
      0,
      Math.round(Number(body["max_messages_month"] ?? current?.["max_messages_month"] ?? 0)),
    ),
    allow_client_own_number:
      typeof body["allow_client_own_number"] === "boolean"
        ? body["allow_client_own_number"]
        : current?.["allow_client_own_number"] === true,
    active: typeof body["active"] === "boolean" ? body["active"] : current?.["active"] !== false,
    updated_by: userId,
    updated_at: new Date().toISOString(),
    revision: revision + 1,
  };
  const apiKeyInput = body["api_key"];
  if (apiKeyInput !== undefined) {
    if (typeof apiKeyInput !== "string" || apiKeyInput.length > 4096) {
      throw new ResponseError("Confira a API Key informada.", 400);
    }
    if (apiKeyInput.trim()) values["api_key_ciphertext"] = await sealIntegration(apiKeyInput.trim());
  }
  if (mode === "own" && !values["api_key_ciphertext"]) {
    throw new ResponseError("Informe a API Key da sua Evolution API.", 400);
  }
  const changed =
    values["mode"] !== current?.["mode"] ||
    values["base_url"] !== current?.["base_url"] ||
    values["api_key_ciphertext"] !== current?.["api_key_ciphertext"];
  values["connection_status"] = changed ? "not_verified" : (current?.["connection_status"] ?? "not_verified");
  values["last_checked_at"] = changed ? null : (current?.["last_checked_at"] ?? null);
  values["last_error"] = changed ? "" : (current?.["last_error"] ?? "");

  const result = current
    ? await admin
        .from("cf_partner_evolution_config")
        .update(values)
        .eq("partner_id", partnerId)
        .eq("revision", revision)
        .select("*")
        .maybeSingle()
    : await admin.from("cf_partner_evolution_config").insert(values).select("*").maybeSingle();
  if (result.error || !result.data) {
    throw new ResponseError(
      result.error?.code === "23505"
        ? "A configuração mudou. Atualize antes de salvar."
        : "Não foi possível salvar a configuração Evolution do parceiro.",
      result.error?.code === "23505" ? 409 : 500,
    );
  }
  return safeConfig(result.data as Record<string, unknown>, partnerId);
}

async function evolutionFetch(
  baseUrl: string,
  apiKey: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<{ ok: boolean; status: number; json: Record<string, unknown> | null }> {
  const resp = await fetch(`${baseUrl}${path}`, {
    method: init.method ?? "GET",
    redirect: "error",
    headers: {
      apikey: apiKey,
      Accept: "application/json",
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(12_000),
  });
  const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
  return { ok: resp.ok, status: resp.status, json };
}

export async function testPartnerEvolutionConnection(
  admin: SupabaseClient,
  partnerId: string,
): Promise<{ ok: boolean; status: string; instances: number; error?: string }> {
  const creds = await resolvePartnerEvolutionCredentials(admin, partnerId);
  if (!creds) {
    return { ok: false, status: "not_configured", instances: 0, error: "Configure a URL e a API Key da Evolution API." };
  }
  try {
    const res = await evolutionFetch(creds.baseUrl, creds.apiKey, "/instance/fetchInstances");
    const list = Array.isArray(res.json) ? res.json : Array.isArray(res.json?.["instances"]) ? (res.json?.["instances"] as unknown[]) : [];
    const ok = res.ok;
    await admin
      .from("cf_partner_evolution_config")
      .update({
        connection_status: ok ? "connected" : "error",
        last_checked_at: new Date().toISOString(),
        last_error: ok ? "" : `Evolution API retornou HTTP ${res.status}.`,
        updated_at: new Date().toISOString(),
      })
      .eq("partner_id", partnerId);
    return {
      ok,
      status: ok ? "connected" : "error",
      instances: list.length,
      error: ok ? undefined : `Evolution API retornou HTTP ${res.status}. Verifique URL e API Key.`,
    };
  } catch {
    await admin
      .from("cf_partner_evolution_config")
      .update({
        connection_status: "error",
        last_checked_at: new Date().toISOString(),
        last_error: "Falha de rede ao conectar na Evolution API.",
        updated_at: new Date().toISOString(),
      })
      .eq("partner_id", partnerId);
    return { ok: false, status: "error", instances: 0, error: "Falha de rede ao conectar na Evolution API." };
  }
}

export interface PartnerInstanceRow {
  id: string;
  workspace_id: string;
  workspace_name: string;
  instance_name: string;
  status: InstanceStatus;
  phone_number: string;
  profile_name: string;
  connected_at: string | null;
  last_seen_at: string | null;
  last_error: string;
  suspended: boolean;
}

export async function listPartnerInstances(
  admin: SupabaseClient,
  partnerId: string,
): Promise<PartnerInstanceRow[]> {
  const { data: links } = await admin
    .from("cf_partner_workspaces")
    .select("workspace_id")
    .eq("partner_id", partnerId);
  const wsIds = (links ?? []).map((l) => String(l.workspace_id));
  if (!wsIds.length) return [];
  const [instRes, wsRes] = await Promise.all([
    admin
      .from("cf_evolution_instances")
      .select("*")
      .in("workspace_id", wsIds)
      .order("created_at", { ascending: false }),
    admin.from("cf_workspaces").select("id, name").in("id", wsIds),
  ]);
  const wsMap = new Map((wsRes.data ?? []).map((w) => [String(w.id), String(w.name ?? "")]));
  return ((instRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row["id"]),
    workspace_id: String(row["workspace_id"]),
    workspace_name: wsMap.get(String(row["workspace_id"])) ?? "Empresa",
    instance_name: String(row["instance_name"] ?? ""),
    status: String(row["status"] ?? "not_connected") as InstanceStatus,
    phone_number: String(row["phone_number"] ?? ""),
    profile_name: String(row["profile_name"] ?? ""),
    connected_at: row["connected_at"] ? String(row["connected_at"]) : null,
    last_seen_at: row["last_seen_at"] ? String(row["last_seen_at"]) : null,
    last_error: String(row["last_error"] ?? ""),
    suspended: row["suspended"] === true,
  }));
}

async function logEvent(
  admin: SupabaseClient,
  params: {
    partnerId: string | null;
    workspaceId: string | null;
    instanceName: string;
    eventType: string;
    status: string;
    detail?: string;
    actorUserId?: string | null;
  },
) {
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  await admin.from("cf_evolution_connection_events").insert({
    partner_id: params.partnerId && uuidRe.test(params.partnerId) ? params.partnerId : null,
    workspace_id: params.workspaceId && uuidRe.test(params.workspaceId) ? params.workspaceId : null,
    instance_name: params.instanceName,
    event_type: params.eventType,
    status: params.status,
    detail: (params.detail ?? "").slice(0, 500),
    actor_user_id: params.actorUserId ?? null,
  });
}

async function assertWorkspaceInPartner(
  admin: SupabaseClient,
  partnerId: string,
  workspaceId: string,
): Promise<{ slug: string; name: string }> {
  const { data: link } = await admin
    .from("cf_partner_workspaces")
    .select("workspace_id")
    .eq("partner_id", partnerId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!link) throw new ResponseError("Empresa não pertence à sua carteira.", 403);
  const { data: ws } = await admin
    .from("cf_workspaces")
    .select("slug, name")
    .eq("id", workspaceId)
    .maybeSingle();
  if (!ws) throw new ResponseError("Empresa não encontrada.", 404);
  return { slug: String(ws.slug ?? ""), name: String(ws.name ?? "") };
}

async function loadPartnerSlug(admin: SupabaseClient, partnerId: string): Promise<string> {
  const { data } = await admin.from("cf_partners").select("slug").eq("id", partnerId).maybeSingle();
  return String(data?.slug ?? "parceiro");
}

/** Cria (ou reutiliza) a instância exclusiva da empresa na Evolution API do parceiro. */
export async function ensureWorkspaceInstance(
  admin: SupabaseClient,
  partnerId: string,
  workspaceId: string,
  userId: string,
): Promise<PartnerInstanceRow> {
  const ws = await assertWorkspaceInPartner(admin, partnerId, workspaceId);
  const creds = await resolvePartnerEvolutionCredentials(admin, partnerId);
  if (!creds) {
    throw new ResponseError(
      "Configure a Evolution API do parceiro antes de conectar o WhatsApp.",
      400,
    );
  }
  const { data: existing } = await admin
    .from("cf_evolution_instances")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (existing) {
    if (existing.suspended === true) {
      throw new ResponseError("Esta conexão está suspensa pelo administrador da plataforma.", 403);
    }
    return mapInstanceRow(existing as Record<string, unknown>, ws.name);
  }
  const { count } = await admin
    .from("cf_evolution_instances")
    .select("id", { count: "exact", head: true })
    .eq("partner_id", partnerId);
  const cfg = await loadPartnerEvolutionConfig(admin, partnerId);
  if (!withinInstanceLimit(count ?? 0, cfg.max_instances)) {
    throw new ResponseError("Limite de instâncias WhatsApp do parceiro atingido.", 409);
  }
  const partnerSlug = await loadPartnerSlug(admin, partnerId);
  const suffix = workspaceId.replace(/-/g, "").slice(0, 8);
  const instanceName = buildInstanceName(partnerSlug, ws.slug || ws.name, suffix);
  const { data: created, error } = await admin
    .from("cf_evolution_instances")
    .insert({
      partner_id: partnerId,
      workspace_id: workspaceId,
      instance_name: instanceName,
      provider: "evolution",
      owner_scope: creds.mode === "own" ? "partner" : "platform",
      status: "creating",
      created_by: userId,
    })
    .select("*")
    .single();
  if (error || !created) throw new ResponseError("Não foi possível registrar a instância.", 500);
  await logEvent(admin, {
    partnerId,
    workspaceId,
    instanceName,
    eventType: "instance_created",
    status: "creating",
    actorUserId: userId,
  });
  return mapInstanceRow(created as Record<string, unknown>, ws.name);
}

function mapInstanceRow(row: Record<string, unknown>, workspaceName: string): PartnerInstanceRow {
  return {
    id: String(row["id"]),
    workspace_id: String(row["workspace_id"]),
    workspace_name: workspaceName,
    instance_name: String(row["instance_name"] ?? ""),
    status: String(row["status"] ?? "not_connected") as InstanceStatus,
    phone_number: String(row["phone_number"] ?? ""),
    profile_name: String(row["profile_name"] ?? ""),
    connected_at: row["connected_at"] ? String(row["connected_at"]) : null,
    last_seen_at: row["last_seen_at"] ? String(row["last_seen_at"]) : null,
    last_error: String(row["last_error"] ?? ""),
    suspended: row["suspended"] === true,
  };
}

async function loadInstanceForPartner(
  admin: SupabaseClient,
  partnerId: string,
  workspaceId: string,
): Promise<{ row: Record<string, unknown>; wsName: string }> {
  const ws = await assertWorkspaceInPartner(admin, partnerId, workspaceId);
  const { data } = await admin
    .from("cf_evolution_instances")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("partner_id", partnerId)
    .maybeSingle();
  if (!data) throw new ResponseError("Instância não encontrada. Gere o QR Code primeiro.", 404);
  if (data.suspended === true) throw new ResponseError("Conexão suspensa pelo administrador.", 403);
  return { row: data as Record<string, unknown>, wsName: ws.name };
}

/** Gera o QR Code real da Evolution API (cria a instância se ainda não existir). */
export async function generateInstanceQr(
  admin: SupabaseClient,
  partnerId: string,
  workspaceId: string,
  userId: string,
): Promise<{ instance: PartnerInstanceRow; qr_code: string | null; state: InstanceStatus }> {
  let instance = await ensureWorkspaceInstance(admin, partnerId, workspaceId, userId);
  const creds = await resolvePartnerEvolutionCredentials(admin, partnerId);
  if (!creds) throw new ResponseError("Configure a Evolution API do parceiro ou a infraestrutura central da plataforma.", 400);
  const name = instance.instance_name;
  const encoded = encodeURIComponent(name);
  try {
    // 1) Garante que a instância existe no servidor Evolution (create idempotente).
    const createRes = await evolutionFetch(creds.baseUrl, creds.apiKey, "/instance/create", {
      method: "POST",
      body: { instanceName: name, qrcode: true, integration: "WHATSAPP-BAILEYS" },
    });
    if (!createRes.ok && createRes.status !== 403 && createRes.status !== 409) {
      const alreadyExists = /already|exists|in use/i.test(JSON.stringify(createRes.json ?? {}));
      if (!alreadyExists) {
        await admin
          .from("cf_evolution_instances")
          .update({
            status: "error",
            last_error: `Evolution API retornou HTTP ${createRes.status} ao criar a instância.`,
            updated_at: new Date().toISOString(),
          })
          .eq("id", instance.id);
        throw new ResponseError(
          `Evolution API retornou HTTP ${createRes.status} ao criar a instância. Verifique a infraestrutura Evolution configurada.`,
          502,
        );
      }
    }
    // 2) Solicita o QR Code real (connect).
    const qrRes = await evolutionFetch(creds.baseUrl, creds.apiKey, `/instance/connect/${encoded}`);
    const qrCode = extractQrCode(qrRes.json);
    const state = qrCode ? "awaiting_scan" : mapEvolutionState((qrRes.json?.["instance"] as Record<string, unknown> | undefined)?.["state"]);
    const now = new Date().toISOString();
    const { data: updated } = await admin
      .from("cf_evolution_instances")
      .update({
        status: state,
        last_qr_at: qrCode ? now : (instance as unknown as Record<string, unknown>)["last_qr_at"] ?? null,
        last_error: qrCode ? "" : "A Evolution API não retornou QR Code. Tente atualizar.",
        updated_at: now,
      })
      .eq("id", instance.id)
      .select("*")
      .maybeSingle();
    await logEvent(admin, {
      partnerId,
      workspaceId,
      instanceName: name,
      eventType: "qr_generated",
      status: state,
      actorUserId: userId,
    });
    instance = mapInstanceRow((updated ?? {}) as Record<string, unknown>, instance.workspace_name);
    return { instance, qr_code: qrCode, state };
  } catch (err) {
    if (err instanceof ResponseError) throw err;
    await admin
      .from("cf_evolution_instances")
      .update({
        status: "error",
        last_error: "Falha de rede ao consultar a Evolution API.",
        updated_at: new Date().toISOString(),
      })
      .eq("id", instance.id);
    throw new ResponseError("Falha de rede ao consultar a Evolution API do parceiro.", 502);
  }
}

/** Consulta o estado real da conexão e atualiza o registro local. */
export async function refreshInstanceStatus(
  admin: SupabaseClient,
  partnerId: string,
  workspaceId: string,
  userId?: string,
): Promise<PartnerInstanceRow> {
  const { row, wsName } = await loadInstanceForPartner(admin, partnerId, workspaceId);
  const creds = await resolvePartnerEvolutionCredentials(admin, partnerId);
  if (!creds) throw new ResponseError("Configure a Evolution API do parceiro.", 400);
  const name = String(row["instance_name"] ?? "");
  try {
    const res = await evolutionFetch(creds.baseUrl, creds.apiKey, `/instance/connectionState/${encodeURIComponent(name)}`);
    const inst = (res.json?.["instance"] ?? res.json ?? {}) as Record<string, unknown>;
    const state = mapEvolutionState(inst["state"]);
    const phone = extractPhoneNumber(res.json);
    const now = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status: state,
      last_seen_at: now,
      last_error: state === "error" ? "A Evolution API retornou erro de conexão." : "",
      updated_at: now,
    };
    if (phone) patch["phone_number"] = phone;
    if (state === "connected") patch["connected_at"] = row["connected_at"] ?? now;
    const { data: updated } = await admin
      .from("cf_evolution_instances")
      .update(patch)
      .eq("id", String(row["id"]))
      .select("*")
      .maybeSingle();
    if (state !== String(row["status"] ?? "")) {
      await logEvent(admin, {
        partnerId,
        workspaceId,
        instanceName: name,
        eventType: "status_changed",
        status: state,
        actorUserId: userId ?? null,
      });
    }
    return mapInstanceRow((updated ?? row) as Record<string, unknown>, wsName);
  } catch {
    await admin
      .from("cf_evolution_instances")
      .update({
        status: "error",
        last_error: "Falha de rede ao consultar a Evolution API.",
        updated_at: new Date().toISOString(),
      })
      .eq("id", String(row["id"]));
    throw new ResponseError("Falha de rede ao consultar a Evolution API do parceiro.", 502);
  }
}

export async function disconnectInstance(
  admin: SupabaseClient,
  partnerId: string,
  workspaceId: string,
  userId: string,
): Promise<PartnerInstanceRow> {
  const { row, wsName } = await loadInstanceForPartner(admin, partnerId, workspaceId);
  const creds = await resolvePartnerEvolutionCredentials(admin, partnerId);
  if (!creds) throw new ResponseError("Configure a Evolution API do parceiro.", 400);
  const name = String(row["instance_name"] ?? "");
  const res = await evolutionFetch(creds.baseUrl, creds.apiKey, `/instance/logout/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new ResponseError(`Evolution API retornou HTTP ${res.status} ao desconectar.`, 502);
  }
  const now = new Date().toISOString();
  const { data: updated } = await admin
    .from("cf_evolution_instances")
    .update({ status: "disconnected", last_error: "", updated_at: now })
    .eq("id", String(row["id"]))
    .select("*")
    .maybeSingle();
  await logEvent(admin, {
    partnerId,
    workspaceId,
    instanceName: name,
    eventType: "disconnected",
    status: "disconnected",
    actorUserId: userId,
  });
  return mapInstanceRow((updated ?? row) as Record<string, unknown>, wsName);
}

export async function reconnectInstance(
  admin: SupabaseClient,
  partnerId: string,
  workspaceId: string,
  userId: string,
): Promise<{ instance: PartnerInstanceRow; qr_code: string | null; state: InstanceStatus }> {
  const { row, wsName } = await loadInstanceForPartner(admin, partnerId, workspaceId);
  const creds = await resolvePartnerEvolutionCredentials(admin, partnerId);
  if (!creds) throw new ResponseError("Configure a Evolution API do parceiro.", 400);
  const name = String(row["instance_name"] ?? "");
  const res = await evolutionFetch(creds.baseUrl, creds.apiKey, `/instance/connect/${encodeURIComponent(name)}`);
  const qrCode = extractQrCode(res.json);
  const state: InstanceStatus = qrCode
    ? "awaiting_scan"
    : mapEvolutionState((res.json?.["instance"] as Record<string, unknown> | undefined)?.["state"]);
  const now = new Date().toISOString();
  const { data: updated } = await admin
    .from("cf_evolution_instances")
    .update({
      status: state,
      last_qr_at: qrCode ? now : (row["last_qr_at"] ?? null),
      last_error: qrCode ? "" : "A Evolution API não retornou QR Code. Tente atualizar.",
      updated_at: now,
    })
    .eq("id", String(row["id"]))
    .select("*")
    .maybeSingle();
  await logEvent(admin, {
    partnerId,
    workspaceId,
    instanceName: name,
    eventType: "reconnected",
    status: state,
    actorUserId: userId,
  });
  return {
    instance: mapInstanceRow((updated ?? row) as Record<string, unknown>, wsName),
    qr_code: qrCode,
    state,
  };
}

export async function deleteInstance(
  admin: SupabaseClient,
  partnerId: string,
  workspaceId: string,
  userId: string,
): Promise<{ deleted: boolean }> {
  const { row } = await loadInstanceForPartner(admin, partnerId, workspaceId);
  const creds = await resolvePartnerEvolutionCredentials(admin, partnerId);
  const name = String(row["instance_name"] ?? "");
  if (creds) {
    await evolutionFetch(creds.baseUrl, creds.apiKey, `/instance/delete/${encodeURIComponent(name)}`, {
      method: "DELETE",
    }).catch(() => null);
  }
  await admin.from("cf_evolution_instances").delete().eq("id", String(row["id"]));
  await logEvent(admin, {
    partnerId,
    workspaceId,
    instanceName: name,
    eventType: "instance_deleted",
    status: "deleted",
    actorUserId: userId,
  });
  return { deleted: true };
}

/**
 * Etapa 67 — ação de conexão solicitada pela própria empresa cliente (admin do workspace).
 * Só funciona quando a empresa pertence a um comprador White Label com Evolution API própria
 * configurada e a instância lógica exclusiva da empresa. Nunca expõe credenciais do parceiro.
 */
export async function workspacePartnerEvolutionAction(
  admin: SupabaseClient,
  workspaceId: string,
  userId: string,
  action: "qr" | "status" | "disconnect" | "reconnect",
): Promise<{ state: string; qr_code: string | null; instance_name: string; phone_number: string } | null> {
  const { data: link } = await admin
    .from("cf_partner_workspaces")
    .select("partner_id")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const partnerId = String(link?.partner_id ?? "");
  if (!partnerId) return null;
  const { data: cfg } = await admin
    .from("cf_partner_evolution_config")
    .select("mode, active")
    .eq("partner_id", partnerId)
    .maybeSingle();
  if (cfg && cfg.active === false) return null;
  // Modo plataforma (padrão) e modo próprio usam a mesma instância lógica exclusiva da empresa.
  const creds = await resolvePartnerEvolutionCredentials(admin, partnerId);
  if (!creds) return null;
  if (action === "qr") {
    const res = await generateInstanceQr(admin, partnerId, workspaceId, userId);
    return {
      state: res.state,
      qr_code: res.qr_code,
      instance_name: res.instance.instance_name,
      phone_number: res.instance.phone_number,
    };
  }
  if (action === "reconnect") {
    const res = await reconnectInstance(admin, partnerId, workspaceId, userId);
    return {
      state: res.state,
      qr_code: res.qr_code,
      instance_name: res.instance.instance_name,
      phone_number: res.instance.phone_number,
    };
  }
  if (action === "disconnect") {
    const inst = await disconnectInstance(admin, partnerId, workspaceId, userId);
    return {
      state: "close",
      qr_code: null,
      instance_name: inst.instance_name,
      phone_number: inst.phone_number,
    };
  }
  const inst = await refreshInstanceStatus(admin, partnerId, workspaceId, userId);
  return {
    state: inst.status === "connected" ? "open" : inst.status === "disconnected" ? "close" : inst.status,
    qr_code: null,
    instance_name: inst.instance_name,
    phone_number: inst.phone_number,
  };
}

/** Atualiza o status local a partir de evento de webhook (sem confiar em dados do cliente). */
export async function applyWebhookStatus(
  admin: SupabaseClient,
  instanceName: string,
  rawState: unknown,
  phone?: string,
): Promise<boolean> {
  const { data: row } = await admin
    .from("cf_evolution_instances")
    .select("id, partner_id, workspace_id")
    .eq("instance_name", instanceName)
    .maybeSingle();
  if (!row) return false;
  const state = mapEvolutionState(rawState);
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: state, last_seen_at: now, updated_at: now };
  if (phone) patch["phone_number"] = phone;
  if (state === "connected") patch["connected_at"] = now;
  await admin.from("cf_evolution_instances").update(patch).eq("id", row.id);
  await logEvent(admin, {
    partnerId: row.partner_id ? String(row.partner_id) : null,
    workspaceId: row.workspace_id ? String(row.workspace_id) : null,
    instanceName,
    eventType: "webhook_status",
    status: state,
  });
  return true;
}
