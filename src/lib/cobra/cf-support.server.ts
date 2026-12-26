import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { requireAuthContext, ResponseError } from "./supabase.server";
import { generateProtocol, sendSupportEmail, SUPPORT_ADMIN_EMAIL } from "./support.server";
import { isWorkspaceScopedPath } from "./cf-upload.server";

const ALLOWED_TYPES = ["duvida", "sugestao", "melhoria", "problema", "elogio"];
const TYPE_LABELS: Record<string, string> = {
  duvida: "Dúvida",
  sugestao: "Sugestão",
  melhoria: "Melhoria",
  problema: "Problema",
  elogio: "Elogio",
};

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const { auth, admin } = await requireAuthContext(req);
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "";
    const id = url.searchParams.get("id") ?? "";

    if (req.method === "GET" && action === "list") {
      const { data, error } = await admin
        .from("cf_support_requests")
        .select("*")
        .eq("workspace_id", auth.workspaceId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error)
        return jsonResponse(req, { data: null, error: "Erro ao carregar solicitações." }, 500);
      const ids = (data ?? []).map((r) => String(r.id));
      let replies: Record<string, unknown>[] = [];
      if (ids.length) {
        const res = await admin
          .from("cf_support_replies")
          .select("*")
          .in("request_id", ids)
          .order("created_at", { ascending: true });
        replies = (res.data ?? []) as Record<string, unknown>[];
      }
      return jsonResponse(req, { data: { requests: data ?? [], replies }, error: null });
    }

    if (req.method === "POST" && action === "create") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const requestType = ALLOWED_TYPES.includes(String(body.request_type))
        ? String(body.request_type)
        : "duvida";
      const subject = String(body.subject ?? "")
        .trim()
        .slice(0, 140);
      const description = String(body.description ?? "")
        .trim()
        .slice(0, 4000);
      const requesterName = String(body.requester_name ?? "")
        .trim()
        .slice(0, 120);
      const requesterEmail = String(body.requester_email ?? "")
        .trim()
        .slice(0, 160);
      if (subject.length < 3 || description.length < 10) {
        return jsonResponse(
          req,
          { data: null, error: "Informe um assunto e descreva sua solicitação com pelo menos 10 caracteres." },
          400,
        );
      }
      if (requesterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requesterEmail)) {
        return jsonResponse(req, { data: null, error: "E-mail de retorno inválido." }, 400);
      }

      // Etapa 17 — anexo de atendimento: só aceita caminho da pasta da própria empresa
      // (preferencialmente `support`) e gera o link assinado no servidor.
      const rawAttachmentPath = String(body.attachment_path ?? "").trim().slice(0, 500);
      const attachmentPath = isWorkspaceScopedPath(rawAttachmentPath, auth.workspaceId)
        ? rawAttachmentPath
        : "";
      let attachmentUrl = "";
      if (attachmentPath) {
        const { data: signed } = await admin.storage
          .from("cf-media")
          .createSignedUrl(attachmentPath, 3600);
        attachmentUrl = signed?.signedUrl ?? "";
      }

      const protocol = generateProtocol();
      const { data: created, error } = await admin
        .from("cf_support_requests")
        .insert({
          workspace_id: auth.workspaceId,
          user_id: auth.userId,
          protocol,
          request_type: requestType,
          subject,
          description,
          requester_name: requesterName || auth.displayName,
          requester_email: requesterEmail || auth.email,
          attachment_path: attachmentPath,
          attachment_url: attachmentUrl,
          status: "received",
        })
        .select("*")
        .single();
      if (error || !created)
        return jsonResponse(req, { data: null, error: "Erro ao registrar solicitação." }, 500);

      const { data: ws } = await admin
        .from("cf_workspaces")
        .select("name")
        .eq("id", auth.workspaceId)
        .maybeSingle();

      const emailResult = await sendSupportEmail({
        to: SUPPORT_ADMIN_EMAIL,
        subject: `[${protocol}] ${TYPE_LABELS[requestType]} — ${subject}`,
        text: [
          `Protocolo: ${protocol}`,
          `Tipo: ${TYPE_LABELS[requestType]}`,
          `Empresa: ${ws?.name ?? auth.workspaceId}`,
          `Solicitante: ${requesterName || auth.displayName} <${requesterEmail || auth.email}>`,
          `Usuário: ${auth.userId}`,
          `Data: ${new Date().toISOString()}`,
          "",
          "Descrição:",
          description,
          created.attachment_url ? `\nAnexo: ${created.attachment_url}` : "",
        ].join("\n"),
      });

      await admin
        .from("cf_support_requests")
        .update({
          email_notified: emailResult.sent,
          email_error: emailResult.sent ? "" : emailResult.error ?? "Falha no envio.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", created.id);

      return jsonResponse(
        req,
        {
          data: {
            request: {
              ...created,
              email_notified: emailResult.sent,
              email_error: emailResult.sent ? "" : emailResult.error ?? "Falha no envio.",
            },
            protocol,
            email_notified: emailResult.sent,
            email_error: emailResult.sent ? "" : emailResult.error ?? "Falha no envio.",
          },
          error: null,
        },
        201,
      );
    }

    if (req.method === "GET" && id) {
      const { data: request } = await admin
        .from("cf_support_requests")
        .select("*")
        .eq("id", id)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();
      if (!request)
        return jsonResponse(req, { data: null, error: "Solicitação não encontrada." }, 404);
      const { data: replies } = await admin
        .from("cf_support_replies")
        .select("*")
        .eq("request_id", id)
        .order("created_at", { ascending: true });
      return jsonResponse(req, { data: { request, replies: replies ?? [] }, error: null });
    }

    return jsonResponse(req, { data: null, error: "Ação inválida." }, 400);
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    console.error("[cf-support] erro interno:", err);
    return jsonResponse(
      req,
      { data: null, error: "Não foi possível concluir a solicitação de suporte. Tente novamente." },
      500,
    );
  }
}
