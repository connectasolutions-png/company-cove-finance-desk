/**
 * Etapa 63 — Catálogo de módulos, planos, adicionais e licenciamento White Label.
 * Nível 1 (global_admin): cria/edita planos, adicionais, contrata adicionais, suspende/reativa licenças.
 * Nível 2 (proprietário White Label): consulta seu direito efetivo (plano + adicionais) e libera módulos
 * dentro dos limites contratados. Nível 3 nunca acessa estas rotas (assertManager).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";
import { WL_MODULE_KEYS } from "./white-label-rules";
import {
  canGrantModuleWithinLimit,
  missingDependencies,
  normalizeAddonInput,
  normalizePlanInput,
  resolveEntitlement,
  validateAddonInput,
  validatePlanInput,
  type WlAddonInput,
  type WlCatalogItem,
  type WlEntitlement,
  type WlPlanInput,
} from "./wl-licensing-rules";
import type { AccessResolution, WlLicense } from "./white-label.server";

async function auditEvent(
  admin: SupabaseClient,
  partnerId: string,
  actorUserId: string,
  eventType: string,
  previousState: Record<string, unknown>,
  newState: Record<string, unknown>,
  reason: string,
) {
  await admin.from("cf_wl_license_events").insert({
    partner_id: partnerId,
    actor_user_id: actorUserId,
    event_type: eventType,
    previous_state: previousState,
    new_state: newState,
    reason: reason.slice(0, 600),
  });
  await admin.from("cf_platform_audit_logs").insert({
    actor_user_id: actorUserId,
    action: `wl.${eventType}`,
    details: { partner_id: partnerId, previous: previousState, next: newState, reason: reason.slice(0, 600) },
  });
}

export async function loadCatalog(admin: SupabaseClient): Promise<WlCatalogItem[]> {
  const { data } = await admin
    .from("cf_wl_module_catalog")
    .select("module_key, label, category, description, dependencies, requirements, commercially_available, is_addon, is_active, sort_order")
    .order("sort_order", { ascending: true });
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    module_key: String(r["module_key"] ?? ""),
    label: String(r["label"] ?? ""),
    category: String(r["category"] ?? "Geral"),
    description: String(r["description"] ?? ""),
    dependencies: Array.isArray(r["dependencies"]) ? (r["dependencies"] as string[]) : [],
    requirements: Array.isArray(r["requirements"]) ? (r["requirements"] as string[]) : [],
    commercially_available: r["commercially_available"] !== false,
    is_addon: r["is_addon"] === true,
    is_active: r["is_active"] !== false,
    sort_order: Number(r["sort_order"] ?? 100),
  }));
}

export async function loadEntitlement(
  admin: SupabaseClient,
  partnerId: string,
  license: WlLicense,
): Promise<WlEntitlement> {
  const [planRes, addonsRes] = await Promise.all([
    license.plan_id
      ? admin
          .from("cf_wl_plans")
          .select("code, name, periodicity, price_cents, trial_days, limits, included_modules")
          .eq("id", license.plan_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("cf_wl_license_addons")
      .select("status, price_cents, cf_wl_addons(module_key, extra_companies, extra_users, extra_ai_requests_month, extra_module_grants)")
      .eq("partner_id", partnerId)
      .eq("status", "active"),
  ]);
  const planRow = (planRes.data ?? null) as Record<string, unknown> | null;
  const plan = planRow
    ? {
        code: String(planRow["code"] ?? ""),
        name: String(planRow["name"] ?? ""),
        periodicity: String(planRow["periodicity"] ?? "monthly"),
        price_cents: Number(planRow["price_cents"] ?? 0),
        trial_days: Number(planRow["trial_days"] ?? 0),
        limits: (planRow["limits"] as Record<string, unknown>) ?? {},
        included_modules: Array.isArray(planRow["included_modules"]) ? (planRow["included_modules"] as string[]) : [],
      }
    : null;
  const addons = ((addonsRes.data ?? []) as Array<Record<string, unknown>>).map((row) => {
    const nested = row["cf_wl_addons"] as Record<string, unknown> | null;
    return {
      status: String(row["status"] ?? "active"),
      extra_companies: Number(nested?.["extra_companies"] ?? 0),
      extra_users: Number(nested?.["extra_users"] ?? 0),
      extra_ai_requests_month: Number(nested?.["extra_ai_requests_month"] ?? 0),
      module_key: String(nested?.["module_key"] ?? ""),
      extra_module_grants: (nested?.["extra_module_grants"] as Record<string, number>) ?? {},
    };
  });
  return resolveEntitlement({ license, plan, addons, nowIso: new Date().toISOString() });
}

async function loadPlans(admin: SupabaseClient) {
  const { data } = await admin
    .from("cf_wl_plans")
    .select("id, code, name, description, price_cents, periodicity, trial_days, limits, included_modules, active, sort_order, updated_at")
    .order("sort_order", { ascending: true });
  return (data ?? []) as Array<Record<string, unknown>>;
}

async function loadAddons(admin: SupabaseClient) {
  const { data } = await admin
    .from("cf_wl_addons")
    .select("id, code, name, description, price_cents, periodicity, module_key, extra_companies, extra_users, extra_ai_requests_month, extra_module_grants, active, updated_at")
    .order("name", { ascending: true });
  return (data ?? []) as Array<Record<string, unknown>>;
}

async function loadPartnerAddons(admin: SupabaseClient, partnerId: string) {
  const { data } = await admin
    .from("cf_wl_license_addons")
    .select("id, addon_id, status, price_cents, contracted_at, cancelled_at, cf_wl_addons(name, code, module_key, extra_companies, extra_users, extra_ai_requests_month, extra_module_grants)")
    .eq("partner_id", partnerId)
    .order("contracted_at", { ascending: false });
  return (data ?? []) as Array<Record<string, unknown>>;
}

async function loadEvents(admin: SupabaseClient, partnerId: string) {
  const { data } = await admin
    .from("cf_wl_license_events")
    .select("id, actor_user_id, event_type, previous_state, new_state, reason, created_at")
    .eq("partner_id", partnerId)
    .order("created_at", { ascending: false })
    .limit(100);
  return (data ?? []) as Array<Record<string, unknown>>;
}

/**
 * Trata as ações da Etapa 63. Retorna null quando a ação não pertence a este módulo
 * (o chamador segue para o fluxo da Etapa 62).
 */
export async function handleWlLicensing(
  ctx: AdvCtx,
  access: AccessResolution,
  partnerId: string,
  license: WlLicense | null,
): Promise<Response | null> {
  const { req, admin, auth, action, body } = ctx;
  const isGlobal = access.level === "global_admin";

  if (req.method === "GET" && action === "catalog") {
    const [catalog, plans, addons] = await Promise.all([loadCatalog(admin), loadPlans(admin), loadAddons(admin)]);
    return jsonResponse(req, { data: { catalog, plans, addons, module_keys: WL_MODULE_KEYS }, error: null });
  }

  const partnerScoped = ["entitlement", "license-addon", "license-status", "workspace-module-check"];
  if (partnerScoped.includes(action) && (!partnerId || !license)) {
    throw new ResponseError("Informe o comprador White Label.", 400);
  }
  if (!partnerId || !license) {
    if (!["plan-save", "plan-toggle", "addon-save", "addon-toggle"].includes(action)) return null;
  }

  if (req.method === "GET" && action === "entitlement") {
    const entitlement = await loadEntitlement(admin, partnerId, license as WlLicense);
    const [partnerAddons, events] = await Promise.all([
      loadPartnerAddons(admin, partnerId),
      loadEvents(admin, partnerId),
    ]);
    return jsonResponse(req, { data: { entitlement, partner_addons: partnerAddons, events }, error: null });
  }

  if (req.method === "POST" && action === "plan-save") {
    if (!isGlobal) throw new ResponseError("Somente o administrador principal cria ou edita planos White Label.", 403);
    const input: WlPlanInput = normalizePlanInput(body["plan"] ?? body);
    const errors = validatePlanInput(input);
    if (errors.length > 0) throw new ResponseError(errors[0] ?? "Plano inválido.", 400);
    const catalog = await loadCatalog(admin);
    const missing = missingDependencies(input.included_modules, catalog);
    if (missing.length > 0) {
      const labels = missing.map((m) => `${m.module} → ${m.missing.join(", ")}`).join("; ");
      throw new ResponseError(`Dependências não incluídas no plano: ${labels}.`, 400);
    }
    const planId = String(body["id"] ?? "").trim();
    const payload = {
      code: input.code,
      name: input.name,
      description: input.description,
      price_cents: input.price_cents,
      periodicity: input.periodicity,
      trial_days: input.trial_days,
      limits: input.limits,
      included_modules: input.included_modules,
      active: input.active,
      sort_order: input.sort_order,
      updated_by: auth.userId,
      updated_at: new Date().toISOString(),
    };
    const { data: previous } = planId
      ? await admin.from("cf_wl_plans").select("*").eq("id", planId).maybeSingle()
      : { data: null };
    const { data: saved, error } = planId
      ? await admin.from("cf_wl_plans").update(payload).eq("id", planId).select("id").maybeSingle()
      : await admin.from("cf_wl_plans").insert(payload).select("id").maybeSingle();
    if (error || !saved) throw new ResponseError("Não foi possível salvar o plano White Label.", 500);
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: auth.userId,
      action: "wl.plan.save",
      details: { plan_id: saved.id, code: input.code, previous: previous ?? null, next: payload },
    });
    return jsonResponse(req, { data: { saved: true, id: saved.id }, error: null });
  }

  if (req.method === "POST" && action === "plan-toggle") {
    if (!isGlobal) throw new ResponseError("Somente o administrador principal ativa ou desativa planos.", 403);
    const planId = String(body["id"] ?? "").trim();
    const active = body["active"] === true;
    if (!planId) throw new ResponseError("Informe o plano.", 400);
    const { data: previous } = await admin.from("cf_wl_plans").select("active, code").eq("id", planId).maybeSingle();
    const { error } = await admin
      .from("cf_wl_plans")
      .update({ active, updated_by: auth.userId, updated_at: new Date().toISOString() })
      .eq("id", planId);
    if (error) throw new ResponseError("Não foi possível atualizar o plano.", 500);
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: auth.userId,
      action: "wl.plan.toggle",
      details: { plan_id: planId, previous: previous ?? null, active },
    });
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  if (req.method === "POST" && action === "addon-save") {
    if (!isGlobal) throw new ResponseError("Somente o administrador principal cria ou edita adicionais.", 403);
    const input: WlAddonInput = normalizeAddonInput(body["addon"] ?? body);
    const errors = validateAddonInput(input);
    if (errors.length > 0) throw new ResponseError(errors[0] ?? "Adicional inválido.", 400);
    const addonId = String(body["id"] ?? "").trim();
    const payload = {
      code: input.code,
      name: input.name,
      description: input.description,
      price_cents: input.price_cents,
      periodicity: input.periodicity,
      module_key: input.module_key,
      extra_companies: input.extra_companies,
      extra_users: input.extra_users,
      extra_ai_requests_month: input.extra_ai_requests_month,
      extra_module_grants: input.extra_module_grants,
      active: input.active,
      updated_at: new Date().toISOString(),
    };
    const { data: previous } = addonId
      ? await admin.from("cf_wl_addons").select("*").eq("id", addonId).maybeSingle()
      : { data: null };
    const { data: saved, error } = addonId
      ? await admin.from("cf_wl_addons").update(payload).eq("id", addonId).select("id").maybeSingle()
      : await admin.from("cf_wl_addons").insert(payload).select("id").maybeSingle();
    if (error || !saved) throw new ResponseError("Não foi possível salvar o adicional.", 500);
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: auth.userId,
      action: "wl.addon.save",
      details: { addon_id: saved.id, code: input.code, previous: previous ?? null, next: payload },
    });
    return jsonResponse(req, { data: { saved: true, id: saved.id }, error: null });
  }

  if (req.method === "POST" && action === "addon-toggle") {
    if (!isGlobal) throw new ResponseError("Somente o administrador principal ativa ou desativa adicionais.", 403);
    const addonId = String(body["id"] ?? "").trim();
    const active = body["active"] === true;
    if (!addonId) throw new ResponseError("Informe o adicional.", 400);
    const { error } = await admin
      .from("cf_wl_addons")
      .update({ active, updated_at: new Date().toISOString() })
      .eq("id", addonId);
    if (error) throw new ResponseError("Não foi possível atualizar o adicional.", 500);
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: auth.userId,
      action: "wl.addon.toggle",
      details: { addon_id: addonId, active },
    });
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  if (req.method === "POST" && action === "license-addon") {
    if (!isGlobal) throw new ResponseError("Somente o administrador principal contrata adicionais para um comprador.", 403);
    const addonId = String(body["addon_id"] ?? "").trim();
    const contract = body["contract"] !== false;
    if (!addonId) throw new ResponseError("Informe o adicional.", 400);
    const { data: addon } = await admin
      .from("cf_wl_addons")
      .select("id, name, price_cents, active")
      .eq("id", addonId)
      .maybeSingle();
    if (!addon) throw new ResponseError("Adicional não encontrado.", 404);
    if (contract && addon.active === false) throw new ResponseError("Adicional desativado no catálogo.", 400);
    const { data: previous } = await admin
      .from("cf_wl_license_addons")
      .select("status, price_cents")
      .eq("partner_id", partnerId)
      .eq("addon_id", addonId)
      .maybeSingle();
    const { error } = await admin.from("cf_wl_license_addons").upsert(
      {
        partner_id: partnerId,
        addon_id: addonId,
        status: contract ? "active" : "cancelled",
        price_cents: Number(addon.price_cents ?? 0),
        contracted_at: contract ? new Date().toISOString() : previous ? undefined : new Date().toISOString(),
        cancelled_at: contract ? null : new Date().toISOString(),
        contracted_by: auth.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "partner_id,addon_id" },
    );
    if (error) throw new ResponseError("Não foi possível registrar o adicional da licença.", 500);
    await auditEvent(
      admin,
      partnerId,
      auth.userId,
      contract ? "addon.contracted" : "addon.cancelled",
      { addon_id: addonId, status: previous?.status ?? "none" },
      { addon_id: addonId, status: contract ? "active" : "cancelled" },
      String(body["reason"] ?? ""),
    );
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  if (req.method === "POST" && action === "license-status") {
    if (!isGlobal) throw new ResponseError("Somente o administrador principal suspende ou reativa licenças.", 403);
    const status = String(body["status"] ?? "");
    if (!["active", "trial", "suspended", "cancelled"].includes(status)) {
      throw new ResponseError("Situação de licença inválida.", 400);
    }
    const reason = String(body["reason"] ?? "").trim();
    if (reason.length < 5) throw new ResponseError("Informe o motivo da alteração de situação.", 400);
    const { data: previous } = await admin
      .from("cf_wl_licenses")
      .select("status, expires_at, trial_ends_at")
      .eq("partner_id", partnerId)
      .maybeSingle();
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = {
      partner_id: partnerId,
      status,
      suspended_at: status === "suspended" ? nowIso : null,
      updated_at: nowIso,
    };
    if (status === "trial" && body["trial_days"]) {
      const days = Math.max(1, Math.min(365, Math.round(Number(body["trial_days"]) || 14)));
      const end = new Date();
      end.setUTCDate(end.getUTCDate() + days);
      patch.trial_ends_at = end.toISOString();
    }
    if (body["expires_at"] !== undefined) {
      patch.expires_at = body["expires_at"] ? String(body["expires_at"]) : null;
    }
    const { error } = await admin.from("cf_wl_licenses").upsert(patch, { onConflict: "partner_id" });
    if (error) throw new ResponseError("Não foi possível atualizar a situação da licença.", 500);
    await auditEvent(
      admin,
      partnerId,
      auth.userId,
      "license.status",
      { status: previous?.status ?? "none" },
      { status, expires_at: patch.expires_at ?? previous?.expires_at ?? null, trial_ends_at: patch.trial_ends_at ?? previous?.trial_ends_at ?? null },
      reason,
    );
    return jsonResponse(req, { data: { saved: true, status }, error: null });
  }

  if (req.method === "POST" && action === "workspace-module-check") {
    const moduleKey = String(body["module_key"] ?? "").trim();
    if (!WL_MODULE_KEYS.includes(moduleKey)) throw new ResponseError("Módulo inválido.", 400);
    const entitlement = await loadEntitlement(admin, partnerId, license as WlLicense);
    const { count } = await admin
      .from("cf_wl_workspace_modules")
      .select("id", { count: "exact", head: true })
      .eq("partner_id", partnerId)
      .eq("module_key", moduleKey)
      .eq("enabled", true);
    const check = canGrantModuleWithinLimit({
      entitlement,
      moduleKey,
      alreadyGrantedCount: count ?? 0,
    });
    return jsonResponse(req, { data: check, error: null });
  }

  return null;
}
