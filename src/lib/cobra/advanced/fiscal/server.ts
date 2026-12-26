import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { openIntegration, sealIntegration } from "../../integration-secrets.server";
import { sanitizeErrorText } from "../health-utils";
import type { AdvCtx } from "../context";

/**
 * Fase 55 — Emissão fiscal (Focus NFe, PlugNotas, eNotas).
 * Chamadas reais às APIs dos provedores usando as credenciais da própria empresa.
 * Sem credenciais configuradas o sistema responde 409 e NUNCA simula emissão.
 * A emissão automática só ocorre quando a empresa habilita e a regra fiscal permite.
 */

export const FISCAL_PROVIDERS = [
  { key: "focus_nfe", label: "Focus NFe", docs: ["nfse", "nfe"], base: "https://api.focusnfe.com.br", homolog: "https://homologacao.focusnfe.com.br" },
  { key: "plugnotas", label: "PlugNotas", docs: ["nfse", "nfe"], base: "https://api.plugnotas.com.br", homolog: "https://api.plugnotas.com.br" },
  { key: "enotas", label: "eNotas", docs: ["nfse"], base: "https://api.enotasgw.com.br", homolog: "https://api.enotasgw.com.br" },
] as const;

interface FiscalCreds {
  token?: string;
  api_key?: string;
  empresa_id?: string;
  client_id?: string;
  client_secret?: string;
}

async function audit(ctx: AdvCtx, action: string, entityId: string, metadata: Record<string, unknown>) {
  await ctx.admin.from("cf_audit_logs").insert({
    workspace_id: ctx.auth.workspaceId,
    actor_user_id: ctx.auth.userId,
    action,
    entity_type: "cf_fiscal_documents",
    entity_id: entityId,
    metadata,
  });
}

async function loadSettings(ctx: AdvCtx) {
  const { data } = await ctx.admin
    .from("cf_fiscal_settings")
    .select("*")
    .eq("workspace_id", ctx.auth.workspaceId)
    .maybeSingle();
  return (data ?? null) as Record<string, unknown> | null;
}

async function readCreds(settings: Record<string, unknown> | null): Promise<FiscalCreds> {
  const sealed = String(settings?.["credentials_ciphertext"] ?? "");
  if (!sealed) return {};
  try {
    return JSON.parse(await openIntegration(sealed)) as FiscalCreds;
  } catch {
    return {};
  }
}

function providerBase(provider: string, environment: string): string {
  const def = FISCAL_PROVIDERS.find((p) => p.key === provider) ?? FISCAL_PROVIDERS[0];
  return environment === "production" ? def.base : def.homolog;
}

/** Envia a nota ao provedor configurado. Retorna status e dados reais da resposta. */
async function callProvider(
  provider: string,
  environment: string,
  creds: FiscalCreds,
  docType: string,
  ref: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; status: string; body: Record<string, unknown>; error: string }> {
  const base = providerBase(provider, environment);
  let url = "";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (provider === "focus_nfe") {
    if (!creds.token) return { ok: false, status: "rejected", body: {}, error: "Token do Focus NFe não configurado." };
    headers["Authorization"] = `Basic ${btoa(`${creds.token}:`)}`;
    url = `${base}/v2/${docType === "nfe" ? "nfe" : "nfse"}?ref=${encodeURIComponent(ref)}`;
  } else if (provider === "plugnotas") {
    if (!creds.api_key) return { ok: false, status: "rejected", body: {}, error: "API key do PlugNotas não configurada." };
    headers["x-api-key"] = creds.api_key;
    url = `${base}/nfse`;
  } else if (provider === "enotas") {
    if (!creds.api_key || !creds.empresa_id) {
      return { ok: false, status: "rejected", body: {}, error: "Token e ID da empresa do eNotas não configurados." };
    }
    headers["Authorization"] = `Basic ${btoa(`${creds.api_key}:`)}`;
    url = `${base}/v1/empresas/${encodeURIComponent(creds.empresa_id)}/nfse`;
  } else {
    return { ok: false, status: "rejected", body: {}, error: "Provedor fiscal não suportado." };
  }
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await resp.text();
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = { raw: text.slice(0, 500) };
    }
    if (!resp.ok) {
      return {
        ok: false,
        status: "rejected",
        body,
        error: sanitizeErrorText(body["mensagem"] ?? body["message"] ?? body["error"] ?? `HTTP ${resp.status}`),
      };
    }
    const status = String(body["status"] ?? "").toLowerCase();
    const authorized = ["autorizado", "authorized", "concluido", "processed", "emitida"].includes(status) || resp.status === 200 || resp.status === 201;
    return { ok: true, status: authorized ? "authorized" : "processing", body, error: "" };
  } catch (err) {
    return { ok: false, status: "rejected", body: {}, error: sanitizeErrorText(err instanceof Error ? err.message : "Falha de rede") };
  }
}

/** Decide se a regra fiscal configurada permite emissão automática para esta cobrança. */
export function shouldAutoIssue(
  settings: Record<string, unknown> | null,
  charge: { amount_cents: number; client_document: string; client_name: string },
): { allowed: boolean; reason: string } {
  if (!settings) return { allowed: false, reason: "Configuração fiscal não cadastrada." };
  if (settings["auto_issue_enabled"] !== true) return { allowed: false, reason: "Emissão automática desabilitada pela empresa." };
  if (!String(settings["cnpj"] ?? "").trim()) return { allowed: false, reason: "CNPJ do emitente não configurado." };
  if (!String(settings["codigo_servico"] ?? "").trim()) return { allowed: false, reason: "Código de serviço não configurado." };
  const rules = (settings["auto_issue_rules"] ?? {}) as Record<string, unknown>;
  const minCents = Math.round(Number(rules["min_amount_cents"] ?? 0)) || 0;
  if (minCents > 0 && charge.amount_cents < minCents) {
    return { allowed: false, reason: "Valor abaixo do mínimo configurado para emissão automática." };
  }
  if (rules["require_client_document"] === true && charge.client_document.replace(/\D/g, "").length < 11) {
    return { allowed: false, reason: "Cliente sem CPF/CNPJ válido para emissão." };
  }
  const allowedNatures = Array.isArray(rules["natures"]) ? (rules["natures"] as unknown[]).map(String) : [];
  const natureza = String(settings["natureza_operacao"] ?? "");
  if (allowedNatures.length > 0 && !allowedNatures.includes(natureza)) {
    return { allowed: false, reason: "Natureza da operação não habilitada para emissão automática." };
  }
  return { allowed: true, reason: "Regra fiscal permite emissão automática." };
}

async function issueDocument(
  ctx: AdvCtx,
  input: { charge_id?: string; payment_id?: string; doc_type?: string; amount_cents?: number; force?: boolean },
): Promise<Record<string, unknown>> {
  const { admin, auth } = ctx;
  const settings = await loadSettings(ctx);
  if (!settings) throw new ResponseError("Configure os dados fiscais da empresa antes de emitir.", 409);
  const creds = await readCreds(settings);
  const provider = String(settings["provider"] ?? "focus_nfe");
  const environment = String(settings["environment"] ?? "homologation");
  const docType = input.doc_type === "nfe" ? "nfe" : "nfse";
  let charge: Record<string, unknown> | null = null;
  let client: Record<string, unknown> | null = null;
  if (input.charge_id) {
    const { data } = await admin
      .from("cf_charges")
      .select("id, charge_code, title, amount_cents, paid_amount_cents, status, client_id, cf_clients(name, cpf_masked, email, phone_raw, address)")
      .eq("id", input.charge_id)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!data) throw new ResponseError("Cobrança não encontrada.", 404);
    charge = data as Record<string, unknown>;
    client = (charge["cf_clients"] ?? null) as Record<string, unknown> | null;
  }
  const amount = Math.round(Number(input.amount_cents ?? charge?.["paid_amount_cents"] ?? charge?.["amount_cents"] ?? 0));
  if (amount <= 0) throw new ResponseError("Valor inválido para emissão fiscal.", 400);
  if (!input.force && charge) {
    const check = shouldAutoIssue(settings, {
      amount_cents: amount,
      client_document: String(client?.["cpf_masked"] ?? ""),
      client_name: String(client?.["name"] ?? ""),
    });
    if (!check.allowed) throw new ResponseError(check.reason, 409);
  }
  const idempotencyKey = `${docType}:${input.charge_id ?? "avulso"}:${input.payment_id ?? "manual"}:${amount}`;
  const { data: existing } = await admin
    .from("cf_fiscal_documents")
    .select("*")
    .eq("workspace_id", auth.workspaceId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (existing && ["authorized", "processing", "pending"].includes(String(existing.status))) {
    return existing as Record<string, unknown>;
  }
  const ref = `${auth.workspaceId.slice(0, 8)}-${idempotencyKey}`.replace(/[^a-zA-Z0-9-]/g, "-").slice(0, 60);
  const payload: Record<string, unknown> = {
    ref,
    cnpj_emitente: String(settings["cnpj"] ?? "").replace(/\D/g, ""),
    razao_social: String(settings["razao_social"] ?? ""),
    inscricao_municipal: String(settings["inscricao_municipal"] ?? ""),
    inscricao_estadual: String(settings["inscricao_estadual"] ?? ""),
    regime_tributario: String(settings["regime_tributario"] ?? "simples_nacional"),
    codigo_servico: String(settings["codigo_servico"] ?? ""),
    natureza_operacao: String(settings["natureza_operacao"] ?? ""),
    serie: String(settings["serie"] ?? "1"),
    data_emissao: new Date().toISOString(),
    valor_total: Number((amount / 100).toFixed(2)),
    tomador: {
      cpf_cnpj: String(client?.["cpf_masked"] ?? "").replace(/\D/g, ""),
      razao_social: String(client?.["name"] ?? "Consumidor final"),
      email: String(client?.["email"] ?? ""),
      telefone: String(client?.["phone_raw"] ?? ""),
    },
    descricao: String(charge?.["title"] ?? "Serviços prestados"),
    charge_code: String(charge?.["charge_code"] ?? ""),
  };
  const { data: doc, error } = await admin
    .from("cf_fiscal_documents")
    .insert({
      workspace_id: auth.workspaceId,
      charge_id: input.charge_id ?? null,
      payment_id: input.payment_id ?? null,
      client_id: charge?.["client_id"] ?? null,
      doc_type: docType,
      provider,
      environment,
      status: "processing",
      amount_cents: amount,
      idempotency_key: idempotencyKey,
      attempts: 1,
      created_by: auth.userId,
    })
    .select("*")
    .single();
  if (error || !doc) throw new ResponseError("Erro ao registrar documento fiscal.", 500);
  const result = await callProvider(provider, environment, creds, docType, ref, payload);
  const update: Record<string, unknown> = {
    status: result.ok ? result.status : "rejected",
    error: result.error,
    rejection_code: result.ok ? "" : String(result.body["codigo"] ?? result.body["code"] ?? "").slice(0, 40),
    updated_at: new Date().toISOString(),
    provider_document_id: String(result.body["id"] ?? result.body["idNota"] ?? result.body["nota_id"] ?? ""),
    number: String(result.body["numero"] ?? result.body["numeroNota"] ?? ""),
    series: String(result.body["serie"] ?? settings["serie"] ?? ""),
    access_key: String(result.body["chave_nfe"] ?? result.body["chave"] ?? ""),
    protocol: String(result.body["protocolo"] ?? result.body["protocoloNota"] ?? ""),
    pdf_url: String(result.body["url_danfe"] ?? result.body["url_danfse"] ?? result.body["pdf"] ?? ""),
    xml_url: String(result.body["caminho_xml_nota_fiscal"] ?? result.body["url_xml"] ?? result.body["xml"] ?? ""),
    issued_at: result.ok ? new Date().toISOString() : null,
  };
  const { data: updated } = await admin
    .from("cf_fiscal_documents")
    .update(update)
    .eq("id", doc.id)
    .select("*")
    .single();
  await audit(ctx, result.ok ? "fiscal.issue" : "fiscal.issue_failed", String(doc.id), {
    provider,
    environment,
    doc_type: docType,
    status: update.status,
    error: result.error,
  });
  return (updated ?? { ...doc, ...update }) as Record<string, unknown>;
}

/** Ponto de entrada chamado quando um pagamento é confirmado (respeita regra fiscal). */
export async function maybeAutoIssueFiscal(
  admin: AdvCtx["admin"],
  workspaceId: string,
  userId: string | null,
  chargeId: string,
  paymentId: string | null,
): Promise<{ issued: boolean; reason: string; document_id?: string }> {
  const { data: settings } = await admin
    .from("cf_fiscal_settings")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!settings || settings.auto_issue_enabled !== true) return { issued: false, reason: "Emissão automática desabilitada." };
  const { data: charge } = await admin
    .from("cf_charges")
    .select("id, amount_cents, paid_amount_cents, cf_clients(cpf_masked, name)")
    .eq("id", chargeId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!charge) return { issued: false, reason: "Cobrança não encontrada." };
  const client = (Array.isArray(charge.cf_clients) ? charge.cf_clients[0] : charge.cf_clients) ?? {};
  const check = shouldAutoIssue(settings as Record<string, unknown>, {
    amount_cents: Math.round(Number(charge.paid_amount_cents || charge.amount_cents)),
    client_document: String(client["cpf_masked"] ?? ""),
    client_name: String(client["name"] ?? ""),
  });
  if (!check.allowed) return { issued: false, reason: check.reason };
  const fakeCtx = {
    admin,
    auth: { workspaceId, userId: userId ?? "" },
  } as unknown as AdvCtx;
  try {
    const doc = await issueDocument(fakeCtx, { charge_id: chargeId, payment_id: paymentId ?? undefined, force: false });
    return { issued: true, reason: "Documento enviado ao provedor.", document_id: String(doc["id"] ?? "") };
  } catch (err) {
    return { issued: false, reason: err instanceof Error ? err.message : "Falha na emissão automática." };
  }
}

async function handleFiscalInner(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body, id } = ctx;
  assertCan(ctx.access, "finance", req.method === "GET" ? "view" : "edit");

  if (req.method === "GET" && action === "documents") {
    const { data } = await admin
      .from("cf_fiscal_documents")
      .select("id, charge_id, client_id, doc_type, provider, environment, status, amount_cents, number, series, access_key, protocol, pdf_url, xml_url, error, attempts, issued_at, cancelled_at, created_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(200);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "GET") {
    const settings = await loadSettings(ctx);
    const creds = await readCreds(settings);
    const safe = settings
      ? {
          ...settings,
          credentials_ciphertext: undefined,
          credentials_configured: Boolean(creds.token || creds.api_key),
        }
      : null;
    // Etapa 61 — certificado digital A1 e situação de prontidão para emissão real.
    const { listFiscalCertificates, hasValidCertificate } = await import("./certificate.server");
    const certificates = await listFiscalCertificates(admin, auth.workspaceId);
    const certCheck = await hasValidCertificate(admin, auth.workspaceId, settings ? String(settings["certificate_id"] ?? "") || null : null);
    return jsonResponse(req, {
      data: {
        settings: safe,
        providers: FISCAL_PROVIDERS,
        certificates,
        certificate_check: certCheck,
        services: ["nfse", "nfe", "nfce"],
      },
      error: null,
    });
  }

  if (req.method === "PUT" || (req.method === "POST" && action === "settings")) {
    const current = await loadSettings(ctx);
    const currentCreds = await readCreds(current);
    const incoming = (body.credentials ?? {}) as FiscalCreds;
    const merged: FiscalCreds = {
      token: incoming.token || currentCreds.token,
      api_key: incoming.api_key || currentCreds.api_key,
      empresa_id: incoming.empresa_id || currentCreds.empresa_id,
    };
    const sealed = merged.token || merged.api_key ? await sealIntegration(JSON.stringify(merged)) : "";
    const row = {
      workspace_id: auth.workspaceId,
      provider: ["focus_nfe", "plugnotas", "enotas"].includes(String(body.provider)) ? String(body.provider) : "focus_nfe",
      environment: body.environment === "production" ? "production" : "homologation",
      cnpj: String(body.cnpj ?? "").replace(/\D/g, "").slice(0, 14),
      razao_social: String(body.razao_social ?? "").slice(0, 160),
      inscricao_municipal: String(body.inscricao_municipal ?? "").slice(0, 30),
      inscricao_estadual: String(body.inscricao_estadual ?? "").slice(0, 30),
      regime_tributario: ["mei", "simples_nacional", "lucro_presumido", "lucro_real"].includes(String(body.regime_tributario))
        ? String(body.regime_tributario)
        : "simples_nacional",
      codigo_servico: String(body.codigo_servico ?? "").slice(0, 30),
      natureza_operacao: String(body.natureza_operacao ?? "").slice(0, 120),
      serie: String(body.serie ?? "1").slice(0, 10),
      auto_issue_enabled: body.auto_issue_enabled === true,
      auto_issue_rules: (body.auto_issue_rules ?? {}) as Record<string, unknown>,
      // Etapa 61 — dados fiscais completos: município/UF, serviços habilitados, certificado e ambiente.
      municipality_code: String(body.municipality_code ?? "").replace(/\D/g, "").slice(0, 10),
      municipality_name: String(body.municipality_name ?? "").slice(0, 120),
      uf: String(body.uf ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2),
      fiscal_services: Array.isArray(body.fiscal_services)
        ? (body.fiscal_services as unknown[]).map(String).filter((s) => ["nfse", "nfe", "nfce"].includes(s)).slice(0, 3)
        : [],
      certificate_id: body.certificate_id ? String(body.certificate_id) : null,
      provider_company_id: String(body.provider_company_id ?? "").slice(0, 120),
      production_enabled: body.production_enabled === true,
      credentials_ciphertext: sealed,
      updated_by: auth.userId,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await admin
      .from("cf_fiscal_settings")
      .upsert(row, { onConflict: "workspace_id" })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Erro ao salvar configuração fiscal.", 500);
    await audit(ctx, "fiscal.settings.update", auth.workspaceId, { provider: row.provider, environment: row.environment });
    return jsonResponse(req, { data: { ...data, credentials_ciphertext: undefined, credentials_configured: Boolean(sealed) }, error: null });
  }

  if (req.method === "POST" && action === "issue") {
    // Etapa 61 — emissão em produção exige certificado A1 válido, credenciais e ambiente habilitado.
    const settingsForIssue = await loadSettings(ctx);
    if (settingsForIssue && String(settingsForIssue["environment"] ?? "homologation") === "production") {
      if (settingsForIssue["production_enabled"] !== true) {
        throw new ResponseError("Emissão em produção desativada. Ative o ambiente de produção nas configurações fiscais após validar certificado e credenciais.", 409);
      }
      const { hasValidCertificate } = await import("./certificate.server");
      const certCheck = await hasValidCertificate(admin, auth.workspaceId, String(settingsForIssue["certificate_id"] ?? "") || null);
      if (!certCheck.ok) throw new ResponseError(`Emissão em produção bloqueada: ${certCheck.reason}`, 409);
    }
    const doc = await issueDocument(ctx, {
      charge_id: body.charge_id ? String(body.charge_id) : undefined,
      payment_id: body.payment_id ? String(body.payment_id) : undefined,
      doc_type: String(body.doc_type ?? "nfse"),
      amount_cents: body.amount_cents !== undefined ? Math.round(Number(body.amount_cents)) : undefined,
      force: body.force === true,
    });
    return jsonResponse(req, { data: doc, error: null }, 201);
  }

  if (req.method === "POST" && action === "cancel") {
    const docId = String(body.document_id ?? id ?? "").trim();
    const reason = String(body.reason ?? "").trim();
    if (reason.length < 5) throw new ResponseError("Informe o motivo do cancelamento.", 400);
    const { data: doc } = await admin
      .from("cf_fiscal_documents")
      .select("*")
      .eq("id", docId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!doc) throw new ResponseError("Documento fiscal não encontrado.", 404);
    if (doc.status !== "authorized") throw new ResponseError("Somente documentos autorizados podem ser cancelados.", 409);
    const settings = await loadSettings(ctx);
    const creds = await readCreds(settings);
    const provider = String(doc.provider);
    const base = providerBase(provider, String(doc.environment));
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    let url = "";
    if (provider === "focus_nfe") {
      headers["Authorization"] = `Basic ${btoa(`${creds.token ?? ""}:`)}`;
      url = `${base}/v2/${doc.doc_type === "nfe" ? "nfe" : "nfse"}/${encodeURIComponent(String(doc.provider_document_id || doc.idempotency_key))}`;
    } else if (provider === "plugnotas") {
      headers["x-api-key"] = creds.api_key ?? "";
      url = `${base}/nfse/${encodeURIComponent(String(doc.provider_document_id || doc.idempotency_key))}/cancelar`;
    } else {
      headers["Authorization"] = `Basic ${btoa(`${creds.api_key ?? ""}:`)}`;
      url = `${base}/v1/empresas/${encodeURIComponent(creds.empresa_id ?? "")}/nfse/${encodeURIComponent(String(doc.provider_document_id || doc.idempotency_key))}/cancelamento`;
    }
    let ok = false;
    let errText = "";
    try {
      const resp = await fetch(url, {
        method: provider === "focus_nfe" ? "DELETE" : "POST",
        headers,
        body: provider === "focus_nfe" ? undefined : JSON.stringify({ motivo: reason, justificativa: reason }),
        signal: AbortSignal.timeout(20_000),
      });
      ok = resp.ok;
      if (!ok) errText = sanitizeErrorText(`HTTP ${resp.status}`);
    } catch (err) {
      errText = sanitizeErrorText(err instanceof Error ? err.message : "Falha de rede");
    }
    if (!ok) {
      await admin.from("cf_fiscal_documents").update({ error: errText, updated_at: new Date().toISOString() }).eq("id", docId);
      throw new ResponseError(`Cancelamento recusado pelo provedor: ${errText}`, 502);
    }
    await admin
      .from("cf_fiscal_documents")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancel_reason: reason, updated_at: new Date().toISOString() })
      .eq("id", docId);
    await audit(ctx, "fiscal.cancel", docId, { reason });
    return jsonResponse(req, { data: { cancelled: true }, error: null });
  }

  if (req.method === "POST" && action === "status") {
    // Etapa 59 — consulta real da situação do documento no provedor fiscal.
    const docId = String(body.document_id ?? id ?? "").trim();
    const { data: doc } = await admin
      .from("cf_fiscal_documents")
      .select("*")
      .eq("id", docId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!doc) throw new ResponseError("Documento fiscal não encontrado.", 404);
    const settings = await loadSettings(ctx);
    const creds = await readCreds(settings);
    const provider = String(doc.provider);
    const base = providerBase(provider, String(doc.environment));
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    let url = "";
    const ref = encodeURIComponent(String(doc.provider_document_id || doc.idempotency_key));
    if (provider === "focus_nfe") {
      if (!creds.token) throw new ResponseError("Token Focus NFe não configurado.", 409);
      headers["Authorization"] = `Basic ${btoa(`${creds.token}:`)}`;
      url = `${base}/v2/${doc.doc_type === "nfe" ? "nfe" : "nfse"}/${ref}`;
    } else if (provider === "plugnotas") {
      if (!creds.api_key) throw new ResponseError("API key PlugNotas não configurada.", 409);
      headers["x-api-key"] = creds.api_key;
      url = `${base}/nfse/${ref}`;
    } else {
      if (!creds.api_key || !creds.empresa_id) throw new ResponseError("Token e ID da empresa eNotas não configurados.", 409);
      headers["Authorization"] = `Basic ${btoa(`${creds.api_key}:`)}`;
      url = `${base}/v1/empresas/${encodeURIComponent(creds.empresa_id)}/nfse/${ref}`;
    }
    let ok = false;
    let providerBody: Record<string, unknown> = {};
    let errText = "";
    try {
      const resp = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
      ok = resp.ok;
      providerBody = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!ok) errText = sanitizeErrorText(String(providerBody["mensagem"] ?? providerBody["message"] ?? `HTTP ${resp.status}`));
    } catch (err) {
      errText = sanitizeErrorText(err instanceof Error ? err.message : "Falha de rede");
    }
    const rawStatus = String(providerBody["status"] ?? providerBody["situacao"] ?? "").toLowerCase();
    const mapped = !ok
      ? String(doc.status)
      : /autoriz|authorized|concluid|emitid/.test(rawStatus)
        ? "authorized"
        : /cancel/.test(rawStatus)
          ? "cancelled"
          : /rejeit|deneg|erro|error/.test(rawStatus)
            ? "rejected"
            : String(doc.status);
    const update: Record<string, unknown> = {
      status: mapped,
      last_status_check_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      rejection_code: mapped === "rejected" ? String(providerBody["codigo"] ?? providerBody["code"] ?? "").slice(0, 40) : "",
      error: mapped === "rejected" ? errText || String(providerBody["mensagem"] ?? providerBody["message"] ?? "").slice(0, 300) : "",
    };
    if (providerBody["numero"] || providerBody["numeroNota"]) update["number"] = String(providerBody["numero"] ?? providerBody["numeroNota"]);
    if (providerBody["chave_nfe"] || providerBody["chave"]) update["access_key"] = String(providerBody["chave_nfe"] ?? providerBody["chave"]);
    if (providerBody["caminho_xml_nota_fiscal"] || providerBody["url_xml"]) update["xml_url"] = String(providerBody["caminho_xml_nota_fiscal"] ?? providerBody["url_xml"]);
    if (providerBody["url_danfe"] || providerBody["url_danfse"] || providerBody["pdf"]) update["pdf_url"] = String(providerBody["url_danfe"] ?? providerBody["url_danfse"] ?? providerBody["pdf"]);
    await admin.from("cf_fiscal_documents").update(update).eq("id", docId);
    await audit(ctx, "fiscal.status_check", docId, { provider, ok, mapped });
    return jsonResponse(req, { data: { document_id: docId, ok, status: mapped, error: errText }, error: null });
  }

  if (req.method === "POST" && action === "retry") {
    const docId = String(body.document_id ?? id ?? "").trim();
    const { data: doc } = await admin
      .from("cf_fiscal_documents")
      .select("*")
      .eq("id", docId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!doc) throw new ResponseError("Documento fiscal não encontrado.", 404);
    if (doc.status === "authorized") throw new ResponseError("Documento já autorizado.", 409);
    await admin.from("cf_fiscal_documents").delete().eq("id", docId);
    const fresh = await issueDocument(ctx, {
      charge_id: doc.charge_id ?? undefined,
      payment_id: doc.payment_id ?? undefined,
      doc_type: String(doc.doc_type),
      amount_cents: Number(doc.amount_cents),
      force: true,
    });
    return jsonResponse(req, { data: fresh, error: null }, 201);
  }

  return jsonResponse(req, { data: null, error: "Ação fiscal não encontrada." }, 404);
}

/** Fase 58 — envolve o handler com respostas HTTP padronizadas (código interno, sem segredos). */
export async function handleFiscal(ctx: AdvCtx): Promise<Response> {
  try {
    return await handleFiscalInner(ctx);
  } catch (err) {
    const { errorResponse } = await import("../integrations/errors");
    return errorResponse(ctx.req, err);
  }
}
