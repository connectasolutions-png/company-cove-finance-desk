/**
 * Etapa 62 — Arquitetura White Label em três níveis.
 *  Nível 1: administrador principal (global_admin) — licenças, módulos globais, auditoria.
 *  Nível 2: proprietário White Label (parceiro) — marca, módulos permitidos pela licença e
 *           liberação por empresa cliente.
 *  Nível 3: cliente final — somente os módulos liberados pelo proprietário White Label.
 * Toda autorização é verificada no servidor; ocultar menu não é controle de acesso.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";
import { isPartnerActive } from "./partner-rules";
import {
  WL_MODULES,
  WL_MODULE_KEYS,
  isManagerLevel,
  type AccessLevel,
  type WlModuleDef,
} from "./white-label-rules";

export { WL_MODULES, WL_MODULE_KEYS, isManagerLevel };
export type { AccessLevel, WlModuleDef };

export interface AccessResolution {
  level: AccessLevel;
  partnerId: string | null;
  partnerRole: string;
  workspaceId: string;
}

export interface WlLicense {
  exists: boolean;
  partner_id: string;
  license_code: string;
  plan_name: string;
  status: "active" | "trial" | "suspended" | "cancelled" | "pending";
  max_companies: number;
  max_users: number;
  max_ai_requests_month: number;
  allowed_modules: string[];
  expires_at: string | null;
  notes: string;
  /** Etapa 63 — plano contratado, periodicidade, preço, avaliação e limites adicionais. */
  plan_id: string | null;
  periodicity: string;
  price_cents: number;
  trial_ends_at: string | null;
  limits: Record<string, unknown>;
}

export async function isGlobalAdmin(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await admin.rpc("has_role", { _user_id: userId, _role: "global_admin" });
  return data === true;
}

export async function resolveAccessLevel(
  admin: SupabaseClient,
  userId: string,
  workspaceId: string,
): Promise<AccessResolution> {
  if (await isGlobalAdmin(admin, userId)) {
    return { level: "global_admin", partnerId: null, partnerRole: "", workspaceId };
  }
  const { data: pm } = await admin
    .from("cf_partner_members")
    .select("partner_id, role, status")
    .eq("user_id", userId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (pm?.partner_id) {
    const { data: partner } = await admin
      .from("cf_partners")
      .select("id, status, approval_status")
      .eq("id", pm.partner_id)
      .maybeSingle();
    const approved = String((partner as Record<string, unknown> | null)?.["approval_status"] ?? "approved") === "approved";
    if (partner && isPartnerActive(String(partner.status)) && approved) {
      const role = String(pm.role ?? "member");
      return {
        level: role === "owner" ? "white_label_owner" : "white_label_admin",
        partnerId: String(pm.partner_id),
        partnerRole: role,
        workspaceId,
      };
    }
  }
  return { level: "client", partnerId: null, partnerRole: "", workspaceId };
}

export async function assertManager(admin: SupabaseClient, userId: string, workspaceId: string): Promise<AccessResolution> {
  const res = await resolveAccessLevel(admin, userId, workspaceId);
  if (!isManagerLevel(res.level)) {
    throw new ResponseError(
      "Área exclusiva do administrador principal e do proprietário White Label. O cliente final não acessa configurações administrativas.",
      403,
    );
  }
  return res;
}

export async function loadLicense(admin: SupabaseClient, partnerId: string): Promise<WlLicense> {
  const { data: partner } = await admin
    .from("cf_partners")
    .select("id, max_client_companies, white_label_approved, status")
    .eq("id", partnerId)
    .maybeSingle();
  const p = (partner ?? {}) as Record<string, unknown>;
  const approved = p["white_label_approved"] === true;
  const { data } = await admin.from("cf_wl_licenses").select("*").eq("partner_id", partnerId).maybeSingle();
  if (!data) {
    return {
      exists: false,
      partner_id: partnerId,
      license_code: "",
      plan_name: "white_label",
      status: approved ? "active" : "pending",
      max_companies: Number(p["max_client_companies"] ?? 0),
      max_users: 0,
      max_ai_requests_month: 0,
      allowed_modules: approved ? [...WL_MODULE_KEYS] : [],
      expires_at: null,
      notes: approved ? "" : "Licença White Label ainda não aprovada pelo administrador principal.",
      plan_id: null,
      periodicity: "monthly",
      price_cents: 0,
      trial_ends_at: null,
      limits: {},
    };
  }
  const row = data as Record<string, unknown>;
  const status = String(row["status"] ?? "active");
  return {
    exists: true,
    partner_id: partnerId,
    license_code: String(row["license_code"] ?? ""),
    plan_name: String(row["plan_name"] ?? "white_label"),
    status: (["active", "trial", "suspended", "cancelled"] as const).includes(status as "active")
      ? (status as WlLicense["status"])
      : "active",
    max_companies: Number(row["max_companies"] ?? 0),
    max_users: Number(row["max_users"] ?? 0),
    max_ai_requests_month: Number(row["max_ai_requests_month"] ?? 0),
    allowed_modules: Array.isArray(row["allowed_modules"]) ? (row["allowed_modules"] as string[]) : [],
    expires_at: row["expires_at"] ? String(row["expires_at"]) : null,
    notes: String(row["notes"] ?? ""),
    plan_id: row["plan_id"] ? String(row["plan_id"]) : null,
    periodicity: String(row["periodicity"] ?? "monthly"),
    price_cents: Number(row["price_cents"] ?? 0),
    trial_ends_at: row["trial_ends_at"] ? String(row["trial_ends_at"]) : null,
    limits: (row["limits"] as Record<string, unknown>) ?? {},
  };
}

export interface EffectiveModule {
  key: string;
  label: string;
  description: string;
  feature: string;
  license_allowed: boolean;
  enabled: boolean;
  limits: Record<string, unknown>;
  reason: string;
}

export async function effectivePartnerModules(admin: SupabaseClient, partnerId: string): Promise<{
  license: WlLicense;
  modules: EffectiveModule[];
}> {
  const license = await loadLicense(admin, partnerId);
  const { data } = await admin
    .from("cf_wl_module_settings")
    .select("module_key, enabled, limits")
    .eq("partner_id", partnerId);
  const map = new Map<string, { enabled: boolean; limits: Record<string, unknown> }>();
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    map.set(String(row["module_key"]), {
      enabled: row["enabled"] === true,
      limits: (row["limits"] as Record<string, unknown>) ?? {},
    });
  }
  const licenseActive = license.status === "active" || license.status === "trial";
  // Etapa 63 — direito efetivo = plano + adicionais ativos (nunca módulo fora do catálogo).
  const { loadEntitlement } = await import("./wl-licensing.server");
  const entitlement = await loadEntitlement(admin, partnerId, license);
  const modules: EffectiveModule[] = WL_MODULES.map((m) => {
    const licenseAllowed = licenseActive && entitlement.effective_modules.includes(m.key);
    const setting = map.get(m.key);
    const enabled = licenseAllowed && (setting ? setting.enabled : true);
    return {
      key: m.key,
      label: m.label,
      description: m.description,
      feature: m.feature,
      license_allowed: licenseAllowed,
      enabled,
      limits: setting?.limits ?? {},
      reason: !licenseActive
        ? "Licença White Label inativa ou suspensa."
        : !licenseAllowed
          ? entitlement.reasons[m.key] ?? "Módulo não incluído na licença contratada."
          : setting && !setting.enabled
            ? "Desativado pelo proprietário White Label."
            : "Disponível.",
    };
  });
  return { license, modules };
}

export async function partnerWorkspaceIds(admin: SupabaseClient, partnerId: string): Promise<string[]> {
  const { data } = await admin
    .from("cf_partner_workspaces")
    .select("workspace_id, status")
    .eq("partner_id", partnerId);
  return (data ?? [])
    .filter((r) => !["removed", "cancelled", "inactive"].includes(String((r as Record<string, unknown>)["status"] ?? "active")))
    .map((r) => String((r as Record<string, unknown>)["workspace_id"]));
}

/**
 * Verificação central de módulo para o cliente final (Nível 3).
 * Empresas sem vínculo com parceiro White Label seguem apenas a matriz de planos existente.
 */
export async function assertModuleAccess(
  admin: SupabaseClient,
  params: { workspaceId: string; userId: string; moduleKey: string },
): Promise<void> {
  const { workspaceId, userId, moduleKey } = params;
  if (await isGlobalAdmin(admin, userId)) return;
  const { data: link } = await admin
    .from("cf_partner_workspaces")
    .select("partner_id, status")
    .eq("workspace_id", workspaceId)
    .limit(1)
    .maybeSingle();
  if (!link?.partner_id) return;
  const partnerId = String(link.partner_id);
  const { license, modules } = await effectivePartnerModules(admin, partnerId);
  if (license.status !== "active" && license.status !== "trial") {
    throw new ResponseError("Licença White Label suspensa ou inativa. Fale com o administrador da plataforma.", 403);
  }
  const mod = modules.find((m) => m.key === moduleKey);
  if (!mod) return;
  if (!mod.enabled) {
    throw new ResponseError(`Módulo "${mod.label}" não liberado pelo proprietário White Label.`, 403);
  }
  const { data: grant } = await admin
    .from("cf_wl_workspace_modules")
    .select("enabled")
    .eq("partner_id", partnerId)
    .eq("workspace_id", workspaceId)
    .eq("module_key", moduleKey)
    .maybeSingle();
  if (grant && grant.enabled === false) {
    throw new ResponseError(`Módulo "${mod.label}" não liberado para esta empresa.`, 403);
  }
}

async function audit(admin: SupabaseClient, userId: string, action: string, details: Record<string, unknown>) {
  await admin.from("cf_platform_audit_logs").insert({ actor_user_id: userId, action, details });
}

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

export async function handleWhiteLabel(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action, body } = ctx;
  const access = await assertManager(admin, auth.userId, auth.workspaceId);
  const requestedPartner = str(body["partner_id"] ?? url.searchParams.get("partner_id")).trim();
  const partnerId = access.level === "global_admin" ? requestedPartner : String(access.partnerId ?? "");

  // Etapa 63 — catálogo de módulos, planos, adicionais, direito efetivo e situação de licença.
  // O catálogo comercial não depende de um comprador específico.
  {
    const { handleWlLicensing } = await import("./wl-licensing.server");
    const licensing = await handleWlLicensing(
      ctx,
      access,
      partnerId,
      partnerId ? await loadLicense(admin, partnerId) : null,
    );
    if (licensing) return licensing;
  }

  if (!partnerId) throw new ResponseError("Informe o comprador White Label.", 400);

  if (req.method === "GET" && action === "audit") {
    const { data } = await admin
      .from("cf_platform_audit_logs")
      .select("id, actor_user_id, action, details, created_at")
      .like("action", "wl.%")
      .order("created_at", { ascending: false })
      .limit(100);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "GET") {
    const { license, modules } = await effectivePartnerModules(admin, partnerId);
    const wsIds = await partnerWorkspaceIds(admin, partnerId);
    const [wsRes, grantsRes, settingsRes] = await Promise.all([
      wsIds.length
        ? admin.from("cf_workspaces").select("id, name, slug, email, created_at").in("id", wsIds)
        : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
      admin
        .from("cf_wl_workspace_modules")
        .select("workspace_id, module_key, enabled, limits, updated_at")
        .eq("partner_id", partnerId),
      admin.from("cf_wl_module_settings").select("module_key, enabled, limits, updated_at").eq("partner_id", partnerId),
    ]);
    const wsMap = new Map(((wsRes.data ?? []) as Array<Record<string, unknown>>).map((w) => [String(w["id"]), w]));
    const grantsByWs = new Map<string, Record<string, { enabled: boolean; limits: Record<string, unknown> }>>();
    for (const g of (grantsRes.data ?? []) as Array<Record<string, unknown>>) {
      const wsId = String(g["workspace_id"]);
      const cur = grantsByWs.get(wsId) ?? {};
      cur[String(g["module_key"])] = {
        enabled: g["enabled"] === true,
        limits: (g["limits"] as Record<string, unknown>) ?? {},
      };
      grantsByWs.set(wsId, cur);
    }
    const companies = wsIds.map((id) => {
      const w = wsMap.get(id) ?? {};
      return {
        workspace_id: id,
        name: String(w["name"] ?? "Empresa"),
        slug: String(w["slug"] ?? ""),
        email: String(w["email"] ?? ""),
        grants: grantsByWs.get(id) ?? {},
      };
    });
    return jsonResponse(req, {
      data: {
        partner_id: partnerId,
        access_level: access.level,
        license,
        modules,
        module_settings: settingsRes.data ?? [],
        companies,
        usage: {
          companies: companies.length,
          max_companies: license.max_companies,
          within_limit: license.max_companies <= 0 || companies.length <= license.max_companies,
        },
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "license") {
    if (access.level !== "global_admin") {
      throw new ResponseError("Somente o administrador principal define licenças White Label.", 403);
    }
    const status = str(body["status"] || "active");
    if (!["active", "trial", "suspended", "cancelled"].includes(status)) {
      throw new ResponseError("Situação de licença inválida.", 400);
    }
    const allowed = Array.isArray(body["allowed_modules"])
      ? (body["allowed_modules"] as unknown[]).map((k) => String(k)).filter((k) => WL_MODULE_KEYS.includes(k))
      : [];
    const payload = {
      partner_id: partnerId,
      license_code: str(body["license_code"]).slice(0, 80),
      plan_name: str(body["plan_name"] || "white_label").slice(0, 80),
      status,
      max_companies: Math.max(0, Math.round(Number(body["max_companies"] ?? 0))),
      max_users: Math.max(0, Math.round(Number(body["max_users"] ?? 0))),
      max_ai_requests_month: Math.max(0, Math.round(Number(body["max_ai_requests_month"] ?? 0))),
      allowed_modules: allowed,
      expires_at: body["expires_at"] ? String(body["expires_at"]) : null,
      notes: str(body["notes"]).slice(0, 600),
      suspended_at: status === "suspended" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await admin.from("cf_wl_licenses").upsert(payload, { onConflict: "partner_id" });
    if (error) throw new ResponseError("Não foi possível salvar a licença White Label.", 500);
    await audit(admin, auth.userId, "wl.license.update", { partner_id: partnerId, status, allowed_modules: allowed });
    return jsonResponse(req, { data: { saved: true, license: await loadLicense(admin, partnerId) }, error: null });
  }

  if (req.method === "POST" && action === "module") {
    const moduleKey = str(body["module_key"]).trim();
    if (!WL_MODULE_KEYS.includes(moduleKey)) throw new ResponseError("Módulo inválido.", 400);
    const { license, modules } = await effectivePartnerModules(admin, partnerId);
    const mod = modules.find((m) => m.key === moduleKey);
    if (!mod?.license_allowed) {
      throw new ResponseError(
        `O módulo "${mod?.label ?? moduleKey}" não está incluído na licença ${license.plan_name}. Solicite ao administrador principal.`,
        403,
      );
    }
    const enabled = body["enabled"] === true;
    const limits = body["limits"] && typeof body["limits"] === "object" ? (body["limits"] as Record<string, unknown>) : {};
    const { error } = await admin.from("cf_wl_module_settings").upsert(
      {
        partner_id: partnerId,
        module_key: moduleKey,
        enabled,
        limits,
        updated_by: auth.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "partner_id,module_key" },
    );
    if (error) throw new ResponseError("Não foi possível salvar o módulo.", 500);
    await audit(admin, auth.userId, "wl.module.update", { partner_id: partnerId, module_key: moduleKey, enabled, limits });
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  if (req.method === "POST" && action === "workspace-module") {
    const workspaceId = str(body["workspace_id"]).trim();
    const moduleKey = str(body["module_key"]).trim();
    if (!workspaceId || !WL_MODULE_KEYS.includes(moduleKey)) {
      throw new ResponseError("Informe a empresa e o módulo.", 400);
    }
    const wsIds = await partnerWorkspaceIds(admin, partnerId);
    if (!wsIds.includes(workspaceId)) {
      throw new ResponseError("Empresa não pertence ao escopo deste comprador White Label.", 403);
    }
    const { modules } = await effectivePartnerModules(admin, partnerId);
    const mod = modules.find((m) => m.key === moduleKey);
    if (!mod?.enabled) {
      throw new ResponseError(
        `O módulo "${mod?.label ?? moduleKey}" não está ativo na licença/portfólio do comprador White Label.`,
        403,
      );
    }
    const enabled = body["enabled"] === true;
    const limits = body["limits"] && typeof body["limits"] === "object" ? (body["limits"] as Record<string, unknown>) : {};
    // Etapa 63 — o comprador só libera módulos dentro dos limites contratados (plano + adicionais).
    if (enabled) {
      const { loadEntitlement } = await import("./wl-licensing.server");
      const { canGrantModuleWithinLimit } = await import("./wl-licensing-rules");
      const entitlement = await loadEntitlement(admin, partnerId, await loadLicense(admin, partnerId));
      const { data: existingGrant } = await admin
        .from("cf_wl_workspace_modules")
        .select("enabled")
        .eq("partner_id", partnerId)
        .eq("workspace_id", workspaceId)
        .eq("module_key", moduleKey)
        .maybeSingle();
      const { count } = await admin
        .from("cf_wl_workspace_modules")
        .select("id", { count: "exact", head: true })
        .eq("partner_id", partnerId)
        .eq("module_key", moduleKey)
        .eq("enabled", true);
      const alreadyGranted = Math.max(0, (count ?? 0) - (existingGrant?.enabled === true ? 1 : 0));
      const check = canGrantModuleWithinLimit({ entitlement, moduleKey, alreadyGrantedCount: alreadyGranted });
      if (!check.allowed) throw new ResponseError(check.reason, 403);
    }
    const { error } = await admin.from("cf_wl_workspace_modules").upsert(
      {
        partner_id: partnerId,
        workspace_id: workspaceId,
        module_key: moduleKey,
        enabled,
        limits,
        updated_by: auth.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "partner_id,workspace_id,module_key" },
    );
    if (error) throw new ResponseError("Não foi possível salvar a liberação da empresa.", 500);
    await audit(admin, auth.userId, "wl.workspace_module.update", {
      partner_id: partnerId,
      workspace_id: workspaceId,
      module_key: moduleKey,
      enabled,
    });
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação White Label não encontrada." }, 404);
}
