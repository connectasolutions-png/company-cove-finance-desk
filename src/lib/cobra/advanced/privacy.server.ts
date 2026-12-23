import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";
import { recordAccessAudit } from "./ops.server";

const TYPES = ["export", "correction", "deletion", "consent", "info"];
const STATUSES = ["received", "in_review", "completed", "rejected"];

/**
 * LGPD — registro de solicitações do titular (exportação, correção, exclusão,
 * consentimento e informações). Não executa exclusão automática: apenas
 * registra o pedido e o encaminhamento, respeitando obrigações legais de guarda.
 */
export async function handlePrivacy(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, body } = ctx;
  const ws = auth.workspaceId;

  if (req.method === "GET") {
    assertCan(ctx.access, "clients", "view");
    const { data, error } = await admin
      .from("cf_privacy_requests")
      .select("id, client_id, request_type, status, requester_name, requester_email, subject, details, legal_basis, resolution_note, handled_at, created_at")
      .eq("workspace_id", ws)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new ResponseError("Não foi possível carregar as solicitações de privacidade.", 500);
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const counts: Record<string, number> = {};
    for (const r of rows) {
      const st = String(r["status"] ?? "received");
      counts[st] = (counts[st] ?? 0) + 1;
    }
    return jsonResponse(req, {
      data: {
        requests: rows,
        summary: {
          total: rows.length,
          open: (counts["received"] ?? 0) + (counts["in_review"] ?? 0),
          completed: counts["completed"] ?? 0,
          rejected: counts["rejected"] ?? 0,
        },
        types: TYPES,
        statuses: STATUSES,
        notice:
          "Este registro organiza as solicitações do titular. A exclusão definitiva depende de análise jurídica e das obrigações legais de guarda (fiscal, contratual e regulatória).",
      },
      error: null,
    });
  }

  if (req.method === "POST") {
    assertCan(ctx.access, "clients", "create");
    const requestType = TYPES.includes(String(body.request_type)) ? String(body.request_type) : "info";
    const requesterName = String(body.requester_name ?? "").trim().slice(0, 140);
    const requesterEmail = String(body.requester_email ?? "").trim().slice(0, 180);
    const subject = String(body.subject ?? "").trim().slice(0, 180);
    const details = String(body.details ?? "").trim().slice(0, 3000);
    if (requesterName.length < 2 || subject.length < 3 || details.length < 10) {
      throw new ResponseError("Informe nome do solicitante, assunto e detalhamento da solicitação.", 400);
    }
    const clientId = String(body.client_id ?? "").trim() || null;
    if (clientId) {
      const { data: client } = await admin
        .from("cf_clients")
        .select("id")
        .eq("id", clientId)
        .eq("workspace_id", ws)
        .maybeSingle();
      if (!client) throw new ResponseError("Cliente não encontrado.", 404);
    }
    const { data, error } = await admin
      .from("cf_privacy_requests")
      .insert({
        workspace_id: ws,
        client_id: clientId,
        request_type: requestType,
        status: "received",
        requester_name: requesterName,
        requester_email: requesterEmail,
        subject,
        details,
        legal_basis: String(body.legal_basis ?? "").trim().slice(0, 500),
      })
      .select("id, status, created_at")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível registrar a solicitação.", 500);
    await recordAccessAudit(admin, {
      workspaceId: ws,
      actorType: "user",
      actorId: auth.userId,
      action: "privacy.request_created",
      resource: "cf_privacy_requests",
      resourceId: String(data.id),
      metadata: { request_type: requestType },
    });
    return jsonResponse(req, { data, error: null }, 201);
  }

  if (req.method === "PATCH") {
    assertCan(ctx.access, "clients", "edit");
    const requestId = String(body.request_id ?? "").trim();
    const status = STATUSES.includes(String(body.status)) ? String(body.status) : "in_review";
    if (!requestId) throw new ResponseError("Informe a solicitação.", 400);
    const { data, error } = await admin
      .from("cf_privacy_requests")
      .update({
        status,
        resolution_note: String(body.resolution_note ?? "").trim().slice(0, 2000),
        handled_by: auth.userId,
        handled_at: status === "received" ? null : new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", requestId)
      .eq("workspace_id", ws)
      .select("id, status, handled_at")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Solicitação não encontrada.", 404);
    await recordAccessAudit(admin, {
      workspaceId: ws,
      actorType: "user",
      actorId: auth.userId,
      action: "privacy.request_updated",
      resource: "cf_privacy_requests",
      resourceId: requestId,
      metadata: { status },
    });
    return jsonResponse(req, { data, error: null });
  }

  throw new ResponseError("Método não permitido.", 405);
}
