import { jsonResponse } from "../cors.server";
import { sha256Hex } from "../crypto.server";
import { requireAuthenticatedUser, ResponseError } from "../supabase.server";

/**
 * Fase 14 — Aceite do convite de empresa cliente emitido por um parceiro.
 * Exige usuário autenticado com empresa própria; o vínculo é criado somente
 * se a empresa ainda não pertencer a outro parceiro.
 */
export async function handlePartnerInviteAccept(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return jsonResponse(req, { data: null, error: "Método não permitido." }, 405);
  }
  const { userId, email, admin } = await requireAuthenticatedUser(req);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const token = String(body["token"] ?? "").trim();
  if (!token) throw new ResponseError("Convite inválido.", 400);
  const tokenHash = await sha256Hex(token);
  const { data: invite } = await admin
    .from("cf_partner_company_invites")
    .select("id, partner_id, company_name, email, plan_slug, status, expires_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (!invite) throw new ResponseError("Convite não encontrado.", 404);
  if (invite.status !== "pending") throw new ResponseError("Este convite já foi utilizado ou revogado.", 409);
  if (new Date(String(invite.expires_at)).getTime() < Date.now()) {
    throw new ResponseError("Convite expirado. Solicite um novo convite ao parceiro.", 410);
  }
  if (String(invite.email).toLowerCase() !== email.toLowerCase()) {
    throw new ResponseError("Este convite pertence a outro e-mail.", 403);
  }
  const { data: membership } = await admin
    .from("cf_workspace_members")
    .select("workspace_id, role")
    .eq("user_id", userId)
    .in("role", ["owner", "admin"])
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!membership) throw new ResponseError("Crie sua empresa antes de aceitar o convite.", 409);
  const { data: existingLink } = await admin
    .from("cf_partner_workspaces")
    .select("id, partner_id")
    .eq("workspace_id", membership.workspace_id)
    .maybeSingle();
  if (existingLink && existingLink.partner_id !== invite.partner_id) {
    throw new ResponseError("Sua empresa já está vinculada a outro parceiro.", 409);
  }
  if (!existingLink) {
    const { error } = await admin.from("cf_partner_workspaces").insert({
      partner_id: invite.partner_id,
      workspace_id: membership.workspace_id,
      status: "active",
      assigned_by: userId,
    });
    if (error) throw new ResponseError("Não foi possível vincular sua empresa ao parceiro.", 500);
  }
  await admin
    .from("cf_partner_company_invites")
    .update({
      status: "accepted",
      workspace_id: membership.workspace_id,
      accepted_at: new Date().toISOString(),
    })
    .eq("id", invite.id);
  await admin.from("cf_platform_audit_logs").insert({
    actor_user_id: userId,
    action: "partner.invite_accepted",
    details: { partner_id: invite.partner_id, workspace_id: membership.workspace_id },
  });
  return jsonResponse(req, { data: { accepted: true, partner_id: invite.partner_id }, error: null });
}
