import { handleCorsPreflight, jsonResponse } from "./cors.server";
import {
  assertAdminRole,
  createUserClient,
  DEFAULT_WORKFLOW_EDGES,
  DEFAULT_WORKFLOW_NODES,
  requireAuthContext,
  requireAuthenticatedUser,
  ResponseError,
} from "./supabase.server";

function slugify(input: string): string {
  const base = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${base || "empresa"}-${rand}`;
}

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "";

    // POST ?action=bootstrap — cria workspace inicial para o usuário recém-cadastrado
    if (req.method === "POST" && action === "bootstrap") {
      const { userId, email, admin } = await requireAuthenticatedUser(req);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const workspaceName = String(body.workspace_name ?? "")
        .trim()
        .slice(0, 80);
      const displayName = String(body.display_name ?? email.split("@")[0] ?? "Administrador")
        .trim()
        .slice(0, 80);

      const { data, error } = await createUserClient(req).rpc("cf_bootstrap_workspace", {
        workspace_name: workspaceName,
        display_name: displayName,
      });
      if (error)
        return jsonResponse(
          req,
          {
            data: null,
            error: "Não foi possível preparar a empresa. Confirme seu e-mail e tente novamente.",
          },
          400,
        );
      return jsonResponse(req, { data, error: null }, 201);
    }

    // GET — retorna usuário autenticado + workspace
    if (req.method === "GET") {
      const { auth, admin } = await requireAuthContext(req);
      const { data: workspace, error } = await admin
        .from("cf_workspaces")
        .select("*")
        .eq("id", auth.workspaceId)
        .single();

      if (error || !workspace) {
        return jsonResponse(req, { data: null, error: "Workspace não encontrado." }, 404);
      }

      return jsonResponse(req, {
        data: {
          user: {
            id: auth.userId,
            email: auth.email,
            role: auth.role,
            display_name: auth.displayName,
          },
          workspace: Object.fromEntries(
            Object.entries(workspace).filter(([key]) => key !== "webhook_secret"),
          ),
        },
        error: null,
      });
    }

    // PUT — atualiza dados da empresa e regras automáticas de cobrança
    if (req.method === "PUT") {
      const { auth, admin } = await requireAuthContext(req);
      assertAdminRole(auth);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

      const patch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (typeof body.name === "string" && body.name.trim().length >= 2) {
        patch.name = body.name.trim().slice(0, 80);
      }
      if (typeof body.document_cnpj === "string")
        patch.document_cnpj = body.document_cnpj.trim().slice(0, 32);
      if (typeof body.phone === "string") patch.phone = body.phone.trim().slice(0, 32);
      if (typeof body.email === "string") patch.email = body.email.trim().slice(0, 120);
      if (typeof body.address === "string") patch.address = body.address.trim().slice(0, 200);
      if (typeof body.logo_url === "string") patch.logo_url = body.logo_url.trim().slice(0, 500);
      if (typeof body.pix_key_label === "string")
        patch.pix_key_label = body.pix_key_label.trim().slice(0, 120);
      if (body.auto_remind_days_before !== undefined) {
        patch.auto_remind_days_before = Math.min(
          30,
          Math.max(0, Math.round(Number(body.auto_remind_days_before) || 0)),
        );
      }
      if (typeof body.auto_remind_on_due === "boolean") {
        patch.auto_remind_on_due = body.auto_remind_on_due;
      }
      if (body.auto_remind_days_after !== undefined) {
        patch.auto_remind_days_after = Math.min(
          60,
          Math.max(0, Math.round(Number(body.auto_remind_days_after) || 0)),
        );
      }

      const { data: updated, error } = await admin
        .from("cf_workspaces")
        .update(patch)
        .eq("id", auth.workspaceId)
        .select("*")
        .single();

      if (error || !updated) {
        return jsonResponse(
          req,
          { data: null, error: "Erro ao atualizar configurações da empresa." },
          500,
        );
      }

      return jsonResponse(req, {
        data: Object.fromEntries(
          Object.entries(updated).filter(([key]) => key !== "webhook_secret"),
        ),
        error: null,
      });
    }

    return jsonResponse(req, { data: null, error: "Método não suportado." }, 405);
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    return jsonResponse(
      req,
      { data: null, error: "Erro interno no serviço de autenticação." },
      500,
    );
  }
}
