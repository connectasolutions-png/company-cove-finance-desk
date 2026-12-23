import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { isIsoDate, todayIso, type AdvCtx } from "../context";
import { buildCrmOverview, ensureJourneyStages, loadCrmDataset, loadJourneyStages } from "./data.server";
import { LIFECYCLE_STAGES } from "./indicators";

const STAGE_KEYS = LIFECYCLE_STAGES.map((s) => s.key) as string[];
const CONTACT_KINDS = ["contato", "reuniao", "ligacao", "whatsapp", "email", "visita", "tarefa", "observacao"];

function cleanText(v: unknown, max = 4000): string {
  return String(v ?? "").trim().slice(0, max);
}

function cleanTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const t = String(item ?? "").trim().slice(0, 40);
    if (t && !out.includes(t)) out.push(t);
  }
  return out.slice(0, 30);
}

async function handleContacts(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, action, body } = ctx;
  const ws = auth.workspaceId;

  if (req.method === "GET") {
    assertCan(ctx.access, "clients", "view");
    const clientId = url.searchParams.get("client_id") ?? "";
    let query = admin
      .from("cf_client_contacts")
      .select("*")
      .eq("workspace_id", ws)
      .order("occurred_at", { ascending: false })
      .limit(300);
    if (clientId) query = query.eq("client_id", clientId);
    const { data, error } = await query;
    if (error) throw new ResponseError("Erro ao carregar histórico de contatos.", 500);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "POST") {
    assertCan(ctx.access, "clients", "create");
    const clientId = cleanText(body.client_id, 64);
    if (!clientId) throw new ResponseError("Informe o cliente.", 400);
    const { data: client } = await admin
      .from("cf_clients")
      .select("id")
      .eq("id", clientId)
      .eq("workspace_id", ws)
      .maybeSingle();
    if (!client) throw new ResponseError("Cliente não encontrado.", 404);
    const kind = CONTACT_KINDS.includes(String(body.kind)) ? String(body.kind) : "contato";
    const title = cleanText(body.title, 160);
    if (title.length < 2) throw new ResponseError("Informe um título para o registro.", 400);
    const occurredAt = body.occurred_at ? new Date(String(body.occurred_at)) : new Date();
    if (Number.isNaN(occurredAt.getTime())) throw new ResponseError("Data inválida.", 400);
    const followUp = body.follow_up_at ? new Date(String(body.follow_up_at)) : null;
    const { data, error } = await admin
      .from("cf_client_contacts")
      .insert({
        workspace_id: ws,
        client_id: clientId,
        kind,
        title,
        description: cleanText(body.description, 4000),
        occurred_at: occurredAt.toISOString(),
        follow_up_at: followUp && !Number.isNaN(followUp.getTime()) ? followUp.toISOString() : null,
        owner_user_id: body.owner_user_id ? cleanText(body.owner_user_id, 64) : auth.userId,
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível registrar o contato.", 500);
    await admin
      .from("cf_clients")
      .update({ last_contact_at: occurredAt.toISOString() })
      .eq("id", clientId)
      .eq("workspace_id", ws);
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "PATCH") {
    assertCan(ctx.access, "clients", "edit");
    const targetId = cleanText(id || body.id, 64);
    if (!targetId) throw new ResponseError("Registro inválido.", 400);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.title !== undefined) patch.title = cleanText(body.title, 160);
    if (body.description !== undefined) patch.description = cleanText(body.description, 4000);
    if (body.kind !== undefined && CONTACT_KINDS.includes(String(body.kind))) patch.kind = String(body.kind);
    if (body.follow_up_at !== undefined) {
      const d = body.follow_up_at ? new Date(String(body.follow_up_at)) : null;
      patch.follow_up_at = d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
    }
    const { data, error } = await admin
      .from("cf_client_contacts")
      .update(patch)
      .eq("id", targetId)
      .eq("workspace_id", ws)
      .select("*")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Registro não encontrado.", 404);
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "DELETE") {
    assertCan(ctx.access, "clients", "delete");
    const targetId = cleanText(id || url.searchParams.get("id"), 64);
    if (!targetId) throw new ResponseError("Registro inválido.", 400);
    const { error } = await admin
      .from("cf_client_contacts")
      .delete()
      .eq("id", targetId)
      .eq("workspace_id", ws);
    if (error) throw new ResponseError("Não foi possível excluir o registro.", 500);
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }

  if (action === "noop") return jsonResponse(req, { data: null, error: null });
  return jsonResponse(req, { data: null, error: "Ação de contato não encontrada." }, 404);
}

async function handleJourney(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, body } = ctx;
  const ws = auth.workspaceId;

  if (req.method === "GET") {
    assertCan(ctx.access, "clients", "view");
    const clientId = url.searchParams.get("client_id") ?? "";
    let query = admin
      .from("cf_client_journey_history")
      .select("*")
      .eq("workspace_id", ws)
      .order("created_at", { ascending: false })
      .limit(200);
    if (clientId) query = query.eq("client_id", clientId);
    const { data, error } = await query;
    if (error) throw new ResponseError("Erro ao carregar movimentações.", 500);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "POST") {
    assertCan(ctx.access, "clients", "edit");
    const clientId = cleanText(body.client_id, 64);
    const toStage = cleanText(body.to_stage, 32);
    if (!clientId || !STAGE_KEYS.includes(toStage)) {
      throw new ResponseError("Cliente ou etapa inválida.", 400);
    }
    const { data: client } = await admin
      .from("cf_clients")
      .select("id, lifecycle_stage")
      .eq("id", clientId)
      .eq("workspace_id", ws)
      .maybeSingle();
    if (!client) throw new ResponseError("Cliente não encontrado.", 404);
    const fromStage = String(client.lifecycle_stage ?? "");
    const patch: Record<string, unknown> = { lifecycle_stage: toStage };
    if (toStage === "inativo") {
      patch.churned_at = new Date().toISOString();
      patch.churn_reason = cleanText(body.note, 300);
    } else {
      patch.churned_at = null;
      if (fromStage === "inativo") patch.churn_reason = "";
    }
    const { error: updErr } = await admin
      .from("cf_clients")
      .update(patch)
      .eq("id", clientId)
      .eq("workspace_id", ws);
    if (updErr) throw new ResponseError("Não foi possível atualizar a etapa.", 500);
    const { data: history, error: histErr } = await admin
      .from("cf_client_journey_history")
      .insert({
        workspace_id: ws,
        client_id: clientId,
        from_stage: fromStage,
        to_stage: toStage,
        note: cleanText(body.note, 500),
        moved_by: auth.userId,
      })
      .select("*")
      .single();
    if (histErr) throw new ResponseError("Etapa atualizada, mas o histórico não foi gravado.", 500);
    return jsonResponse(req, { data: { client_id: clientId, lifecycle_stage: toStage, history }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de jornada não encontrada." }, 404);
}

async function handleStages(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body } = ctx;
  const ws = auth.workspaceId;
  if (req.method === "GET") {
    assertCan(ctx.access, "clients", "view");
    await ensureJourneyStages(admin, ws);
    return jsonResponse(req, { data: { stages: await loadJourneyStages(admin, ws) }, error: null });
  }
  if (req.method === "POST" || req.method === "PATCH") {
    assertCan(ctx.access, "clients", "edit");
    const stageKey = cleanText(body.stage_key, 32);
    if (!STAGE_KEYS.includes(stageKey)) throw new ResponseError("Etapa inválida.", 400);
    const label = cleanText(body.label, 60);
    if (label.length < 2) throw new ResponseError("Informe o nome da etapa.", 400);
    const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color ?? "")) ? String(body.color) : "#6366f1";
    const { error } = await admin.from("cf_journey_stages").upsert(
      {
        workspace_id: ws,
        stage_key: stageKey,
        label,
        color,
        is_active: body.is_active !== false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,stage_key" },
    );
    if (error) throw new ResponseError("Não foi possível salvar a etapa.", 500);
    return jsonResponse(req, { data: { stages: await loadJourneyStages(admin, ws) }, error: null });
  }
  return jsonResponse(req, { data: null, error: "Ação de etapa não encontrada." }, 404);
}

async function handleTags(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, body } = ctx;
  const ws = auth.workspaceId;
  if (req.method === "GET") {
    assertCan(ctx.access, "clients", "view");
    const { data, error } = await admin
      .from("cf_crm_tags")
      .select("id, name, color")
      .eq("workspace_id", ws)
      .order("name");
    if (error) throw new ResponseError("Erro ao carregar etiquetas.", 500);
    return jsonResponse(req, { data: data ?? [], error: null });
  }
  if (req.method === "POST") {
    assertCan(ctx.access, "clients", "create");
    const name = cleanText(body.name, 40);
    if (name.length < 2) throw new ResponseError("Informe o nome da etiqueta.", 400);
    const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color ?? "")) ? String(body.color) : "#6366f1";
    const { data, error } = await admin
      .from("cf_crm_tags")
      .upsert({ workspace_id: ws, name, color, created_by: auth.userId }, { onConflict: "workspace_id,name" })
      .select("id, name, color")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível salvar a etiqueta.", 500);
    return jsonResponse(req, { data, error: null });
  }
  if (req.method === "DELETE") {
    assertCan(ctx.access, "clients", "delete");
    const targetId = cleanText(url.searchParams.get("id"), 64);
    if (!targetId) throw new ResponseError("Etiqueta inválida.", 400);
    const { error } = await admin.from("cf_crm_tags").delete().eq("id", targetId).eq("workspace_id", ws);
    if (error) throw new ResponseError("Não foi possível excluir a etiqueta.", 500);
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }
  return jsonResponse(req, { data: null, error: "Ação de etiqueta não encontrada." }, 404);
}

async function handleClientUpdate(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body } = ctx;
  const ws = auth.workspaceId;
  assertCan(ctx.access, "clients", "edit");
  const clientId = cleanText(body.client_id, 64);
  if (!clientId) throw new ResponseError("Informe o cliente.", 400);
  const patch: Record<string, unknown> = {};
  if (body.owner_user_id !== undefined) {
    patch.owner_user_id = body.owner_user_id ? cleanText(body.owner_user_id, 64) : null;
  }
  if (body.internal_notes !== undefined) patch.internal_notes = cleanText(body.internal_notes, 4000);
  if (body.tags !== undefined) patch.tags = cleanTags(body.tags);
  if (body.churn_reason !== undefined) patch.churn_reason = cleanText(body.churn_reason, 300);
  if (body.relationship_started_at !== undefined) {
    patch.relationship_started_at = isIsoDate(body.relationship_started_at)
      ? body.relationship_started_at
      : null;
  }
  if (body.lifecycle_stage !== undefined) {
    const stage = cleanText(body.lifecycle_stage, 32);
    if (!STAGE_KEYS.includes(stage)) throw new ResponseError("Etapa inválida.", 400);
    patch.lifecycle_stage = stage;
  }
  if (Object.keys(patch).length === 0) throw new ResponseError("Nada para atualizar.", 400);
  const { data, error } = await admin
    .from("cf_clients")
    .update(patch)
    .eq("id", clientId)
    .eq("workspace_id", ws)
    .select("id, name, lifecycle_stage, owner_user_id, internal_notes, tags, churn_reason, relationship_started_at")
    .maybeSingle();
  if (error || !data) throw new ResponseError("Cliente não encontrado.", 404);
  return jsonResponse(req, { data, error: null });
}

async function handleTimeline(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url } = ctx;
  const ws = auth.workspaceId;
  assertCan(ctx.access, "clients", "view");
  const clientId = cleanText(url.searchParams.get("client_id"), 64);
  if (!clientId) throw new ResponseError("Informe o cliente.", 400);
  const [contacts, journey, charges, contracts, support, messages] = await Promise.all([
    admin.from("cf_client_contacts").select("*").eq("workspace_id", ws).eq("client_id", clientId).order("occurred_at", { ascending: false }).limit(100),
    admin.from("cf_client_journey_history").select("*").eq("workspace_id", ws).eq("client_id", clientId).order("created_at", { ascending: false }).limit(100),
    admin.from("cf_charges").select("id, charge_code, title, amount_cents, due_date, status, paid_at, created_at").eq("workspace_id", ws).eq("client_id", clientId).order("due_date", { ascending: false }).limit(80),
    admin.from("cf_contracts").select("id, name, amount_cents, periodicity, status, start_date, end_date, created_at").eq("workspace_id", ws).eq("client_id", clientId).order("created_at", { ascending: false }).limit(60),
    admin.from("cf_support_requests").select("id, protocol, subject, status, priority, created_at").eq("workspace_id", ws).eq("client_id", clientId).order("created_at", { ascending: false }).limit(60),
    admin.from("cf_messages").select("id, event_type, status, message, created_at").eq("workspace_id", ws).eq("client_id", clientId).order("created_at", { ascending: false }).limit(60),
  ]);
  return jsonResponse(req, {
    data: {
      contacts: contacts.data ?? [],
      journey: journey.data ?? [],
      charges: charges.data ?? [],
      contracts: contracts.data ?? [],
      support: support.data ?? [],
      messages: messages.data ?? [],
    },
    error: null,
  });
}

/**
 * Converte um lead em cliente SEM duplicar cadastro: vincula a um cliente existente
 * (mesmo e-mail ou telefone) ou cria um único cliente novo e aponta o lead para ele.
 */
async function handleConvertLead(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body } = ctx;
  const ws = auth.workspaceId;
  assertCan(ctx.access, "clients", "create");
  const leadId = cleanText(body.lead_id, 64);
  if (!leadId) throw new ResponseError("Informe o lead.", 400);
  const { data: lead } = await admin
    .from("cf_leads")
    .select("id, client_id, name, company, email, phone_raw, phone_sanitized, notes")
    .eq("id", leadId)
    .eq("workspace_id", ws)
    .maybeSingle();
  if (!lead) throw new ResponseError("Lead não encontrado.", 404);
  if (lead.client_id) {
    return jsonResponse(req, { data: { client_id: String(lead.client_id), linked_existing: true, created: false }, error: null });
  }
  const email = cleanText(lead.email, 160).toLowerCase();
  const phone = cleanText(lead.phone_sanitized, 20);
  if (!phone) {
    throw new ResponseError(
      "Informe um número de WhatsApp válido no lead antes de converter em cliente.",
      400,
    );
  }
  let existingId: string | null = null;
  if (email) {
    const { data } = await admin.from("cf_clients").select("id").eq("workspace_id", ws).ilike("email", email).limit(1).maybeSingle();
    if (data) existingId = String(data.id);
  }
  if (!existingId && phone) {
    const { data } = await admin.from("cf_clients").select("id").eq("workspace_id", ws).eq("phone_sanitized", phone).limit(1).maybeSingle();
    if (data) existingId = String(data.id);
  }
  let created = false;
  if (!existingId) {
    const { data: inserted, error } = await admin
      .from("cf_clients")
      .insert({
        workspace_id: ws,
        name: cleanText(lead.name, 160) || "Cliente",
        company_name: cleanText(lead.company, 160),
        email: cleanText(lead.email, 160),
        phone_raw: cleanText(lead.phone_raw, 40),
        phone_sanitized: phone,
        notes: cleanText(lead.notes, 2000),
        lifecycle_stage: "em_negociacao",
        relationship_started_at: todayIso(),
      })
      .select("id")
      .single();
    if (error || !inserted) throw new ResponseError("Não foi possível criar o cliente a partir do lead.", 500);
    existingId = String(inserted.id);
    created = true;
  }
  await admin
    .from("cf_leads")
    .update({ client_id: existingId, stage: "ganho", updated_at: new Date().toISOString() })
    .eq("id", leadId)
    .eq("workspace_id", ws);
  await admin.from("cf_client_journey_history").insert({
    workspace_id: ws,
    client_id: existingId,
    from_stage: "",
    to_stage: "em_negociacao",
    note: `Convertido a partir do lead ${cleanText(lead.name, 120)}.`,
    moved_by: auth.userId,
  });
  return jsonResponse(req, { data: { client_id: existingId, linked_existing: !created, created }, error: null });
}

export async function handleCrm(ctx: AdvCtx): Promise<Response> {
  const { req, url } = ctx;
  const section = url.searchParams.get("section") ?? "overview";

  if (section === "overview") {
    assertCan(ctx.access, "clients", "view");
    return jsonResponse(req, { data: await buildCrmOverview(ctx), error: null });
  }
  if (section === "contacts") return handleContacts(ctx);
  if (section === "journey") return handleJourney(ctx);
  if (section === "stages") return handleStages(ctx);
  if (section === "tags") return handleTags(ctx);
  if (section === "client") return handleClientUpdate(ctx);
  if (section === "timeline") return handleTimeline(ctx);
  if (section === "convert-lead") return handleConvertLead(ctx);
  if (section === "dataset") {
    assertCan(ctx.access, "clients", "view");
    const data = await loadCrmDataset(ctx);
    return jsonResponse(req, { data: { today: data.today, clients: data.clients.length }, error: null });
  }
  return jsonResponse(req, { data: null, error: "Seção de CRM não encontrada." }, 404);
}
