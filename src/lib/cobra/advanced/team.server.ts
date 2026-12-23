import { jsonResponse } from "../cors.server";
import {
  assertCan,
  JOB_ROLES,
  MODULES,
  normalizeJobRole,
  normalizePermissions,
  type JobRole,
} from "../access.server";
import { encryptSecret, sha256Hex } from "../crypto.server";
import { loadWorkspacePlanLimits } from "../plan-limits.server";
import { ResponseError } from "../supabase.server";
import { sendSupportEmail } from "../support.server";
import type { AdvCtx } from "./context";

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function sanitizePermissionsInput(raw: unknown, jobRole: JobRole) {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const cleaned: Record<string, string[]> = {};
  for (const m of MODULES) {
    const list = source[m.key];
    if (Array.isArray(list)) {
      cleaned[m.key] = list
        .map((a) => String(a))
        .filter((a) => ["view", "create", "edit", "delete", "approve"].includes(a));
    }
  }
  return normalizePermissions(jobRole, cleaned);
}

export async function handleTeam(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, action, body } = ctx;

  if (req.method === "GET" && action === "accept-info") {
    const token = String(url.searchParams.get("token") ?? "").trim();
    if (!token) throw new ResponseError("Convite inválido.", 400);
    const hash = await sha256Hex(token);
    const { data: invite } = await admin
      .from("cf_team_invites")
      .select("id, workspace_id, email, job_role, permissions, status, expires_at, cf_workspaces(name)")
      .eq("token_hash", hash)
      .maybeSingle();
    if (!invite) throw new ResponseError("Convite não encontrado.", 404);
    const expired = new Date(String(invite.expires_at)).getTime() < Date.now();
    return jsonResponse(req, {
      data: {
        workspace_name: (invite.cf_workspaces as { name?: string } | null)?.name ?? "Empresa",
        email: invite.email,
        job_role: invite.job_role,
        status: expired && invite.status === "pending" ? "expired" : invite.status,
        expires_at: invite.expires_at,
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "accept") {
    const token = String(body.token ?? "").trim();
    if (!token) throw new ResponseError("Convite inválido.", 400);
    const hash = await sha256Hex(token);
    const { data: invite } = await admin
      .from("cf_team_invites")
      .select("*")
      .eq("token_hash", hash)
      .maybeSingle();
    if (!invite) throw new ResponseError("Convite não encontrado.", 404);
    if (invite.status !== "pending")
      throw new ResponseError("Este convite já foi utilizado ou revogado.", 409);
    if (new Date(String(invite.expires_at)).getTime() < Date.now())
      throw new ResponseError("Este convite expirou. Solicite um novo convite.", 410);
    if (String(invite.email).toLowerCase() !== auth.email.toLowerCase())
      throw new ResponseError(
        "Este convite foi emitido para outro e-mail. Entre com o e-mail convidado.",
        403,
      );

    const { data: existing } = await admin
      .from("cf_workspace_members")
      .select("id")
      .eq("workspace_id", invite.workspace_id)
      .eq("user_id", auth.userId)
      .maybeSingle();
    if (!existing) {
      const { error } = await admin.from("cf_workspace_members").insert({
        workspace_id: invite.workspace_id,
        user_id: auth.userId,
        role: "operator",
        display_name: auth.displayName || auth.email.split("@")[0],
        email: auth.email,
        job_role: invite.job_role,
        permissions: invite.permissions ?? {},
        status: "active",
      });
      if (error) throw new ResponseError("Erro ao aceitar convite.", 500);
    }
    await admin
      .from("cf_team_invites")
      .update({
        status: "accepted",
        accepted_by: auth.userId,
        accepted_at: new Date().toISOString(),
      })
      .eq("id", invite.id);
    return jsonResponse(req, { data: { accepted: true, workspace_id: invite.workspace_id }, error: null });
  }

  assertCan(ctx.access, "team", req.method === "GET" ? "view" : "edit");

  if (req.method === "GET") {
    const [membersRes, invitesRes, limits] = await Promise.all([
      admin
        .from("cf_workspace_members")
        .select("id, user_id, display_name, email, role, job_role, permissions, status, created_at, updated_at")
        .eq("workspace_id", auth.workspaceId)
        .order("created_at", { ascending: true }),
      admin
        .from("cf_team_invites")
        .select("id, email, job_role, permissions, status, expires_at, created_at, accepted_at")
        .eq("workspace_id", auth.workspaceId)
        .order("created_at", { ascending: false })
        .limit(100),
      loadWorkspacePlanLimits(admin, auth.workspaceId),
    ]);
    const members = (membersRes.data ?? []).map((m) => {
      const jobRole = normalizeJobRole(m.job_role, (m.role as "owner" | "admin" | "operator") ?? "operator");
      return {
        ...m,
        job_role: jobRole,
        permissions: normalizePermissions(jobRole, m.permissions),
        status: m.status || "active",
      };
    });
    return jsonResponse(req, {
      data: {
        members,
        invites: invitesRes.data ?? [],
        roles: JOB_ROLES,
        modules: MODULES,
        member_limit: limits.memberLimit,
        member_count: members.filter((m) => m.status === "active").length,
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "invite") {
    const email = String(body.email ?? "")
      .trim()
      .toLowerCase()
      .slice(0, 160);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new ResponseError("Informe um e-mail válido para o convite.", 400);
    const jobRole = normalizeJobRole(body.job_role, "operator");
    if (jobRole === "proprietario")
      throw new ResponseError("O perfil Proprietário é exclusivo do titular da empresa.", 400);
    const permissions = sanitizePermissionsInput(body.permissions, jobRole);

    const limits = await loadWorkspacePlanLimits(admin, auth.workspaceId);
    if (limits.memberLimit !== null) {
      const { count } = await admin
        .from("cf_workspace_members")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", auth.workspaceId)
        .eq("status", "active");
      const { count: pending } = await admin
        .from("cf_team_invites")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", auth.workspaceId)
        .eq("status", "pending");
      if ((count ?? 0) + (pending ?? 0) >= limits.memberLimit) {
        throw new ResponseError(
          `Seu plano ${limits.planName} permite até ${limits.memberLimit} membro(s) ativo(s). Faça upgrade para convidar mais pessoas.`,
          402,
        );
      }
    }

    const token = randomToken();
    const tokenHash = await sha256Hex(token);
    const tokenCipher = await encryptSecret(token, "team-invite");
    const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
    const { data: invite, error } = await admin
      .from("cf_team_invites")
      .insert({
        workspace_id: auth.workspaceId,
        email,
        job_role: jobRole,
        permissions,
        token_hash: tokenHash,
        token_ciphertext: tokenCipher,
        status: "pending",
        invited_by: auth.userId,
        expires_at: expiresAt,
      })
      .select("id, email, job_role, status, expires_at, created_at")
      .single();
    if (error || !invite) throw new ResponseError("Erro ao criar convite.", 500);

    const origin = ctx.origin || process.env["PUBLIC_APP_URL"] || "";
    const link = `${origin}/convite?token=${token}`;
    const emailResult = await sendSupportEmail({
      to: email,
      subject: "Convite para acessar o Connect Finance",
      text: [
        `Você foi convidado(a) para colaborar no Connect Finance com o perfil ${JOB_ROLES.find((r) => r.key === jobRole)?.label ?? jobRole}.`,
        "",
        `Aceite o convite acessando: ${link}`,
        "",
        "O link expira em 7 dias. Se você não esperava este convite, ignore esta mensagem.",
      ].join("\n"),
    });
    return jsonResponse(
      req,
      {
        data: {
          invite,
          email_sent: emailResult.sent,
          email_error: emailResult.sent ? null : emailResult.error ?? null,
          invite_link: link,
        },
        error: null,
      },
      201,
    );
  }

  if (req.method === "POST" && action === "revoke-invite") {
    const inviteId = String(body.invite_id ?? id ?? "").trim();
    const { data, error } = await admin
      .from("cf_team_invites")
      .update({ status: "revoked" })
      .eq("id", inviteId)
      .eq("workspace_id", auth.workspaceId)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Convite não encontrado.", 404);
    return jsonResponse(req, { data: { revoked: true }, error: null });
  }

  if (req.method === "PATCH" && id) {
    const { data: member } = await admin
      .from("cf_workspace_members")
      .select("id, user_id, role, job_role, status")
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!member) throw new ResponseError("Membro não encontrado.", 404);
    const currentRole = normalizeJobRole(member.job_role, (member.role as "owner" | "admin" | "operator") ?? "operator");
    if (currentRole === "proprietario" && member.user_id !== auth.userId)
      throw new ResponseError("O perfil do proprietário não pode ser alterado.", 403);

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.job_role === "string") {
      const nextRole = normalizeJobRole(body.job_role, "operator");
      if (nextRole === "proprietario")
        throw new ResponseError("Não é possível promover outro membro a Proprietário.", 400);
      patch.job_role = nextRole;
      patch.permissions = sanitizePermissionsInput(body.permissions, nextRole);
      patch.role = nextRole === "administrador" ? "admin" : "operator";
    } else if (body.permissions !== undefined) {
      patch.permissions = sanitizePermissionsInput(body.permissions, currentRole);
    }
    if (body.status === "active" || body.status === "inactive") {
      if (member.user_id === auth.userId && body.status === "inactive")
        throw new ResponseError("Você não pode desativar o seu próprio acesso.", 400);
      patch.status = body.status;
    }
    const { data, error } = await admin
      .from("cf_workspace_members")
      .update(patch)
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId)
      .select("id, user_id, display_name, email, role, job_role, permissions, status")
      .single();
    if (error || !data) throw new ResponseError("Erro ao atualizar membro.", 500);
    {
      const { recordActivity } = await import("./activity.server");
      await recordActivity(admin, {
        workspaceId: auth.workspaceId,
        actorUserId: auth.userId,
        actorName: auth.displayName,
        actorEmail: auth.email,
        action: "permission_changed",
        entityType: "member",
        entityId: id,
        entityLabel: String((data as Record<string, unknown>)["display_name"] ?? ""),
        summary: "Permissões ou perfil de membro atualizados.",
        metadata: { fields: Object.keys(patch).filter((k) => k !== "updated_at") },
      });
    }
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "DELETE" && id) {
    const { data: member } = await admin
      .from("cf_workspace_members")
      .select("id, user_id, role, job_role")
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!member) throw new ResponseError("Membro não encontrado.", 404);
    if (member.role === "owner" || member.job_role === "proprietario")
      throw new ResponseError("O proprietário da empresa não pode ser removido.", 403);
    if (member.user_id === auth.userId)
      throw new ResponseError("Você não pode remover o seu próprio acesso.", 400);
    const { error } = await admin
      .from("cf_workspace_members")
      .delete()
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId);
    if (error) throw new ResponseError("Erro ao remover membro.", 500);
    {
      const { recordActivity } = await import("./activity.server");
      await recordActivity(admin, {
        workspaceId: auth.workspaceId,
        actorUserId: auth.userId,
        actorName: auth.displayName,
        actorEmail: auth.email,
        action: "member_removed",
        entityType: "member",
        entityId: id,
        summary: "Membro removido da equipe.",
      });
    }
    return jsonResponse(req, { data: { removed: true }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de equipe não encontrada." }, 404);
}
