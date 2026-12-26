import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";
import { recordActivity } from "./activity.server";

/**
 * Etapa 35 — Assistente de configuração (onboarding) e checklist de implantação.
 * O progresso fica em cf_onboarding_progress (por empresa) e o checklist é calculado
 * a partir de dados reais: clientes, cobranças, Mercado Pago, WhatsApp, portal e automação.
 */

export const ONBOARDING_STEPS = [
  { step: 1, key: "company", label: "Dados da empresa", feature: null },
  { step: 2, key: "financial", label: "Dados financeiros", feature: null },
  { step: 3, key: "billing", label: "Configuração de cobranças", feature: "fin_charges" },
  { step: 4, key: "clients", label: "Cadastro ou importação de clientes", feature: "fin_clients" },
  { step: 5, key: "mercadopago", label: "Configuração do Mercado Pago", feature: "int_mercadopago" },
  { step: 6, key: "whatsapp", label: "Configuração do WhatsApp", feature: "int_whatsapp" },
  { step: 7, key: "portal", label: "Personalização do portal", feature: "portal_basic" },
  { step: 8, key: "first_charge", label: "Primeiro teste de cobrança", feature: "fin_charges" },
] as const;

export interface OnboardingChecklistItem {
  key: string;
  label: string;
  done: boolean;
  hint: string;
  link: string;
}

export interface OnboardingState {
  current_step: number;
  completed_steps: string[];
  data: Record<string, unknown>;
  dismissed: boolean;
  completed_at: string | null;
  checklist: OnboardingChecklistItem[];
  progress_pct: number;
  steps: Array<{ step: number; key: string; label: string; available: boolean }>;
}

async function countRows(
  admin: SupabaseClient,
  table: string,
  workspaceId: string,
): Promise<number> {
  const { count } = await admin
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  return count ?? 0;
}

export async function loadOnboardingState(
  admin: SupabaseClient,
  workspaceId: string,
  featureMap: Record<string, boolean>,
): Promise<OnboardingState> {
  const [progressRes, clients, charges, mpRes, evoRes, portalRes, rulesRes, brandingRes, controlRes] =
    await Promise.all([
      admin.from("cf_onboarding_progress").select("*").eq("workspace_id", workspaceId).maybeSingle(),
      countRows(admin, "cf_clients", workspaceId),
      countRows(admin, "cf_charges", workspaceId),
      admin
        .from("cf_mp_credentials")
        .select("workspace_id, access_token_ciphertext, pix_enabled")
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      admin
        .from("cf_evolution_config")
        .select("workspace_id, base_url, api_key_ciphertext, selected_instance")
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      admin.from("cf_portal_settings").select("workspace_id").eq("workspace_id", workspaceId).maybeSingle(),
      admin
        .from("cf_collection_rules")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId)
        .eq("is_active", true),
      admin
        .from("cf_workspace_branding")
        .select("workspace_id, commercial_name, logo_url, portal_title, portal_welcome")
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      admin
        .from("cf_automation_controls")
        .select("paused")
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
    ]);

  const progress = (progressRes.data ?? {}) as Record<string, unknown>;
  const mp = (mpRes.data ?? null) as Record<string, unknown> | null;
  const evo = (evoRes.data ?? null) as Record<string, unknown> | null;
  const branding = (brandingRes.data ?? null) as Record<string, unknown> | null;
  const mpConfigured = Boolean(mp && String(mp["access_token_ciphertext"] ?? "").length > 0);
  const whatsappConnected = Boolean(
    evo && String(evo["base_url"] ?? "").length > 0 && String(evo["api_key_ciphertext"] ?? "").length > 0,
  );
  const portalConfigured = Boolean(
    portalRes.data ||
      (branding &&
        (String(branding["commercial_name"] ?? "").length > 0 ||
          String(branding["portal_title"] ?? "").length > 0 ||
          String(branding["logo_url"] ?? "").length > 0)),
  );
  const automationActive = Boolean(rulesRes.count && rulesRes.count > 0) && controlRes.data?.["paused"] !== true;

  const checklist: OnboardingChecklistItem[] = [
    {
      key: "company",
      label: "Empresa cadastrada",
      done: true,
      hint: "Sua empresa já está criada no Connect Finance.",
      link: "/integracoes",
    },
    {
      key: "clients",
      label: "Clientes cadastrados",
      done: clients > 0,
      hint: clients > 0 ? `${clients} cliente(s) na base.` : "Cadastre ou importe seus primeiros clientes.",
      link: "/clientes",
    },
    {
      key: "first_charge",
      label: "Primeira cobrança criada",
      done: charges > 0,
      hint: charges > 0 ? `${charges} cobrança(s) registradas.` : "Crie uma cobrança de teste para validar o fluxo.",
      link: "/cobrancas",
    },
    {
      key: "payment",
      label: "Integração de pagamento configurada",
      done: mpConfigured,
      hint: mpConfigured ? "Mercado Pago conectado." : "Conecte o Mercado Pago para gerar PIX automaticamente.",
      link: "/integracoes",
    },
    {
      key: "whatsapp",
      label: "WhatsApp conectado",
      done: whatsappConnected,
      hint: whatsappConnected ? "Evolution API configurada." : "Conecte o WhatsApp para enviar cobranças e lembretes.",
      link: "/integracoes",
    },
    {
      key: "portal",
      label: "Portal configurado",
      done: portalConfigured,
      hint: portalConfigured ? "Portal do cliente personalizado." : "Personalize o portal do cliente com sua marca.",
      link: "/comercial",
    },
    {
      key: "automation",
      label: "Primeira automação ativada",
      done: automationActive,
      hint: automationActive ? "Régua de cobrança ativa." : "Ative uma régua de cobrança ou campanha.",
      link: "/mensagens",
    },
  ];

  const doneCount = checklist.filter((c) => c.done).length;
  const completedSteps = Array.isArray(progress["completed_steps"])
    ? (progress["completed_steps"] as unknown[]).map((s) => String(s))
    : [];

  return {
    current_step: Math.min(8, Math.max(1, Number(progress["current_step"] ?? 1) || 1)),
    completed_steps: completedSteps,
    data: (progress["data"] as Record<string, unknown>) ?? {},
    dismissed: Boolean(progress["dismissed"]),
    completed_at: progress["completed_at"] ? String(progress["completed_at"]) : null,
    checklist,
    progress_pct: Math.round((doneCount / checklist.length) * 100),
    steps: ONBOARDING_STEPS.map((s) => ({
      step: s.step,
      key: s.key,
      label: s.label,
      available: s.feature ? featureMap[s.feature] !== false : true,
    })),
  };
}

export async function handleOnboarding(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body, action } = ctx;
  const { loadWorkspaceFeatureContext, publicFeatureMap } = await import("../feature-access.server");
  const featureCtx = await loadWorkspaceFeatureContext(admin, auth.workspaceId, auth.userId);
  const featureMap = publicFeatureMap(featureCtx);

  if (req.method === "GET") {
    const state = await loadOnboardingState(admin, auth.workspaceId, featureMap);
    return jsonResponse(req, { data: state, error: null });
  }

  if (req.method === "POST" || req.method === "PATCH") {
    const allowedKeys = new Set<string>(ONBOARDING_STEPS.map((s) => s.key));
    const { data: existing } = await admin
      .from("cf_onboarding_progress")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    const current = (existing ?? {}) as Record<string, unknown>;
    const currentData = (current["data"] as Record<string, unknown>) ?? {};
    const currentCompleted = Array.isArray(current["completed_steps"])
      ? (current["completed_steps"] as unknown[]).map((s) => String(s))
      : [];

    if (action === "dismiss") {
      const { error } = await admin.from("cf_onboarding_progress").upsert(
        {
          workspace_id: auth.workspaceId,
          current_step: Number(current["current_step"] ?? 1) || 1,
          completed_steps: currentCompleted,
          data: currentData,
          dismissed: true,
          updated_by: auth.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id" },
      );
      if (error) throw new ResponseError("Não foi possível salvar o progresso.", 500);
      const state = await loadOnboardingState(admin, auth.workspaceId, featureMap);
      return jsonResponse(req, { data: state, error: null });
    }

    const stepKey = String(body["step_key"] ?? "").trim();
    const nextStep = Math.min(8, Math.max(1, Number(body["current_step"] ?? current["current_step"] ?? 1) || 1));
    const completed = new Set(currentCompleted);
    if (stepKey && allowedKeys.has(stepKey)) completed.add(stepKey);
    if (Array.isArray(body["completed_steps"])) {
      for (const s of body["completed_steps"] as unknown[]) {
        const key = String(s);
        if (allowedKeys.has(key)) completed.add(key);
      }
    }

    const incomingData =
      body["data"] && typeof body["data"] === "object"
        ? (body["data"] as Record<string, unknown>)
        : {};
    const mergedData: Record<string, unknown> = { ...currentData };
    for (const [k, v] of Object.entries(incomingData)) {
      if (!allowedKeys.has(k)) continue;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        mergedData[k] = { ...((currentData[k] as Record<string, unknown>) ?? {}), ...(v as Record<string, unknown>) };
      } else {
        mergedData[k] = v;
      }
    }

    const allDone = ONBOARDING_STEPS.every((s) => completed.has(s.key));
    const { error } = await admin.from("cf_onboarding_progress").upsert(
      {
        workspace_id: auth.workspaceId,
        current_step: nextStep,
        completed_steps: Array.from(completed),
        data: mergedData,
        dismissed: body["dismissed"] === true ? true : Boolean(current["dismissed"]),
        completed_at: allDone
          ? String(current["completed_at"] ?? new Date().toISOString())
          : null,
        updated_by: auth.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id" },
    );
    if (error) throw new ResponseError("Não foi possível salvar o progresso do assistente.", 500);

    await recordActivity(admin, {
      workspaceId: auth.workspaceId,
      actorUserId: auth.userId,
      actorName: auth.displayName,
      actorEmail: auth.email,
      action: "onboarding_updated",
      entityType: "onboarding",
      entityId: auth.workspaceId,
      entityLabel: stepKey || `Etapa ${nextStep}`,
      summary: `Assistente de configuração atualizado (etapa ${nextStep}).`,
    });

    const state = await loadOnboardingState(admin, auth.workspaceId, featureMap);
    return jsonResponse(req, { data: state, error: null });
  }

  throw new ResponseError("Método não permitido.", 405);
}
