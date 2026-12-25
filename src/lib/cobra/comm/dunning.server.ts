/**
 * Fase 53 — Régua de cobrança inteligente multicanal.
 * Processa os passos configurados em cf_dunning_steps, com fallback entre canais,
 * deduplicação, interrupção automática quando o pagamento é confirmado e
 * respeito a horários, opt-out e limites do plano.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendChargeMessage } from "./service.server";
import type { CommChannel } from "./types";

export interface DunningRunResult {
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
  details: Array<Record<string, unknown>>;
}

function brasiliaNow(): { dateIso: string; timeHHMM: string; weekday: number } {
  const now = new Date(Date.now() - 3 * 3600 * 1000);
  return {
    dateIso: now.toISOString().slice(0, 10),
    timeHHMM: now.toISOString().slice(11, 16),
    weekday: now.getUTCDay(),
  };
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function templateForOffset(offsetDays: number): string {
  if (offsetDays < 0) return "due_reminder";
  if (offsetDays === 0) return "due_reminder";
  if (offsetDays <= 3) return "overdue_notice";
  return "recovery";
}

export async function ensureDefaultDunningSteps(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<void> {
  const { count } = await admin
    .from("cf_dunning_steps")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  if ((count ?? 0) > 0) return;
  const defaults = [
    { name: "3 dias antes do vencimento", offset_days: -3, send_time: "09:00", template_key: "due_reminder", channel: "whatsapp", fallback_channels: ["email", "sms"], sort_order: 1 },
    { name: "No dia do vencimento", offset_days: 0, send_time: "09:00", template_key: "due_reminder", channel: "whatsapp", fallback_channels: ["email", "sms"], sort_order: 2 },
    { name: "3 dias após o vencimento", offset_days: 3, send_time: "09:00", template_key: "overdue_notice", channel: "whatsapp", fallback_channels: ["email", "sms"], sort_order: 3 },
    { name: "7 dias após o vencimento", offset_days: 7, send_time: "09:00", template_key: "recovery", channel: "whatsapp", fallback_channels: ["email", "sms"], sort_order: 4 },
  ];
  await admin.from("cf_dunning_steps").insert(
    defaults.map((d) => ({ ...d, workspace_id: workspaceId, is_active: true, max_attempts: 2, priority: 100 })),
  );
}

export async function runSmartDunning(params: {
  admin: SupabaseClient;
  workspaceId: string;
  origin?: string;
  limit?: number;
}): Promise<DunningRunResult> {
  const { admin, workspaceId } = params;
  const result: DunningRunResult = { processed: 0, sent: 0, failed: 0, skipped: 0, details: [] };
  await ensureDefaultDunningSteps(admin, workspaceId);

  const { data: steps } = await admin
    .from("cf_dunning_steps")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("is_active", true)
    .order("sort_order", { ascending: true });
  if (!steps || steps.length === 0) return result;

  const { dateIso: today, timeHHMM } = brasiliaNow();
  const limit = Math.min(100, Math.max(1, params.limit ?? 40));

  for (const step of steps) {
    const offset = Number(step.offset_days ?? 0);
    const targetDate = addDaysIso(today, -offset);
    const sendTime = String(step.send_time ?? "09:00");
    if (timeHHMM < sendTime) continue;

    let query = admin
      .from("cf_charges")
      .select("id, amount_cents, status, due_date, client_id")
      .eq("workspace_id", workspaceId)
      .in("status", ["pending", "overdue"])
      .eq("due_date", targetDate)
      .limit(limit);
    if (step.condition_kind === "min_amount") {
      query = query.gte("amount_cents", Number(step.condition_amount_cents ?? 0));
    } else if (step.condition_kind === "max_amount") {
      query = query.lte("amount_cents", Number(step.condition_amount_cents ?? 0));
    }
    const { data: charges } = await query;
    if (!charges || charges.length === 0) continue;

    for (const charge of charges) {
      result.processed += 1;
      const dedupeKey = `dunning:${step.id}:${charge.id}`;
      const { data: existing } = await admin
        .from("cf_comm_messages")
        .select("id, status")
        .eq("workspace_id", workspaceId)
        .eq("dedupe_key", dedupeKey)
        .maybeSingle();
      if (existing && existing.status !== "failed") {
        result.skipped += 1;
        continue;
      }
      const channel = String(step.channel ?? "whatsapp") as CommChannel;
      const fallback = (step.fallback_channels ?? []) as CommChannel[];
      const send = await sendChargeMessage({
        admin,
        workspaceId,
        chargeId: String(charge.id),
        templateKey: String(step.template_key ?? templateForOffset(offset)),
        channel,
        fallbackChannels: fallback,
        eventType: `dunning_step_${offset}`,
        origin: params.origin,
        dedupeKey,
      });
      if (send.ok) {
        result.sent += 1;
        result.details.push({ charge_id: charge.id, step: step.name, channel: send.channel, provider: send.providerKey });
      } else if (send.skipped) {
        result.skipped += 1;
      } else {
        result.failed += 1;
        result.details.push({ charge_id: charge.id, step: step.name, error: send.error });
      }
    }
  }
  return result;
}

/** Interrompe a régua quando o pagamento é confirmado (marca mensagens futuras como ignoradas). */
export async function stopDunningForPaidCharge(params: {
  admin: SupabaseClient;
  workspaceId: string;
  chargeId: string;
}): Promise<void> {
  const { admin, workspaceId, chargeId } = params;
  await admin
    .from("cf_scheduled_messages")
    .update({ status: "skipped", last_error: "Cobrança paga — régua interrompida.", updated_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("charge_id", chargeId)
    .eq("status", "pending");
  await admin
    .from("cf_recovery_campaign_items")
    .update({ status: "recovered", updated_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("charge_id", chargeId)
    .in("status", ["pending", "sent"]);
}
