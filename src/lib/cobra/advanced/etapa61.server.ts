/**
 * Etapa 61 — Eliminação de pendências técnicas das integrações.
 * Roteado por /api/cf-collection?resource=advanced&sub=etapa61&section=...
 * Seções: oauth, whatsapp-templates, fiscal-certificates, bank-preview, pix-auto,
 * split, open-finance-consents, ai, email, connection-events, pendencies.
 * Nada é simulado: toda ação depende de resposta real do provedor ou de dado persistido.
 */
import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

async function handleOAuth(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body } = ctx;
  assertCan(ctx.access, "developer", req.method === "GET" ? "view" : "edit");
  const mod = await import("./integrations/oauth-tokens.server");
  if (req.method === "GET" && action === "logs") {
    const { data } = await admin
      .from("cf_oauth_refresh_logs")
      .select("id, provider, connection_ref, outcome, attempt, http_status, message, expires_at, created_at")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(120);
    return jsonResponse(req, { data: data ?? [], error: null });
  }
  if (req.method === "GET") {
    const tokens = await mod.listOAuthTokens(admin, auth.workspaceId);
    return jsonResponse(req, { data: { tokens, flows: Object.values(mod.OAUTH_FLOWS).map((f) => ({ key: f.key, label: f.label, rotates_refresh_token: f.rotatesRefreshToken })) }, error: null });
  }
  if (req.method === "POST" && action === "refresh") {
    const provider = str(body["provider"]).trim();
    const ref = str(body["connection_ref"]);
    const { data } = await admin
      .from("cf_oauth_tokens")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .eq("provider", provider)
      .eq("connection_ref", ref)
      .maybeSingle();
    if (!data) throw new ResponseError("Conexão OAuth não encontrada.", 404);
    const res = await mod.refreshOAuthToken({ admin, row: data as unknown as import("./integrations/oauth-tokens.server").OAuthTokenRow });
    return jsonResponse(req, { data: { provider, refreshed: res.refreshed, needs_reauth: res.needsReauth, error: res.error }, error: null });
  }
  if (req.method === "POST" && action === "reconnect") {
    const provider = str(body["provider"]).trim();
    const accessToken = str(body["access_token"]).trim();
    if (!provider || !accessToken) throw new ResponseError("Informe o provedor e o novo access token.", 400);
    const row = await mod.reconnectOAuth({
      admin,
      workspaceId: auth.workspaceId,
      provider,
      connectionRef: str(body["connection_ref"]),
      accessToken,
      refreshToken: str(body["refresh_token"]) || undefined,
      expiresInSeconds: Number(body["expires_in"] ?? 3600) || 3600,
      scope: str(body["scope"]),
    });
    if (!row) throw new ResponseError("Não foi possível reconectar a integração.", 500);
    return jsonResponse(req, { data: { provider, reconnected: true }, error: null });
  }
  if (req.method === "POST" && action === "process-due") {
    const res = await mod.processDueOAuthRefreshes({ admin, workspaceId: auth.workspaceId });
    return jsonResponse(req, { data: res, error: null });
  }
  return jsonResponse(req, { data: null, error: "Ação OAuth não encontrada." }, 404);
}

async function handleFiscalCertificates(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body } = ctx;
  assertCan(ctx.access, "finance", req.method === "GET" ? "view" : "edit");
  const mod = await import("./fiscal/certificate.server");
  if (req.method === "GET") {
    const certificates = await mod.listFiscalCertificates(admin, auth.workspaceId);
    return jsonResponse(req, { data: { certificates }, error: null });
  }
  if (req.method === "POST" && action === "revalidate") {
    const updated = await mod.revalidateFiscalCertificate({ admin, workspaceId: auth.workspaceId, certificateId: str(body["id"]) });
    if (!updated) throw new ResponseError("Certificado não encontrado.", 404);
    return jsonResponse(req, { data: updated, error: null });
  }
  if (req.method === "POST" && action === "delete") {
    await admin.from("cf_fiscal_certificates").delete().eq("id", str(body["id"])).eq("workspace_id", auth.workspaceId);
    return jsonResponse(req, { data: { removed: true }, error: null });
  }
  if (req.method === "POST" || req.method === "PUT") {
    const content = str(body["content"]).trim();
    if (content.length < 100) throw new ResponseError("Envie o conteúdo do certificado digital (PEM ou P12 em base64).", 400);
    const format = str(body["format"]) === "p12" ? "p12" : "pem";
    const saved = await mod.saveFiscalCertificate({
      admin,
      workspaceId: auth.workspaceId,
      userId: auth.userId,
      filename: str(body["filename"]) || `certificado.${format}`,
      content,
      password: str(body["password"]),
      format,
    });
    return jsonResponse(req, { data: saved, error: null }, 201);
  }
  return jsonResponse(req, { data: null, error: "Ação de certificado não encontrada." }, 404);
}

async function handlePixAuto(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body } = ctx;
  assertCan(ctx.access, "charges", req.method === "GET" ? "view" : "edit");
  if (req.method === "GET") {
    const { data } = await admin
      .from("cf_pix_automatic_recurrences")
      .select("*, cf_pix_automatic_authorizations(status, psp_key, periodicity, consent_granted_at)")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(200);
    return jsonResponse(req, { data: data ?? [], error: null });
  }
  if (req.method === "POST" && action === "cancel") {
    const id = str(body["id"]);
    const { error } = await admin
      .from("cf_pix_automatic_recurrences")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId);
    if (error) throw new ResponseError("Erro ao cancelar recorrência.", 500);
    return jsonResponse(req, { data: { id, status: "cancelled" }, error: null });
  }
  if (req.method === "POST" && action === "generate") {
    const { generateDuePixAutomaticCharges } = await import("./pix-auto.server");
    const res = await generateDuePixAutomaticCharges({ admin, workspaceId: auth.workspaceId });
    return jsonResponse(req, { data: res, error: null });
  }
  if (req.method === "POST" || req.method === "PUT") {
    const authorizationId = str(body["authorization_id"]);
    if (!authorizationId) throw new ResponseError("Informe a autorização PIX Automático.", 400);
    const { data: authRow } = await admin
      .from("cf_pix_automatic_authorizations")
      .select("id, client_id, contract_id, status, amount_cents, max_amount_cents, periodicity, custom_days, next_charge_date")
      .eq("id", authorizationId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!authRow) throw new ResponseError("Autorização não encontrada.", 404);
    if (!["authorized", "active"].includes(str(authRow["status"]))) {
      throw new ResponseError("A recorrência só pode ser criada após a autorização do pagador.", 409);
    }
    const row = {
      workspace_id: auth.workspaceId,
      authorization_id: authorizationId,
      client_id: authRow["client_id"],
      contract_id: authRow["contract_id"],
      description: str(body["description"]).slice(0, 200),
      amount_cents: Math.round(Number(body["amount_cents"] ?? authRow["amount_cents"] ?? 0)),
      max_amount_cents: Math.round(Number(body["max_amount_cents"] ?? authRow["max_amount_cents"] ?? 0)),
      periodicity: str(body["periodicity"]) || str(authRow["periodicity"]) || "monthly",
      custom_days: Math.round(Number(body["custom_days"] ?? authRow["custom_days"] ?? 0)),
      next_charge_date: str(body["next_charge_date"]) || (authRow["next_charge_date"] as string | null) || null,
      status: "active",
      created_by: auth.userId,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await admin.from("cf_pix_automatic_recurrences").insert(row).select("*").single();
    if (error || !data) throw new ResponseError("Erro ao cadastrar recorrência PIX Automático.", 500);
    return jsonResponse(req, { data, error: null }, 201);
  }
  return jsonResponse(req, { data: null, error: "Ação PIX Automático não encontrada." }, 404);
}

async function handleSplit(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body } = ctx;
  assertCan(ctx.access, "charges", req.method === "GET" ? "view" : "edit");
  const mod = await import("./split.server");
  if (req.method === "GET" && action === "report") {
    return jsonResponse(req, { data: await mod.splitReportByRecipient(admin, auth.workspaceId), error: null });
  }
  if (req.method === "POST" && action === "validate") {
    const { data } = await admin
      .from("cf_split_rules")
      .select("id, recipient_id, split_type, percentage, fixed_cents, applies_to, is_active")
      .eq("workspace_id", auth.workspaceId);
    const rules = ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      id: str(r["id"]),
      recipient_id: str(r["recipient_id"]),
      split_type: r["split_type"] === "fixed" ? ("fixed" as const) : ("percentage" as const),
      percentage: Number(r["percentage"] ?? 0),
      fixed_cents: Number(r["fixed_cents"] ?? 0),
      applies_to: str(r["applies_to"]) || "all",
      is_active: r["is_active"] === true,
    }));
    const sample = Number(body["sample_amount_cents"] ?? 0) || undefined;
    return jsonResponse(req, { data: mod.validateSplitRules(rules, sample), error: null });
  }
  if (req.method === "POST" && action === "refund") {
    const updated = await mod.refundSplitTransfer({
      admin,
      workspaceId: auth.workspaceId,
      transferId: str(body["transfer_id"]),
      amountCents: Number(body["amount_cents"] ?? 0),
      reason: str(body["reason"]),
    });
    return jsonResponse(req, { data: updated, error: null });
  }
  return jsonResponse(req, { data: null, error: "Ação de split não encontrada." }, 404);
}

async function handleOpenFinanceConsents(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body } = ctx;
  assertCan(ctx.access, "finance", req.method === "GET" ? "view" : "edit");
  const mod = await import("./open-finance-consents.server");
  if (req.method === "GET") {
    const expired = await mod.expireStaleConsents(admin, auth.workspaceId);
    return jsonResponse(req, { data: { consents: await mod.listConsents(admin, auth.workspaceId), expired_now: expired }, error: null });
  }
  if (req.method === "POST" && action === "register") {
    const row = await mod.registerConsent({
      admin,
      workspaceId: auth.workspaceId,
      connectionId: str(body["connection_id"]),
      provider: str(body["provider"]),
      consentId: str(body["consent_id"]),
      status: (["pending", "authorized", "expired", "revoked", "rejected"].includes(str(body["status"])) ? str(body["status"]) : "pending") as never,
      expiresAt: str(body["expires_at"]) || null,
      error: str(body["error"]),
    });
    return jsonResponse(req, { data: row, error: null }, 201);
  }
  if (req.method === "POST" && action === "revoke") {
    const nowIso = new Date().toISOString();
    await admin
      .from("cf_open_finance_consents")
      .update({ status: "revoked", revoked_at: nowIso, updated_at: nowIso })
      .eq("id", str(body["id"]))
      .eq("workspace_id", auth.workspaceId);
    return jsonResponse(req, { data: { revoked: true }, error: null });
  }
  return jsonResponse(req, { data: null, error: "Ação de consentimento não encontrada." }, 404);
}

async function handleAi(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body } = ctx;
  assertCan(ctx.access, "ai", req.method === "GET" ? "view" : "edit");
  if (req.method === "GET" && action === "health") {
    const { data } = await admin
      .from("cf_ai_provider_health")
      .select("id, provider, model, ok, http_status, latency_ms, message, checked_at")
      .eq("workspace_id", auth.workspaceId)
      .order("checked_at", { ascending: false })
      .limit(60);
    return jsonResponse(req, { data: data ?? [], error: null });
  }
  if (req.method === "POST" && action === "test-fallback") {
    const { testFallbackProvider } = await import("./intelligence/ai-fallback.server");
    const res = await testFallbackProvider({ admin, workspaceId: auth.workspaceId, userId: auth.userId });
    return jsonResponse(req, { data: res, error: null });
  }
  if (req.method === "POST" && action === "save-fallback") {
    const { saveFallbackConfig } = await import("./intelligence/ai-fallback.server");
    const res = await saveFallbackConfig({ admin, workspaceId: auth.workspaceId, userId: auth.userId, body });
    return jsonResponse(req, { data: res, error: null });
  }
  return jsonResponse(req, { data: null, error: "Ação de IA não encontrada." }, 404);
}

async function handleEmail(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action } = ctx;
  assertCan(ctx.access, "charges", "view");
  const mod = await import("./email-events.server");
  if (action === "summary") {
    return jsonResponse(req, { data: await mod.emailDeliverySummary(admin, auth.workspaceId), error: null });
  }
  return jsonResponse(req, { data: await mod.listEmailDeliveryEvents(admin, auth.workspaceId), error: null });
}

async function handleConnectionEvents(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url } = ctx;
  assertCan(ctx.access, "developer", "view");
  const provider = url.searchParams.get("provider") ?? "";
  let q = admin
    .from("cf_integration_connection_events")
    .select("id, provider, event_type, ok, message, metadata, created_at")
    .eq("workspace_id", auth.workspaceId)
    .order("created_at", { ascending: false })
    .limit(120);
  if (provider) q = q.eq("provider", provider);
  const { data } = await q;
  return jsonResponse(req, { data: data ?? [], error: null });
}

/** Painel de pendências: status real por integração, o que falta, quem resolve e último teste. */
async function handlePendencies(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth } = ctx;
  assertCan(ctx.access, "developer", "view");
  const { buildStatusRows, loadSourceStates } = await import("./integrations/status.server");
  const { INTEGRATION_SPECS } = await import("./integrations/catalog");
  const [states, homsRes, oauthRes, certRes, credsRes] = await Promise.all([
    loadSourceStates(admin, auth.workspaceId),
    admin.from("cf_integration_homologations").select("*").eq("workspace_id", auth.workspaceId),
    admin.from("cf_oauth_tokens").select("provider, needs_reauth, last_refresh_error, expires_at").eq("workspace_id", auth.workspaceId),
    admin.from("cf_fiscal_certificates").select("id, status, valid_until").eq("workspace_id", auth.workspaceId).order("created_at", { ascending: false }).limit(1),
    admin.from("cf_integration_credentials").select("provider, last_test_at, last_test_ok, last_test_message, last_test_code").eq("workspace_id", auth.workspaceId),
  ]);
  const rows = buildStatusRows(states, (homsRes.data ?? []) as Array<Record<string, unknown>>);
  const credsByProvider = new Map<string, Record<string, unknown>>();
  for (const c of (credsRes.data ?? []) as Array<Record<string, unknown>>) credsByProvider.set(str(c["provider"]), c);
  const oauthByProvider = new Map<string, Record<string, unknown>>();
  for (const o of (oauthRes.data ?? []) as Array<Record<string, unknown>>) oauthByProvider.set(str(o["provider"]), o);
  const cert = ((certRes.data ?? []) as Array<Record<string, unknown>>)[0] ?? null;

  const items = rows.map((r) => {
    const spec = INTEGRATION_SPECS.find((s) => s.key === r.key);
    const cred = credsByProvider.get(r.key);
    const oauth = oauthByProvider.get(r.key);
    const needsReauth = oauth?.["needs_reauth"] === true;
    let status = r.status as string;
    let statusLabel = r.status_label;
    if (needsReauth) {
      status = "auth_error";
      statusLabel = "Erro de autenticação";
    }
    if (spec && spec.implemented === false) {
      status = "not_implemented";
      statusLabel = "Não implementada";
    }
    const missing: string[] = [];
    if (r.missing_credentials.length > 0) missing.push(`Credenciais: ${r.missing_credentials.join(", ")}`);
    if (needsReauth) missing.push(`Reconectar OAuth: ${str(oauth?.["last_refresh_error"]) || "refresh token inválido"}`);
    if (r.key === "focus_nfe" || r.key === "plugnotas" || r.key === "enotas") {
      if (!cert) missing.push("Certificado digital A1 não cadastrado");
      else if (str(cert["status"]) === "expired") missing.push("Certificado digital A1 expirado");
      else if (str(cert["status"]) === "unverified") missing.push("Validade do certificado A1 não confirmada");
    }
    const owner = r.configured ? (r.functional_homologated ? "—" : "Cliente (teste real)") : "Cliente (credenciais)";
    const technicalPending = spec?.implemented === false ? "Desenvolvimento pendente" : r.configured && !r.functional_homologated ? "Executar teste real de homologação" : "";
    return {
      key: r.key,
      label: r.label,
      category: r.category,
      category_label: r.category_label,
      status,
      status_label: statusLabel,
      configured: r.configured,
      enabled: r.enabled,
      technical_connected: r.technical_connected,
      functional_homologated: r.functional_homologated,
      missing,
      owner,
      technical_pending: technicalPending,
      external_requirement: r.external_requirement,
      limitations: r.limitations,
      docs_url: r.docs_url,
      last_test_at: cred?.["last_test_at"] ?? r.last_test_at,
      last_test_ok: cred?.["last_test_ok"] ?? r.last_test_ok,
      last_test_message: str(cred?.["last_test_message"]) || r.last_test_message,
      last_test_code: str(cred?.["last_test_code"]) || r.last_test_code,
      last_sync_at: r.last_sync_at,
      last_error: r.last_error,
    };
  });

  const summary = {
    total: items.length,
    homologated: items.filter((i) => i.status === "homologated").length,
    connected: items.filter((i) => i.technical_connected).length,
    awaiting_client: items.filter((i) => i.status === "not_configured" || i.status === "incomplete" || i.status === "awaiting_authorization").length,
    auth_error: items.filter((i) => i.status === "auth_error").length,
    not_implemented: items.filter((i) => i.status === "not_implemented").length,
    pending_homologation: items.filter((i) => i.status === "pending_homologation").length,
  };
  return jsonResponse(req, { data: { items, summary, certificate: cert }, error: null });
}

export async function handleEtapa61(ctx: AdvCtx): Promise<Response> {
  const section = ctx.url.searchParams.get("section") ?? "";
  try {
    if (section === "oauth") return await handleOAuth(ctx);
    if (section === "whatsapp-templates") {
      const { handleWhatsappTemplates } = await import("../comm/whatsapp-templates.server");
      return await handleWhatsappTemplates(ctx);
    }
    if (section === "fiscal-certificates") return await handleFiscalCertificates(ctx);
    if (section === "pix-auto") return await handlePixAuto(ctx);
    if (section === "split") return await handleSplit(ctx);
    if (section === "open-finance-consents") return await handleOpenFinanceConsents(ctx);
    if (section === "ai") return await handleAi(ctx);
    if (section === "email") return await handleEmail(ctx);
    if (section === "connection-events") return await handleConnectionEvents(ctx);
    if (section === "pendencies") return await handlePendencies(ctx);
    return jsonResponse(ctx.req, { data: null, error: "Seção da etapa 61 não encontrada." }, 404);
  } catch (err) {
    if (err instanceof ResponseError) return jsonResponse(ctx.req, { data: null, error: err.message }, err.status);
    const message = err instanceof Error ? err.message : "Erro inesperado.";
    return jsonResponse(ctx.req, { data: null, error: message }, 500);
  }
}
