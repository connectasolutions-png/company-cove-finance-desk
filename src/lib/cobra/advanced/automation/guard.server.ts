import type { SupabaseClient } from "@supabase/supabase-js";
import { loadControl, loadStrategies, resolveClientSegmentKey } from "./data.server";
import { evaluateContactGuard, type ContactGuardResult, type StrategyConfig } from "./strategies";

/** Data corrente em Brasília (UTC-3), sem depender de outros módulos do motor. */
function brasiliaToday(now: Date): string {
  return new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export interface ScheduledSendGuardInput {
  admin: SupabaseClient;
  workspaceId: string;
  charge: Record<string, unknown>;
  client: Record<string, unknown>;
  now?: Date;
}

/**
 * Proteções aplicadas antes de cada envio da régua:
 * automação pausada, opt-out/consentimento, estratégia do segmento (janela de horário,
 * dias permitidos, intervalo mínimo, limites por cobrança e por semana) e revisão humana.
 * Quando a empresa não configurou estratégias, mantém o comportamento legado.
 */
export async function evaluateScheduledSendGuard(
  input: ScheduledSendGuardInput,
): Promise<ContactGuardResult> {
  const { admin, workspaceId, charge, client } = input;
  const now = input.now ?? new Date();
  const chargeId = String(charge.id ?? "");
  const clientId = String(charge.client_id ?? client.id ?? "");

  const control = await loadControl(admin, workspaceId).catch(() => ({
    paused: false,
    reason: "",
    paused_by: null,
    paused_at: null,
    resumed_by: null,
    resumed_at: null,
  }));

  let strategy: StrategyConfig | null = null;
  if (clientId) {
    // Estratégias por segmento só valem quando a empresa configurou ao menos uma.
    // Sem configuração, mantém exatamente o comportamento legado da régua.
    const { count: configured } = await admin
      .from("cf_collection_strategies")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .then(
        (r) => ({ count: r.count ?? 0 }),
        () => ({ count: 0 }),
      );
    if (configured > 0) {
      const segmentKey = await resolveClientSegmentKey(
        admin,
        workspaceId,
        clientId,
        brasiliaToday(now),
      ).catch(() => null);
      if (segmentKey) {
        const strategies = await loadStrategies(admin, workspaceId).catch(() => []);
        strategy = strategies.find((s) => s.segment_key === segmentKey) ?? null;
      }
    }
  }

  let contactsForCharge = 0;
  let contactsLastWeek = 0;
  let lastContactAt: string | null = null;
  if (strategy && chargeId) {
    const { data: sentRows } = await admin
      .from("cf_scheduled_messages")
      .select("id, charge_id, client_id, sent_at")
      .eq("workspace_id", workspaceId)
      .eq("status", "sent")
      .order("sent_at", { ascending: false })
      .limit(200);
    const weekAgo = now.getTime() - 7 * 86400000;
    for (const raw of (sentRows ?? []) as Array<Record<string, unknown>>) {
      const sentAt = raw.sent_at ? String(raw.sent_at) : "";
      const sentMs = sentAt ? Date.parse(sentAt) : NaN;
      if (String(raw.charge_id ?? "") === chargeId) contactsForCharge += 1;
      if (String(raw.client_id ?? "") === clientId && Number.isFinite(sentMs) && sentMs >= weekAgo) {
        contactsLastWeek += 1;
      }
      if (
        String(raw.client_id ?? "") === clientId &&
        Number.isFinite(sentMs) &&
        (!lastContactAt || sentMs > Date.parse(lastContactAt))
      ) {
        lastContactAt = sentAt;
      }
    }
  }

  return evaluateContactGuard({
    strategy,
    now,
    lastContactAt,
    contactsForCharge,
    contactsLastWeek,
    clientOptOut: client.whatsapp_opt_out === true,
    clientConsent: client.contact_consent !== false,
    chargeStatus: String(charge.status ?? ""),
    automationPaused: control.paused,
    autoSendEnabled: true,
    requiresPortalLink: false,
    hasPortalLink: true,
  });
}

export async function recordAutomationRun(
  admin: SupabaseClient,
  params: {
    workspaceId: string;
    trigger: "manual" | "cron" | "campaign" | "recovery";
    actorUserId?: string | null;
    processed: number;
    sent: number;
    failed: number;
    skipped: number;
    durationMs: number;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  await admin
    .from("cf_automation_runs")
    .insert({
      workspace_id: params.workspaceId,
      trigger: params.trigger,
      actor_user_id: params.actorUserId ?? null,
      processed: params.processed,
      sent: params.sent,
      failed: params.failed,
      skipped: params.skipped,
      duration_ms: Math.max(0, Math.round(params.durationMs)),
      details: params.details ?? {},
    })
    .then(
      () => undefined,
      () => undefined,
    );
}
