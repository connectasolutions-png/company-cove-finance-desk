import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import { invalidateFeatureCache, loadWorkspaceFeatureContext } from "../feature-access.server";
import {
  FEATURE_CATALOG,
  FEATURE_KEYS,
  OFFICIAL_PLAN_SLUGS,
  isFeatureKey,
  isFeatureState,
} from "@/lib/features";

/**
 * Etapa 33 — Central de Planos e Permissões (somente administrador global).
 * Validação de global_admin feita em cf-admin.server.ts (requireGlobalAdmin).
 * Toda alteração é registrada em cf_feature_change_log e cf_platform_audit_logs.
 * Nunca altera preços, limites do plano, trial ou regras comerciais existentes.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireUuid(value: unknown, label: string): string {
  const v = String(value ?? "").trim();
  if (!UUID_RE.test(v)) throw new ResponseError(`Informe um ${label} válido.`, 400);
  return v;
}

function requireJustification(value: unknown): string {
  const text = String(value ?? "").trim().slice(0, 600);
  if (text.length < 5) {
    throw new ResponseError("Informe uma justificativa com pelo menos 5 caracteres.", 400);
  }
  return text;
}

async function logChange(
  admin: SupabaseClient,
  actorUserId: string,
  entry: {
    scope: "plan" | "catalog" | "workspace" | "limits" | "user";
    workspace_id?: string | null;
    plan_slug?: string;
    feature_key?: string;
    previous_state?: string;
    new_state?: string;
    justification?: string;
  },
) {
  await admin.from("cf_feature_change_log").insert({
    actor_user_id: actorUserId,
    scope: entry.scope,
    workspace_id: entry.workspace_id ?? null,
    plan_slug: entry.plan_slug ?? "",
    feature_key: entry.feature_key ?? "",
    previous_state: entry.previous_state ?? "",
    new_state: entry.new_state ?? "",
    justification: entry.justification ?? "",
  });
  await admin.from("cf_platform_audit_logs").insert({
    actor_user_id: actorUserId,
    action: `features.${entry.scope}_updated`,
    details: {
      workspace_id: entry.workspace_id ?? null,
      plan_slug: entry.plan_slug ?? "",
      feature_key: entry.feature_key ?? "",
      previous_state: entry.previous_state ?? "",
      new_state: entry.new_state ?? "",
      justification: entry.justification ?? "",
    },
  });
}

async function loadOverview(admin: SupabaseClient) {
  const [catalogRes, planFeaturesRes, plansRes, overridesRes, limitsRes, logRes, wsRes, subsRes] =
    await Promise.all([
      admin
        .from("cf_feature_catalog")
        .select("feature_key, category, label, description, is_special, is_active, depends_on, sort_order, updated_at")
        .order("sort_order", { ascending: true }),
      admin.from("cf_plan_features").select("plan_slug, feature_key, state, updated_at"),
      admin
        .from("cf_platform_plans")
        .select("id, name, slug, description, monthly_price_cents, billing_type, trial_days, member_limit, client_limit, charge_limit, monthly_message_limit, is_unlimited, active, max_whatsapp_instances, allow_own_evolution, allow_custom_domain, allow_white_label, ai_limit_month, sort_order")
        .order("sort_order", { ascending: true }),
      admin
        .from("cf_workspace_feature_overrides")
        .select("id, workspace_id, feature_key, state, justification, expires_at, granted_by, created_at, updated_at")
        .order("updated_at", { ascending: false })
        .limit(500),
      admin
        .from("cf_workspace_limit_overrides")
        .select("workspace_id, member_limit, client_limit, charge_limit, message_limit, justification, updated_at")
        .limit(500),
      admin
        .from("cf_feature_change_log")
        .select("id, actor_user_id, scope, workspace_id, plan_slug, feature_key, previous_state, new_state, justification, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      admin.from("cf_workspaces").select("id, name, slug, admin_status").order("name").limit(2000),
      admin
        .from("cf_workspace_subscriptions")
        .select("workspace_id, status, cf_platform_plans(slug, name)")
        .limit(2000),
    ]);

  const catalog = (catalogRes.data ?? []) as Array<Record<string, unknown>>;
  const planMatrix: Record<string, Record<string, string>> = {};
  for (const slug of OFFICIAL_PLAN_SLUGS) planMatrix[slug] = {};
  for (const row of (planFeaturesRes.data ?? []) as Array<Record<string, unknown>>) {
    const slug = String(row["plan_slug"] ?? "");
    if (!planMatrix[slug]) planMatrix[slug] = {};
    planMatrix[slug][String(row["feature_key"] ?? "")] = String(row["state"] ?? "blocked");
  }
  const workspaces = (wsRes.data ?? []) as Array<Record<string, unknown>>;
  const wsName = new Map<string, string>();
  for (const w of workspaces) wsName.set(String(w["id"]), String(w["name"] ?? ""));
  // Etapa 33 — plano contratado por empresa (para consulta de empresas por plano).
  const wsPlan = new Map<string, { slug: string; name: string; status: string }>();
  for (const row of (subsRes.data ?? []) as Array<Record<string, unknown>>) {
    const plan = row["cf_platform_plans"] as { slug?: string; name?: string } | null;
    wsPlan.set(String(row["workspace_id"]), {
      slug: String(plan?.slug ?? "gratuito"),
      name: String(plan?.name ?? "Gratuito"),
      status: String(row["status"] ?? "trial"),
    });
  }

  const overrides = ((overridesRes.data ?? []) as Array<Record<string, unknown>>).map((o) => ({
    ...o,
    workspace_name: wsName.get(String(o["workspace_id"])) ?? "",
  }));
  const limits = ((limitsRes.data ?? []) as Array<Record<string, unknown>>).map((l) => ({
    ...l,
    workspace_name: wsName.get(String(l["workspace_id"])) ?? "",
  }));
  const history = ((logRes.data ?? []) as Array<Record<string, unknown>>).map((h) => ({
    ...h,
    workspace_name: h["workspace_id"] ? wsName.get(String(h["workspace_id"])) ?? "" : "",
  }));

  return {
    generated_at: new Date().toISOString(),
    catalog,
    catalog_keys: FEATURE_KEYS,
    catalog_defaults: FEATURE_CATALOG,
    plans: plansRes.data ?? [],
    plan_matrix: planMatrix,
    workspaces: workspaces.map((w) => {
      const plan = wsPlan.get(String(w["id"]));
      return {
        id: w["id"],
        name: w["name"],
        slug: w["slug"],
        admin_status: w["admin_status"],
        plan_slug: plan?.slug ?? "gratuito",
        plan_name: plan?.name ?? "Gratuito",
        subscription_status: plan?.status ?? "trial",
      };
    }),
    overrides,
    limits,
    history,
  };
}

async function loadWorkspaceDetail(admin: SupabaseClient, workspaceId: string) {
  const [wsRes, subRes, membersRes, overridesRes, limitsRes, userPermsRes, logRes] =
    await Promise.all([
      admin.from("cf_workspaces").select("id, name, slug, email, admin_status, suspended_reason").eq("id", workspaceId).maybeSingle(),
      admin
        .from("cf_workspace_subscriptions")
        .select("status, billing_type, price_cents, next_due_at, ends_at, cf_platform_plans(name, slug)")
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      admin
        .from("cf_workspace_members")
        .select("id, user_id, display_name, email, role, job_role, status")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true }),
      admin
        .from("cf_workspace_feature_overrides")
        .select("feature_key, state, justification, expires_at, granted_by, updated_at")
        .eq("workspace_id", workspaceId),
      admin
        .from("cf_workspace_limit_overrides")
        .select("member_limit, client_limit, charge_limit, message_limit, justification, updated_at")
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      admin
        .from("cf_member_feature_permissions")
        .select("user_id, feature_key, effect, justification, updated_at")
        .eq("workspace_id", workspaceId),
      admin
        .from("cf_feature_change_log")
        .select("id, actor_user_id, scope, plan_slug, feature_key, previous_state, new_state, justification, created_at")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
  if (!wsRes.data) throw new ResponseError("Empresa não encontrada.", 404);
  const ctx = await loadWorkspaceFeatureContext(admin, workspaceId, undefined, { fresh: true });
  const plan = (subRes.data?.cf_platform_plans ?? null) as { name?: string; slug?: string } | null;
  // Etapa 43 — recursos utilizados pela empresa (para o administrador geral acompanhar consumo).
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [clientsCount, chargesCount, membersCount, messagesCount] = await Promise.all([
    admin.from("cf_clients").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
    admin
      .from("cf_charges")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .gte("created_at", monthStart.toISOString()),
    admin
      .from("cf_workspace_members")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("status", "active"),
    admin
      .from("cf_messages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("direction", "outbound")
      .eq("status", "sent")
      .gte("created_at", monthStart.toISOString()),
  ]);
  return {
    workspace: wsRes.data,
    usage: {
      clients: clientsCount.count ?? 0,
      charges_month: chargesCount.count ?? 0,
      members: membersCount.count ?? 0,
      messages_month: messagesCount.count ?? 0,
    },
    subscription: subRes.data
      ? {
          status: subRes.data.status,
          billing_type: subRes.data.billing_type,
          price_cents: subRes.data.price_cents,
          next_due_at: subRes.data.next_due_at,
          ends_at: subRes.data.ends_at,
          plan_name: plan?.name ?? "",
          plan_slug: plan?.slug ?? "",
        }
      : null,
    members: membersRes.data ?? [],
    overrides: overridesRes.data ?? [],
    limits: limitsRes.data ?? null,
    user_permissions: userPermsRes.data ?? [],
    history: logRes.data ?? [],
    effective: FEATURE_KEYS.map((key) => ctx.features[key]).filter(Boolean),
    suspended: ctx.suspended,
  };
}

export async function handleAdminFeatures(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "";
  const body =
    req.method === "GET" || req.method === "DELETE"
      ? {}
      : ((await req.json().catch(() => ({}))) as Record<string, unknown>);

  if (action === "central-features" && req.method === "GET") {
    const workspaceId = url.searchParams.get("workspace_id");
    if (workspaceId) {
      const detail = await loadWorkspaceDetail(admin, requireUuid(workspaceId, "empresa"));
      return jsonResponse(req, { data: detail, error: null });
    }
    return jsonResponse(req, { data: await loadOverview(admin), error: null });
  }

  // Aba 1 — matriz de recursos do plano
  if (action === "central-features-plan" && req.method === "POST") {
    const planSlug = String(body.plan_slug ?? "").trim();
    if (!(OFFICIAL_PLAN_SLUGS as readonly string[]).includes(planSlug)) {
      throw new ResponseError("Plano oficial inválido.", 400);
    }
    const featureKey = String(body.feature_key ?? "");
    if (!isFeatureKey(featureKey)) throw new ResponseError("Recurso inválido.", 400);
    const state = body.state;
    if (!isFeatureState(state)) throw new ResponseError("Estado inválido para o recurso.", 400);
    const justification = requireJustification(body.justification);

    const { data: previous } = await admin
      .from("cf_plan_features")
      .select("state")
      .eq("plan_slug", planSlug)
      .eq("feature_key", featureKey)
      .maybeSingle();
    const { error } = await admin.from("cf_plan_features").upsert(
      {
        plan_slug: planSlug,
        feature_key: featureKey,
        state,
        updated_at: new Date().toISOString(),
        updated_by: userId,
      },
      { onConflict: "plan_slug,feature_key" },
    );
    if (error) throw new ResponseError("Não foi possível salvar a matriz do plano.", 500);
    await logChange(admin, userId, {
      scope: "plan",
      plan_slug: planSlug,
      feature_key: featureKey,
      previous_state: String(previous?.state ?? ""),
      new_state: state,
      justification,
    });
    invalidateFeatureCache();
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  // Etapa 67 — edição comercial do plano (nome, descrição, preço, periodicidade, limites e recursos).
  // Toda alteração exige justificativa e é registrada em cf_feature_change_log e cf_platform_audit_logs.
  if (action === "central-plan-update" && req.method === "POST") {
    const planSlug = String(body.plan_slug ?? "").trim();
    if (!(OFFICIAL_PLAN_SLUGS as readonly string[]).includes(planSlug)) {
      throw new ResponseError("Plano oficial inválido.", 400);
    }
    const justification = requireJustification(body.justification);
    const { data: previous } = await admin
      .from("cf_platform_plans")
      .select("*")
      .eq("slug", planSlug)
      .maybeSingle();
    if (!previous) throw new ResponseError("Plano não encontrado.", 404);
    const patch: Record<string, unknown> = {};
    if (typeof body.name === "string" && body.name.trim().length >= 2) {
      patch.name = body.name.trim().slice(0, 80);
    }
    if (typeof body.description === "string") {
      patch.description = body.description.trim().slice(0, 600);
    }
    if (body.monthly_price_cents !== undefined) {
      const cents = Math.round(Number(body.monthly_price_cents));
      if (!Number.isFinite(cents) || cents < 0 || cents > 100_000_00) {
        throw new ResponseError("Informe um preço válido em centavos.", 400);
      }
      patch.monthly_price_cents = cents;
    }
    if (typeof body.billing_type === "string") {
      if (!["trial", "monthly", "lifetime"].includes(body.billing_type)) {
        throw new ResponseError("Periodicidade inválida.", 400);
      }
      patch.billing_type = body.billing_type;
    }
    const numericFields = [
      "trial_days",
      "member_limit",
      "client_limit",
      "charge_limit",
      "monthly_message_limit",
      "max_whatsapp_instances",
      "ai_limit_month",
    ] as const;
    for (const field of numericFields) {
      if (body[field] === undefined) continue;
      if (body[field] === null || body[field] === "") {
        patch[field] = null;
        continue;
      }
      const n = Math.round(Number(body[field]));
      if (!Number.isFinite(n) || n < 0) throw new ResponseError(`Valor inválido para ${field}.`, 400);
      patch[field] = n;
    }
    for (const flag of ["is_unlimited", "active", "allow_own_evolution", "allow_custom_domain", "allow_white_label"] as const) {
      if (typeof body[flag] === "boolean") patch[flag] = body[flag];
    }
    const { error } = await admin.from("cf_platform_plans").update(patch).eq("slug", planSlug);
    if (error) throw new ResponseError("Não foi possível atualizar o plano.", 500);
    await logChange(admin, userId, {
      scope: "plan",
      plan_slug: planSlug,
      feature_key: "plan_commercial",
      previous_state: `price=${previous.monthly_price_cents};billing=${previous.billing_type}`,
      new_state: `price=${patch.monthly_price_cents ?? previous.monthly_price_cents};billing=${patch.billing_type ?? previous.billing_type}`,
      justification,
    });
    invalidateFeatureCache();
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  // Aba 2 — catálogo de funcionalidades
  if (action === "central-features-catalog" && req.method === "POST") {
    const featureKey = String(body.feature_key ?? "");
    if (!isFeatureKey(featureKey)) throw new ResponseError("Recurso inválido.", 400);
    const justification = requireJustification(body.justification);
    const { data: previous } = await admin
      .from("cf_feature_catalog")
      .select("is_active, is_special, depends_on")
      .eq("feature_key", featureKey)
      .maybeSingle();
    if (!previous) throw new ResponseError("Recurso não encontrado no catálogo.", 404);

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
      updated_by: userId,
    };
    if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
    if (typeof body.is_special === "boolean") patch.is_special = body.is_special;
    if (Array.isArray(body.depends_on)) {
      const deps = body.depends_on
        .map((d) => String(d))
        .filter((d) => isFeatureKey(d) && d !== featureKey);
      patch.depends_on = [...new Set(deps)];
    }
    const { error } = await admin
      .from("cf_feature_catalog")
      .update(patch)
      .eq("feature_key", featureKey);
    if (error) throw new ResponseError("Não foi possível atualizar o recurso.", 500);
    await logChange(admin, userId, {
      scope: "catalog",
      feature_key: featureKey,
      previous_state: JSON.stringify({
        is_active: previous.is_active,
        is_special: previous.is_special,
        depends_on: previous.depends_on,
      }),
      new_state: JSON.stringify({
        is_active: patch.is_active ?? previous.is_active,
        is_special: patch.is_special ?? previous.is_special,
        depends_on: patch.depends_on ?? previous.depends_on,
      }),
      justification,
    });
    invalidateFeatureCache();
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  // Aba 3 — liberação/revogação individual por empresa
  if (action === "central-features-workspace" && req.method === "POST") {
    const workspaceId = requireUuid(body.workspace_id, "empresa");
    const featureKey = String(body.feature_key ?? "");
    if (!isFeatureKey(featureKey)) throw new ResponseError("Recurso inválido.", 400);
    const state = String(body.state ?? "");
    if (state !== "granted" && state !== "revoked" && state !== "clear") {
      throw new ResponseError("Estado inválido para a empresa.", 400);
    }
    const justification = requireJustification(body.justification);
    // Etapa 33 — liberação temporária: expires_at opcional (ISO). Vazio = sem expiração.
    let expiresAt: string | null = null;
    const rawExpires = body.expires_at;
    if (rawExpires !== null && rawExpires !== undefined && String(rawExpires).trim() !== "") {
      const parsed = new Date(String(rawExpires));
      if (Number.isNaN(parsed.getTime())) {
        throw new ResponseError("Data de expiração inválida.", 400);
      }
      if (parsed.getTime() <= Date.now()) {
        throw new ResponseError("A data de expiração deve estar no futuro.", 400);
      }
      expiresAt = parsed.toISOString();
    }
    const { data: previous } = await admin
      .from("cf_workspace_feature_overrides")
      .select("state, expires_at")
      .eq("workspace_id", workspaceId)
      .eq("feature_key", featureKey)
      .maybeSingle();

    if (state === "clear") {
      const { error } = await admin
        .from("cf_workspace_feature_overrides")
        .delete()
        .eq("workspace_id", workspaceId)
        .eq("feature_key", featureKey);
      if (error) throw new ResponseError("Não foi possível remover a liberação.", 500);
    } else {
      const { error } = await admin.from("cf_workspace_feature_overrides").upsert(
        {
          workspace_id: workspaceId,
          feature_key: featureKey,
          state,
          justification,
          expires_at: state === "granted" ? expiresAt : null,
          granted_by: state === "granted" ? userId : null,
          created_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id,feature_key" },
      );
      if (error) throw new ResponseError("Não foi possível salvar a liberação.", 500);
    }
    await logChange(admin, userId, {
      scope: "workspace",
      workspace_id: workspaceId,
      feature_key: featureKey,
      previous_state: `${String(previous?.state ?? "")}${previous?.expires_at ? ` (até ${String(previous.expires_at)})` : ""}`,
      new_state: `${state}${state === "granted" && expiresAt ? ` (temporário até ${expiresAt})` : ""}`,
      justification,
    });
    invalidateFeatureCache(workspaceId);
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  // Aba 3 — limites personalizados por empresa
  if (action === "central-features-limits" && req.method === "POST") {
    const workspaceId = requireUuid(body.workspace_id, "empresa");
    const justification = requireJustification(body.justification);
    const parseLimit = (value: unknown): number | null => {
      if (value === null || value === "" || value === undefined) return null;
      const n = Math.floor(Number(value));
      if (!Number.isFinite(n) || n < 0) throw new ResponseError("Limite inválido.", 400);
      return n;
    };
    const { data: previous } = await admin
      .from("cf_workspace_limit_overrides")
      .select("member_limit, client_limit, charge_limit, message_limit")
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    const next = {
      workspace_id: workspaceId,
      member_limit: parseLimit(body.member_limit),
      client_limit: parseLimit(body.client_limit),
      charge_limit: parseLimit(body.charge_limit),
      message_limit: parseLimit(body.message_limit),
      justification,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };
    const { error } = await admin
      .from("cf_workspace_limit_overrides")
      .upsert(next, { onConflict: "workspace_id" });
    if (error) throw new ResponseError("Não foi possível salvar os limites personalizados.", 500);
    await logChange(admin, userId, {
      scope: "limits",
      workspace_id: workspaceId,
      previous_state: JSON.stringify(previous ?? {}),
      new_state: JSON.stringify({
        member_limit: next.member_limit,
        client_limit: next.client_limit,
        charge_limit: next.charge_limit,
        message_limit: next.message_limit,
      }),
      justification,
    });
    invalidateFeatureCache(workspaceId);
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  // Aba 4 — permissões individuais de recursos por usuário
  if (action === "central-features-user" && req.method === "POST") {
    const workspaceId = requireUuid(body.workspace_id, "empresa");
    const targetUserId = requireUuid(body.user_id, "usuário");
    const featureKey = String(body.feature_key ?? "");
    if (!isFeatureKey(featureKey)) throw new ResponseError("Recurso inválido.", 400);
    const effect = String(body.effect ?? "");
    if (effect !== "allow" && effect !== "deny" && effect !== "clear") {
      throw new ResponseError("Efeito inválido para a permissão.", 400);
    }
    const justification = requireJustification(body.justification);
    const { data: member } = await admin
      .from("cf_workspace_members")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("user_id", targetUserId)
      .maybeSingle();
    if (!member) throw new ResponseError("Usuário não pertence a esta empresa.", 404);
    const { data: previous } = await admin
      .from("cf_member_feature_permissions")
      .select("effect")
      .eq("workspace_id", workspaceId)
      .eq("user_id", targetUserId)
      .eq("feature_key", featureKey)
      .maybeSingle();

    if (effect === "clear") {
      const { error } = await admin
        .from("cf_member_feature_permissions")
        .delete()
        .eq("workspace_id", workspaceId)
        .eq("user_id", targetUserId)
        .eq("feature_key", featureKey);
      if (error) throw new ResponseError("Não foi possível remover a permissão.", 500);
    } else {
      const { error } = await admin.from("cf_member_feature_permissions").upsert(
        {
          workspace_id: workspaceId,
          user_id: targetUserId,
          feature_key: featureKey,
          effect,
          justification,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id,user_id,feature_key" },
      );
      if (error) throw new ResponseError("Não foi possível salvar a permissão.", 500);
    }
    await logChange(admin, userId, {
      scope: "user",
      workspace_id: workspaceId,
      feature_key: featureKey,
      previous_state: String(previous?.effect ?? ""),
      new_state: `${effect}:${targetUserId}`,
      justification,
    });
    invalidateFeatureCache(workspaceId);
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  // Aba 3 — limpeza de liberações temporárias expiradas
  if (action === "central-features-expire" && req.method === "POST") {
    const justification = requireJustification(body.justification);
    const nowIso = new Date().toISOString();
    const { data: expired } = await admin
      .from("cf_workspace_feature_overrides")
      .select("workspace_id, feature_key, state, expires_at")
      .not("expires_at", "is", null)
      .lte("expires_at", nowIso)
      .limit(500);
    const rows = (expired ?? []) as Array<Record<string, unknown>>;
    if (rows.length > 0) {
      const { error } = await admin
        .from("cf_workspace_feature_overrides")
        .delete()
        .not("expires_at", "is", null)
        .lte("expires_at", nowIso);
      if (error) throw new ResponseError("Não foi possível limpar as liberações expiradas.", 500);
      for (const row of rows) {
        await logChange(admin, userId, {
          scope: "workspace",
          workspace_id: String(row["workspace_id"] ?? ""),
          feature_key: String(row["feature_key"] ?? ""),
          previous_state: `${String(row["state"] ?? "")} (expirado em ${String(row["expires_at"] ?? "")})`,
          new_state: "clear",
          justification,
        });
      }
      invalidateFeatureCache();
    }
    return jsonResponse(req, { data: { removed: rows.length }, error: null });
  }

  throw new ResponseError("Operação de planos e permissões inválida.", 400);
}
