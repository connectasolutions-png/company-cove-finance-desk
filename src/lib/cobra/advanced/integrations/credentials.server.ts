import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { openIntegration, sealIntegration } from "../../integration-secrets.server";
import { encryptSecret } from "../../crypto.server";
import { validateSafeExternalUrl } from "../../validators.server";
import type { AdvCtx } from "../context";
import { CATEGORY_LABEL, INTEGRATION_SPECS, STATUS_LABEL, specByKey, type IntegrationStatus } from "./catalog";
import { fieldsForProvider } from "./credential-fields";
import { loadSourceStates } from "./status.server";
import { IntegrationError, errorResponse } from "./errors";

/**
 * Etapa 59 — Central de Credenciais e Integrações.
 * Os segredos continuam gravados APENAS nas tabelas de origem de cada integração
 * (cf_psp_providers, cf_comm_providers, cf_fiscal_settings, cf_erp_connections,
 * cf_open_finance_connections, cf_integration_connections, cf_ai_provider_config),
 * sempre cifrados no backend. A tabela cf_integration_credentials guarda somente
 * metadados (ambiente, URLs OAuth, identificador da empresa, últimos 4 dígitos e status).
 */

type Creds = Record<string, string>;

async function audit(ctx: AdvCtx, action: string, entityId: string, metadata: Record<string, unknown>) {
  await ctx.admin.from("cf_audit_logs").insert({
    workspace_id: ctx.auth.workspaceId,
    actor_user_id: ctx.auth.userId,
    action,
    entity_type: "cf_integration_credentials",
    entity_id: entityId,
    metadata,
  });
}

async function logEvent(
  ctx: AdvCtx,
  provider: string,
  action: "save" | "clear" | "test" | "disable" | "enable",
  fieldsChanged: string[],
  environment: string,
  ok: boolean | null,
  message: string,
) {
  await ctx.admin.from("cf_integration_credential_events").insert({
    workspace_id: ctx.auth.workspaceId,
    provider,
    action,
    fields_changed: fieldsChanged,
    environment,
    ok,
    message: message.slice(0, 400),
    actor_user_id: ctx.auth.userId,
  });
}

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

function last4Of(value: string): string {
  return value.length >= 4 ? value.slice(-4) : value ? "••••" : "";
}

async function readSealed(sealed: unknown): Promise<Creds> {
  const raw = str(sealed);
  if (!raw) return {};
  try {
    return JSON.parse(await openIntegration(raw)) as Creds;
  } catch {
    return {};
  }
}

function mergeCreds(prev: Creds, incoming: Creds, clear: string[]): { merged: Creds; changed: string[] } {
  const merged: Creds = { ...prev };
  const changed: string[] = [];
  for (const [k, v] of Object.entries(incoming)) {
    const val = str(v).trim();
    if (val) {
      merged[k] = val;
      changed.push(k);
    }
  }
  for (const k of clear) {
    if (merged[k] !== undefined) {
      delete merged[k];
      changed.push(k);
    }
  }
  return { merged, changed };
}

function last4Map(creds: Creds, secretKeys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of secretKeys) if (creds[k]) out[k] = last4Of(creds[k]);
  return out;
}

/** Grava as credenciais na tabela de origem da integração (fonte única de segredos). */
async function saveToSource(
  ctx: AdvCtx,
  provider: string,
  source: string,
  incoming: Creds,
  config: Record<string, unknown>,
  environment: string,
  clear: string[],
  enabled: boolean,
): Promise<{ changed: string[]; last4: Record<string, string> }> {
  const { admin, auth } = ctx;
  const ws = auth.workspaceId;
  const now = new Date().toISOString();

  if (source === "psp") {
    const { savePspConfig, openPspCredentials } = await import("../../psp/service.server");
    const body: Record<string, unknown> = { credentials: incoming, environment: environment === "production" ? "production" : "sandbox", is_enabled: enabled };
    for (const k of clear) body[`clear_${k}`] = true;
    const saved = await savePspConfig({ admin, workspaceId: ws, pspKey: provider, body });
    const creds = await openPspCredentials(saved);
    const fields = fieldsForProvider(provider)?.credentialFields ?? [];
    return { changed: Object.keys(incoming).concat(clear), last4: last4Map(creds, fields.map((f) => f.key)) };
  }

  if (source === "comm") {
    const { saveProviderConfig, openProviderCredentials } = await import("../../comm/service.server");
    const body: Record<string, unknown> = {
      credentials: incoming,
      config,
      environment: environment === "production" ? "production" : "sandbox",
      is_enabled: enabled,
    };
    for (const k of clear) body[`clear_${k}`] = true;
    const saved = await saveProviderConfig({ admin, workspaceId: ws, providerKey: provider, body });
    const creds = await openProviderCredentials(saved);
    const fields = fieldsForProvider(provider)?.credentialFields ?? [];
    return { changed: Object.keys(incoming).concat(clear), last4: last4Map(creds, fields.map((f) => f.key)) };
  }

  if (source === "fiscal") {
    const { data: current } = await admin.from("cf_fiscal_settings").select("*").eq("workspace_id", ws).maybeSingle();
    const prev = await readSealed(current?.["credentials_ciphertext"]);
    const { merged, changed } = mergeCreds(prev, incoming, clear);
    const sealed = Object.keys(merged).length ? await sealIntegration(JSON.stringify(merged)) : "";
    const row = {
      workspace_id: ws,
      provider,
      environment: environment === "production" ? "production" : "homologation",
      credentials_ciphertext: sealed,
      updated_by: auth.userId,
      updated_at: now,
    };
    const { error } = await admin.from("cf_fiscal_settings").upsert(row, { onConflict: "workspace_id" });
    if (error) throw new ResponseError("Erro ao salvar credenciais fiscais.", 500);
    const fields = fieldsForProvider(provider)?.credentialFields ?? [];
    return { changed, last4: last4Map(merged, fields.map((f) => f.key)) };
  }

  if (source === "erp") {
    const { data: current } = await admin.from("cf_erp_connections").select("*").eq("workspace_id", ws).eq("provider", provider).maybeSingle();
    const prev = await readSealed(current?.["credentials_ciphertext"]);
    const { merged, changed } = mergeCreds(prev, incoming, clear);
    const sealed = Object.keys(merged).length ? await sealIntegration(JSON.stringify(merged)) : "";
    const { error } = await admin.from("cf_erp_connections").upsert(
      {
        workspace_id: ws,
        provider,
        name: str(current?.["name"]) || provider,
        status: sealed ? "connected" : "disconnected",
        credentials_ciphertext: sealed,
        sync_enabled: enabled,
        updated_at: now,
        created_by: auth.userId,
      },
      { onConflict: "workspace_id,provider" },
    );
    if (error) throw new ResponseError("Erro ao salvar credenciais do ERP.", 500);
    const fields = fieldsForProvider(provider)?.credentialFields ?? [];
    return { changed, last4: last4Map(merged, fields.map((f) => f.key)) };
  }

  if (source === "open_finance") {
    const aggregator = ["pluggy", "belvo", "quanto"].includes(str(config["aggregator"])) ? str(config["aggregator"]) : "pluggy";
    const itemId = str(config["item_id"]).slice(0, 120);
    const { data: current } = await admin
      .from("cf_open_finance_connections")
      .select("*")
      .eq("workspace_id", ws)
      .eq("provider", aggregator)
      .eq("item_id", itemId)
      .maybeSingle();
    const prev = await readSealed(current?.["credentials_ciphertext"]);
    const { merged, changed } = mergeCreds(prev, incoming, clear);
    const sealed = Object.keys(merged).length ? await sealIntegration(JSON.stringify(merged)) : "";
    const { error } = await admin.from("cf_open_finance_connections").upsert(
      {
        workspace_id: ws,
        provider: aggregator,
        item_id: itemId,
        status: current?.["status"] ?? "pending",
        credentials_ciphertext: sealed,
        updated_at: now,
        created_by: auth.userId,
      },
      { onConflict: "workspace_id,provider,item_id" },
    );
    if (error) throw new ResponseError("Erro ao salvar credenciais do Open Finance.", 500);
    const fields = fieldsForProvider(provider)?.credentialFields ?? [];
    return { changed, last4: last4Map(merged, fields.map((f) => f.key)) };
  }

  if (source === "ai") {
    const { data: current } = await admin.from("cf_ai_provider_config").select("*").eq("workspace_id", ws).maybeSingle();
    const patch: Record<string, unknown> = {
      workspace_id: ws,
      provider,
      model: str(config["model"]) || str(current?.["model"]) || "gpt-4o-mini",
      updated_by: auth.userId,
      updated_at: now,
    };
    const rawKey = str(incoming["api_key"]).trim();
    if (rawKey) {
      patch["api_key_ciphertext"] = await encryptSecret(rawKey, "cf_ai_provider");
      patch["api_key_last4"] = last4Of(rawKey);
    } else if (clear.includes("api_key")) {
      patch["api_key_ciphertext"] = "";
      patch["api_key_last4"] = "";
    }
    const { error } = await admin.from("cf_ai_provider_config").upsert(patch, { onConflict: "workspace_id" });
    if (error) throw new ResponseError("Erro ao salvar credenciais de IA.", 500);
    const last4: Record<string, string> = rawKey ? { api_key: last4Of(rawKey) } : clear.includes("api_key") ? {} : { api_key: str(current?.["api_key_last4"]) };
    return { changed: rawKey ? ["api_key"] : clear, last4 };
  }

  // hub (n8n, Make, Zapier, CRM, Slack, Telegram, Google, Outlook)
  const { data: current } = await admin.from("cf_integration_connections").select("*").eq("workspace_id", ws).eq("provider", provider).maybeSingle();
  const prev = await readSealed(current?.["credentials_ciphertext"]);
  const { merged, changed } = mergeCreds(prev, incoming, clear);
  const sealed = Object.keys(merged).length ? await sealIntegration(JSON.stringify(merged)) : "";
  const mergedConfig = { ...((current?.["config"] ?? {}) as Record<string, unknown>), ...config };
  if (typeof mergedConfig["url"] === "string" && mergedConfig["url"]) {
    const check = validateSafeExternalUrl(String(mergedConfig["url"]));
    if (!check.valid) throw new ResponseError(check.error ?? "URL inválida.", 400);
  }
  const { error } = await admin.from("cf_integration_connections").upsert(
    {
      workspace_id: ws,
      provider,
      category: specByKey(provider)?.category ?? "automacao",
      name: str(current?.["name"]) || provider,
      status: sealed || Object.keys(mergedConfig).length > 0 ? "connected" : "disconnected",
      config: mergedConfig,
      credentials_ciphertext: sealed,
      is_active: enabled,
      updated_at: now,
    },
    { onConflict: "workspace_id,provider" },
  );
  if (error) throw new ResponseError("Erro ao salvar credenciais da integração.", 500);
  const fields = fieldsForProvider(provider)?.credentialFields ?? [];
  return { changed, last4: last4Map(merged, fields.map((f) => f.key)) };
}

async function buildRows(ctx: AdvCtx) {
  const { admin, auth } = ctx;
  const [states, meta] = await Promise.all([
    loadSourceStates(admin, auth.workspaceId),
    admin.from("cf_integration_credentials").select("*").eq("workspace_id", auth.workspaceId),
  ]);
  const metaByProvider = new Map<string, Record<string, unknown>>();
  for (const r of (meta.data ?? []) as Array<Record<string, unknown>>) metaByProvider.set(str(r["provider"]), r);

  return INTEGRATION_SPECS.map((spec) => {
    const state = states.get(spec.key);
    const m = metaByProvider.get(spec.key) ?? {};
    const fields = fieldsForProvider(spec.key);
    const configured = Boolean(state?.configured);
    const enabled = state?.enabled ?? false;
    const lastTestOk = (m["last_test_ok"] as boolean | null) ?? null;
    let status: IntegrationStatus = "not_configured";
    if (configured) {
      if (!enabled) status = "disabled";
      else if (state?.awaiting_authorization) status = "awaiting_authorization";
      else if (state?.status === "error") status = "auth_error";
      else if (lastTestOk === true) status = "homologated";
      else if (lastTestOk === false) status = "pending_homologation";
      else status = "pending_homologation";
    }
    return {
      key: spec.key,
      label: spec.label,
      category: spec.category,
      category_label: CATEGORY_LABEL[spec.category],
      source: spec.source,
      status,
      status_label: STATUS_LABEL[status],
      configured,
      enabled,
      environment: str(m["environment"]) || state?.environment || "production",
      last4: (m["credentials_last4"] ?? {}) as Record<string, string>,
      config: (m["config"] ?? {}) as Record<string, unknown>,
      oauth_authorize_url: str(m["oauth_authorize_url"]),
      oauth_callback_url: str(m["oauth_callback_url"]),
      company_identifier: str(m["company_identifier"]),
      last_test_at: (m["last_test_at"] as string) ?? null,
      last_test_ok: lastTestOk,
      last_test_message: str(m["last_test_message"]),
      last_test_code: str(m["last_test_code"]),
      last_sync_at: state?.last_sync_at ?? null,
      last_error: str(m["last_error"]) || state?.last_error || "",
      missing_credentials: configured ? [] : spec.requiredCredentials,
      external_requirement: spec.externalRequirement,
      limitations: spec.limitations,
      docs_url: spec.docsUrl,
      credential_fields: fields?.credentialFields ?? [],
      config_fields: fields?.configFields ?? [],
      environment_options: fields?.environmentOptions ?? ["production"],
      oauth_authorize_hint: fields?.oauthAuthorizeUrl ?? "",
      oauth_callback_hint: fields?.oauthCallbackHint ?? "",
      notes: fields?.notes ?? "",
    };
  });
}

export async function handleCredentials(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body } = ctx;
  try {
    assertCan(ctx.access, "developer", req.method === "GET" ? "view" : "edit");

    if (req.method === "GET" && action === "events") {
      const { data } = await admin
        .from("cf_integration_credential_events")
        .select("id, provider, action, fields_changed, environment, ok, message, created_at")
        .eq("workspace_id", auth.workspaceId)
        .order("created_at", { ascending: false })
        .limit(120);
      return jsonResponse(req, { data: data ?? [], error: null });
    }

    if (req.method === "GET") {
      const rows = await buildRows(ctx);
      return jsonResponse(req, { data: { rows, categories: CATEGORY_LABEL }, error: null });
    }

    if (req.method === "POST" && action === "test") {
      const provider = str(body["provider"]).trim();
      const spec = specByKey(provider);
      if (!spec) throw new IntegrationError("CF-INT-404", "Integração não encontrada no catálogo.");
      const { runProviderTest } = await import("./homologation.server");
      const result = await runProviderTest(ctx, provider);
      const now = new Date().toISOString();
      const status: IntegrationStatus = result.ok ? "homologated" : result.code === "CF-INT-401" ? "auth_error" : "pending_homologation";
      await admin.from("cf_integration_credentials").upsert(
        {
          workspace_id: auth.workspaceId,
          provider,
          category: spec.category,
          status,
          last_test_at: now,
          last_test_ok: result.ok,
          last_test_message: result.message.slice(0, 500),
          last_test_code: result.code,
          last_error: result.ok ? "" : result.message.slice(0, 500),
          updated_by: auth.userId,
          updated_at: now,
        },
        { onConflict: "workspace_id,provider" },
      );
      await logEvent(ctx, provider, "test", [], "", result.ok, result.message);
      await audit(ctx, "integration.credentials.test", provider, { provider, ok: result.ok, code: result.code });
      return jsonResponse(req, { data: { provider, ok: result.ok, status, status_label: STATUS_LABEL[status], message: result.message, code: result.code, tested_at: now }, error: null });
    }

    if (req.method === "PUT" || req.method === "POST" || req.method === "PATCH") {
      const provider = str(body["provider"]).trim();
      const spec = specByKey(provider);
      if (!spec) throw new IntegrationError("CF-INT-404", "Integração não encontrada no catálogo.");
      const fields = fieldsForProvider(provider);
      const incoming = (body["credentials"] ?? {}) as Creds;
      const config = (body["config"] ?? {}) as Record<string, unknown>;
      const clear = Array.isArray(body["clear_fields"]) ? (body["clear_fields"] as unknown[]).map(String) : [];
      const environment = str(body["environment"]) || "production";
      const enabled = body["is_enabled"] !== false;

      if (action === "clear") {
        const res = await saveToSource(ctx, provider, spec.source, {}, {}, environment, fields?.credentialFields.map((f) => f.key) ?? [], enabled);
        await admin.from("cf_integration_credentials").upsert(
          {
            workspace_id: auth.workspaceId,
            provider,
            category: spec.category,
            environment,
            credentials_last4: {},
            status: "not_configured",
            last_test_ok: null,
            last_test_message: "",
            last_test_code: "",
            updated_by: auth.userId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "workspace_id,provider" },
        );
        await logEvent(ctx, provider, "clear", res.changed, environment, null, "Credenciais removidas.");
        await audit(ctx, "integration.credentials.clear", provider, { provider });
        return jsonResponse(req, { data: { provider, cleared: true }, error: null });
      }

      const oauthAuthorize = str(body["oauth_authorize_url"]).trim();
      const oauthCallback = str(body["oauth_callback_url"]).trim();
      for (const url of [oauthAuthorize, oauthCallback]) {
        if (url) {
          const check = validateSafeExternalUrl(url);
          if (!check.valid) throw new IntegrationError("CF-INT-422", check.error ?? "URL OAuth inválida.");
        }
      }

      const res = await saveToSource(ctx, provider, spec.source, incoming, config, environment, clear, enabled);
      const now = new Date().toISOString();
      const { error } = await admin.from("cf_integration_credentials").upsert(
        {
          workspace_id: auth.workspaceId,
          provider,
          category: spec.category,
          environment,
          credentials_last4: res.last4,
          config,
          oauth_authorize_url: oauthAuthorize,
          oauth_callback_url: oauthCallback,
          company_identifier: str(body["company_identifier"]).slice(0, 120),
          is_enabled: enabled,
          status: Object.keys(res.last4).length > 0 ? "pending_homologation" : "not_configured",
          updated_by: auth.userId,
          updated_at: now,
        },
        { onConflict: "workspace_id,provider" },
      );
      if (error) throw new ResponseError("Erro ao registrar metadados da credencial.", 500);
      await logEvent(ctx, provider, enabled ? "save" : "disable", res.changed, environment, null, "Credenciais atualizadas.");
      await audit(ctx, "integration.credentials.save", provider, { provider, fields: res.changed, environment });
      return jsonResponse(req, { data: { provider, saved: true, fields_changed: res.changed, last4: res.last4 }, error: null });
    }

    return jsonResponse(req, { data: null, error: "Ação da central de credenciais não encontrada." }, 404);
  } catch (err) {
    return errorResponse(req, err);
  }
}
