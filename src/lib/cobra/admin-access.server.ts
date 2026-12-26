import { createUserClient, requireAuthenticatedUser, ResponseError } from "./supabase.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isPartnerActive } from "./advanced/partner-rules";
import type { AdminTier } from "@/lib/adminTiers";

export async function assertGlobalRole(client: SupabaseClient, userId: string) {
  const { data, error } = await client.rpc("has_role", { _user_id: userId, _role: "global_admin" });
  if (error || data !== true)
    throw new ResponseError("Acesso exclusivo do administrador global.", 403);
}

export async function requireGlobalAdmin(req: Request) {
  const identity = await requireAuthenticatedUser(req);
  const client = createUserClient(req);
  await assertGlobalRole(client, identity.userId);
  return { ...identity, client };
}

export interface AdminAccess {
  userId: string;
  email: string;
  admin: SupabaseClient;
  client: SupabaseClient;
  isGlobalAdmin: boolean;
  whiteLabelActive: boolean;
  tier: AdminTier;
}

async function checkGlobalAdmin(admin: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { data } = await admin.rpc("has_role", { _user_id: userId, _role: "global_admin" });
    return data === true;
  } catch {
    return false;
  }
}

/**
 * Etapa 77 — verifica se o usuário possui compra/licença White Label ativa.
 * É isso que diferencia o plano com acesso completo das demais contas (acesso básico).
 */
export async function hasActiveWhiteLabel(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data: memberships } = await admin
    .from("cf_partner_members")
    .select("partner_id, status")
    .eq("user_id", userId)
    .eq("status", "active");
  const partnerIds = (memberships ?? []).map((m) => String((m as Record<string, unknown>)["partner_id"]));
  if (partnerIds.length === 0) return false;

  const nowIso = new Date().toISOString();
  const { data: licenses, error: licenseError } = await admin
    .from("cf_wl_licenses")
    .select("partner_id, status, expires_at, trial_ends_at")
    .in("partner_id", partnerIds);
  if (licenseError) return false;
  for (const raw of licenses ?? []) {
    const row = raw as Record<string, unknown>;
    const status = String(row["status"] ?? "");
    const expires = row["expires_at"] ? String(row["expires_at"]) : null;
    const trialEnds = row["trial_ends_at"] ? String(row["trial_ends_at"]) : null;
    if (status === "active" && (!expires || expires >= nowIso)) return true;
    if (status === "trial" && (!trialEnds || trialEnds >= nowIso)) return true;
  }

  const licensedPartnerIds = new Set((licenses ?? []).map((row) => String(row.partner_id)));
  const unlicensedPartnerIds = partnerIds.filter((id) => !licensedPartnerIds.has(id));
  if (!unlicensedPartnerIds.length) return false;

  // Fallback: parceiro aprovado para White Label mesmo sem linha de licença criada.
  const { data: partners } = await admin
    .from("cf_partners")
    .select("id, status, approval_status, white_label_approved")
    .in("id", unlicensedPartnerIds);
  return (partners ?? []).some((raw) => {
    const p = raw as Record<string, unknown>;
    const approved = String(p["approval_status"] ?? "approved") === "approved";
    return p["white_label_approved"] === true && approved && isPartnerActive(String(p["status"] ?? ""));
  });
}

async function isWorkspaceAdmin(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await admin
    .from("cf_workspace_members")
    .select("role, status")
    .eq("user_id", userId)
    .in("role", ["owner", "admin"])
    .limit(1);
  return (data ?? []).some((raw) => {
    const status = String((raw as Record<string, unknown>)["status"] ?? "active");
    return status !== "inactive" && status !== "disabled";
  });
}

/**
 * Resolve o nível de acesso administrativo do usuário autenticado:
 *  - full: administrador global ou conta com White Label ativo (todas as configurações);
 *  - basic: proprietário/administrador de empresa ou membro de parceiro (configuração básica);
 *  - none: sem acesso à Administração.
 */
export async function resolveAdminAccess(req: Request): Promise<AdminAccess> {
  const identity = await requireAuthenticatedUser(req);
  const client = createUserClient(req);
  const admin = identity.admin;
  const isGlobalAdmin = await checkGlobalAdmin(client, identity.userId);
  const whiteLabelActive = isGlobalAdmin ? true : await hasActiveWhiteLabel(admin, identity.userId);
  let tier: AdminTier = "none";
  if (isGlobalAdmin || whiteLabelActive) {
    tier = "full";
  } else if (await isWorkspaceAdmin(admin, identity.userId)) {
    tier = "basic";
  }
  if (tier === "none") {
    throw new ResponseError(
      "A Administração é exclusiva de administradores da plataforma. Fale com o responsável pela sua empresa.",
      403,
    );
  }
  return {
    userId: identity.userId,
    email: identity.email,
    admin,
    client,
    isGlobalAdmin,
    whiteLabelActive,
    tier,
  };
}
