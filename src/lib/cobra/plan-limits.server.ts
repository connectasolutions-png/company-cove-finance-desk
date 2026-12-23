import type { SupabaseClient } from "@supabase/supabase-js";
import { ResponseError } from "./supabase.server";

export interface PlanLimits {
  planName: string;
  planSlug: string;
  billingType: "trial" | "monthly" | "lifetime";
  status: string;
  memberLimit: number | null;
  clientLimit: number | null;
  chargeLimit: number | null;
  messageLimit: number | null;
  trialEndsAt: string | null;
  endsAt: string | null;
}

const PLAN_DEFAULTS: Record<
  string,
  {
    slug: string;
    billingType: PlanLimits["billingType"];
    memberLimit: number | null;
    clientLimit: number | null;
    chargeLimit: number | null;
    messageLimit: number | null;
  }
> = {
  gratuito: {
    slug: "gratuito",
    billingType: "trial",
    memberLimit: 1,
    clientLimit: 10,
    chargeLimit: 50,
    messageLimit: 100,
  },
  basico: {
    slug: "basico",
    billingType: "monthly",
    memberLimit: 1,
    clientLimit: 100,
    chargeLimit: 100,
    messageLimit: 300,
  },
  pro: {
    slug: "pro",
    billingType: "monthly",
    memberLimit: 2,
    clientLimit: 300,
    chargeLimit: 500,
    messageLimit: 1500,
  },
  business: {
    slug: "business",
    billingType: "monthly",
    memberLimit: 5,
    clientLimit: 500,
    chargeLimit: 2000,
    messageLimit: 5000,
  },
  vitalicio: {
    slug: "vitalicio",
    billingType: "lifetime",
    memberLimit: null,
    clientLimit: null,
    chargeLimit: null,
    messageLimit: null,
  },
};

function normalizeSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export async function loadWorkspacePlanLimits(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<PlanLimits> {
  const { data } = await admin
    .from("cf_workspace_subscriptions")
    .select(
      "status,starts_at,ends_at,cf_platform_plans(name,slug,billing_type,member_limit,client_limit,charge_limit,monthly_message_limit)",
    )
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  const plan = (data?.cf_platform_plans ?? null) as Record<string, unknown> | null;
  const planName = String(plan?.name ?? "Gratuito");
  const slug = String(plan?.slug ?? normalizeSlug(planName));
  const fallback = PLAN_DEFAULTS[slug] ?? PLAN_DEFAULTS["gratuito"]!;
  const status = String(data?.status ?? "trial");
  const trialEndsAt =
    status === "trial" && data?.ends_at
      ? String(data.ends_at)
      : status === "trial" && data?.starts_at
        ? new Date(new Date(String(data.starts_at)).getTime() + 7 * 86400000).toISOString()
        : null;

  // Etapa 33 — limites personalizados definidos pelo administrador geral para a empresa.
  // Não alteram o plano contratado: apenas substituem o limite efetivo quando informados.
  const { data: override } = await admin
    .from("cf_workspace_limit_overrides")
    .select("member_limit, client_limit, charge_limit, message_limit")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const pick = (value: unknown, base: number | null): number | null =>
    value === null || value === undefined ? base : Number(value);

  return {
    planName,
    planSlug: slug,
    billingType: (plan?.billing_type as PlanLimits["billingType"]) ?? fallback.billingType,
    status,
    memberLimit: pick(
      override?.member_limit,
      plan && plan.member_limit !== undefined
        ? (plan.member_limit as number | null)
        : fallback.memberLimit,
    ),
    clientLimit: pick(
      override?.client_limit,
      plan && plan.client_limit !== undefined
        ? (plan.client_limit as number | null)
        : fallback.clientLimit,
    ),
    chargeLimit: pick(
      override?.charge_limit,
      plan && plan.charge_limit !== undefined
        ? (plan.charge_limit as number | null)
        : fallback.chargeLimit,
    ),
    messageLimit: pick(
      override?.message_limit,
      plan && plan.monthly_message_limit !== undefined
        ? (plan.monthly_message_limit as number | null)
        : fallback.messageLimit,
    ),
    trialEndsAt,
    endsAt: data?.ends_at ? String(data.ends_at) : null,
  };
}

export async function assertWithinLimit(
  admin: SupabaseClient,
  workspaceId: string,
  kind: "clients" | "charges" | "messages" | "members",
  increment = 1,
): Promise<void> {
  const limits = await loadWorkspacePlanLimits(admin, workspaceId);
  if (limits.status === "cancelled" || limits.status === "paused") {
    throw new ResponseError(
      "Sua assinatura está inativa. Escolha um plano para continuar usando o Connect Finance.",
      402,
    );
  }
  if (limits.status === "trial" && limits.trialEndsAt && new Date(limits.trialEndsAt) < new Date()) {
    throw new ResponseError(
      "Seu período de teste gratuito de 7 dias terminou. Assine um plano para continuar.",
      402,
    );
  }
  // Etapa 18 — assinatura mensal ativa com período vencido (inadimplência) bloqueia novas operações.
  if (
    limits.status === "active" &&
    limits.billingType === "monthly" &&
    limits.endsAt &&
    new Date(limits.endsAt) < new Date()
  ) {
    throw new ResponseError(
      "Sua assinatura mensal venceu. Renove o plano para continuar usando o Connect Finance.",
      402,
    );
  }

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  if (kind === "clients" && limits.clientLimit !== null) {
    const { count } = await admin
      .from("cf_clients")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId);
    if ((count ?? 0) + increment > limits.clientLimit) {
      throw new ResponseError(
        `Limite de ${limits.clientLimit} clientes do plano ${limits.planName} atingido. Conheça os planos superiores para continuar.`,
        402,
      );
    }
  }
  if (kind === "charges" && limits.chargeLimit !== null) {
    const { count } = await admin
      .from("cf_charges")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .gte("created_at", monthStart.toISOString());
    if ((count ?? 0) + increment > limits.chargeLimit) {
      throw new ResponseError(
        `Limite de ${limits.chargeLimit} cobranças por mês do plano ${limits.planName} atingido. Conheça os planos superiores para continuar.`,
        402,
      );
    }
  }
  if (kind === "messages" && limits.messageLimit !== null) {
    const { count } = await admin
      .from("cf_messages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("direction", "outbound")
      .eq("status", "sent")
      .gte("created_at", monthStart.toISOString());
    if ((count ?? 0) + increment > limits.messageLimit) {
      throw new ResponseError(
        `Limite de ${limits.messageLimit} mensagens por mês do plano ${limits.planName} atingido. Conheça os planos superiores para continuar.`,
        402,
      );
    }
  }
  if (kind === "members" && limits.memberLimit !== null) {
    // Auditoria Etapa 5: membros desativados não devem consumir o limite de usuários do plano.
    const { count } = await admin
      .from("cf_workspace_members")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("status", "active");
    if ((count ?? 0) + increment > limits.memberLimit) {
      throw new ResponseError(
        `Limite de ${limits.memberLimit} usuário(s) do plano ${limits.planName} atingido. Conheça os planos superiores para continuar.`,
        402,
      );
    }
  }
}
