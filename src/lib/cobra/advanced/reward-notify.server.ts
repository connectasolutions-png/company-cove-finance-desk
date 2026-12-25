import type { SupabaseClient } from "@supabase/supabase-js";
import { sendSupportEmail } from "../support.server";
import { dispatchEvolutionMessage } from "../evolution.server";

/**
 * Etapa 51 — Notificações de recompensa de indicação por e-mail e WhatsApp.
 * Usa os provedores já configurados no ambiente (Resend/SMTP e Evolution API da empresa).
 * Nunca simula envio: registra o resultado real em cf_reward_notifications e deduplica por chave.
 */

export type RewardNotifyKind = "reward_released" | "reward_applied" | "reward_expiring";

export interface RewardNotifyInput {
  workspaceId: string;
  rewardId: string;
  kind: RewardNotifyKind;
  dedupeKey: string;
  subject: string;
  text: string;
  whatsappText: string;
}

export interface RewardNotifyResult {
  email: "sent" | "failed" | "skipped";
  whatsapp: "sent" | "failed" | "skipped";
}

export async function notifyRewardEvent(
  admin: SupabaseClient,
  input: RewardNotifyInput,
): Promise<RewardNotifyResult> {
  const result: RewardNotifyResult = { email: "skipped", whatsapp: "skipped" };
  if (!input.workspaceId || !input.dedupeKey) return result;

  const { data: existing } = await admin
    .from("cf_reward_notifications")
    .select("id")
    .eq("dedupe_key", input.dedupeKey)
    .limit(1)
    .maybeSingle();
  if (existing) return result;

  const { data: ws } = await admin
    .from("cf_workspaces")
    .select("*")
    .eq("id", input.workspaceId)
    .maybeSingle();
  const record = (ws ?? {}) as Record<string, unknown>;
  const email = String(record["email"] ?? "").trim();
  const phone = String(
    record["phone"] ?? record["whatsapp"] ?? record["phone_sanitized"] ?? "",
  ).trim();

  const logs: Array<Record<string, unknown>> = [];

  if (email) {
    const res = await sendSupportEmail({
      to: email,
      subject: input.subject,
      text: input.text,
    }).catch((err: unknown): { sent: boolean; provider?: string; error?: string } => ({
      sent: false,
      provider: "none",
      error: err instanceof Error ? err.message : "Falha ao enviar e-mail.",
    }));
    result.email = res.sent ? "sent" : "failed";
    logs.push({
      reward_id: input.rewardId,
      workspace_id: input.workspaceId,
      kind: input.kind,
      channel: "email",
      dedupe_key: input.dedupeKey,
      status: result.email,
      detail: String(res.error ?? res.provider ?? "").slice(0, 300),
    });
  }

  if (phone) {
    const res = await dispatchEvolutionMessage({
      admin,
      workspaceId: input.workspaceId,
      phoneRaw: phone,
      message: input.whatsappText,
      eventType: "manual",
    }).catch((err: unknown): { ok: boolean; status?: string; error?: string } => ({
      ok: false,
      status: "failed",
      error: err instanceof Error ? err.message : "Falha ao enviar WhatsApp.",
    }));
    result.whatsapp = res.ok ? "sent" : "failed";
    logs.push({
      reward_id: input.rewardId,
      workspace_id: input.workspaceId,
      kind: input.kind,
      channel: "whatsapp",
      dedupe_key: input.dedupeKey,
      status: result.whatsapp,
      detail: String(res.error ?? res.status ?? "").slice(0, 300),
    });
  }

  if (logs.length > 0) {
    await admin
      .from("cf_reward_notifications")
      .insert(logs)
      .then(
        () => null,
        () => null,
      );
  }
  return result;
}
