import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { todayIso, type AdvCtx } from "../context";

const PRIORITIES = ["low", "normal", "high", "urgent"];
const STATUSES = ["received", "in_review", "answered", "completed"];

function clean(v: unknown, max = 4000): string {
  return String(v ?? "").trim().slice(0, max);
}

function hoursBetween(fromIso: string, toIso: string): number {
  const a = new Date(fromIso).getTime();
  const b = new Date(toIso).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round(((b - a) / 3600000) * 10) / 10);
}

async function handleList(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url } = ctx;
  const ws = auth.workspaceId;
  assertCan(ctx.access, "clients", "view");
  const clientId = clean(url.searchParams.get("client_id"), 64);
  let query = admin
    .from("cf_support_requests")
    .select("*")
    .eq("workspace_id", ws)
    .order("created_at", { ascending: false })
    .limit(200);
  if (clientId) query = query.eq("client_id", clientId);
  const { data, error } = await query;
  if (error) throw new ResponseError("Erro ao carregar atendimentos.", 500);
  const requests = (data ?? []) as Array<Record<string, unknown>>;
  const ids = requests.map((r) => String(r.id));
  let replies: Array<Record<string, unknown>> = [];
  let attachments: Array<Record<string, unknown>> = [];
  if (ids.length > 0) {
    const [rep, att] = await Promise.all([
      admin.from("cf_support_replies").select("*").in("request_id", ids).order("created_at", { ascending: true }),
      admin.from("cf_support_attachments").select("*").in("request_id", ids).order("created_at", { ascending: true }),
    ]);
    replies = (rep.data ?? []) as Array<Record<string, unknown>>;
    attachments = (att.data ?? []) as Array<Record<string, unknown>>;
  }
  const now = new Date().toISOString();
  const resolved = requests.filter((r) => r.status === "completed" || r.status === "answered");
  const firstResponseHours = requests
    .filter((r) => r.first_response_at)
    .map((r) => hoursBetween(String(r.created_at), String(r.first_response_at)));
  const resolutionHours = resolved
    .filter((r) => r.resolved_at)
    .map((r) => hoursBetween(String(r.created_at), String(r.resolved_at)));
  const avg = (arr: number[]) => (arr.length ? Math.round((arr.reduce((s, n) => s + n, 0) / arr.length) * 10) / 10 : 0);
  const overdue = requests.filter(
    (r) => r.due_at && r.status !== "completed" && String(r.due_at) < now,
  ).length;
  return jsonResponse(req, {
    data: {
      requests,
      replies,
      attachments,
      indicators: {
        total: requests.length,
        open: requests.filter((r) => r.status !== "completed").length,
        overdue,
        resolved: resolved.length,
        resolution_rate_pct: requests.length ? Math.round((resolved.length / requests.length) * 1000) / 10 : 0,
        avg_first_response_hours: avg(firstResponseHours),
        avg_resolution_hours: avg(resolutionHours),
        by_priority: PRIORITIES.map((p) => ({
          priority: p,
          count: requests.filter((r) => String(r.priority ?? "normal") === p).length,
        })),
      },
    },
    error: null,
  });
}

async function handleUpdate(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body } = ctx;
  const ws = auth.workspaceId;
  assertCan(ctx.access, "clients", "edit");
  const requestId = clean(body.request_id, 64);
  if (!requestId) throw new ResponseError("Informe a solicitação.", 400);
  const { data: existing } = await admin
    .from("cf_support_requests")
    .select("*")
    .eq("id", requestId)
    .eq("workspace_id", ws)
    .maybeSingle();
  if (!existing) throw new ResponseError("Solicitação não encontrada.", 404);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.priority !== undefined) {
    if (!PRIORITIES.includes(String(body.priority))) throw new ResponseError("Prioridade inválida.", 400);
    patch.priority = String(body.priority);
  }
  if (body.assignee_user_id !== undefined) {
    patch.assignee_user_id = body.assignee_user_id ? clean(body.assignee_user_id, 64) : null;
  }
  if (body.due_at !== undefined) {
    if (!body.due_at) patch.due_at = null;
    else {
      const d = new Date(String(body.due_at));
      if (Number.isNaN(d.getTime())) throw new ResponseError("Prazo inválido.", 400);
      patch.due_at = d.toISOString();
    }
  }
  if (body.client_id !== undefined) patch.client_id = body.client_id ? clean(body.client_id, 64) : null;
  if (body.charge_id !== undefined) patch.charge_id = body.charge_id ? clean(body.charge_id, 64) : null;
  if (body.contract_id !== undefined) patch.contract_id = body.contract_id ? clean(body.contract_id, 64) : null;
  if (body.status !== undefined) {
    if (!STATUSES.includes(String(body.status))) throw new ResponseError("Status inválido.", 400);
    patch.status = String(body.status);
    if (patch.status === "completed") patch.resolved_at = new Date().toISOString();
  }
  // Valida vínculos dentro da mesma empresa (isolamento)
  const linkChecks: Array<{ field: "client_id" | "charge_id" | "contract_id"; table: "cf_clients" | "cf_charges" | "cf_contracts" }> = [
    { field: "client_id", table: "cf_clients" },
    { field: "charge_id", table: "cf_charges" },
    { field: "contract_id", table: "cf_contracts" },
  ];
  for (const check of linkChecks) {
    const value = patch[check.field];
    if (typeof value === "string" && value) {
      const { data: ref } = await admin
        .from(check.table)
        .select("id")
        .eq("id", value)
        .eq("workspace_id", ws)
        .maybeSingle();
      if (!ref) throw new ResponseError("Registro vinculado não pertence a esta empresa.", 400);
    }
  }
  const { data, error } = await admin
    .from("cf_support_requests")
    .update(patch)
    .eq("id", requestId)
    .eq("workspace_id", ws)
    .select("*")
    .single();
  if (error || !data) throw new ResponseError("Não foi possível atualizar a solicitação.", 500);
  return jsonResponse(req, { data, error: null });
}

async function handleReply(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body } = ctx;
  const ws = auth.workspaceId;
  assertCan(ctx.access, "clients", "edit");
  const requestId = clean(body.request_id, 64);
  const message = clean(body.message, 4000);
  if (!requestId || message.length < 2) throw new ResponseError("Informe a solicitação e a resposta.", 400);
  const { data: existing } = await admin
    .from("cf_support_requests")
    .select("id, first_response_at, status")
    .eq("id", requestId)
    .eq("workspace_id", ws)
    .maybeSingle();
  if (!existing) throw new ResponseError("Solicitação não encontrada.", 404);
  const { data: reply, error } = await admin
    .from("cf_support_replies")
    .insert({
      request_id: requestId,
      workspace_id: ws,
      author_user_id: auth.userId,
      author_name: auth.displayName || auth.email || "Equipe",
      message,
      status_after: body.status && STATUSES.includes(String(body.status)) ? String(body.status) : "",
      is_internal: body.is_internal === true,
    })
    .select("*")
    .single();
  if (error || !reply) throw new ResponseError("Não foi possível registrar a resposta.", 500);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (!existing.first_response_at) patch.first_response_at = new Date().toISOString();
  if (body.status && STATUSES.includes(String(body.status))) {
    patch.status = String(body.status);
    if (patch.status === "completed") patch.resolved_at = new Date().toISOString();
  } else if (existing.status === "received") {
    patch.status = "in_review";
  }
  await admin.from("cf_support_requests").update(patch).eq("id", requestId).eq("workspace_id", ws);
  return jsonResponse(req, { data: reply, error: null });
}

async function handleAttachment(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, body } = ctx;
  const ws = auth.workspaceId;
  if (req.method === "GET") {
    assertCan(ctx.access, "clients", "view");
    const requestId = clean(url.searchParams.get("request_id"), 64);
    if (!requestId) throw new ResponseError("Informe a solicitação.", 400);
    const { data, error } = await admin
      .from("cf_support_attachments")
      .select("*")
      .eq("workspace_id", ws)
      .eq("request_id", requestId)
      .order("created_at", { ascending: true });
    if (error) throw new ResponseError("Erro ao carregar anexos.", 500);
    return jsonResponse(req, { data: data ?? [], error: null });
  }
  if (req.method === "POST") {
    assertCan(ctx.access, "clients", "create");
    const requestId = clean(body.request_id, 64);
    const filePath = clean(body.file_path, 500);
    if (!requestId || !filePath) throw new ResponseError("Informe a solicitação e o arquivo.", 400);
    const { data: existing } = await admin
      .from("cf_support_requests")
      .select("id")
      .eq("id", requestId)
      .eq("workspace_id", ws)
      .maybeSingle();
    if (!existing) throw new ResponseError("Solicitação não encontrada.", 404);
    const { data, error } = await admin
      .from("cf_support_attachments")
      .insert({
        workspace_id: ws,
        request_id: requestId,
        reply_id: body.reply_id ? clean(body.reply_id, 64) : null,
        file_path: filePath,
        file_url: clean(body.file_url, 500),
        file_name: clean(body.file_name, 200),
        file_size: Math.max(0, Math.round(Number(body.file_size) || 0)),
        uploaded_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível registrar o anexo.", 500);
    return jsonResponse(req, { data, error: null });
  }
  if (req.method === "DELETE") {
    assertCan(ctx.access, "clients", "delete");
    const targetId = clean(url.searchParams.get("id"), 64);
    if (!targetId) throw new ResponseError("Anexo inválido.", 400);
    const { error } = await admin
      .from("cf_support_attachments")
      .delete()
      .eq("id", targetId)
      .eq("workspace_id", ws);
    if (error) throw new ResponseError("Não foi possível excluir o anexo.", 500);
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }
  return jsonResponse(req, { data: null, error: "Ação de anexo não encontrada." }, 404);
}

export async function handleService(ctx: AdvCtx): Promise<Response> {
  const { req, url } = ctx;
  const section = url.searchParams.get("section") ?? "list";
  if (section === "list") return handleList(ctx);
  if (section === "update") return handleUpdate(ctx);
  if (section === "reply") return handleReply(ctx);
  if (section === "attachments") return handleAttachment(ctx);
  if (section === "today") {
    return jsonResponse(req, { data: { today: todayIso() }, error: null });
  }
  return jsonResponse(req, { data: null, error: "Seção de atendimento não encontrada." }, 404);
}
