import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { isIsoDate, todayIso, type AdvCtx } from "../context";
import {
  DEFAULT_CONTRACT_TEMPLATE,
  formatCentsBRL,
  formatIsoBR,
  PERIODICITY_LABEL,
  renderContractTemplate,
  SIGNATURE_PROVIDERS,
  SIGNATURE_STATUS_LABEL,
  validateContractTemplate,
  type ContractTemplateVars,
} from "./render";

const SIGNATURE_STATUSES = Object.keys(SIGNATURE_STATUS_LABEL);
const PROVIDER_KEYS = SIGNATURE_PROVIDERS.map((p) => p.key) as string[];

function clean(v: unknown, max = 4000): string {
  return String(v ?? "").trim().slice(0, max);
}

function parseServices(raw: unknown): Array<{ name: string; amount_cents: number; quantity: number }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const r = (item ?? {}) as Record<string, unknown>;
      return {
        name: clean(r.name, 120),
        amount_cents: Math.max(0, Math.round(Number(r.amount_cents) || 0)),
        quantity: Math.max(1, Math.min(999, Math.round(Number(r.quantity) || 1))),
      };
    })
    .filter((s) => s.name.length > 0)
    .slice(0, 40);
}

async function ensureDefaultTemplate(ctx: AdvCtx): Promise<void> {
  const { count } = await ctx.admin
    .from("cf_contract_templates")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", ctx.auth.workspaceId);
  if ((count ?? 0) > 0) return;
  await ctx.admin.from("cf_contract_templates").insert({
    workspace_id: ctx.auth.workspaceId,
    name: "Modelo padrão de prestação de serviços",
    description: "Modelo inicial editável com as variáveis da empresa, do cliente e do contrato.",
    body: DEFAULT_CONTRACT_TEMPLATE,
    is_default: true,
    is_active: true,
    created_by: ctx.auth.userId,
  });
}

async function handleTemplates(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, body } = ctx;
  const ws = auth.workspaceId;

  if (req.method === "GET") {
    assertCan(ctx.access, "contracts", "view");
    await ensureDefaultTemplate(ctx);
    const { data, error } = await admin
      .from("cf_contract_templates")
      .select("*")
      .eq("workspace_id", ws)
      .order("created_at", { ascending: false });
    if (error) throw new ResponseError("Erro ao carregar modelos de contrato.", 500);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "POST" || req.method === "PATCH") {
    assertCan(ctx.access, "contracts", "edit");
    const targetId = clean(id || body.id, 64);
    const name = clean(body.name, 140);
    const templateBody = String(body.body ?? "");
    if (name.length < 2) throw new ResponseError("Informe o nome do modelo.", 400);
    const invalid = validateContractTemplate(templateBody);
    if (invalid) throw new ResponseError(invalid, 400);
    const payload = {
      workspace_id: ws,
      name,
      description: clean(body.description, 400),
      body: templateBody,
      is_default: body.is_default === true,
      is_active: body.is_active !== false,
      updated_at: new Date().toISOString(),
    };
    if (payload.is_default) {
      await admin
        .from("cf_contract_templates")
        .update({ is_default: false })
        .eq("workspace_id", ws);
    }
    if (targetId) {
      const { data, error } = await admin
        .from("cf_contract_templates")
        .update(payload)
        .eq("id", targetId)
        .eq("workspace_id", ws)
        .select("*")
        .maybeSingle();
      if (error || !data) throw new ResponseError("Modelo não encontrado.", 404);
      return jsonResponse(req, { data, error: null });
    }
    const { data, error } = await admin
      .from("cf_contract_templates")
      .insert({ ...payload, created_by: auth.userId })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível salvar o modelo.", 500);
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "DELETE") {
    assertCan(ctx.access, "contracts", "delete");
    const targetId = clean(id || url.searchParams.get("id"), 64);
    if (!targetId) throw new ResponseError("Modelo inválido.", 400);
    const { error } = await admin
      .from("cf_contract_templates")
      .delete()
      .eq("id", targetId)
      .eq("workspace_id", ws);
    if (error) throw new ResponseError("Não foi possível excluir o modelo.", 500);
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de modelo não encontrada." }, 404);
}

async function buildVars(ctx: AdvCtx, contractId: string): Promise<{ vars: ContractTemplateVars; contract: Record<string, unknown> }> {
  const ws = ctx.auth.workspaceId;
  const { data: contract } = await ctx.admin
    .from("cf_contracts")
    .select("*, cf_clients(id, name, email, cpf_masked, cnpj_masked, person_type, address, city, state)")
    .eq("id", contractId)
    .eq("workspace_id", ws)
    .maybeSingle();
  if (!contract) throw new ResponseError("Contrato não encontrado.", 404);
  const { data: workspace } = await ctx.admin
    .from("cf_workspaces")
    .select("name, document_cnpj, address, email, phone")
    .eq("id", ws)
    .maybeSingle();
  const client = (contract.cf_clients ?? {}) as Record<string, unknown>;
  const services = parseServices(contract.services);
  const servicesText =
    services.length > 0
      ? services.map((s) => `${s.quantity}x ${s.name} (${formatCentsBRL(s.amount_cents)})`).join("; ")
      : "conforme descrição do contrato";
  const clientAddress = [client.address, client.city, client.state].filter(Boolean).join(", ");
  const vars: ContractTemplateVars = {
    empresa_nome: clean(workspace?.name, 160) || "Empresa contratada",
    empresa_cnpj: clean(workspace?.document_cnpj, 30) || "não informado",
    empresa_endereco: clean(workspace?.address, 240) || "não informado",
    empresa_email: clean(workspace?.email, 160) || "não informado",
    empresa_telefone: clean(workspace?.phone, 40) || "não informado",
    cliente_nome: clean(client.name, 160) || "Cliente",
    cliente_documento:
      clean(client.person_type === "pj" ? client.cnpj_masked : client.cpf_masked, 30) || "não informado",
    cliente_email: clean(client.email, 160) || "não informado",
    cliente_endereco: clean(clientAddress, 240) || "não informado",
    contrato_nome: clean(contract.name, 160),
    contrato_descricao: clean(contract.description, 800) || "conforme escopo acordado",
    contrato_valor: formatCentsBRL(Number(contract.amount_cents) || 0),
    contrato_periodicidade: PERIODICITY_LABEL[String(contract.periodicity)] ?? "mensal",
    contrato_inicio: formatIsoBR(String(contract.start_date ?? "")),
    contrato_fim: contract.end_date ? formatIsoBR(String(contract.end_date)) : "prazo indeterminado",
    contrato_dia_vencimento: String(contract.due_day ?? 10),
    contrato_condicoes_pagamento: clean(contract.payment_terms, 800) || "conforme cobrança emitida",
    contrato_servicos: servicesText,
    data_hoje: formatIsoBR(todayIso()),
  };
  return { vars, contract: contract as Record<string, unknown> };
}

async function handleDocument(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url } = ctx;
  const ws = auth.workspaceId;
  assertCan(ctx.access, "contracts", "view");
  const contractId = clean(url.searchParams.get("contract_id"), 64);
  if (!contractId) throw new ResponseError("Informe o contrato.", 400);
  const { vars, contract } = await buildVars(ctx, contractId);
  let templateBody = DEFAULT_CONTRACT_TEMPLATE;
  let templateName = "Modelo padrão";
  const templateId = contract.template_id ? String(contract.template_id) : "";
  if (templateId) {
    const { data: tpl } = await admin
      .from("cf_contract_templates")
      .select("name, body")
      .eq("id", templateId)
      .eq("workspace_id", ws)
      .maybeSingle();
    if (tpl) {
      templateBody = String(tpl.body ?? DEFAULT_CONTRACT_TEMPLATE);
      templateName = String(tpl.name ?? templateName);
    }
  } else {
    const { data: tpl } = await admin
      .from("cf_contract_templates")
      .select("name, body")
      .eq("workspace_id", ws)
      .eq("is_default", true)
      .maybeSingle();
    if (tpl) {
      templateBody = String(tpl.body ?? DEFAULT_CONTRACT_TEMPLATE);
      templateName = String(tpl.name ?? templateName);
    }
  }
  const rendered = renderContractTemplate(templateBody, vars);
  return jsonResponse(req, {
    data: { contract_id: contractId, template_name: templateName, rendered, vars },
    error: null,
  });
}

async function handleVersions(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, body } = ctx;
  const ws = auth.workspaceId;
  const contractId = clean(url.searchParams.get("contract_id") || body.contract_id, 64);

  if (req.method === "GET") {
    assertCan(ctx.access, "contracts", "view");
    if (!contractId) throw new ResponseError("Informe o contrato.", 400);
    const { data, error } = await admin
      .from("cf_contract_versions")
      .select("*")
      .eq("workspace_id", ws)
      .eq("contract_id", contractId)
      .order("version", { ascending: false })
      .limit(100);
    if (error) throw new ResponseError("Erro ao carregar versões do contrato.", 500);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "POST") {
    assertCan(ctx.access, "contracts", "edit");
    if (!contractId) throw new ResponseError("Informe o contrato.", 400);
    const { data: contract } = await admin
      .from("cf_contracts")
      .select("*")
      .eq("id", contractId)
      .eq("workspace_id", ws)
      .maybeSingle();
    if (!contract) throw new ResponseError("Contrato não encontrado.", 404);
    const { data: last } = await admin
      .from("cf_contract_versions")
      .select("version")
      .eq("workspace_id", ws)
      .eq("contract_id", contractId)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextVersion = (Number(last?.version) || 0) + 1;
    const snapshot = {
      name: contract.name,
      description: contract.description,
      amount_cents: contract.amount_cents,
      periodicity: contract.periodicity,
      start_date: contract.start_date,
      end_date: contract.end_date,
      due_day: contract.due_day,
      status: contract.status,
      services: contract.services,
      payment_terms: contract.payment_terms,
      renewal_mode: contract.renewal_mode,
      renewal_notice_days: contract.renewal_notice_days,
      template_id: contract.template_id,
    };
    const { data, error } = await admin
      .from("cf_contract_versions")
      .insert({
        workspace_id: ws,
        contract_id: contractId,
        version: nextVersion,
        snapshot,
        change_note: clean(body.change_note, 400),
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível registrar a versão.", 500);
    await admin.from("cf_contract_history").insert({
      workspace_id: ws,
      contract_id: contractId,
      actor_user_id: auth.userId,
      action: "version_snapshot",
      changes: { version: nextVersion, note: clean(body.change_note, 400) },
    });
    return jsonResponse(req, { data, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de versão não encontrada." }, 404);
}

async function handleSignature(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, body } = ctx;
  const ws = auth.workspaceId;
  const contractId = clean(url.searchParams.get("contract_id") || body.contract_id, 64);

  if (req.method === "GET") {
    assertCan(ctx.access, "contracts", "view");
    if (!contractId) throw new ResponseError("Informe o contrato.", 400);
    const { data, error } = await admin
      .from("cf_contract_signatures")
      .select("*")
      .eq("workspace_id", ws)
      .eq("contract_id", contractId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new ResponseError("Erro ao carregar assinaturas.", 500);
    return jsonResponse(req, {
      data: {
        signatures: data ?? [],
        providers: SIGNATURE_PROVIDERS,
        configured: false,
        note:
          "Nenhum provedor de assinatura eletrônica está contratado neste projeto. O envio para assinatura externa permanece desabilitado até a configuração de credenciais próprias.",
      },
      error: null,
    });
  }

  if (req.method === "POST") {
    assertCan(ctx.access, "contracts", "edit");
    if (!contractId) throw new ResponseError("Informe o contrato.", 400);
    const action = clean(body.action, 40) || "register";
    const { data: contract } = await admin
      .from("cf_contracts")
      .select("id, status, signature_status")
      .eq("id", contractId)
      .eq("workspace_id", ws)
      .maybeSingle();
    if (!contract) throw new ResponseError("Contrato não encontrado.", 404);

    if (action === "request") {
      // Sem provedor contratado: nunca simular assinatura válida.
      const provider = clean(body.provider, 40);
      if (!PROVIDER_KEYS.includes(provider) || provider === "manual_evidence") {
        throw new ResponseError(
          "Nenhum provedor de assinatura eletrônica está configurado. Registre as evidências manualmente ou configure um provedor autorizado.",
          400,
        );
      }
      const { data, error } = await admin
        .from("cf_contract_signatures")
        .insert({
          workspace_id: ws,
          contract_id: contractId,
          provider,
          status: "not_configured",
          note: "Solicitação registrada sem envio: credenciais do provedor não configuradas.",
          requested_by: auth.userId,
        })
        .select("*")
        .single();
      if (error || !data) throw new ResponseError("Não foi possível registrar a solicitação.", 500);
      await admin
        .from("cf_contracts")
        .update({ signature_status: "not_configured", signature_provider: provider })
        .eq("id", contractId)
        .eq("workspace_id", ws);
      return jsonResponse(req, { data, error: null });
    }

    const status = clean(body.status, 30);
    if (!SIGNATURE_STATUSES.includes(status)) throw new ResponseError("Status de assinatura inválido.", 400);
    const provider = PROVIDER_KEYS.includes(clean(body.provider, 40)) ? clean(body.provider, 40) : "manual_evidence";
    const externalId = clean(body.external_id, 160);
    const evidence = {
      ...(typeof body.evidence === "object" && body.evidence !== null ? (body.evidence as Record<string, unknown>) : {}),
      registered_by: auth.userId,
      registered_at: new Date().toISOString(),
      source: "manual",
    };
    const { data, error } = await admin
      .from("cf_contract_signatures")
      .insert({
        workspace_id: ws,
        contract_id: contractId,
        provider,
        external_id: externalId,
        status,
        evidence,
        note: clean(body.note, 500),
        requested_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível registrar a evidência.", 500);
    const patch: Record<string, unknown> = {
      signature_status: status,
      signature_provider: provider,
      signature_external_id: externalId,
      signature_evidence: evidence,
    };
    if (status === "requested") patch.signature_sent_at = new Date().toISOString();
    if (status === "signed") patch.signature_signed_at = new Date().toISOString();
    await admin.from("cf_contracts").update(patch).eq("id", contractId).eq("workspace_id", ws);
    await admin.from("cf_contract_history").insert({
      workspace_id: ws,
      contract_id: contractId,
      actor_user_id: auth.userId,
      action: "signature_evidence",
      changes: { status, provider, external_id: externalId },
    });
    {
      const { recordActivity } = await import("../activity.server");
      await recordActivity(admin, {
        workspaceId: ws,
        actorUserId: auth.userId,
        actorName: auth.displayName,
        actorEmail: auth.email,
        action: status === "signed" ? "contract_approved" : "contract_updated",
        entityType: "contract",
        entityId: contractId,
        summary:
          status === "signed"
            ? "Assinatura do contrato registrada."
            : "Evidência de assinatura registrada.",
        metadata: { status, provider },
      });
    }
    return jsonResponse(req, { data, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de assinatura não encontrada." }, 404);
}

async function handleLifecycle(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body } = ctx;
  const ws = auth.workspaceId;
  assertCan(ctx.access, "contracts", "edit");
  const contractId = clean(body.contract_id, 64);
  const action = clean(body.action, 30);
  if (!contractId) throw new ResponseError("Informe o contrato.", 400);
  const { data: contract } = await admin
    .from("cf_contracts")
    .select("*")
    .eq("id", contractId)
    .eq("workspace_id", ws)
    .maybeSingle();
  if (!contract) throw new ResponseError("Contrato não encontrado.", 404);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  let historyAction = "";

  if (action === "renew") {
    const months = Math.max(1, Math.min(60, Math.round(Number(body.months) || 12)));
    const base = contract.end_date && isIsoDate(String(contract.end_date).slice(0, 10))
      ? String(contract.end_date).slice(0, 10)
      : todayIso();
    const d = new Date(`${base}T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + months);
    patch.end_date = d.toISOString().slice(0, 10);
    patch.status = "active";
    patch.cancelled_at = null;
    patch.cancel_reason = "";
    historyAction = "renewed";
  } else if (action === "cancel") {
    patch.status = "cancelled";
    patch.cancelled_at = new Date().toISOString();
    patch.cancel_reason = clean(body.reason, 300);
    historyAction = "cancelled";
  } else if (action === "update_terms") {
    if (body.payment_terms !== undefined) patch.payment_terms = clean(body.payment_terms, 800);
    if (body.renewal_mode !== undefined) {
      patch.renewal_mode = ["manual", "automatic"].includes(String(body.renewal_mode))
        ? String(body.renewal_mode)
        : "manual";
    }
    if (body.renewal_notice_days !== undefined) {
      patch.renewal_notice_days = Math.max(0, Math.min(365, Math.round(Number(body.renewal_notice_days) || 30)));
    }
    if (body.services !== undefined) patch.services = parseServices(body.services);
    if (body.template_id !== undefined) patch.template_id = body.template_id ? clean(body.template_id, 64) : null;
    historyAction = "terms_updated";
  } else {
    throw new ResponseError("Ação de contrato inválida.", 400);
  }

  const { data, error } = await admin
    .from("cf_contracts")
    .update(patch)
    .eq("id", contractId)
    .eq("workspace_id", ws)
    .select("*")
    .single();
  if (error || !data) throw new ResponseError("Não foi possível atualizar o contrato.", 500);
  await admin.from("cf_contract_history").insert({
    workspace_id: ws,
    contract_id: contractId,
    actor_user_id: auth.userId,
    action: historyAction,
    changes: patch,
  });
  {
    const { recordActivity } = await import("../activity.server");
    await recordActivity(admin, {
      workspaceId: ws,
      actorUserId: auth.userId,
      actorName: auth.displayName,
      actorEmail: auth.email,
      action: "contract_updated",
      entityType: "contract",
      entityId: contractId,
      entityLabel: String((data as Record<string, unknown>)["name"] ?? ""),
      summary:
        historyAction === "renewed"
          ? "Contrato renovado."
          : historyAction === "cancelled"
            ? "Contrato cancelado."
            : "Condições do contrato atualizadas.",
      metadata: { fields: Object.keys(patch).filter((k) => k !== "updated_at") },
    });
  }
  return jsonResponse(req, { data, error: null });
}

export async function handleContracts(ctx: AdvCtx): Promise<Response> {
  const { req, url } = ctx;
  const section = url.searchParams.get("section") ?? "templates";
  if (section === "templates") return handleTemplates(ctx);
  if (section === "document") return handleDocument(ctx);
  if (section === "versions") return handleVersions(ctx);
  if (section === "signature") return handleSignature(ctx);
  if (section === "lifecycle") return handleLifecycle(ctx);
  return jsonResponse(req, { data: null, error: "Seção de contratos não encontrada." }, 404);
}
