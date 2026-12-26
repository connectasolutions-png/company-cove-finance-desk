import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import type { AdvCtx } from "../context";
import { PSP_PROVIDERS, pspMeta, type PspMeta } from "../../psp/types";
import { errorResponse, IntegrationError } from "../integrations/errors";
import { PAYMENT_RESOURCES, implementedFor, type PaymentResourceKey } from "./resources";

/**
 * Etapa 59 — Homologação técnica dos meios de pagamento.
 * Matriz Recurso × Provedor derivada do que o adaptador realmente implementa
 * (PSP_PROVIDERS) e do estado real de conexão (cf_psp_providers). O teste executa
 * chamadas reais de leitura no provedor; nenhum pagamento fictício é usado como evidência.
 */

function pendingExternal(meta: PspMeta, resource: PaymentResourceKey): string {
  if (!meta.implemented) return "Adaptador previsto na arquitetura, ainda não implementado.";
  if (!implementedFor(meta, resource)) {
    if (resource === "pix_automatic") return "Depende de habilitação comercial do provedor e do adaptador.";
    if (resource === "split") return "Depende de conta habilitada para split no provedor.";
    return "Recurso não suportado pelo adaptador deste provedor.";
  }
  return "Credenciais válidas da empresa e ambiente de homologação/sandbox do provedor.";
}

async function audit(ctx: AdvCtx, action: string, entityId: string, metadata: Record<string, unknown>) {
  await ctx.admin.from("cf_audit_logs").insert({
    workspace_id: ctx.auth.workspaceId,
    actor_user_id: ctx.auth.userId,
    action,
    entity_type: "cf_payment_homologation_runs",
    entity_id: entityId,
    metadata,
  });
}

async function loadPspStates(ctx: AdvCtx): Promise<Map<string, Record<string, unknown>>> {
  const { data } = await ctx.admin.from("cf_psp_providers").select("*").eq("workspace_id", ctx.auth.workspaceId);
  const out = new Map<string, Record<string, unknown>>();
  for (const r of (data ?? []) as Array<Record<string, unknown>>) out.set(String(r["psp_key"]), r);
  return out;
}

async function loadRuns(ctx: AdvCtx): Promise<Map<string, Record<string, unknown>>> {
  const { data } = await ctx.admin
    .from("cf_payment_homologation_runs")
    .select("*")
    .eq("workspace_id", ctx.auth.workspaceId)
    .order("executed_at", { ascending: false })
    .limit(400);
  const out = new Map<string, Record<string, unknown>>();
  for (const r of (data ?? []) as Array<Record<string, unknown>>) {
    const key = `${String(r["provider"])}:${String(r["resource"])}`;
    if (!out.has(key)) out.set(key, r);
  }
  return out;
}

function connectionStatus(row: Record<string, unknown> | undefined): string {
  if (!row) return "not_configured";
  if (!row["credentials_ciphertext"]) return "not_configured";
  if (row["is_enabled"] !== true) return "disabled";
  const st = String(row["status"] ?? "configured");
  if (st === "verified") return "connected";
  if (st === "error") return "auth_error";
  return "pending_homologation";
}

async function buildRows(ctx: AdvCtx) {
  const [states, runs] = await Promise.all([loadPspStates(ctx), loadRuns(ctx)]);
  const rows: Array<Record<string, unknown>> = [];
  for (const meta of PSP_PROVIDERS) {
    const state = states.get(meta.key);
    const conn = connectionStatus(state);
    for (const res of PAYMENT_RESOURCES) {
      const implemented = implementedFor(meta, res.key);
      const run = runs.get(`${meta.key}:${res.key}`);
      let homologation = "not_configured";
      if (!implemented) homologation = "not_implemented";
      else if (conn === "not_configured") homologation = "not_configured";
      else if (conn === "auth_error") homologation = "auth_error";
      else if (run && run["ok"] === true) homologation = "homologated";
      else homologation = "pending_homologation";
      rows.push({
        provider: meta.key,
        provider_label: meta.label,
        resource: res.key,
        resource_label: res.label,
        implemented,
        connection_status: conn,
        homologation_status: homologation,
        last_test_at: run?.["executed_at"] ?? null,
        last_test_ok: run ? run["ok"] === true : null,
        last_test_message: String(run?.["message"] ?? ""),
        pending_external: pendingExternal(meta, res.key),
      });
    }
  }
  return rows;
}

/** Executa verificação real no provedor (leitura autenticada) e registra evidência. */
async function runRealTest(ctx: AdvCtx, provider: string, resource: string) {
  const meta = pspMeta(provider);
  if (!meta) throw new IntegrationError("CF-INT-404", "Provedor de pagamento não encontrado.");
  const res = PAYMENT_RESOURCES.find((r) => r.key === resource);
  if (!res) throw new IntegrationError("CF-INT-422", "Recurso de pagamento inválido.");
  if (!implementedFor(meta, res.key)) {
    return { ok: false, status: "not_implemented", message: pendingExternal(meta, res.key), code: "CF-INT-409", evidence: { implemented: false } };
  }
  const { verifyPspConnection, loadPspRow, openPspCredentials } = await import("../../psp/service.server");
  const row = await loadPspRow(ctx.admin, ctx.auth.workspaceId, provider);
  const creds = await openPspCredentials(row);
  if (!row || !row.credentials_ciphertext) {
    return { ok: false, status: "not_configured", message: "Credenciais do provedor não configuradas.", code: "CF-INT-409", evidence: {} };
  }
  const verify = await verifyPspConnection({ admin: ctx.admin, workspaceId: ctx.auth.workspaceId, pspKey: provider });
  if (!verify.ok) {
    return { ok: false, status: "auth_error", message: verify.message, code: "CF-INT-401", evidence: { verify: verify.message } };
  }
  const evidence: Record<string, unknown> = { verify: verify.message, environment: row.environment, resource: res.key };
  // Evidências específicas por recurso, sempre por leitura real (nunca cria cobrança fictícia).
  if (provider === "mercadopago" && res.key === "webhook") {
    const { data: mp } = await ctx.admin.from("cf_mp_credentials").select("webhook_secret_ciphertext, mp_user_id").eq("workspace_id", ctx.auth.workspaceId).maybeSingle();
    const hasSecret = Boolean(mp?.webhook_secret_ciphertext);
    const hasUser = Boolean(String(mp?.mp_user_id ?? "").trim());
    evidence["webhook_secret"] = hasSecret;
    evidence["mp_user_id"] = hasUser;
    if (!hasSecret) return { ok: false, status: "pending_homologation", message: "Webhook Secret do Mercado Pago não configurado.", code: "CF-INT-409", evidence };
    if (!hasUser) return { ok: false, status: "pending_homologation", message: "mp_user_id (recebedor) não registrado; confirme o recebedor no painel.", code: "CF-INT-409", evidence };
  }
  if (provider === "mercadopago" && res.key === "pix") {
    const { data: mp } = await ctx.admin.from("cf_mp_credentials").select("pix_enabled").eq("workspace_id", ctx.auth.workspaceId).maybeSingle();
    evidence["pix_enabled"] = mp?.pix_enabled !== false;
    if (mp?.pix_enabled === false) return { ok: false, status: "pending_homologation", message: "PIX desativado nas credenciais Mercado Pago.", code: "CF-INT-409", evidence };
  }
  if (res.key === "split" && !["asaas", "pagbank"].includes(provider)) {
    return { ok: false, status: "pending_homologation", message: "Split nativo disponível apenas em Asaas e PagBank.", code: "CF-INT-409", evidence };
  }
  if (provider === "stripe" && res.key === "webhook") {
    const hasSecret = Boolean(String(creds["webhook_secret"] ?? "").trim());
    evidence["webhook_secret"] = hasSecret;
    if (!hasSecret) return { ok: false, status: "pending_homologation", message: "Webhook Secret (whsec_…) da Stripe não configurado.", code: "CF-INT-409", evidence };
  }
  if (provider === "pagarme" && res.key === "webhook") {
    const hasSecret = Boolean(String(creds["webhook_secret"] ?? "").trim());
    evidence["webhook_secret"] = hasSecret;
    if (!hasSecret) return { ok: false, status: "pending_homologation", message: "Webhook Secret do Pagar.me não configurado.", code: "CF-INT-409", evidence };
  }
  if (res.key === "pix_automatic" && !["asaas", "efi"].includes(provider)) {
    return { ok: false, status: "pending_homologation", message: "PIX Automático exige habilitação comercial no provedor.", code: "CF-INT-409", evidence };
  }
  return { ok: true, status: "homologated", message: `${meta.label}: credencial aceita e recurso ${res.label} disponível no adaptador.`, code: "", evidence: { ...evidence, credentials_checked: Object.keys(creds).length } };
}

export async function handlePaymentHomologation(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body } = ctx;
  try {
    assertCan(ctx.access, "charges", req.method === "GET" ? "view" : "edit");
    if (req.method === "GET") {
      const rows = await buildRows(ctx);
      const summary = {
        total: rows.length,
        implemented: rows.filter((r) => r["implemented"] === true).length,
        homologated: rows.filter((r) => r["homologation_status"] === "homologated").length,
        pending: rows.filter((r) => r["homologation_status"] === "pending_homologation").length,
        not_implemented: rows.filter((r) => r["homologation_status"] === "not_implemented").length,
      };
      return jsonResponse(req, { data: { rows, summary }, error: null });
    }
    if (req.method === "POST" && action === "run") {
      const provider = String(body["provider"] ?? "").trim();
      const resource = String(body["resource"] ?? "").trim();
      const result = await runRealTest(ctx, provider, resource);
      const now = new Date().toISOString();
      const { error } = await admin.from("cf_payment_homologation_runs").insert({
        workspace_id: auth.workspaceId,
        provider,
        resource,
        test_key: `${provider}:${resource}`,
        ok: result.ok,
        status: result.status,
        message: result.message.slice(0, 500),
        code: result.code,
        evidence: result.evidence,
        executed_by: auth.userId,
        executed_at: now,
      });
      if (error) throw new ResponseError("Não foi possível registrar a execução do teste.", 500);
      await audit(ctx, "payment.homologation.run", `${provider}:${resource}`, { provider, resource, ok: result.ok, code: result.code });
      return jsonResponse(req, { data: { provider, resource, ok: result.ok, status: result.status, message: result.message, code: result.code, executed_at: now }, error: null });
    }
    return jsonResponse(req, { data: null, error: "Ação de homologação de pagamentos não encontrada." }, 404);
  } catch (err) {
    return errorResponse(req, err);
  }
}
