import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import type { AdvCtx } from "../context";
import { specByKey } from "./catalog";
import { buildStatusRows, loadSourceStates } from "./status.server";
import { IntegrationError, errorResponse, providerError } from "./errors";

/**
 * Fase 58 — Homologação funcional das integrações.
 * - GET  ?action=status            → painel consolidado (conexão técnica x homologação)
 * - POST ?action=homologate-test   → executa teste real no provedor e registra evidência
 * Nunca marca como homologada sem resposta real do provedor.
 */

async function audit(ctx: AdvCtx, action: string, entityId: string, metadata: Record<string, unknown>) {
  await ctx.admin.from("cf_audit_logs").insert({
    workspace_id: ctx.auth.workspaceId,
    actor_user_id: ctx.auth.userId,
    action,
    entity_type: "cf_integration_homologations",
    entity_id: entityId,
    metadata,
  });
}

async function safeFetch(url: string, init: RequestInit, timeoutMs = 12_000): Promise<{ ok: boolean; status: number; body: Record<string, unknown>; error: string }> {
  try {
    const resp = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    const text = await resp.text();
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = { raw: text.slice(0, 300) };
    }
    return { ok: resp.ok, status: resp.status, body, error: resp.ok ? "" : `HTTP ${resp.status}` };
  } catch (err) {
    return { ok: false, status: 0, body: {}, error: err instanceof Error ? err.message : "Falha de rede" };
  }
}

/** Executa um teste real de leitura no provedor usando as credenciais já salvas. */
export async function runProviderTest(ctx: AdvCtx, provider: string): Promise<{ ok: boolean; message: string; code: string; evidence: Record<string, unknown> }> {
  const { admin, auth } = ctx;
  const spec = specByKey(provider);
  if (!spec) throw new IntegrationError("CF-INT-404", "Integração não reconhecida no catálogo.");

  if (spec.source === "psp") {
    const { verifyPspConnection } = await import("../../psp/service.server");
    const r = await verifyPspConnection({ admin, workspaceId: auth.workspaceId, pspKey: provider });
    return { ok: r.ok, message: r.message, code: r.ok ? "" : "CF-INT-401", evidence: { source: "psp", checked_at: new Date().toISOString() } };
  }
  if (spec.source === "comm") {
    const { verifyProviderConnection } = await import("../../comm/service.server");
    const r = await verifyProviderConnection({ admin, workspaceId: auth.workspaceId, providerKey: provider });
    return { ok: r.ok, message: r.message, code: r.ok ? "" : "CF-INT-401", evidence: { source: "comm", checked_at: new Date().toISOString() } };
  }
  if (spec.source === "fiscal") {
    const { data: settings } = await admin.from("cf_fiscal_settings").select("*").eq("workspace_id", auth.workspaceId).maybeSingle();
    if (!settings) return { ok: false, message: "Configuração fiscal não encontrada.", code: "CF-INT-409", evidence: {} };
    if (String(settings["provider"]) !== provider) {
      return { ok: false, message: `Provedor fiscal ativo é ${String(settings["provider"])}.`, code: "CF-INT-409", evidence: {} };
    }
    const { openIntegration } = await import("../../integration-secrets.server");
    let creds: Record<string, string> = {};
    try {
      const raw = String(settings["credentials_ciphertext"] ?? "");
      if (raw) creds = JSON.parse(await openIntegration(raw)) as Record<string, string>;
    } catch {
      creds = {};
    }
    const env = String(settings["environment"] ?? "homologation");
    const base = provider === "focus_nfe"
      ? (env === "production" ? "https://api.focusnfe.com.br" : "https://homologacao.focusnfe.com.br")
      : provider === "plugnotas" ? "https://api.plugnotas.com.br" : "https://api.enotasgw.com.br";
    const headers: Record<string, string> = {};
    if (provider === "focus_nfe") {
      if (!creds.token) return { ok: false, message: "Token Focus NFe não configurado.", code: "CF-INT-409", evidence: {} };
      headers["Authorization"] = `Basic ${btoa(`${creds.token}:`)}`;
    } else if (provider === "plugnotas") {
      if (!creds.api_key) return { ok: false, message: "API key PlugNotas não configurada.", code: "CF-INT-409", evidence: {} };
      headers["x-api-key"] = creds.api_key;
    } else {
      if (!creds.api_key || !creds.empresa_id) return { ok: false, message: "Token e ID da empresa eNotas não configurados.", code: "CF-INT-409", evidence: {} };
      headers["Authorization"] = `Basic ${btoa(`${creds.api_key}:`)}`;
    }
    const url = provider === "focus_nfe" ? `${base}/v2/empresas` : provider === "plugnotas" ? `${base}/empresa` : `${base}/v1/empresas/${encodeURIComponent(creds.empresa_id ?? "")}`;
    const r = await safeFetch(url, { headers });
    if (r.ok) return { ok: true, message: "Credencial fiscal aceita pelo provedor.", code: "", evidence: { source: "fiscal", environment: env, http: r.status } };
    const pe = providerError(r.status || null, r.error, spec.label);
    return { ok: false, message: pe.message, code: pe.code, evidence: { source: "fiscal", environment: env, http: r.status } };
  }
  if (spec.source === "erp") {
    const { data: conn } = await admin.from("cf_erp_connections").select("*").eq("workspace_id", auth.workspaceId).eq("provider", provider).maybeSingle();
    if (!conn) return { ok: false, message: "Conexão ERP não configurada.", code: "CF-INT-409", evidence: {} };
    const { openIntegration } = await import("../../integration-secrets.server");
    let creds: Record<string, string> = {};
    try {
      const raw = String(conn["credentials_ciphertext"] ?? "");
      if (raw) creds = JSON.parse(await openIntegration(raw)) as Record<string, string>;
    } catch {
      creds = {};
    }
    const bases: Record<string, string> = {
      omie: "https://app.omie.com.br/api/v1",
      conta_azul: "https://api.contaazul.com",
      bling: "https://api.bling.com.br/Api/v3",
      tiny: "https://api.tiny.com.br/api2",
      sankhya: "https://api.sankhya.com.br/gateway/v1/mge",
    };
    const base = bases[provider] ?? "";
    const headers: Record<string, string> = {};
    if (provider === "omie") {
      if (!creds.app_key || !creds.app_secret) return { ok: false, message: "App Key/Secret do Omie não configurados.", code: "CF-INT-409", evidence: {} };
      const r = await safeFetch(`${base}/geral/clientes/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ call: "ListarClientes", app_key: creds.app_key, app_secret: creds.app_secret, param: [{ pagina: 1, registros_por_pagina: 1 }] }),
      });
      if (r.ok) return { ok: true, message: "Credenciais Omie aceitas.", code: "", evidence: { source: "erp", http: r.status } };
      const pe = providerError(r.status || null, r.error, spec.label);
      return { ok: false, message: pe.message, code: pe.code, evidence: { source: "erp", http: r.status } };
    }
    if (provider === "tiny") {
      if (!creds.token) return { ok: false, message: "Token Tiny não configurado.", code: "CF-INT-409", evidence: {} };
      const r = await safeFetch(`${base}/produtos.pesquisa.php?token=${encodeURIComponent(creds.token)}&pesquisa=`, {});
      if (r.ok) return { ok: true, message: "Token Tiny aceito.", code: "", evidence: { source: "erp", http: r.status } };
      const pe = providerError(r.status || null, r.error, spec.label);
      return { ok: false, message: pe.message, code: pe.code, evidence: { source: "erp", http: r.status } };
    }
    const token = creds.access_token || creds.bearer_token || "";
    if (!token) return { ok: false, message: "Token de acesso não configurado.", code: "CF-INT-409", evidence: {} };
    headers["Authorization"] = `Bearer ${token}`;
    const url = provider === "conta_azul" ? `${base}/v1/pessoas?pagina=1` : provider === "bling" ? `${base}/contatos?limite=1` : `${base}/v1/empresas`;
    const r = await safeFetch(url, { headers });
    if (r.ok) return { ok: true, message: `Credencial ${spec.label} aceita.`, code: "", evidence: { source: "erp", http: r.status } };
    const pe = providerError(r.status || null, r.error, spec.label);
    return { ok: false, message: pe.message, code: pe.code, evidence: { source: "erp", http: r.status } };
  }
  if (spec.source === "open_finance") {
    const { data: conn } = await admin.from("cf_open_finance_connections").select("*").eq("workspace_id", auth.workspaceId).eq("provider", provider).maybeSingle();
    if (!conn) return { ok: false, message: "Conexão Open Finance não configurada.", code: "CF-INT-409", evidence: {} };
    const status = String(conn["status"] ?? "pending");
    if (status === "awaiting_consent" || status === "pending") {
      return { ok: false, message: "Aguardando consentimento do titular no banco.", code: "CF-INT-409", evidence: { source: "open_finance", status } };
    }
    return { ok: status === "connected", message: status === "connected" ? "Conexão Open Finance ativa." : `Conexão em estado ${status}.`, code: status === "connected" ? "" : "CF-INT-409", evidence: { source: "open_finance", status } };
  }
  if (spec.source === "ai") {
    const { data: cfg } = await admin.from("cf_ai_provider_config").select("*").eq("workspace_id", auth.workspaceId).maybeSingle();
    if (!cfg || !String(cfg["api_key_ciphertext"] ?? "")) {
      return { ok: false, message: "API Key de IA não configurada.", code: "CF-INT-409", evidence: {} };
    }
    if (String(cfg["provider"] ?? "") !== provider) {
      return { ok: false, message: `Provedor de IA ativo é ${String(cfg["provider"] ?? "")}.`, code: "CF-INT-409", evidence: {} };
    }
    const { resolveApiKeyForWorkspace } = await import("../intelligence/provider.server");
    const key = await resolveApiKeyForWorkspace(admin, auth.workspaceId);
    if (!key) return { ok: false, message: "Não foi possível ler a API Key de IA.", code: "CF-INT-409", evidence: {} };
    let url = "";
    let init: RequestInit = {};
    if (provider === "openai") {
      url = "https://api.openai.com/v1/models";
      init = { headers: { Authorization: `Bearer ${key}` } };
    } else if (provider === "gemini") {
      url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`;
    } else {
      url = "https://api.anthropic.com/v1/models";
      init = { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } };
    }
    const r = await safeFetch(url, init);
    if (r.ok) return { ok: true, message: `${spec.label} aceitou a API Key.`, code: "", evidence: { source: "ai", http: r.status } };
    const pe = providerError(r.status || null, r.error, spec.label);
    return { ok: false, message: pe.message, code: pe.code, evidence: { source: "ai", http: r.status } };
  }
  // hub (n8n, Make, Zapier, CRM, Slack, Telegram, Calendar, Sheets)
  const { data: conn } = await admin.from("cf_integration_connections").select("*").eq("workspace_id", auth.workspaceId).eq("provider", provider).maybeSingle();
  if (!conn) return { ok: false, message: "Integração não configurada.", code: "CF-INT-409", evidence: {} };
  const { openIntegration } = await import("../../integration-secrets.server");
  let creds: Record<string, string> = {};
  try {
    const raw = String(conn["credentials_ciphertext"] ?? "");
    if (raw) creds = JSON.parse(await openIntegration(raw)) as Record<string, string>;
  } catch {
    creds = {};
  }
  const config = (conn["config"] ?? {}) as Record<string, unknown>;
  let url = "";
  let init: RequestInit = {};
  if (provider === "slack") {
    url = "https://slack.com/api/auth.test";
    init = { method: "POST", headers: { Authorization: `Bearer ${creds.bot_token ?? ""}` } };
  } else if (provider === "telegram") {
    url = `https://api.telegram.org/bot${creds.bot_token ?? ""}/getMe`;
  } else if (provider === "n8n" || provider === "make" || provider === "zapier") {
    url = String(config["url"] ?? "");
    init = {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(creds.secret ? { "X-CF-Secret": creds.secret } : {}) },
      body: JSON.stringify({ event: "integration.homologation_test", workspace_id: auth.workspaceId, sent_at: new Date().toISOString() }),
    };
  } else if (provider === "google_sheets") {
    url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(String(config["spreadsheet_id"] ?? ""))}`;
    init = { headers: { Authorization: `Bearer ${creds.access_token ?? ""}` } };
  } else if (provider === "google_calendar") {
    url = "https://www.googleapis.com/calendar/v3/users/me/calendarList";
    init = { headers: { Authorization: `Bearer ${creds.access_token ?? ""}` } };
  } else if (provider === "outlook_calendar") {
    url = "https://graph.microsoft.com/v1.0/me/calendars";
    init = { headers: { Authorization: `Bearer ${creds.access_token ?? ""}` } };
  } else if (provider === "pipedrive") {
    url = "https://api.pipedrive.com/v1/users/me";
    init = { headers: { Authorization: `Bearer ${creds.api_token ?? ""}` } };
  } else if (provider === "hubspot") {
    url = "https://api.hubapi.com/crm/v3/objects/contacts?limit=1";
    init = { headers: { Authorization: `Bearer ${creds.access_token ?? ""}` } };
  } else if (provider === "rd_station") {
    url = "https://api.rd.services/crm/v2/contacts?limit=1";
    init = { headers: { Authorization: `Bearer ${creds.api_token ?? ""}` } };
  }
  if (!url) return { ok: false, message: "URL ou credencial obrigatória não configurada.", code: "CF-INT-409", evidence: {} };
  const r = await safeFetch(url, init);
  const nowIso = new Date().toISOString();
  await admin
    .from("cf_integration_connections")
    .update({
      last_test_at: nowIso,
      last_test_ok: r.ok,
      last_test_message: (r.ok ? `${spec.label} respondeu com sucesso.` : r.error).slice(0, 400),
      status: r.ok ? "connected" : "error",
      last_error: r.ok ? "" : r.error.slice(0, 400),
      updated_at: nowIso,
    })
    .eq("workspace_id", auth.workspaceId)
    .eq("provider", provider);
  if (r.ok) return { ok: true, message: `${spec.label} respondeu com sucesso.`, code: "", evidence: { source: "hub", http: r.status } };
  const pe = providerError(r.status || null, r.error, spec.label);
  return { ok: false, message: pe.message, code: pe.code, evidence: { source: "hub", http: r.status } };
}

export async function handleHomologation(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body } = ctx;
  try {
    assertCan(ctx.access, "developer", req.method === "GET" ? "view" : "edit");

    if (req.method === "GET") {
      const [states, homs] = await Promise.all([
        loadSourceStates(admin, auth.workspaceId),
        admin.from("cf_integration_homologations").select("*").eq("workspace_id", auth.workspaceId),
      ]);
      const rows = buildStatusRows(states, (homs.data ?? []) as Array<Record<string, unknown>>);
      const summary = {
        total: rows.length,
        homologated: rows.filter((r) => r.status === "homologated").length,
        connected: rows.filter((r) => r.technical_connected).length,
        pending_homologation: rows.filter((r) => r.status === "pending_homologation").length,
        not_configured: rows.filter((r) => r.status === "not_configured").length,
        errors: rows.filter((r) => r.status === "auth_error" || r.status === "unavailable").length,
      };
      return jsonResponse(req, { data: { rows, summary }, error: null });
    }

    if (req.method === "POST" && action === "homologate-test") {
      const provider = String(body.provider ?? "");
      const spec = specByKey(provider);
      if (!spec) throw new IntegrationError("CF-INT-404", "Integração não encontrada no catálogo.");
      const result = await runProviderTest(ctx, provider);
      const now = new Date().toISOString();
      const status = result.ok ? "homologated" : result.code === "CF-INT-401" ? "auth_error" : "pending_homologation";
      const { data: existing } = await admin
        .from("cf_integration_homologations")
        .select("id")
        .eq("workspace_id", auth.workspaceId)
        .eq("provider", provider)
        .maybeSingle();
      const payload = {
        workspace_id: auth.workspaceId,
        provider,
        category: spec.category,
        environment: spec.source === "fiscal" ? "homologation" : "sandbox",
        status,
        technical_connected: result.ok,
        functional_homologated: result.ok,
        last_test_at: now,
        last_test_ok: result.ok,
        last_test_message: result.message.slice(0, 500),
        last_test_code: result.code,
        missing_credentials: result.ok ? [] : spec.requiredCredentials,
        external_requirement: spec.externalRequirement,
        limitations: spec.limitations,
        evidence: result.evidence,
        tested_by: auth.userId,
        updated_at: now,
      };
      const { error } = await admin
        .from("cf_integration_homologations")
        .upsert(payload, { onConflict: "workspace_id,provider" });
      if (error) throw new ResponseError("Não foi possível registrar o resultado da homologação.", 500);
      await audit(ctx, "integration.homologate_test", existing?.id ? String(existing.id) : provider, { provider, ok: result.ok, code: result.code });
      return jsonResponse(req, { data: { provider, ok: result.ok, status, message: result.message, code: result.code, tested_at: now }, error: null });
    }

    return jsonResponse(req, { data: null, error: "Ação de homologação não encontrada." }, 404);
  } catch (err) {
    return errorResponse(req, err);
  }
}
