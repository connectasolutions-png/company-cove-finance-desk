import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";

/**
 * Etapa 70 — Gestão de usuários e planos pelo administrador global.
 * Permite cadastrar contas diretamente (sem passar pelo checkout), definir o plano
 * inicial, alterar plano/situação, redefinir senha e remover contas.
 * Toda ação é registrada em cf_platform_audit_logs.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireUuid(value: unknown, label: string): string {
  const v = String(value ?? "").trim();
  if (!UUID_RE.test(v)) throw new ResponseError(`Informe um ${label} válido.`, 400);
  return v;
}

function slugify(input: string): string {
  const base = input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${base || "empresa"}-${rand}`;
}

function generatePassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 12; i += 1) out += chars[Math.floor(Math.random() * chars.length)];
  return `${out}!7`;
}

async function audit(
  admin: SupabaseClient,
  userId: string,
  action: string,
  details: Record<string, unknown>,
) {
  await admin.from("cf_platform_audit_logs").insert({
    actor_user_id: userId,
    action,
    details,
  });
}

async function loadPlans(admin: SupabaseClient) {
  const { data } = await admin
    .from("cf_platform_plans")
    .select("id, name, slug, monthly_price_cents, billing_type, trial_days, active, sort_order")
    .order("sort_order", { ascending: true });
  return (data ?? []) as Array<Record<string, unknown>>;
}

async function listUsers(admin: SupabaseClient, url: URL) {
  const page = Math.max(1, Math.floor(Number(url.searchParams.get("page")) || 1));
  const perPage = 50;
  const search = String(url.searchParams.get("q") ?? "").trim().toLowerCase();

  const { data: authData, error: authError } = await admin.auth.admin.listUsers({
    page,
    perPage,
  });
  if (authError) throw new ResponseError("Não foi possível listar os usuários.", 500);
  const authUsers = authData?.users ?? [];
  const ids = authUsers.map((u) => u.id);

  const [profilesRes, membersRes, subsRes, plans] = await Promise.all([
    ids.length
      ? admin.from("profiles").select("id, display_name, created_at").in("id", ids)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    ids.length
      ? admin
          .from("cf_workspace_members")
          .select("user_id, workspace_id, role, job_role, status, display_name, email, created_at")
          .in("user_id", ids)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    admin
      .from("cf_workspace_subscriptions")
      .select("workspace_id, status, price_cents, billing_type, next_due_at, cf_platform_plans(slug, name)")
      .limit(5000),
    loadPlans(admin),
  ]);

  const profiles = new Map<string, Record<string, unknown>>();
  for (const p of (profilesRes.data ?? []) as Array<Record<string, unknown>>) {
    profiles.set(String(p["id"]), p);
  }
  const membersByUser = new Map<string, Record<string, unknown>>();
  const workspaceIds = new Set<string>();
  for (const m of (membersRes.data ?? []) as Array<Record<string, unknown>>) {
    if (!membersByUser.has(String(m["user_id"]))) membersByUser.set(String(m["user_id"]), m);
    workspaceIds.add(String(m["workspace_id"]));
  }
  const wsRes = workspaceIds.size
    ? await admin
        .from("cf_workspaces")
        .select("id, name, slug, email, admin_status, created_at")
        .in("id", Array.from(workspaceIds))
    : { data: [] as Array<Record<string, unknown>> };
  const workspaces = new Map<string, Record<string, unknown>>();
  for (const w of (wsRes.data ?? []) as Array<Record<string, unknown>>) {
    workspaces.set(String(w["id"]), w);
  }
  const subs = new Map<string, Record<string, unknown>>();
  for (const s of (subsRes.data ?? []) as Array<Record<string, unknown>>) {
    subs.set(String(s["workspace_id"]), s);
  }

  let items = authUsers.map((u) => {
    const profile = profiles.get(u.id);
    const member = membersByUser.get(u.id);
    const workspaceId = String(member?.["workspace_id"] ?? "");
    const workspace = workspaces.get(workspaceId);
    const sub = subs.get(workspaceId);
    const plan = (sub?.["cf_platform_plans"] ?? null) as { slug?: string; name?: string } | null;
    return {
      user_id: u.id,
      email: u.email ?? "",
      display_name: String(profile?.["display_name"] ?? member?.["display_name"] ?? ""),
      created_at: u.created_at,
      last_sign_in_at: u.last_sign_in_at ?? null,
      email_confirmed: Boolean(u.email_confirmed_at),
      workspace_id: workspaceId,
      workspace_name: String(workspace?.["name"] ?? ""),
      workspace_status: String(workspace?.["admin_status"] ?? "active"),
      member_role: String(member?.["role"] ?? ""),
      member_status: String(member?.["status"] ?? "active"),
      plan_slug: String(plan?.slug ?? ""),
      plan_name: String(plan?.name ?? "Sem plano"),
      subscription_status: String(sub?.["status"] ?? ""),
      next_due_at: sub?.["next_due_at"] ?? null,
    };
  });

  if (search) {
    items = items.filter(
      (i) =>
        i.email.toLowerCase().includes(search) ||
        i.display_name.toLowerCase().includes(search) ||
        i.workspace_name.toLowerCase().includes(search),
    );
  }

  const totalFromAuth = Number((authData as { total?: number } | null)?.total ?? 0);

  return {
    items,
    total: totalFromAuth > 0 ? totalFromAuth : items.length,
    page,
    per_page: perPage,
    plans,
  };
}

async function createUser(
  admin: SupabaseClient,
  actorUserId: string,
  body: Record<string, unknown>,
) {
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new ResponseError("Informe um e-mail válido.", 400);
  const displayName = String(body.display_name ?? "").trim().slice(0, 80) || email.split("@")[0];
  const workspaceName =
    String(body.workspace_name ?? "").trim().slice(0, 80) || `Empresa de ${displayName}`;
  const planSlug = String(body.plan_slug ?? "gratuito").trim() || "gratuito";
  const rawPassword = String(body.password ?? "").trim();
  const password = rawPassword.length >= 6 ? rawPassword : generatePassword();

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName, workspace_name: workspaceName },
  });
  if (createError || !created?.user) {
    const msg = createError?.message ?? "";
    if (/already|registered|exists/i.test(msg)) {
      throw new ResponseError("Já existe uma conta cadastrada com este e-mail.", 409);
    }
    throw new ResponseError("Não foi possível criar a conta. Verifique os dados e tente novamente.", 400);
  }
  const newUserId = created.user.id;

  const { data: ws, error: wsError } = await admin
    .from("cf_workspaces")
    .insert({
      name: workspaceName,
      slug: slugify(workspaceName),
      owner_user_id: newUserId,
      email,
    })
    .select("id")
    .single();
  if (wsError || !ws) {
    await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
    throw new ResponseError("Não foi possível preparar a empresa do usuário.", 500);
  }
  const workspaceId = String(ws.id);

  const { error: memberError } = await admin.from("cf_workspace_members").insert({
    workspace_id: workspaceId,
    user_id: newUserId,
    role: "owner",
    job_role: "proprietario",
    display_name: displayName,
    email,
    status: "active",
  });
  if (memberError) {
    await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
    throw new ResponseError("Não foi possível vincular o usuário à empresa.", 500);
  }

  // Configurações iniciais da empresa (mesmas criadas no cadastro público).
  for (const table of ["cf_evolution_config", "cf_ai_agent_config", "cf_mp_credentials"]) {
    try {
      await admin.from(table).insert({ workspace_id: workspaceId });
    } catch {
      // tabela opcional — segue sem bloquear o cadastro
    }
  }

  const plans = await loadPlans(admin);
  const plan = plans.find((p) => String(p["slug"]) === planSlug) ?? plans[0];
  if (plan) {
    const billingType = String(plan["billing_type"] ?? "monthly");
    const now = new Date();
    const nextDue = new Date(now.getTime() + 30 * 86400_000);
    await admin.from("cf_workspace_subscriptions").upsert(
      {
        workspace_id: workspaceId,
        plan_id: String(plan["id"]),
        status: billingType === "trial" ? "trial" : "active",
        billing_type: billingType,
        price_cents: Number(plan["monthly_price_cents"] ?? 0),
        starts_at: now.toISOString(),
        next_due_at: billingType === "lifetime" ? null : nextDue.toISOString(),
        updated_at: now.toISOString(),
      },
      { onConflict: "workspace_id" },
    );
  }

  await audit(admin, actorUserId, "admin.user_created", {
    user_id: newUserId,
    workspace_id: workspaceId,
    email,
    plan_slug: plan ? String(plan["slug"]) : planSlug,
  });

  return {
    user_id: newUserId,
    workspace_id: workspaceId,
    email,
    password,
    plan_slug: plan ? String(plan["slug"]) : planSlug,
    plan_name: plan ? String(plan["name"]) : "",
  };
}

async function updateUser(
  admin: SupabaseClient,
  actorUserId: string,
  body: Record<string, unknown>,
) {
  const action = String(body.action ?? "").trim();

  if (action === "set_plan") {
    const workspaceId = requireUuid(body.workspace_id, "empresa");
    const planSlug = String(body.plan_slug ?? "").trim();
    const status = String(body.status ?? "").trim();
    const { data: plan } = await admin
      .from("cf_platform_plans")
      .select("id, name, slug, monthly_price_cents, billing_type")
      .eq("slug", planSlug)
      .maybeSingle();
    if (!plan) throw new ResponseError("Plano não encontrado.", 404);
    const billingType = String(plan.billing_type ?? "monthly");
    const now = new Date();
    const nextDue = new Date(now.getTime() + 30 * 86400_000);
    const finalStatus =
      status && ["active", "trial", "paused", "cancelled"].includes(status)
        ? status
        : billingType === "trial"
          ? "trial"
          : "active";
    const { error } = await admin.from("cf_workspace_subscriptions").upsert(
      {
        workspace_id: workspaceId,
        plan_id: String(plan.id),
        status: finalStatus,
        billing_type: billingType,
        price_cents: Number(plan.monthly_price_cents ?? 0),
        starts_at: now.toISOString(),
        next_due_at: billingType === "lifetime" ? null : nextDue.toISOString(),
        updated_at: now.toISOString(),
      },
      { onConflict: "workspace_id" },
    );
    if (error) throw new ResponseError("Não foi possível atualizar o plano da empresa.", 500);
    await audit(admin, actorUserId, "admin.user_plan_updated", {
      workspace_id: workspaceId,
      plan_slug: planSlug,
      status: finalStatus,
    });
    return { saved: true };
  }

  if (action === "set_workspace_status") {
    const workspaceId = requireUuid(body.workspace_id, "empresa");
    const status = String(body.status ?? "");
    if (!["active", "suspended"].includes(status)) {
      throw new ResponseError("Situação inválida.", 400);
    }
    const reason = String(body.reason ?? "").trim().slice(0, 400);
    const patch: Record<string, unknown> = {
      admin_status: status,
      updated_at: new Date().toISOString(),
    };
    if (status === "suspended") {
      patch.suspended_at = new Date().toISOString();
      patch.suspended_reason = reason || "Suspensão administrativa";
      patch.suspended_by = actorUserId;
    } else {
      patch.suspended_at = null;
      patch.suspended_reason = "";
      patch.suspended_by = null;
    }
    const { error } = await admin.from("cf_workspaces").update(patch).eq("id", workspaceId);
    if (error) throw new ResponseError("Não foi possível atualizar a situação da empresa.", 500);
    await audit(admin, actorUserId, "admin.workspace_status_updated", {
      workspace_id: workspaceId,
      status,
      reason,
    });
    return { saved: true };
  }

  if (action === "reset_password") {
    const userId = requireUuid(body.user_id, "usuário");
    const raw = String(body.password ?? "").trim();
    const password = raw.length >= 6 ? raw : generatePassword();
    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    if (error) throw new ResponseError("Não foi possível redefinir a senha.", 500);
    await audit(admin, actorUserId, "admin.user_password_reset", { user_id: userId });
    return { saved: true, password };
  }

  if (action === "set_member_status") {
    const workspaceId = requireUuid(body.workspace_id, "empresa");
    const userId = requireUuid(body.user_id, "usuário");
    const status = String(body.status ?? "");
    if (!["active", "inactive"].includes(status)) {
      throw new ResponseError("Situação inválida.", 400);
    }
    const { error } = await admin
      .from("cf_workspace_members")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId);
    if (error) throw new ResponseError("Não foi possível atualizar o acesso do usuário.", 500);
    await audit(admin, actorUserId, "admin.member_status_updated", {
      workspace_id: workspaceId,
      user_id: userId,
      status,
    });
    return { saved: true };
  }

  if (action === "delete_user") {
    const userId = requireUuid(body.user_id, "usuário");
    if (userId === actorUserId) {
      throw new ResponseError("Você não pode excluir a sua própria conta.", 400);
    }
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) throw new ResponseError("Não foi possível excluir o usuário.", 500);
    await audit(admin, actorUserId, "admin.user_deleted", { user_id: userId });
    return { saved: true };
  }

  throw new ResponseError("Ação inválida.", 400);
}

export async function handleAdminUsers(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "";
  if (action === "central-users-list" && req.method === "GET") {
    return jsonResponse(req, { data: await listUsers(admin, url), error: null });
  }
  const body =
    req.method === "GET" ? {} : ((await req.json().catch(() => ({}))) as Record<string, unknown>);
  if (action === "central-create-user" && req.method === "POST") {
    return jsonResponse(req, { data: await createUser(admin, userId, body), error: null });
  }
  if (action === "central-user-update" && req.method === "POST") {
    return jsonResponse(req, { data: await updateUser(admin, userId, body), error: null });
  }
  throw new ResponseError("Ação administrativa inválida.", 404);
}
