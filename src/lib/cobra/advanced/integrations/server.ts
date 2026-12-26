import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { openIntegration, sealIntegration } from "../../integration-secrets.server";
import { sha256Hex } from "../../crypto.server";
import { sanitizeErrorText } from "../health-utils";
import { validateSafeExternalUrl } from "../../validators.server";
import type { AdvCtx } from "../context";

/**
 * Fases 55 e 56 — Open Finance (Pluggy, Belvo, Quanto), ERP (Omie, Conta Azul, Bling,
 * Tiny, Sankhya) e Central de Integrações (n8n, Make, Zapier, CRM, Slack, Telegram,
 * Google Calendar, Google Sheets).
 * Todas as chamadas externas usam credenciais da própria empresa; sem credencial o
 * endpoint responde 409 e nunca simula sucesso. Nenhuma senha bancária é armazenada.
 */

export const OPEN_FINANCE_PROVIDERS = [
  { key: "pluggy", label: "Pluggy", base: "https://api.pluggy.ai" },
  { key: "belvo", label: "Belvo", base: "https://sandbox.belvo.com" },
  { key: "quanto", label: "Quanto", base: "https://api.quanto.com.br" },
] as const;

export const ERP_PROVIDERS = [
  { key: "omie", label: "Omie", base: "https://app.omie.com.br/api/v1" },
  { key: "conta_azul", label: "Conta Azul", base: "https://api.contaazul.com" },
  { key: "bling", label: "Bling", base: "https://api.bling.com.br/Api/v3" },
  { key: "tiny", label: "Tiny", base: "https://api.tiny.com.br/api2" },
  { key: "sankhya", label: "Sankhya", base: "https://api.sankhya.com.br/gateway/v1/mge" },
] as const;

export const INTEGRATION_CATALOG = [
  { provider: "n8n", label: "n8n", category: "automacao", description: "Envio de eventos e acionamento de workflows via webhook do n8n." },
  { provider: "make", label: "Make", category: "automacao", description: "Webhooks de saída e entrada para cenários do Make." },
  { provider: "zapier", label: "Zapier", category: "automacao", description: "Webhooks REST para Zaps (Catch Hook / Webhooks by Zapier)." },
  { provider: "rd_station", label: "RD Station", category: "crm", description: "Sincronização de leads e clientes com o RD Station CRM." },
  { provider: "pipedrive", label: "Pipedrive", category: "crm", description: "Sincronização de pessoas, organizações e negociações." },
  { provider: "hubspot", label: "HubSpot", category: "crm", description: "Sincronização de contatos e negócios." },
  { provider: "slack", label: "Slack", category: "comunicacao", description: "Notificações de eventos financeiros em canais do Slack." },
  { provider: "telegram", label: "Telegram", category: "comunicacao", description: "Notificações via bot do Telegram." },
  { provider: "google_calendar", label: "Google Calendar", category: "produtividade", description: "Criação e atualização de compromissos e vencimentos." },
  { provider: "outlook_calendar", label: "Outlook Calendar", category: "produtividade", description: "Compromissos e lembretes no Microsoft 365." },
  { provider: "google_sheets", label: "Google Sheets", category: "planilhas", description: "Sincronização de clientes, cobranças, recebimentos e relatórios." },
  { provider: "erp", label: "ERP", category: "gestao", description: "Conectores Omie, Conta Azul, Bling, Tiny e Sankhya." },
  { provider: "open_finance", label: "Open Finance", category: "financeiro", description: "Conexão bancária via Pluggy, Belvo ou Quanto." },
  { provider: "ai", label: "Inteligência Artificial", category: "ia", description: "Gateway de IA (OpenAI, Anthropic, Gemini) já configurado na plataforma." },
] as const;

export const INTEGRATION_EVENTS = [
  "client.created",
  "charge.created",
  "pix.issued",
  "payment.confirmed",
  "payment.overdue",
  "payment.refunded",
  "contract.created",
  "subscription.cancelled",
  "fiscal.issued",
  "integration.failed",
  "bank.divergence",
  "psp.unavailable",
  "cron.failed",
] as const;

type Creds = Record<string, string>;

async function audit(ctx: AdvCtx, action: string, entityType: string, entityId: string, metadata: Record<string, unknown>) {
  await ctx.admin.from("cf_audit_logs").insert({
    workspace_id: ctx.auth.workspaceId,
    actor_user_id: ctx.auth.userId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    metadata,
  });
}

async function readCreds(sealed: unknown): Promise<Creds> {
  const raw = String(sealed ?? "");
  if (!raw) return {};
  try {
    return JSON.parse(await openIntegration(raw)) as Creds;
  } catch {
    return {};
  }
}

async function sealCreds(creds: Creds): Promise<string> {
  const clean: Creds = {};
  for (const [k, v] of Object.entries(creds)) if (String(v ?? "").trim()) clean[k] = String(v).trim();
  return Object.keys(clean).length > 0 ? sealIntegration(JSON.stringify(clean)) : "";
}

async function safeFetch(url: string, init: RequestInit, timeoutMs = 15_000): Promise<{ ok: boolean; status: number; body: Record<string, unknown>; error: string }> {
  try {
    const resp = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    const text = await resp.text();
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = { raw: text.slice(0, 400) };
    }
    return {
      ok: resp.ok,
      status: resp.status,
      body,
      error: resp.ok ? "" : sanitizeErrorText(body["message"] ?? body["error"] ?? body["mensagem"] ?? `HTTP ${resp.status}`),
    };
  } catch (err) {
    return { ok: false, status: 0, body: {}, error: sanitizeErrorText(err instanceof Error ? err.message : "Falha de rede") };
  }
}

// ── Open Finance ─────────────────────────────────────────────────────────────

async function openFinanceToken(provider: string, creds: Creds): Promise<{ token: string; error: string }> {
  if (provider === "pluggy") {
    if (!creds.client_id || !creds.client_secret) return { token: "", error: "Informe Client ID e Client Secret da Pluggy." };
    const r = await safeFetch("https://api.pluggy.ai/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: creds.client_id, clientSecret: creds.client_secret }),
    });
    return { token: String(r.body["apiKey"] ?? ""), error: r.ok ? "" : r.error };
  }
  if (provider === "belvo") {
    if (!creds.secret_id || !creds.secret_password) return { token: "", error: "Informe Secret ID e Secret Password da Belvo." };
    const r = await safeFetch("https://sandbox.belvo.com/api/token/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: creds.secret_id, password: creds.secret_password }),
    });
    return { token: String(r.body["access"] ?? ""), error: r.ok ? "" : r.error };
  }
  if (provider === "quanto") {
    if (!creds.api_key) return { token: "", error: "Informe a API key da Quanto." };
    return { token: creds.api_key, error: "" };
  }
  return { token: "", error: "Provedor Open Finance não suportado." };
}

async function handleOpenFinance(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body, id } = ctx;
  if (req.method === "GET") {
    const { data } = await admin
      .from("cf_open_finance_connections")
      .select("id, provider, item_id, institution_name, institution_code, status, consent_url, consent_expires_at, last_sync_at, last_error, created_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false });
    return jsonResponse(req, { data: { connections: data ?? [], providers: OPEN_FINANCE_PROVIDERS }, error: null });
  }
  if (req.method === "POST" && action === "connect") {
    const provider = String(body.provider ?? "");
    if (!OPEN_FINANCE_PROVIDERS.some((p) => p.key === provider)) throw new ResponseError("Provedor Open Finance inválido.", 400);
    const creds = (body.credentials ?? {}) as Creds;
    const sealed = await sealCreds(creds);
    if (!sealed) throw new ResponseError("Informe as credenciais do provedor.", 400);
    const { token, error } = await openFinanceToken(provider, creds);
    if (!token) throw new ResponseError(`Não foi possível autenticar no provedor: ${error}`, 502);
    let consentUrl = "";
    const itemId = String(body.item_id ?? "").trim().slice(0, 120);
    if (provider === "pluggy") {
      const r = await safeFetch("https://api.pluggy.ai/connect_tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-KEY": token },
        body: JSON.stringify({ clientUserId: auth.workspaceId }),
      });
      consentUrl = String(r.body["url"] ?? "");
      if (!r.ok) throw new ResponseError(`Pluggy recusou a criação do consentimento: ${r.error}`, 502);
    } else if (provider === "belvo") {
      const r = await safeFetch("https://sandbox.belvo.com/api/widget-tokens/", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
      consentUrl = `https://widget.belvo.com/?access_token=${encodeURIComponent(String(r.body["access"] ?? ""))}`;
    } else {
      consentUrl = String(body.consent_url ?? "");
    }
    const { data, error: dbErr } = await admin
      .from("cf_open_finance_connections")
      .insert({
        workspace_id: auth.workspaceId,
        provider,
        item_id: itemId,
        institution_name: String(body.institution_name ?? "").slice(0, 120),
        status: "awaiting_consent",
        consent_url: consentUrl.slice(0, 1000),
        credentials_ciphertext: sealed,
        created_by: auth.userId,
      })
      .select("id, provider, status, consent_url, created_at")
      .single();
    if (dbErr || !data) throw new ResponseError("Erro ao registrar conexão Open Finance.", 500);
    await audit(ctx, "openfinance.connect", "cf_open_finance_connections", String(data.id), { provider });
    return jsonResponse(req, { data, error: null }, 201);
  }
  if (req.method === "POST" && action === "sync") {
    const connId = String(body.connection_id ?? id ?? "");
    const { data: conn } = await admin
      .from("cf_open_finance_connections")
      .select("*")
      .eq("id", connId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!conn) throw new ResponseError("Conexão não encontrada.", 404);
    // Etapa 61 — só sincroniza com consentimento do titular autorizado e vigente.
    const { hasActiveConsent } = await import("../open-finance-consents.server");
    const consent = await hasActiveConsent(admin, auth.workspaceId, connId);
    if (!consent.ok) throw new ResponseError(consent.reason, 409);
    if (!String(conn.item_id ?? "").trim()) {
      throw new ResponseError(
        "Informe o item_id da conexão (retornado pelo provedor após o consentimento) para sincronizar as contas.",
        409,
      );
    }
    const creds = await readCreds(conn.credentials_ciphertext);
    const { token, error } = await openFinanceToken(String(conn.provider), creds);
    if (!token) throw new ResponseError(`Credenciais inválidas: ${error}`, 502);
    const { data: syncLog } = await admin
      .from("cf_open_finance_sync_logs")
      .insert({ workspace_id: auth.workspaceId, connection_id: connId, provider: String(conn.provider), status: "running" })
      .select("id")
      .single();
    let accounts: Array<Record<string, unknown>> = [];
    if (conn.provider === "pluggy") {
      const r = await safeFetch(`https://api.pluggy.ai/accounts?itemId=${encodeURIComponent(String(conn.item_id))}`, {
        headers: { "X-API-KEY": token },
      });
      if (!r.ok) {
        await admin.from("cf_open_finance_connections").update({ status: "error", last_error: r.error }).eq("id", connId);
        throw new ResponseError(`Falha ao consultar contas: ${r.error}`, 502);
      }
      accounts = Array.isArray(r.body["results"]) ? (r.body["results"] as Array<Record<string, unknown>>) : [];
    } else if (conn.provider === "belvo") {
      const r = await safeFetch(`https://sandbox.belvo.com/api/accounts/?link=${encodeURIComponent(String(conn.item_id))}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new ResponseError(`Falha ao consultar contas: ${r.error}`, 502);
      accounts = Array.isArray(r.body["results"]) ? (r.body["results"] as Array<Record<string, unknown>>) : [];
    }
    let created = 0;
    for (const acc of accounts) {
      const name = String(acc["name"] ?? acc["number"] ?? "Conta Open Finance").slice(0, 120);
      const balance = Math.round(Number(acc["balance"] ?? 0) * 100);
      const { data: existing } = await admin
        .from("cf_bank_accounts")
        .select("id")
        .eq("workspace_id", auth.workspaceId)
        .eq("open_finance_connection_id", connId)
        .eq("account_number", String(acc["number"] ?? "").slice(0, 30))
        .maybeSingle();
      if (existing) {
        await admin.from("cf_bank_accounts").update({ initial_balance_cents: balance, updated_at: new Date().toISOString() }).eq("id", existing.id);
      } else {
        await admin.from("cf_bank_accounts").insert({
          workspace_id: auth.workspaceId,
          name,
          bank_name: String(conn.institution_name ?? ""),
          account_number: String(acc["number"] ?? "").slice(0, 30),
          account_type: "checking",
          initial_balance_cents: balance,
          open_finance_connection_id: connId,
          created_by: auth.userId,
        });
        created += 1;
      }
    }
    // Etapa 59 — consulta real de transações recentes (últimos 30 dias) para histórico de sincronização.
    let transactions = 0;
    const since = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
    try {
      if (conn.provider === "pluggy") {
        const r = await safeFetch(
          `https://api.pluggy.ai/transactions?itemId=${encodeURIComponent(String(conn.item_id))}&from=${since}`,
          { headers: { "X-API-KEY": token } },
        );
        if (r.ok && Array.isArray(r.body["results"])) transactions = (r.body["results"] as unknown[]).length;
      } else if (conn.provider === "belvo") {
        const r = await safeFetch(
          `https://sandbox.belvo.com/api/transactions/?link=${encodeURIComponent(String(conn.item_id))}&date_from=${since}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (r.ok && Array.isArray(r.body["results"])) transactions = (r.body["results"] as unknown[]).length;
      }
    } catch {
      transactions = 0;
    }
    const nowIso = new Date().toISOString();
    await admin
      .from("cf_open_finance_connections")
      .update({ status: "connected", last_sync_at: nowIso, last_transaction_sync_at: nowIso, last_error: "" })
      .eq("id", connId);
    if (syncLog?.id) {
      await admin
        .from("cf_open_finance_sync_logs")
        .update({ status: "success", accounts: accounts.length, transactions, finished_at: nowIso })
        .eq("id", syncLog.id);
    }
    await audit(ctx, "openfinance.sync", "cf_open_finance_connections", connId, { accounts: accounts.length, created, transactions });
    return jsonResponse(req, { data: { synced: accounts.length, accounts_created: created, transactions }, error: null });
  }
  if (req.method === "POST" && action === "revoke") {
    const connId = String(body.connection_id ?? id ?? "");
    const { data: conn } = await admin
      .from("cf_open_finance_connections")
      .select("id, provider, item_id, credentials_ciphertext")
      .eq("id", connId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!conn) throw new ResponseError("Conexão não encontrada.", 404);
    const creds = await readCreds(conn.credentials_ciphertext);
    const { token } = await openFinanceToken(String(conn.provider), creds);
    if (conn.provider === "pluggy" && token && conn.item_id) {
      await safeFetch(`https://api.pluggy.ai/items/${encodeURIComponent(String(conn.item_id))}`, {
        method: "DELETE",
        headers: { "X-API-KEY": token },
      });
    }
    await admin
      .from("cf_open_finance_connections")
      .update({ status: "revoked", credentials_ciphertext: "", last_error: "" })
      .eq("id", connId);
    // Etapa 61 — revoga também o consentimento registrado.
    await admin
      .from("cf_open_finance_consents")
      .update({ status: "revoked", revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("workspace_id", auth.workspaceId)
      .eq("connection_id", connId)
      .in("status", ["pending", "authorized"]);
    await audit(ctx, "openfinance.revoke", "cf_open_finance_connections", connId, {});
    return jsonResponse(req, { data: { revoked: true }, error: null });
  }
  return jsonResponse(req, { data: null, error: "Ação Open Finance não encontrada." }, 404);
}

// ── ERP ──────────────────────────────────────────────────────────────────────

export async function erpRequest(provider: string, creds: Creds, path: string, method: string, payload?: unknown): Promise<{ ok: boolean; body: Record<string, unknown>; error: string }> {
  const def = ERP_PROVIDERS.find((p) => p.key === provider);
  if (!def) return { ok: false, body: {}, error: "ERP não suportado." };
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  let url = `${def.base}${path}`;
  if (provider === "omie") {
    if (!creds.app_key || !creds.app_secret) return { ok: false, body: {}, error: "Informe App Key e App Secret da Omie." };
    const r = await safeFetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ call: path.split("/").filter(Boolean).pop() ?? "", app_key: creds.app_key, app_secret: creds.app_secret, param: [payload ?? {}] }),
    });
    return { ok: r.ok, body: r.body, error: r.error };
  }
  if (provider === "conta_azul") {
    if (!creds.access_token) return { ok: false, body: {}, error: "Token OAuth do Conta Azul não configurado." };
    headers["Authorization"] = `Bearer ${creds.access_token}`;
  } else if (provider === "bling") {
    if (!creds.access_token) return { ok: false, body: {}, error: "Token OAuth do Bling não configurado." };
    headers["Authorization"] = `Bearer ${creds.access_token}`;
  } else if (provider === "tiny") {
    if (!creds.token) return { ok: false, body: {}, error: "Token do Tiny não configurado." };
    url = `${def.base}${path}?token=${encodeURIComponent(creds.token)}&formato=json`;
  } else if (provider === "sankhya") {
    if (!creds.bearer_token) return { ok: false, body: {}, error: "Bearer token do Sankhya não configurado." };
    headers["Authorization"] = `Bearer ${creds.bearer_token}`;
  }
  const r = await safeFetch(url, { method, headers, body: payload !== undefined ? JSON.stringify(payload) : undefined });
  return { ok: r.ok, body: r.body, error: r.error };
}

async function handleErp(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body, id } = ctx;
  if (req.method === "GET" && action === "logs") {
    const { data } = await admin
      .from("cf_erp_sync_logs")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .order("started_at", { ascending: false })
      .limit(80);
    return jsonResponse(req, { data: data ?? [], error: null });
  }
  if (req.method === "GET" && action === "queue") {
    const { data } = await admin
      .from("cf_erp_sync_queue")
      .select("id, connection_id, provider, entity, local_id, status, attempts, max_attempts, next_attempt_at, last_error, created_at, updated_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(120);
    return jsonResponse(req, { data: data ?? [], error: null });
  }
  if (req.method === "POST" && action === "queue-process") {
    const { processErpQueue } = await import("./erp-queue.server");
    const result = await processErpQueue({ admin, workspaceId: auth.workspaceId, limit: 20 });
    return jsonResponse(req, { data: result, error: null });
  }
  if (req.method === "GET") {
    const { data } = await admin
      .from("cf_erp_connections")
      .select("id, provider, name, status, field_mapping, sync_enabled, last_sync_at, last_error, created_at")
      .eq("workspace_id", auth.workspaceId);
    return jsonResponse(req, { data: { connections: data ?? [], providers: ERP_PROVIDERS }, error: null });
  }
  if (req.method === "PUT" || (req.method === "POST" && action === "save")) {
    const provider = String(body.provider ?? "");
    if (!ERP_PROVIDERS.some((p) => p.key === provider)) throw new ResponseError("ERP inválido.", 400);
    const { data: current } = await admin
      .from("cf_erp_connections")
      .select("credentials_ciphertext")
      .eq("workspace_id", auth.workspaceId)
      .eq("provider", provider)
      .maybeSingle();
    const prev = await readCreds(current?.credentials_ciphertext);
    const incoming = (body.credentials ?? {}) as Creds;
    const merged: Creds = { ...prev };
    for (const [k, v] of Object.entries(incoming)) if (String(v ?? "").trim()) merged[k] = String(v).trim();
    const sealed = await sealCreds(merged);
    const { data, error } = await admin
      .from("cf_erp_connections")
      .upsert(
        {
          workspace_id: auth.workspaceId,
          provider,
          name: String(body.name ?? provider).slice(0, 120),
          status: sealed ? "connected" : "disconnected",
          credentials_ciphertext: sealed,
          field_mapping: (body.field_mapping ?? {}) as Record<string, unknown>,
          sync_enabled: body.sync_enabled === true,
          updated_at: new Date().toISOString(),
          created_by: auth.userId,
        },
        { onConflict: "workspace_id,provider" },
      )
      .select("id, provider, name, status, field_mapping, sync_enabled, last_sync_at, last_error")
      .single();
    if (error || !data) throw new ResponseError("Erro ao salvar conexão ERP.", 500);
    await audit(ctx, "erp.save", "cf_erp_connections", String(data.id), { provider });
    return jsonResponse(req, { data, error: null });
  }
  if (req.method === "POST" && action === "test") {
    const connId = String(body.connection_id ?? id ?? "");
    const { data: conn } = await admin
      .from("cf_erp_connections")
      .select("*")
      .eq("id", connId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!conn) throw new ResponseError("Conexão ERP não encontrada.", 404);
    const creds = await readCreds(conn.credentials_ciphertext);
    const probe: Record<string, string> = {
      omie: "/geral/clientes/",
      conta_azul: "/v1/pessoas?page=1&size=1",
      bling: "/contatos?pagina=1&limite=1",
      tiny: "/contatos.pesquisa.php",
      sankhya: "/servicos",
    };
    const r = await erpRequest(String(conn.provider), creds, probe[String(conn.provider)] ?? "/", "GET");
    await admin
      .from("cf_erp_connections")
      .update({ status: r.ok ? "connected" : "error", last_error: r.error, updated_at: new Date().toISOString() })
      .eq("id", connId);
    return jsonResponse(req, { data: { ok: r.ok, error: r.error }, error: null });
  }
  if (req.method === "POST" && action === "sync") {
    const connId = String(body.connection_id ?? id ?? "");
    const entity = String(body.entity ?? "clients");
    const trigger = body.trigger === "auto" ? "auto" : "manual";
    const { data: conn } = await admin
      .from("cf_erp_connections")
      .select("*")
      .eq("id", connId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!conn) throw new ResponseError("Conexão ERP não encontrada.", 404);
    const creds = await readCreds(conn.credentials_ciphertext);
    const { data: logRow } = await admin
      .from("cf_erp_sync_logs")
      .insert({ workspace_id: auth.workspaceId, connection_id: connId, provider: conn.provider, entity, direction: "push", trigger, status: "partial" })
      .select("id")
      .single();
    let total = 0;
    let synced = 0;
    let skipped = 0;
    let failed = 0;
    let lastError = "";
    const table = entity === "clients" ? "cf_clients" : entity === "charges" ? "cf_charges" : entity === "payables" ? "cf_payables" : "";
    if (!table) throw new ResponseError("Entidade ERP não suportada.", 400);
    const { data: rows } = await admin.from(table).select("*").eq("workspace_id", auth.workspaceId).limit(50);
    for (const row of (rows ?? []) as Array<Record<string, unknown>>) {
      total += 1;
      const localId = String(row["id"]);
      const { data: link } = await admin
        .from("cf_erp_entity_links")
        .select("id, external_id")
        .eq("connection_id", connId)
        .eq("entity", entity)
        .eq("local_id", localId)
        .maybeSingle();
      if (link?.external_id) {
        skipped += 1;
        continue;
      }
      const payload = {
        name: String(row["name"] ?? row["title"] ?? row["description"] ?? ""),
        document: String(row["cpf_masked"] ?? row["document"] ?? ""),
        email: String(row["email"] ?? ""),
        phone: String(row["phone_raw"] ?? row["phone"] ?? ""),
        amount: Number(row["amount_cents"] ?? 0) / 100,
        due_date: row["due_date"] ?? null,
        external_ref: localId,
      };
      const path = entity === "clients" ? "/geral/clientes/" : entity === "charges" ? "/financas/contareceber/" : "/financas/contapagar/";
      const r = await erpRequest(String(conn.provider), creds, path, "POST", payload);
      if (r.ok) {
        synced += 1;
        await admin.from("cf_erp_entity_links").upsert(
          {
            workspace_id: auth.workspaceId,
            connection_id: connId,
            entity,
            local_id: localId,
            external_id: String(r.body["codigo"] ?? r.body["id"] ?? r.body["uuid"] ?? localId),
            payload_hash: await sha256Hex(JSON.stringify(payload)),
          },
          { onConflict: "connection_id,entity,local_id" },
        );
      } else {
        failed += 1;
        lastError = r.error;
        // Etapa 59 — falha entra na fila com backoff progressivo para reprocessamento.
        await admin.from("cf_erp_sync_queue").insert({
          workspace_id: auth.workspaceId,
          connection_id: connId,
          provider: String(conn.provider),
          entity,
          local_id: localId,
          payload,
          status: "pending",
          attempts: 0,
          max_attempts: 5,
          next_attempt_at: new Date(Date.now() + 60_000).toISOString(),
          last_error: r.error.slice(0, 400),
        });
      }
    }
    const status = failed === 0 ? "success" : synced > 0 ? "partial" : "failed";
    await admin
      .from("cf_erp_sync_logs")
      .update({ status, total, synced, skipped, failed, error: lastError.slice(0, 400), finished_at: new Date().toISOString() })
      .eq("id", logRow?.id ?? "");
    await admin
      .from("cf_erp_connections")
      .update({ last_sync_at: new Date().toISOString(), last_error: lastError.slice(0, 400), status: failed === total && total > 0 ? "error" : "connected" })
      .eq("id", connId);
    await audit(ctx, "erp.sync", "cf_erp_connections", connId, { entity, total, synced, skipped, failed });
    return jsonResponse(req, { data: { status, total, synced, skipped, failed, error: lastError }, error: null });
  }
  return jsonResponse(req, { data: null, error: "Ação ERP não encontrada." }, 404);
}

// ── Central de Integrações ───────────────────────────────────────────────────

async function handleHub(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body, id } = ctx;
  if (req.method === "GET" && action === "events") {
    const { data } = await admin
      .from("cf_integration_events")
      .select("id, provider, event, direction, status, attempts, error, duration_ms, created_at, processed_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(120);
    return jsonResponse(req, { data: data ?? [], error: null });
  }
  if (req.method === "GET" && action === "monitor") {
    const since = new Date(Date.now() - 7 * 86400_000).toISOString();
    const [{ data: events }, { data: conns }] = await Promise.all([
      admin.from("cf_integration_events").select("status, duration_ms, created_at").eq("workspace_id", auth.workspaceId).gte("created_at", since).limit(2000),
      admin.from("cf_integration_connections").select("id, provider, status, last_sync_at, last_error").eq("workspace_id", auth.workspaceId),
    ]);
    const ev = (events ?? []) as Array<Record<string, unknown>>;
    const processed = ev.filter((e) => e["status"] === "processed").length;
    const failed = ev.filter((e) => e["status"] === "failed").length;
    const pending = ev.filter((e) => e["status"] === "pending").length;
    const durations = ev.map((e) => Number(e["duration_ms"] ?? 0)).filter((n) => n > 0);
    const avg = durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;
    const list = (conns ?? []) as Array<Record<string, unknown>>;
    return jsonResponse(req, {
      data: {
        active: list.filter((c) => c["status"] === "connected").length,
        disconnected: list.filter((c) => c["status"] !== "connected").length,
        processed,
        pending,
        failed,
        avg_duration_ms: avg,
        success_rate: processed + failed > 0 ? Math.round((processed / (processed + failed)) * 100) : null,
        last_execution_at: ev[0]?.["created_at"] ?? null,
      },
      error: null,
    });
  }
  if (req.method === "GET" && action === "inbound-endpoints") {
    const { data } = await admin
      .from("cf_inbound_endpoints")
      .select("id, provider, endpoint_key, allowed_events, is_active, last_received_at, received_count, last_error, created_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(50);
    return jsonResponse(req, { data: data ?? [], error: null });
  }
  if (req.method === "POST" && action === "inbound-endpoint-toggle") {
    const endpointId = String(body.endpoint_id ?? id ?? "").trim();
    if (!endpointId) throw new ResponseError("Informe o endpoint.", 400);
    const isActive = body.is_active === true;
    const { data, error } = await admin
      .from("cf_inbound_endpoints")
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq("id", endpointId)
      .eq("workspace_id", auth.workspaceId)
      .select("id, provider, endpoint_key, allowed_events, is_active")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Endpoint não encontrado.", 404);
    await audit(ctx, "integration.inbound.toggle", "cf_inbound_endpoints", endpointId, { is_active: isActive });
    return jsonResponse(req, { data, error: null });
  }
  if (req.method === "GET") {
    const { data } = await admin
      .from("cf_integration_connections")
      .select("id, provider, category, name, status, config, is_active, last_sync_at, last_error, last_test_at, last_test_ok, last_test_message, events, created_at")
      .eq("workspace_id", auth.workspaceId);
    return jsonResponse(req, { data: { connections: data ?? [], catalog: INTEGRATION_CATALOG, events: INTEGRATION_EVENTS }, error: null });
  }
  if (req.method === "PUT" || (req.method === "POST" && action === "save")) {
    const provider = String(body.provider ?? "");
    if (!INTEGRATION_CATALOG.some((c) => c.provider === provider)) throw new ResponseError("Integração não suportada.", 400);
    const { data: current } = await admin
      .from("cf_integration_connections")
      .select("credentials_ciphertext")
      .eq("workspace_id", auth.workspaceId)
      .eq("provider", provider)
      .maybeSingle();
    const prev = await readCreds(current?.credentials_ciphertext);
    const incoming = (body.credentials ?? {}) as Creds;
    const merged: Creds = { ...prev };
    for (const [k, v] of Object.entries(incoming)) if (String(v ?? "").trim()) merged[k] = String(v).trim();
    const config = (body.config ?? {}) as Record<string, unknown>;
    if (typeof config["url"] === "string" && config["url"]) {
      const check = validateSafeExternalUrl(config["url"]);
      if (!check.valid) throw new ResponseError(check.error ?? "URL inválida.", 400);
    }
    const events = Array.isArray(body.events)
      ? (body.events as unknown[])
          .map(String)
          .filter((e) => INTEGRATION_EVENTS.includes(e as (typeof INTEGRATION_EVENTS)[number]) || e === "*")
          .slice(0, 30)
      : [];
    const sealed = await sealCreds(merged);
    const { data, error } = await admin
      .from("cf_integration_connections")
      .upsert(
        {
          workspace_id: auth.workspaceId,
          provider,
          category: String(INTEGRATION_CATALOG.find((c) => c.provider === provider)?.category ?? "automacao"),
          name: String(body.name ?? provider).slice(0, 120),
          status: sealed || Object.keys(config).length > 0 ? "connected" : "disconnected",
          config,
          events,
          credentials_ciphertext: sealed,
          is_active: body.is_active !== false,
          updated_at: new Date().toISOString(),
          created_by: auth.userId,
        },
        { onConflict: "workspace_id,provider" },
      )
      .select("id, provider, category, name, status, config, is_active, last_sync_at, last_error, last_test_at, last_test_ok, last_test_message, events")
      .single();
    if (error || !data) throw new ResponseError("Erro ao salvar integração.", 500);
    await audit(ctx, "integration.save", "cf_integration_connections", String(data.id), { provider, events });
    return jsonResponse(req, { data, error: null });
  }
  if (req.method === "POST" && action === "test") {
    const connId = String(body.connection_id ?? id ?? "");
    const { data: conn } = await admin
      .from("cf_integration_connections")
      .select("*")
      .eq("id", connId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!conn) throw new ResponseError("Integração não encontrada.", 404);
    const creds = await readCreds(conn.credentials_ciphertext);
    const config = (conn.config ?? {}) as Record<string, unknown>;
    let ok = false;
    let err = "";
    if (conn.provider === "slack") {
      const r = await safeFetch("https://slack.com/api/auth.test", {
        method: "POST",
        headers: { Authorization: `Bearer ${creds.bot_token ?? ""}`, "Content-Type": "application/json" },
      });
      ok = r.body["ok"] === true;
      err = ok ? "" : String(r.body["error"] ?? r.error);
    } else if (conn.provider === "telegram") {
      const r = await safeFetch(`https://api.telegram.org/bot${creds.bot_token ?? ""}/getMe`, {});
      ok = r.body["ok"] === true;
      err = ok ? "" : String(r.body["description"] ?? r.error);
    } else if (conn.provider === "n8n" || conn.provider === "make" || conn.provider === "zapier") {
      const url = String(config["url"] ?? "");
      if (!url) {
        err = "Informe a URL do webhook.";
      } else {
        const check = validateSafeExternalUrl(url);
        if (!check.valid) {
          err = check.error ?? "URL inválida.";
        } else {
          const r = await safeFetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(creds.secret ? { "X-CF-Secret": creds.secret } : {}) },
            body: JSON.stringify({ event: "integration.test", workspace_id: auth.workspaceId, sent_at: new Date().toISOString() }),
          });
          ok = r.ok;
          err = r.error;
        }
      }
    } else if (conn.provider === "google_sheets") {
      const sheetId = String(config["spreadsheet_id"] ?? "");
      if (!creds.access_token || !sheetId) err = "Informe o token OAuth e o ID da planilha.";
      else {
        const r = await safeFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}`, {
          headers: { Authorization: `Bearer ${creds.access_token}` },
        });
        ok = r.ok;
        err = r.error;
      }
    } else if (conn.provider === "google_calendar" || conn.provider === "outlook_calendar") {
      const url = conn.provider === "google_calendar" ? "https://www.googleapis.com/calendar/v3/users/me/calendarList" : "https://graph.microsoft.com/v1.0/me/calendars";
      if (!creds.access_token) err = "Informe o token OAuth.";
      else {
        const r = await safeFetch(url, { headers: { Authorization: `Bearer ${creds.access_token}` } });
        ok = r.ok;
        err = r.error;
      }
    } else if (["rd_station", "pipedrive", "hubspot"].includes(String(conn.provider))) {
      const token = creds.api_token ?? creds.access_token ?? "";
      if (!token) err = "Informe o token da API do CRM.";
      else {
        const url =
          conn.provider === "pipedrive"
            ? "https://api.pipedrive.com/v1/users/me"
            : conn.provider === "hubspot"
              ? "https://api.hubapi.com/crm/v3/objects/contacts?limit=1"
              : "https://api.rd.services/crm/v2/contacts?limit=1";
        const r = await safeFetch(url, { headers: { Authorization: `Bearer ${token}` } });
        ok = r.ok;
        err = r.error;
      }
    } else {
      err = "Teste de conexão não disponível para este provedor.";
    }
    await admin
      .from("cf_integration_connections")
      .update({
        status: ok ? "connected" : "error",
        last_error: err.slice(0, 400),
        last_test_at: new Date().toISOString(),
        last_test_ok: ok,
        last_test_message: (ok ? "Conexão validada com sucesso." : err).slice(0, 400),
        updated_at: new Date().toISOString(),
      })
      .eq("id", connId);
    return jsonResponse(req, { data: { ok, error: err }, error: null });
  }
  if (req.method === "POST" && action === "dispatch") {
    const event = String(body.event ?? "");
    if (!INTEGRATION_EVENTS.includes(event as (typeof INTEGRATION_EVENTS)[number])) {
      throw new ResponseError("Evento de integração inválido.", 400);
    }
    const { dispatchIntegrationEvent } = await import("./dispatch.server");
    const result = await dispatchIntegrationEvent(admin, auth.workspaceId, event, (body.payload ?? {}) as Record<string, unknown>);
    return jsonResponse(req, { data: result, error: null });
  }
  if (req.method === "POST" && action === "reprocess") {
    const eventId = String(body.event_id ?? id ?? "");
    const { data: ev } = await admin
      .from("cf_integration_events")
      .select("*")
      .eq("id", eventId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!ev) throw new ResponseError("Evento não encontrado.", 404);
    const { dispatchIntegrationEvent } = await import("./dispatch.server");
    const result = await dispatchIntegrationEvent(admin, auth.workspaceId, String(ev.event), (ev.payload ?? {}) as Record<string, unknown>, String(ev.provider));
    await admin.from("cf_integration_events").update({ status: "processed", processed_at: new Date().toISOString(), error: "" }).eq("id", eventId);
    await audit(ctx, "integration.reprocess", "cf_integration_events", eventId, { event: ev.event });
    return jsonResponse(req, { data: result, error: null });
  }
  if (req.method === "POST" && action === "inbound-endpoint") {
    const provider = String(body.provider ?? "generic").slice(0, 40);
    const key = `${provider}-${crypto.randomUUID().slice(0, 12)}`;
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(24)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const { data, error } = await admin
      .from("cf_inbound_endpoints")
      .insert({
        workspace_id: auth.workspaceId,
        provider,
        endpoint_key: key,
        secret_ciphertext: await sealIntegration(secret),
        allowed_events: Array.isArray(body.allowed_events) ? (body.allowed_events as string[]).map(String) : [],
        created_by: auth.userId,
      })
      .select("id, provider, endpoint_key, allowed_events, is_active, created_at")
      .single();
    if (error || !data) throw new ResponseError("Erro ao criar endpoint de entrada.", 500);
    await audit(ctx, "integration.inbound.create", "cf_inbound_endpoints", String(data.id), { provider });
    return jsonResponse(
      req,
      {
        data: {
          ...data,
          url: `${ctx.origin}/api/public/cf-webhook-integration?key=${key}`,
          secret,
          note: "O segredo é exibido apenas uma vez. Assine o corpo com HMAC-SHA256 no header X-CF-Signature e envie o timestamp em X-CF-Timestamp.",
        },
        error: null,
      },
      201,
    );
  }
  return jsonResponse(req, { data: null, error: "Ação de integração não encontrada." }, 404);
}

export async function handleIntegrations(ctx: AdvCtx): Promise<Response> {
  const { req, url, action } = ctx;
  try {
    assertCan(ctx.access, "developer", req.method === "GET" ? "view" : "edit");
    const section = url.searchParams.get("section") ?? action;
    if (section === "open-finance") return await handleOpenFinance(ctx);
    if (section === "erp") return await handleErp(ctx);
    return await handleHub(ctx);
  } catch (err) {
    // Fase 58 — respostas HTTP padronizadas com código interno, sem expor segredos.
    const { errorResponse } = await import("./errors");
    return errorResponse(req, err);
  }
}
