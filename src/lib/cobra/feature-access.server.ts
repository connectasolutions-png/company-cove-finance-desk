import type { SupabaseClient } from "@supabase/supabase-js";
import { ResponseError } from "./supabase.server";
import {
  FEATURE_CATALOG,
  FEATURE_KEYS,
  featureLabel,
  type FeatureOverrideState,
  type FeatureState,
} from "@/lib/features";

/**
 * Etapa 33 — Autorização centralizada de recursos.
 * Três níveis independentes:
 *  1. Plano contratado (cf_plan_features)
 *  2. Liberação/restrição individual da empresa (cf_workspace_feature_overrides)
 *  3. Permissão individual do usuário (cf_member_feature_permissions)
 * Regras de segurança sempre prevalecem: empresa suspensa, recurso desativado
 * globalmente ou bloqueado pelo administrador não podem ser liberados por override.
 */

export interface EffectiveFeature {
  key: string;
  label: string;
  category: string;
  special: boolean;
  planState: FeatureState;
  override: FeatureOverrideState | null;
  overrideExpiresAt: string | null;
  temporary: boolean;
  userEffect: "allow" | "deny" | null;
  enabled: boolean;
  reason: string;
}

export interface WorkspaceFeatureContext {
  workspaceId: string;
  planSlug: string;
  planName: string;
  subscriptionStatus: string;
  suspended: boolean;
  /** Etapa 43 — usuário sem vínculo ativo com a empresa (bloqueio de isolamento). */
  memberBlocked: boolean;
  features: Record<string, EffectiveFeature>;
  enabledKeys: string[];
  loadedAt: number;
}

const CACHE_TTL_MS = 30_000;
const cache = new Map<string, WorkspaceFeatureContext>();

export function invalidateFeatureCache(workspaceId?: string) {
  if (!workspaceId) {
    cache.clear();
    return;
  }
  for (const key of Array.from(cache.keys())) {
    if (key.startsWith(`${workspaceId}:`)) cache.delete(key);
  }
}

function normalizeSlug(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

async function loadPlanForWorkspace(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<{
  slug: string;
  name: string;
  status: string;
  billingType: string;
  startsAt: string | null;
  endsAt: string | null;
}> {
  const { data: sub } = await admin
    .from("cf_workspace_subscriptions")
    .select("status, starts_at, ends_at, plan_id, cf_platform_plans(name, slug, billing_type)")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const plan = (sub?.cf_platform_plans ?? null) as {
    name?: string;
    slug?: string;
    billing_type?: string;
  } | null;
  const slug = normalizeSlug(plan?.slug ?? "") || "gratuito";
  return {
    slug,
    name: String(plan?.name ?? "Gratuito"),
    status: String(sub?.status ?? "trial"),
    billingType: String(plan?.billing_type ?? (slug === "vitalicio" ? "lifetime" : slug === "gratuito" ? "trial" : "monthly")),
    startsAt: sub?.starts_at ? String(sub.starts_at) : null,
    endsAt: sub?.ends_at ? String(sub.ends_at) : null,
  };
}

/**
 * Etapa 32 — mesma regra de bloqueio de assinatura usada por assertWithinLimit
 * (plan-limits.server.ts), agora aplicada também aos recursos: assinatura cancelada,
 * pausada, trial expirado ou mensalidade vencida não mantêm recursos habilitados.
 */
function subscriptionBlockReason(plan: {
  status: string;
  billingType: string;
  startsAt: string | null;
  endsAt: string | null;
}): string {
  const now = Date.now();
  if (plan.status === "cancelled" || plan.status === "paused") {
    return "Assinatura inativa: escolha um plano para reativar os recursos.";
  }
  if (plan.status === "trial") {
    const trialEnds = plan.endsAt
      ? new Date(plan.endsAt).getTime()
      : plan.startsAt
        ? new Date(plan.startsAt).getTime() + 7 * 86400000
        : null;
    if (trialEnds !== null && trialEnds < now) {
      return "Período de teste gratuito de 7 dias encerrado.";
    }
    return "";
  }
  if (
    plan.status === "active" &&
    plan.billingType === "monthly" &&
    plan.endsAt &&
    new Date(plan.endsAt).getTime() < now
  ) {
    return "Assinatura mensal vencida: renove o plano para reativar os recursos.";
  }
  return "";
}

export async function loadWorkspaceFeatureContext(
  admin: SupabaseClient,
  workspaceId: string,
  userId?: string,
  options: { fresh?: boolean } = {},
): Promise<WorkspaceFeatureContext> {
  try {
    return await loadWorkspaceFeatureContextUnsafe(admin, workspaceId, userId, options);
  } catch (err) {
    // Degradação segura: uma falha técnica na matriz de recursos não pode derrubar
    // toda a API da empresa (dashboard, clientes, cobranças etc.).
    console.error("[feature-access] falha ao carregar matriz de recursos:", err);
    const features: Record<string, EffectiveFeature> = {};
    for (const def of FEATURE_CATALOG) {
      features[def.key] = {
        key: def.key,
        label: def.label,
        category: def.category,
        special: def.special,
        planState: "included",
        override: null,
        overrideExpiresAt: null,
        temporary: false,
        userEffect: null,
        enabled: true,
        reason: "Matriz de recursos indisponível no momento.",
      };
    }
    return {
      workspaceId,
      planSlug: "gratuito",
      planName: "Gratuito",
      subscriptionStatus: "active",
      suspended: false,
      memberBlocked: false,
      features,
      enabledKeys: [...FEATURE_KEYS],
      loadedAt: Date.now(),
    };
  }
}

async function loadWorkspaceFeatureContextUnsafe(
  admin: SupabaseClient,
  workspaceId: string,
  userId?: string,
  options: { fresh?: boolean } = {},
): Promise<WorkspaceFeatureContext> {
  const cacheKey = `${workspaceId}:${userId ?? "anon"}`;
  const cached = cache.get(cacheKey);
  if (!options.fresh && cached && Date.now() - cached.loadedAt < CACHE_TTL_MS) return cached;

  const plan = await loadPlanForWorkspace(admin, workspaceId);
  const [wsRes, memberRes, catalogRes, planFeaturesRes, overridesRes, userPermsRes] = await Promise.all([
    admin.from("cf_workspaces").select("admin_status").eq("id", workspaceId).maybeSingle(),
    // Etapa 43 — isolamento: usuário inativo/desativado ou que não pertence à empresa não recebe recursos.
    userId
      ? admin
          .from("cf_workspace_members")
          .select("status")
          .eq("workspace_id", workspaceId)
          .eq("user_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null as Record<string, unknown> | null }),
    admin.from("cf_feature_catalog").select("feature_key, is_active, label, category, is_special"),
    admin.from("cf_plan_features").select("feature_key, state").eq("plan_slug", plan.slug),
    admin
      .from("cf_workspace_feature_overrides")
      .select("feature_key, state, expires_at")
      .eq("workspace_id", workspaceId),
    userId
      ? admin
          .from("cf_member_feature_permissions")
          .select("feature_key, effect")
          .eq("workspace_id", workspaceId)
          .eq("user_id", userId)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
  ]);

  const suspended = String(wsRes.data?.admin_status ?? "active") === "suspended";
  // Etapa 32 — assinatura inativa/vencida também bloqueia recursos (mesma regra de assertWithinLimit).
  const subBlock = subscriptionBlockReason(plan);
  // Etapa 43 — isolamento entre empresas: quando um usuário é informado, ele precisa ser
  // membro ATIVO da empresa. Vínculo inativo/desativado ou ausente não herda recursos.
  let memberBlock = "";
  if (userId) {
    const memberRow = memberRes.data as Record<string, unknown> | null;
    if (!memberRow) {
      memberBlock = "Usuário não pertence a esta empresa.";
    } else if (["inactive", "disabled"].includes(String(memberRow["status"] ?? "active"))) {
      memberBlock = "Seu acesso a esta empresa está desativado.";
    }
  }
  // Degradação segura: se a matriz ainda não foi configurada no banco (migração pendente),
  // mantém o comportamento anterior (recursos liberados) em vez de bloquear toda a operação.
  const matrixConfigured =
    (catalogRes.data?.length ?? 0) > 0 && (planFeaturesRes.data?.length ?? 0) > 0;
  const catalogActive = new Map<string, boolean>();
  for (const row of (catalogRes.data ?? []) as Array<Record<string, unknown>>) {
    catalogActive.set(String(row["feature_key"]), row["is_active"] !== false);
  }
  const planState = new Map<string, FeatureState>();
  for (const row of (planFeaturesRes.data ?? []) as Array<Record<string, unknown>>) {
    const state = String(row["state"]);
    if (state === "included" || state === "blocked" || state === "admin_only") {
      planState.set(String(row["feature_key"]), state);
    }
  }
  // Etapa 33 — liberações temporárias: override com expires_at no passado deixa de valer.
  const nowMs = Date.now();
  const overrides = new Map<string, { state: FeatureOverrideState; expiresAt: string | null }>();
  for (const row of (overridesRes.data ?? []) as Array<Record<string, unknown>>) {
    const state = String(row["state"]);
    if (state !== "granted" && state !== "revoked") continue;
    const rawExpires = row["expires_at"] ? String(row["expires_at"]) : null;
    if (rawExpires) {
      const expiresMs = new Date(rawExpires).getTime();
      if (Number.isFinite(expiresMs) && expiresMs <= nowMs) continue;
    }
    overrides.set(String(row["feature_key"]), { state, expiresAt: rawExpires });
  }
  const userEffects = new Map<string, "allow" | "deny">();
  for (const row of (userPermsRes.data ?? []) as Array<Record<string, unknown>>) {
    const effect = String(row["effect"]);
    if (effect === "allow" || effect === "deny") userEffects.set(String(row["feature_key"]), effect);
  }

  const features: Record<string, EffectiveFeature> = {};
  for (const def of FEATURE_CATALOG) {
    const pState: FeatureState = planState.get(def.key) ?? "blocked";
    const overrideEntry = overrides.get(def.key) ?? null;
    const override = overrideEntry?.state ?? null;
    const overrideExpiresAt = overrideEntry?.expiresAt ?? null;
    const userEffect = userEffects.get(def.key) ?? null;
    const globallyActive = catalogActive.get(def.key) !== false;

    let enabled = false;
    let reason = "";
    if (memberBlock) {
      // Etapa 43 — vínculo inativo/ausente bloqueia todos os recursos, inclusive overrides.
      enabled = false;
      reason = memberBlock;
    } else if (!matrixConfigured) {
      enabled = !suspended && !subBlock;
      reason = suspended
        ? "Empresa suspensa: recursos ficam bloqueados até a reativação."
        : subBlock || "Matriz de recursos ainda não configurada pelo administrador da plataforma.";
    } else if (!globallyActive) {
      enabled = false;
      reason = "Recurso desativado globalmente pelo administrador da plataforma.";
    } else if (suspended) {
      enabled = false;
      reason = "Empresa suspensa: recursos ficam bloqueados até a reativação.";
    } else if (subBlock) {
      enabled = false;
      reason = subBlock;
    } else if (override === "revoked") {
      enabled = false;
      reason = "Recurso bloqueado manualmente pelo administrador da plataforma.";
    } else if (override === "granted") {
      enabled = true;
      reason = overrideExpiresAt
        ? `Recurso liberado temporariamente pelo administrador da plataforma até ${new Date(overrideExpiresAt).toLocaleString("pt-BR")}.`
        : "Recurso liberado manualmente pelo administrador da plataforma.";
    } else if (pState === "included") {
      enabled = true;
      reason = "Recurso incluído no plano contratado.";
    } else if (pState === "admin_only") {
      enabled = false;
      reason = "Disponível somente mediante liberação administrativa.";
    } else {
      enabled = false;
      reason = "Recurso não incluído no plano contratado.";
    }

    if (enabled && userEffect === "deny") {
      enabled = false;
      reason = "Permissão individual do usuário não permite este recurso.";
    }

    features[def.key] = {
      key: def.key,
      label: def.label,
      category: def.category,
      special: def.special,
      planState: pState,
      override,
      overrideExpiresAt,
      temporary: Boolean(overrideExpiresAt),
      userEffect,
      enabled,
      reason,
    };
  }

  // Dependências: recurso habilitado exige que os recursos dos quais depende também estejam habilitados.
  let changed = true;
  let guard = 0;
  while (changed && guard < 6) {
    changed = false;
    guard += 1;
    for (const def of FEATURE_CATALOG) {
      const current = features[def.key];
      if (!current || !current.enabled) continue;
      const missing = def.dependsOn.filter((dep) => !features[dep]?.enabled);
      if (missing.length > 0) {
        current.enabled = false;
        current.reason = `Depende de recurso não disponível: ${missing.map(featureLabel).join(", ")}.`;
        changed = true;
      }
    }
  }

  const context: WorkspaceFeatureContext = {
    workspaceId,
    planSlug: plan.slug,
    planName: plan.name,
    subscriptionStatus: plan.status,
    suspended,
    memberBlocked: Boolean(memberBlock),
    features,
    enabledKeys: FEATURE_KEYS.filter((k) => features[k]?.enabled),
    loadedAt: Date.now(),
  };
  cache.set(cacheKey, context);
  return context;
}

export function isFeatureEnabled(ctx: WorkspaceFeatureContext, key: string): boolean {
  return Boolean(ctx.features[key]?.enabled);
}

/** Lança 402/403 quando o recurso não está disponível para a empresa/usuário. */
export async function assertFeature(
  admin: SupabaseClient,
  workspaceId: string,
  featureKey: string,
  userId?: string,
): Promise<EffectiveFeature> {
  const ctx = await loadWorkspaceFeatureContext(admin, workspaceId, userId);
  const feature = ctx.features[featureKey];
  if (!feature) {
    throw new ResponseError(`Recurso desconhecido: ${featureKey}.`, 400);
  }
  if (!feature.enabled) {
    const status = ctx.suspended || ctx.memberBlocked ? 403 : 402;
    throw new ResponseError(
      `Recurso "${feature.label}" indisponível: ${feature.reason} Consulte os planos para liberar.`,
      status,
    );
  }
  return feature;
}

/** Verifica vários recursos de uma vez (usado em endpoints que dependem de mais de um módulo). */
export async function assertAnyFeature(
  admin: SupabaseClient,
  workspaceId: string,
  featureKeys: string[],
  userId?: string,
): Promise<EffectiveFeature | null> {
  const ctx = await loadWorkspaceFeatureContext(admin, workspaceId, userId);
  for (const key of featureKeys) {
    const feature = ctx.features[key];
    if (feature?.enabled) return feature;
  }
  const first = ctx.features[featureKeys[0] ?? ""];
  throw new ResponseError(
    `Recurso "${first?.label ?? featureKeys[0] ?? "solicitado"}" indisponível: ${first?.reason ?? "não incluído no plano."} Consulte os planos para liberar.`,
    ctx.suspended || ctx.memberBlocked ? 403 : 402,
  );
}

/**
 * Regra especial de White Label (item 6 da Etapa 33).
 * Exige: recurso habilitado globalmente + plano/liberação + empresa não suspensa +
 * domínio com propriedade verificada + SSL efetivamente emitido.
 * Um registro administrativo de SSL sem emissão validada não libera o recurso.
 */
export async function assertWhiteLabel(
  admin: SupabaseClient,
  workspaceId: string,
  userId?: string,
): Promise<{ feature: EffectiveFeature; domain: string | null }> {
  const feature = await assertFeature(admin, workspaceId, "wl_white_label", userId);
  const { data: domains } = await admin
    .from("cf_workspace_domains")
    .select("domain, status, ssl_status, ownership_verified")
    .eq("workspace_id", workspaceId)
    .limit(20);
  const rows = (domains ?? []) as Array<Record<string, unknown>>;
  if (rows.length === 0) {
    return { feature, domain: null };
  }
  const valid = rows.find(
    (d) => d["ownership_verified"] === true && String(d["ssl_status"] ?? "") === "issued",
  );
  if (!valid) {
    throw new ResponseError(
      "White Label com domínio próprio exige propriedade do domínio verificada e certificado SSL emitido e validado.",
      409,
    );
  }
  return { feature, domain: String(valid["domain"] ?? "") };
}

/** Mapa de recursos habilitados para o frontend (sem detalhes internos de outros usuários). */
export function publicFeatureMap(ctx: WorkspaceFeatureContext): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const key of FEATURE_KEYS) out[key] = Boolean(ctx.features[key]?.enabled);
  return out;
}
