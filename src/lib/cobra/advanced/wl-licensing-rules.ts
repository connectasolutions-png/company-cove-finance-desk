/**
 * Etapa 63 — Regras puras (sem banco) do catálogo de módulos, planos, adicionais
 * e licenciamento White Label. Compartilhadas entre servidor e interface.
 */
import { WL_MODULE_KEYS } from "./white-label-rules";

export type Periodicity = "monthly" | "quarterly" | "semiannual" | "annual" | "lifetime";

export const PERIODICITY_LABEL: Record<Periodicity, string> = {
  monthly: "Mensal",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
  lifetime: "Vitalício",
};

export const PERIODICITY_MONTHS: Record<Periodicity, number> = {
  monthly: 1,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
  lifetime: 0,
};

export interface WlCatalogItem {
  module_key: string;
  label: string;
  category: string;
  description: string;
  dependencies: string[];
  requirements: string[];
  commercially_available: boolean;
  is_addon: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface WlPlanInput {
  code: string;
  name: string;
  description: string;
  price_cents: number;
  periodicity: Periodicity;
  trial_days: number;
  limits: {
    max_companies: number;
    max_users: number;
    max_ai_requests_month: number;
    max_workspaces_with_module: number;
  };
  included_modules: string[];
  active: boolean;
  sort_order: number;
}

export interface WlAddonInput {
  code: string;
  name: string;
  description: string;
  price_cents: number;
  periodicity: Periodicity;
  module_key: string;
  extra_companies: number;
  extra_users: number;
  extra_ai_requests_month: number;
  extra_module_grants: Record<string, number>;
  active: boolean;
}

export interface WlEntitlement {
  license_active: boolean;
  license_status: string;
  plan_code: string;
  plan_name: string;
  periodicity: Periodicity;
  price_cents: number;
  trial_days: number;
  trial_ends_at: string | null;
  expires_at: string | null;
  max_companies: number;
  max_users: number;
  max_ai_requests_month: number;
  allowed_modules: string[];
  addon_modules: string[];
  addon_companies: number;
  addon_users: number;
  addon_ai_requests_month: number;
  module_grants: Record<string, number>;
  effective_modules: string[];
  reasons: Record<string, string>;
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function str(v: unknown, max = 200): string {
  return String(v ?? "").trim().slice(0, max);
}

function isPeriodicity(v: unknown): v is Periodicity {
  return v === "monthly" || v === "quarterly" || v === "semiannual" || v === "annual" || v === "lifetime";
}

export function normalizePlanInput(raw: unknown): WlPlanInput {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const lim = (src["limits"] && typeof src["limits"] === "object" ? src["limits"] : {}) as Record<string, unknown>;
  const modules = Array.isArray(src["included_modules"])
    ? [...new Set((src["included_modules"] as unknown[]).map((m) => String(m)).filter((m) => WL_MODULE_KEYS.includes(m)))]
    : [];
  const periodicity: Periodicity = isPeriodicity(src["periodicity"]) ? src["periodicity"] : "monthly";
  return {
    code: str(src["code"], 60).toLowerCase().replace(/[^a-z0-9_-]/g, "_"),
    name: str(src["name"], 120),
    description: str(src["description"], 600),
    price_cents: clampInt(src["price_cents"], 0, 1_000_000_000, 0),
    periodicity,
    trial_days: clampInt(src["trial_days"], 0, 365, 0),
    limits: {
      max_companies: clampInt(lim["max_companies"], 0, 100_000, 0),
      max_users: clampInt(lim["max_users"], 0, 1_000_000, 0),
      max_ai_requests_month: clampInt(lim["max_ai_requests_month"], 0, 100_000_000, 0),
      max_workspaces_with_module: clampInt(lim["max_workspaces_with_module"], 0, 100_000, 0),
    },
    included_modules: modules,
    active: src["active"] !== false,
    sort_order: clampInt(src["sort_order"], 0, 10_000, 100),
  };
}

export function validatePlanInput(plan: WlPlanInput): string[] {
  const errors: string[] = [];
  if (plan.code.length < 2) errors.push("Informe um código de plano com pelo menos 2 caracteres.");
  if (plan.name.length < 2) errors.push("Informe o nome do plano.");
  if (plan.periodicity === "lifetime" && plan.price_cents <= 0) {
    errors.push("Plano vitalício precisa de preço definido.");
  }
  return errors;
}

export function normalizeAddonInput(raw: unknown): WlAddonInput {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const grantsRaw = (src["extra_module_grants"] && typeof src["extra_module_grants"] === "object"
    ? src["extra_module_grants"]
    : {}) as Record<string, unknown>;
  const grants: Record<string, number> = {};
  for (const [k, v] of Object.entries(grantsRaw)) {
    if (!WL_MODULE_KEYS.includes(k)) continue;
    const n = clampInt(v, 0, 100_000, 0);
    if (n > 0) grants[k] = n;
  }
  const moduleKey = str(src["module_key"], 60);
  return {
    code: str(src["code"], 60).toLowerCase().replace(/[^a-z0-9_-]/g, "_"),
    name: str(src["name"], 120),
    description: str(src["description"], 600),
    price_cents: clampInt(src["price_cents"], 0, 1_000_000_000, 0),
    periodicity: isPeriodicity(src["periodicity"]) ? src["periodicity"] : "monthly",
    module_key: WL_MODULE_KEYS.includes(moduleKey) ? moduleKey : "",
    extra_companies: clampInt(src["extra_companies"], 0, 100_000, 0),
    extra_users: clampInt(src["extra_users"], 0, 1_000_000, 0),
    extra_ai_requests_month: clampInt(src["extra_ai_requests_month"], 0, 100_000_000, 0),
    extra_module_grants: grants,
    active: src["active"] !== false,
  };
}

export function validateAddonInput(addon: WlAddonInput): string[] {
  const errors: string[] = [];
  if (addon.code.length < 2) errors.push("Informe um código de adicional.");
  if (addon.name.length < 2) errors.push("Informe o nome do adicional.");
  const hasBenefit =
    addon.extra_companies > 0 ||
    addon.extra_users > 0 ||
    addon.extra_ai_requests_month > 0 ||
    addon.module_key !== "" ||
    Object.keys(addon.extra_module_grants).length > 0;
  if (!hasBenefit) errors.push("O adicional precisa conceder empresas, usuários, IA ou módulo.");
  return errors;
}

/** Módulos que dependem de outro módulo precisam do dependente incluído no plano/licença. */
export function missingDependencies(modules: string[], catalog: WlCatalogItem[]): Array<{ module: string; missing: string[] }> {
  const set = new Set(modules);
  const byKey = new Map(catalog.map((c) => [c.module_key, c]));
  const out: Array<{ module: string; missing: string[] }> = [];
  for (const key of modules) {
    const item = byKey.get(key);
    if (!item) continue;
    const missing = (item.dependencies ?? []).filter((d) => !set.has(d));
    if (missing.length > 0) out.push({ module: key, missing });
  }
  return out;
}

export function isLicenseUsable(status: string, expiresAt: string | null, trialEndsAt: string | null, nowIso: string): boolean {
  if (status === "suspended" || status === "cancelled") return false;
  if (status === "trial") {
    if (trialEndsAt && trialEndsAt < nowIso) return false;
    return true;
  }
  if (status === "active") {
    if (expiresAt && expiresAt < nowIso) return false;
    return true;
  }
  return false;
}

export interface EntitlementInput {
  license: {
    status: string;
    plan_name: string;
    plan_code?: string;
    periodicity?: string;
    price_cents?: number;
    trial_days?: number;
    trial_ends_at?: string | null;
    expires_at?: string | null;
    max_companies: number;
    max_users: number;
    max_ai_requests_month: number;
    allowed_modules: string[];
  };
  plan?: { code: string; name: string; periodicity: string; price_cents: number; trial_days: number; limits: Record<string, unknown>; included_modules: string[] } | null;
  addons: Array<{
    status: string;
    extra_companies: number;
    extra_users: number;
    extra_ai_requests_month: number;
    module_key: string;
    extra_module_grants: Record<string, number>;
  }>;
  nowIso: string;
}

/**
 * Resolve o direito efetivo do comprador White Label: plano + adicionais ativos.
 * Nunca concede módulo fora do catálogo; adicionais só somam, nunca removem.
 */
export function resolveEntitlement(input: EntitlementInput): WlEntitlement {
  const { license, plan, addons, nowIso } = input;
  const usable = isLicenseUsable(license.status, license.expires_at ?? null, license.trial_ends_at ?? null, nowIso);
  const baseModules = new Set<string>((license.allowed_modules ?? []).filter((m) => WL_MODULE_KEYS.includes(m)));
  if (plan) for (const m of plan.included_modules ?? []) if (WL_MODULE_KEYS.includes(m)) baseModules.add(m);

  let addonCompanies = 0;
  let addonUsers = 0;
  let addonAi = 0;
  const addonModules = new Set<string>();
  const moduleGrants: Record<string, number> = {};

  for (const a of addons) {
    if (a.status !== "active") continue;
    addonCompanies += Math.max(0, Number(a.extra_companies) || 0);
    addonUsers += Math.max(0, Number(a.extra_users) || 0);
    addonAi += Math.max(0, Number(a.extra_ai_requests_month) || 0);
    if (a.module_key && WL_MODULE_KEYS.includes(a.module_key)) addonModules.add(a.module_key);
    for (const [k, v] of Object.entries(a.extra_module_grants ?? {})) {
      if (!WL_MODULE_KEYS.includes(k)) continue;
      const n = Math.max(0, Number(v) || 0);
      if (n > 0) moduleGrants[k] = (moduleGrants[k] ?? 0) + n;
    }
  }

  const planLimits = (plan?.limits ?? {}) as Record<string, unknown>;
  const maxCompanies = Math.max(Number(license.max_companies) || 0, Number(planLimits["max_companies"]) || 0) + addonCompanies;
  const maxUsers = Math.max(Number(license.max_users) || 0, Number(planLimits["max_users"]) || 0) + addonUsers;
  const maxAi = Math.max(Number(license.max_ai_requests_month) || 0, Number(planLimits["max_ai_requests_month"]) || 0) + addonAi;

  const effective = new Set<string>();
  const reasons: Record<string, string> = {};
  for (const key of WL_MODULE_KEYS) {
    const inBase = baseModules.has(key);
    const inAddon = addonModules.has(key);
    const grantedByAddon = (moduleGrants[key] ?? 0) > 0;
    if (!usable) {
      reasons[key] = "Licença White Label inativa, suspensa ou vencida.";
      continue;
    }
    if (inBase || inAddon || grantedByAddon) {
      effective.add(key);
      reasons[key] = inBase
        ? "Incluído no plano/licença."
        : inAddon
          ? "Liberado por adicional contratado."
          : `Liberado por adicional (limite de ${moduleGrants[key]} empresas).`;
    } else {
      reasons[key] = "Módulo não incluído na licença contratada.";
    }
  }

  return {
    license_active: usable,
    license_status: license.status,
    plan_code: plan?.code ?? license.plan_code ?? "",
    plan_name: plan?.name ?? license.plan_name ?? "white_label",
    periodicity: isPeriodicity(plan?.periodicity ?? license.periodicity) ? ((plan?.periodicity ?? license.periodicity) as Periodicity) : "monthly",
    price_cents: Number(plan?.price_cents ?? license.price_cents ?? 0),
    trial_days: Number(plan?.trial_days ?? license.trial_days ?? 0),
    trial_ends_at: license.trial_ends_at ?? null,
    expires_at: license.expires_at ?? null,
    max_companies: maxCompanies,
    max_users: maxUsers,
    max_ai_requests_month: maxAi,
    allowed_modules: [...baseModules],
    addon_modules: [...addonModules],
    addon_companies: addonCompanies,
    addon_users: addonUsers,
    addon_ai_requests_month: addonAi,
    module_grants: moduleGrants,
    effective_modules: [...effective],
    reasons,
  };
}

/** Limite de empresas que podem receber um módulo (0 = sem limite específico). */
export function moduleGrantLimit(entitlement: WlEntitlement, moduleKey: string): number {
  return Math.max(0, Number(entitlement.module_grants[moduleKey] ?? 0));
}

export function canGrantModuleWithinLimit(params: {
  entitlement: WlEntitlement;
  moduleKey: string;
  alreadyGrantedCount: number;
}): { allowed: boolean; reason: string } {
  const { entitlement, moduleKey, alreadyGrantedCount } = params;
  if (!entitlement.license_active) return { allowed: false, reason: "Licença White Label inativa ou suspensa." };
  if (!entitlement.effective_modules.includes(moduleKey)) {
    return { allowed: false, reason: "Módulo não faz parte da licença contratada." };
  }
  const limit = moduleGrantLimit(entitlement, moduleKey);
  if (limit > 0 && alreadyGrantedCount >= limit) {
    return { allowed: false, reason: `Limite de ${limit} empresas para este módulo atingido. Contrate um adicional.` };
  }
  return { allowed: true, reason: "Disponível." };
}

export function canAddCompany(entitlement: WlEntitlement, currentCompanies: number): { allowed: boolean; reason: string } {
  if (!entitlement.license_active) return { allowed: false, reason: "Licença White Label inativa ou suspensa." };
  if (entitlement.max_companies > 0 && currentCompanies >= entitlement.max_companies) {
    return { allowed: false, reason: `Limite de ${entitlement.max_companies} empresas atingido. Contrate um adicional.` };
  }
  return { allowed: true, reason: "Disponível." };
}

export function canAddUser(entitlement: WlEntitlement, currentUsers: number): { allowed: boolean; reason: string } {
  if (!entitlement.license_active) return { allowed: false, reason: "Licença White Label inativa ou suspensa." };
  if (entitlement.max_users > 0 && currentUsers >= entitlement.max_users) {
    return { allowed: false, reason: `Limite de ${entitlement.max_users} usuários atingido. Contrate um adicional.` };
  }
  return { allowed: true, reason: "Disponível." };
}

export function canUseAi(entitlement: WlEntitlement, usedThisMonth: number): { allowed: boolean; reason: string } {
  if (!entitlement.license_active) return { allowed: false, reason: "Licença White Label inativa ou suspensa." };
  if (entitlement.max_ai_requests_month > 0 && usedThisMonth >= entitlement.max_ai_requests_month) {
    return { allowed: false, reason: `Limite mensal de ${entitlement.max_ai_requests_month} solicitações de IA atingido.` };
  }
  return { allowed: true, reason: "Disponível." };
}

export function periodEnd(periodicity: Periodicity, fromIso: string): string | null {
  const months = PERIODICITY_MONTHS[periodicity];
  if (months <= 0) return null;
  const d = new Date(`${fromIso.slice(0, 10)}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}
