import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIso, type AdvCtx } from "../context";
import { loadIntelData, type IntelData } from "../intelligence/data.server";
import {
  computeClientRisks,
  DEFAULT_RISK_SETTINGS,
  type RiskSettings,
} from "../intelligence/risk";
import { buildClientSegments, segmentSummary, type ClientSegment } from "./segments";
import { buildRecoveryRecommendations, recoverySummary } from "./ai-recovery";
import { DEFAULT_STRATEGIES, normalizeStrategy, type StrategyConfig } from "./strategies";

export async function loadRiskSettings(admin: SupabaseClient, workspaceId: string): Promise<RiskSettings> {
  const { data } = await admin
    .from("cf_risk_settings")
    .select("attention_score, high_score")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) return DEFAULT_RISK_SETTINGS;
  return {
    attention_score: Number(data.attention_score ?? DEFAULT_RISK_SETTINGS.attention_score),
    high_score: Number(data.high_score ?? DEFAULT_RISK_SETTINGS.high_score),
  };
}

export async function loadStrategies(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<StrategyConfig[]> {
  const { data } = await admin
    .from("cf_collection_strategies")
    .select("*")
    .eq("workspace_id", workspaceId);
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const bySegment = new Map(rows.map((r) => [String(r.segment_key), normalizeStrategy(r)]));
  return DEFAULT_STRATEGIES.map((d) => bySegment.get(d.segment_key) ?? d);
}

/** Cria as estratégias padrão apenas se a empresa ainda não tiver nenhuma configurada. */
export async function ensureDefaultStrategies(
  admin: SupabaseClient,
  workspaceId: string,
  userId: string | null,
): Promise<void> {
  const { count } = await admin
    .from("cf_collection_strategies")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  if ((count ?? 0) > 0) return;
  await admin.from("cf_collection_strategies").insert(
    DEFAULT_STRATEGIES.map((s) => ({
      workspace_id: workspaceId,
      segment_key: s.segment_key,
      name: s.name,
      description: s.description,
      channels: s.channels,
      allowed_days: s.allowed_days,
      allowed_start: s.allowed_start,
      allowed_end: s.allowed_end,
      min_interval_hours: s.min_interval_hours,
      max_contacts_per_charge: s.max_contacts_per_charge,
      max_contacts_per_week: s.max_contacts_per_week,
      template_sequence: s.template_sequence,
      requires_human_review: s.requires_human_review,
      is_active: s.is_active,
      created_by: userId,
    })),
  );
}

export interface AutomationControl {
  paused: boolean;
  reason: string;
  paused_by: string | null;
  paused_at: string | null;
  resumed_by: string | null;
  resumed_at: string | null;
}

export async function loadControl(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<AutomationControl> {
  const { data } = await admin
    .from("cf_automation_controls")
    .select("paused, reason, paused_by, paused_at, resumed_by, resumed_at")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return {
    paused: data?.paused === true,
    reason: String(data?.reason ?? ""),
    paused_by: data?.paused_by ? String(data.paused_by) : null,
    paused_at: data?.paused_at ? String(data.paused_at) : null,
    resumed_by: data?.resumed_by ? String(data.resumed_by) : null,
    resumed_at: data?.resumed_at ? String(data.resumed_at) : null,
  };
}

export interface AutomationSnapshot {
  today: string;
  data: IntelData;
  segments: ClientSegment[];
  summary: ReturnType<typeof segmentSummary>;
  strategies: StrategyConfig[];
  recommendations: ReturnType<typeof buildRecoveryRecommendations>;
  recoverySummary: ReturnType<typeof recoverySummary>;
}

export async function loadAutomationSnapshot(ctx: AdvCtx): Promise<AutomationSnapshot> {
  const ws = ctx.auth.workspaceId;
  const today = todayIso();
  const [data, settings, strategies] = await Promise.all([
    loadIntelData(ctx),
    loadRiskSettings(ctx.admin, ws),
    loadStrategies(ctx.admin, ws),
  ]);
  const risks = computeClientRisks(data, settings, today);
  const segments = buildClientSegments(data, risks, today);
  const recommendations = buildRecoveryRecommendations(data, segments, strategies, today);
  return {
    today,
    data,
    segments,
    summary: segmentSummary(segments),
    strategies,
    recommendations,
    recoverySummary: recoverySummary(recommendations, today),
  };
}

/**
 * Segmento simplificado de um cliente específico (usado na proteção de envio).
 * Retorna null quando a empresa não configurou estratégias (mantém comportamento legado).
 */
export async function resolveClientSegmentKey(
  admin: SupabaseClient,
  workspaceId: string,
  clientId: string,
  today: string,
): Promise<string | null> {
  const { data: charges } = await admin
    .from("cf_charges")
    .select("amount_cents, paid_amount_cents, due_date, status, paid_at")
    .eq("workspace_id", workspaceId)
    .eq("client_id", clientId)
    .limit(300);
  if (!Array.isArray(charges)) return "sem_historico";
  let total = 0;
  let late = 0;
  let overdueCents = 0;
  let billed = 0;
  for (const raw of charges as Array<Record<string, unknown>>) {
    const status = String(raw.status ?? "");
    if (status === "cancelled" || status === "refunded") continue;
    total += 1;
    const amount = Number(raw.amount_cents ?? 0) || 0;
    const paid = Number(raw.paid_amount_cents ?? 0) || 0;
    billed += amount;
    const due = String(raw.due_date ?? "").slice(0, 10);
    if (status === "paid") {
      const paidAt = raw.paid_at ? String(raw.paid_at).slice(0, 10) : "";
      if (paidAt && due && paidAt > due) late += 1;
    } else {
      const open = Math.max(0, amount - paid);
      if (due && due < today) {
        late += 1;
        overdueCents += open;
      }
    }
  }
  if (total === 0) return "sem_historico";
  if (overdueCents >= 100000 && overdueCents >= billed * 0.3) return "divida_elevada";
  const rate = late / total;
  if (rate >= 0.5) return "recorrentes";
  if (rate > 0) return "ocasionais";
  return "pontual";
}
