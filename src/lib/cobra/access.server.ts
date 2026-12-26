import type { SupabaseClient } from "@supabase/supabase-js";
import { ResponseError, type AuthContext } from "./supabase.server";

export type ModuleKey =
  | "dashboard"
  | "clients"
  | "contracts"
  | "charges"
  | "finance"
  | "reports"
  | "team"
  | "developer"
  | "ai";

export type ActionKey = "view" | "create" | "edit" | "delete" | "approve";

export type JobRole =
  | "proprietario"
  | "administrador"
  | "financeiro"
  | "cobranca"
  | "atendimento"
  | "leitura";

export const ALL_ACTIONS: ActionKey[] = ["view", "create", "edit", "delete", "approve"];

export const MODULES: Array<{ key: ModuleKey; label: string }> = [
  { key: "dashboard", label: "Dashboard" },
  { key: "clients", label: "Clientes" },
  { key: "contracts", label: "Contratos" },
  { key: "charges", label: "Cobranças" },
  { key: "finance", label: "Financeiro" },
  { key: "reports", label: "Relatórios" },
  { key: "team", label: "Equipe" },
  { key: "developer", label: "API e Webhooks" },
  { key: "ai", label: "Inteligência Artificial" },
];

export const JOB_ROLES: Array<{ key: JobRole; label: string; description: string }> = [
  {
    key: "proprietario",
    label: "Proprietário",
    description: "Acesso total, incluindo equipe, API, webhooks e aprovação de acordos.",
  },
  {
    key: "administrador",
    label: "Administrador",
    description: "Gestão completa da operação, equipe e integrações.",
  },
  {
    key: "financeiro",
    label: "Financeiro",
    description: "Financeiro, conciliação, contas a pagar, relatórios e aprovação de acordos.",
  },
  {
    key: "cobranca",
    label: "Cobrança",
    description: "Cobranças, clientes, contratos e negociações (sem aprovar descontos).",
  },
  {
    key: "atendimento",
    label: "Atendimento",
    description: "Clientes, consulta de cobranças e relatórios de leitura.",
  },
  { key: "leitura", label: "Somente leitura", description: "Visualiza dados e relatórios, sem editar." },
];

function allModules(actions: ActionKey[]): Record<ModuleKey, ActionKey[]> {
  const out = {} as Record<ModuleKey, ActionKey[]>;
  for (const m of MODULES) out[m.key] = [...actions];
  return out;
}

export const ROLE_DEFAULTS: Record<JobRole, Record<ModuleKey, ActionKey[]>> = {
  proprietario: allModules(ALL_ACTIONS),
  administrador: allModules(ALL_ACTIONS),
  financeiro: {
    dashboard: ["view"],
    clients: ["view"],
    contracts: ["view"],
    charges: ["view", "create", "edit"],
    finance: ["view", "create", "edit", "delete", "approve"],
    reports: ["view"],
    team: ["view"],
    developer: ["view"],
    ai: ["view", "create"],
  },
  cobranca: {
    dashboard: ["view"],
    clients: ["view", "create", "edit"],
    contracts: ["view"],
    charges: ["view", "create", "edit"],
    finance: ["view"],
    reports: ["view"],
    team: [],
    developer: [],
    ai: ["view", "create"],
  },
  atendimento: {
    dashboard: ["view"],
    clients: ["view", "create", "edit"],
    contracts: ["view"],
    charges: ["view"],
    finance: [],
    reports: ["view"],
    team: [],
    developer: [],
    ai: ["view"],
  },
  leitura: {
    dashboard: ["view"],
    clients: ["view"],
    contracts: ["view"],
    charges: ["view"],
    finance: ["view"],
    reports: ["view"],
    team: [],
    developer: [],
    ai: ["view"],
  },
};

export interface MemberAccess {
  jobRole: JobRole;
  permissions: Record<ModuleKey, ActionKey[]>;
  isOwner: boolean;
  legacyRole: AuthContext["role"];
}

export function normalizeJobRole(raw: unknown, legacyRole: AuthContext["role"]): JobRole {
  const value = String(raw ?? "").trim() as JobRole;
  if (JOB_ROLES.some((r) => r.key === value)) return value;
  if (legacyRole === "owner") return "proprietario";
  if (legacyRole === "admin") return "administrador";
  return "cobranca";
}

export function normalizePermissions(
  jobRole: JobRole,
  raw: unknown,
): Record<ModuleKey, ActionKey[]> {
  const base = ROLE_DEFAULTS[jobRole];
  const out = {} as Record<ModuleKey, ActionKey[]>;
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  for (const m of MODULES) {
    const override = source[m.key];
    if (Array.isArray(override)) {
      out[m.key] = override.filter((a): a is ActionKey =>
        ALL_ACTIONS.includes(a as ActionKey),
      );
    } else {
      out[m.key] = [...(base[m.key] ?? [])];
    }
  }
  return out;
}

export async function loadMemberAccess(
  admin: SupabaseClient,
  workspaceId: string,
  userId: string,
  legacyRole: AuthContext["role"],
): Promise<MemberAccess> {
  let data: Record<string, unknown> | null = null;
  try {
    const res = await admin
      .from("cf_workspace_members")
      .select("job_role, permissions, status, role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle();
    data = (res.data as Record<string, unknown> | null) ?? null;
  } catch (err) {
    // Degradação segura: falha técnica ao ler o perfil não pode derrubar a API.
    console.error("[access] falha ao carregar perfil do membro:", err);
    data = null;
  }

  const status = String(data?.status ?? "active");
  const effectiveLegacy = (data?.role as AuthContext["role"]) ?? legacyRole;
  const jobRole = normalizeJobRole(data?.job_role, effectiveLegacy);
  const permissions = normalizePermissions(jobRole, data?.permissions);
  if (status === "inactive" || status === "disabled") {
    for (const m of MODULES) permissions[m.key] = [];
  }
  return {
    jobRole,
    permissions,
    isOwner: jobRole === "proprietario" || effectiveLegacy === "owner",
    legacyRole: effectiveLegacy,
  };
}

export function can(access: MemberAccess, module: ModuleKey, action: ActionKey): boolean {
  if (access.isOwner) return true;
  return (access.permissions[module] ?? []).includes(action);
}

export function assertCan(access: MemberAccess, module: ModuleKey, action: ActionKey): void {
  if (!can(access, module, action)) {
    throw new ResponseError(
      `Seu perfil (${JOB_ROLES.find((r) => r.key === access.jobRole)?.label ?? access.jobRole}) não permite ${action} em ${MODULES.find((m) => m.key === module)?.label ?? module}.`,
      403,
    );
  }
}
