/**
 * Etapa 61 — WhatsApp Cloud: templates, categorias, variáveis, aprovação e vínculo com réguas.
 * Regras da WhatsApp Cloud API (Meta) ficam isoladas aqui e NÃO se misturam com a Evolution API.
 * Nenhum template é marcado como aprovado sem resposta real da Meta.
 */
import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "../advanced/context";
import { loadProviderRow, openProviderCredentials } from "./service.server";

const VALID_CATEGORIES = new Set(["UTILITY", "MARKETING", "AUTHENTICATION"]);
const VALID_STATUS = new Set(["draft", "pending", "approved", "rejected", "paused", "disabled"]);

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

/** Extrai variáveis {{1}}, {{2}}... do corpo do template. */
export function extractVariables(bodyText: string): string[] {
  const found = new Set<string>();
  const re = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(bodyText)) !== null) found.add(m[1]!);
  return Array.from(found).sort();
}

/** Valida parâmetros obrigatórios: todas as variáveis precisam ter valor de exemplo. */
export function validateTemplateInput(input: {
  name: string;
  body_text: string;
  category: string;
  sample_values: Record<string, string>;
}): string[] {
  const errors: string[] = [];
  if (!/^[a-z0-9_]{1,512}$/.test(input.name)) {
    errors.push("Nome do template deve usar apenas letras minúsculas, números e underscore.");
  }
  if (!VALID_CATEGORIES.has(input.category)) errors.push("Categoria inválida (use UTILITY, MARKETING ou AUTHENTICATION).");
  if (input.body_text.trim().length < 10) errors.push("Corpo do template muito curto.");
  if (input.body_text.length > 1024) errors.push("Corpo do template acima de 1024 caracteres.");
  const vars = extractVariables(input.body_text);
  for (const v of vars) {
    if (!str(input.sample_values[v]).trim()) errors.push(`Informe o valor de exemplo da variável {{${v}}}.`);
  }
  return errors;
}

/** Renderiza a pré-visualização substituindo as variáveis pelos valores de exemplo. */
export function renderTemplatePreview(bodyText: string, values: Record<string, string>): string {
  return bodyText.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (_m, key: string) => str(values[key]) || `{{${key}}}`);
}

async function metaRequest(
  creds: Record<string, string>,
  path: string,
  method: string,
  payload?: unknown,
): Promise<{ ok: boolean; status: number; body: Record<string, unknown>; error: string }> {
  const token = str(creds["access_token"]);
  const wabaId = str(creds["waba_id"]);
  if (!token || !wabaId) return { ok: false, status: 0, body: {}, error: "Informe Access Token e WABA ID da WhatsApp Cloud." };
  try {
    const resp = await fetch(`https://graph.facebook.com/v20.0/${wabaId}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const text = await resp.text();
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = { raw: text.slice(0, 300) };
    }
    const errObj = (body["error"] ?? {}) as Record<string, unknown>;
    return { ok: resp.ok, status: resp.status, body, error: resp.ok ? "" : str(errObj["message"]) || `HTTP ${resp.status}` };
  } catch (err) {
    return { ok: false, status: 0, body: {}, error: err instanceof Error ? err.message : "Falha de rede" };
  }
}

async function loadCloudCreds(ctx: AdvCtx): Promise<Record<string, string>> {
  const row = await loadProviderRow(ctx.admin, ctx.auth.workspaceId, "whatsapp_cloud");
  if (!row) return {};
  const creds = await openProviderCredentials(row);
  const config = (row.config ?? {}) as Record<string, unknown>;
  // WABA ID e Phone Number ID ficam na configuração não sensível do provedor.
  return {
    ...creds,
    waba_id: str(creds["waba_id"]) || str(config["waba_id"]),
    phone_number_id: str(creds["phone_number_id"]) || str(config["phone_number_id"]),
  };
}

export async function handleWhatsappTemplates(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body } = ctx;
  const ws = auth.workspaceId;
  assertCan(ctx.access, "charges", req.method === "GET" ? "view" : "edit");

  if (req.method === "GET" && action === "bindings") {
    const { data } = await admin
      .from("cf_whatsapp_template_bindings")
      .select("id, template_id, rule_key, channel, is_active, created_at, cf_whatsapp_templates(name, language, status, category)")
      .eq("workspace_id", ws)
      .order("created_at", { ascending: false });
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "GET" && action === "history") {
    const { data } = await admin
      .from("cf_comm_messages")
      .select("id, recipient, status, event_type, template_key, body, error_detail, created_at, delivered_at")
      .eq("workspace_id", ws)
      .eq("provider_key", "whatsapp_cloud")
      .order("created_at", { ascending: false })
      .limit(100);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "GET") {
    const { data } = await admin
      .from("cf_whatsapp_templates")
      .select("*")
      .eq("workspace_id", ws)
      .order("updated_at", { ascending: false });
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "POST" && action === "submit") {
    const id = str(body["id"]);
    const { data: tpl } = await admin.from("cf_whatsapp_templates").select("*").eq("id", id).eq("workspace_id", ws).maybeSingle();
    if (!tpl) throw new ResponseError("Template não encontrado.", 404);
    const creds = await loadCloudCreds(ctx);
    const sampleValues = (tpl["sample_values"] ?? {}) as Record<string, string>;
    const vars = Array.isArray(tpl["variables"]) ? (tpl["variables"] as string[]) : [];
    const components: Array<Record<string, unknown>> = [
      {
        type: "BODY",
        text: str(tpl["body_text"]),
        ...(vars.length > 0 ? { example: { body_text: [vars.map((v) => str(sampleValues[v]))] } } : {}),
      },
    ];
    if (str(tpl["header_text"])) components.unshift({ type: "HEADER", format: "TEXT", text: str(tpl["header_text"]) });
    if (str(tpl["footer_text"])) components.push({ type: "FOOTER", text: str(tpl["footer_text"]) });
    const res = await metaRequest(creds, "/message_templates", "POST", {
      name: str(tpl["name"]),
      language: str(tpl["language"]),
      category: str(tpl["category"]),
      components,
    });
    const nowIso = new Date().toISOString();
    if (!res.ok) {
      await admin
        .from("cf_whatsapp_templates")
        .update({ status: "rejected", rejection_reason: res.error.slice(0, 400), last_status_check_at: nowIso, updated_at: nowIso })
        .eq("id", id);
      throw new ResponseError(`Meta recusou o envio do template: ${res.error}`, 502);
    }
    await admin
      .from("cf_whatsapp_templates")
      .update({
        status: "pending",
        meta_template_id: str(res.body["id"]),
        submitted_at: nowIso,
        last_status_check_at: nowIso,
        rejection_reason: "",
        updated_at: nowIso,
      })
      .eq("id", id);
    return jsonResponse(req, { data: { id, status: "pending", meta_template_id: str(res.body["id"]) }, error: null });
  }

  if (req.method === "POST" && action === "sync-status") {
    const creds = await loadCloudCreds(ctx);
    const res = await metaRequest(creds, "/message_templates?fields=id,name,status,rejected_reason,language,category", "GET");
    if (!res.ok) throw new ResponseError(`Falha ao consultar status na Meta: ${res.error}`, 502);
    const list = Array.isArray(res.body["data"]) ? (res.body["data"] as Array<Record<string, unknown>>) : [];
    const nowIso = new Date().toISOString();
    let updated = 0;
    for (const item of list) {
      const metaId = str(item["id"]);
      const metaStatus = str(item["status"]).toLowerCase();
      const mapped = metaStatus === "approved" ? "approved" : metaStatus === "rejected" ? "rejected" : metaStatus === "paused" ? "paused" : "pending";
      const patch: Record<string, unknown> = {
        status: mapped,
        rejection_reason: str(item["rejected_reason"]).slice(0, 400),
        last_status_check_at: nowIso,
        updated_at: nowIso,
      };
      if (mapped === "approved") patch["approved_at"] = nowIso;
      const { data: changed } = await admin
        .from("cf_whatsapp_templates")
        .update(patch)
        .eq("workspace_id", ws)
        .eq("meta_template_id", metaId)
        .select("id");
      updated += changed?.length ?? 0;
    }
    return jsonResponse(req, { data: { checked: list.length, updated }, error: null });
  }

  if (req.method === "POST" && action === "bind") {
    const templateId = str(body["template_id"]);
    const ruleKey = str(body["rule_key"]).trim().slice(0, 80);
    if (!templateId || !ruleKey) throw new ResponseError("Informe o template e a régua de cobrança.", 400);
    const { data: tpl } = await admin.from("cf_whatsapp_templates").select("id, status").eq("id", templateId).eq("workspace_id", ws).maybeSingle();
    if (!tpl) throw new ResponseError("Template não encontrado.", 404);
    if (tpl["status"] !== "approved") {
      throw new ResponseError("Somente templates aprovados pela Meta podem ser vinculados a réguas de cobrança.", 409);
    }
    const { error } = await admin.from("cf_whatsapp_template_bindings").upsert(
      { workspace_id: ws, template_id: templateId, rule_key: ruleKey, channel: "whatsapp", is_active: true, created_by: auth.userId, updated_at: new Date().toISOString() },
      { onConflict: "workspace_id,rule_key,template_id" },
    );
    if (error) throw new ResponseError("Erro ao vincular template à régua.", 500);
    return jsonResponse(req, { data: { bound: true }, error: null });
  }

  if (req.method === "POST" && action === "unbind") {
    const id = str(body["id"]);
    await admin.from("cf_whatsapp_template_bindings").delete().eq("id", id).eq("workspace_id", ws);
    return jsonResponse(req, { data: { removed: true }, error: null });
  }

  if (req.method === "POST" && action === "status") {
    const id = str(body["id"]);
    const status = str(body["status"]);
    if (!VALID_STATUS.has(status)) throw new ResponseError("Status inválido.", 400);
    const { error } = await admin
      .from("cf_whatsapp_templates")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("workspace_id", ws);
    if (error) throw new ResponseError("Erro ao alterar status do template.", 500);
    return jsonResponse(req, { data: { id, status }, error: null });
  }

  if (req.method === "PUT" || req.method === "POST") {
    const id = str(body["id"]);
    const name = str(body["name"]).trim().toLowerCase().slice(0, 120);
    const language = str(body["language"]).trim() || "pt_BR";
    const category = str(body["category"]).toUpperCase() || "UTILITY";
    const bodyText = str(body["body_text"]);
    const sampleValues = (body["sample_values"] ?? {}) as Record<string, string>;
    const errors = validateTemplateInput({ name, body_text: bodyText, category, sample_values: sampleValues });
    if (errors.length > 0) throw new ResponseError(errors.join(" "), 400);
    const variables = extractVariables(bodyText);
    const row = {
      workspace_id: ws,
      name,
      language,
      category,
      header_text: str(body["header_text"]).slice(0, 60),
      body_text: bodyText,
      footer_text: str(body["footer_text"]).slice(0, 60),
      variables,
      sample_values: sampleValues,
      updated_at: new Date().toISOString(),
    };
    if (id) {
      const { data, error } = await admin.from("cf_whatsapp_templates").update(row).eq("id", id).eq("workspace_id", ws).select("*").single();
      if (error || !data) throw new ResponseError("Erro ao atualizar template.", 500);
      return jsonResponse(req, { data, error: null });
    }
    const { data, error } = await admin
      .from("cf_whatsapp_templates")
      .insert({ ...row, status: "draft", created_by: auth.userId })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Erro ao criar template (nome/língua já existem?).", 500);
    return jsonResponse(req, { data, error: null }, 201);
  }

  return jsonResponse(req, { data: null, error: "Ação de templates não encontrada." }, 404);
}

/** Retorna o template aprovado vinculado a uma régua (usado no envio real). */
export async function resolveApprovedTemplate(
  admin: AdvCtx["admin"],
  workspaceId: string,
  ruleKey: string,
): Promise<{ name: string; language: string; variables: string[]; sample_values: Record<string, string> } | null> {
  const { data } = await admin
    .from("cf_whatsapp_template_bindings")
    .select("template_id, cf_whatsapp_templates(name, language, status, variables, sample_values)")
    .eq("workspace_id", workspaceId)
    .eq("rule_key", ruleKey)
    .eq("is_active", true)
    .limit(10);
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    const tpl = (row["cf_whatsapp_templates"] ?? {}) as Record<string, unknown>;
    if (tpl["status"] === "approved") {
      return {
        name: str(tpl["name"]),
        language: str(tpl["language"]) || "pt_BR",
        variables: Array.isArray(tpl["variables"]) ? (tpl["variables"] as string[]) : [],
        sample_values: (tpl["sample_values"] ?? {}) as Record<string, string>,
      };
    }
  }
  return null;
}
