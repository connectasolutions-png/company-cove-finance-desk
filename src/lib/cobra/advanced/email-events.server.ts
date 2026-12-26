/**
 * Etapa 61 — Eventos de entrega de e-mail reportados pelo provedor (Resend, SendGrid, SES).
 * Um e-mail só é considerado entregue quando o provedor confirma o evento de entrega.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export interface EmailEventInput {
  workspaceId: string;
  providerKey: string;
  providerMessageId: string;
  eventType: string;
  recipient?: string;
  occurredAt?: string;
  raw?: Record<string, unknown>;
}

export async function recordEmailDeliveryEvent(admin: SupabaseClient, input: EmailEventInput): Promise<void> {
  if (!input.providerMessageId) return;
  const { data: existing } = await admin
    .from("cf_email_delivery_events")
    .select("id")
    .eq("workspace_id", input.workspaceId)
    .eq("provider_message_id", input.providerMessageId)
    .eq("event_type", input.eventType)
    .maybeSingle();
  if (existing) return; // idempotente: mesmo evento não é gravado duas vezes
  await admin.from("cf_email_delivery_events").insert({
    workspace_id: input.workspaceId,
    provider_key: input.providerKey,
    provider_message_id: input.providerMessageId,
    event_type: input.eventType,
    recipient: (input.recipient ?? "").slice(0, 200),
    occurred_at: input.occurredAt ?? new Date().toISOString(),
    raw: input.raw ?? {},
  });
}

export async function listEmailDeliveryEvents(
  admin: SupabaseClient,
  workspaceId: string,
  limit = 100,
): Promise<Array<Record<string, unknown>>> {
  const { data } = await admin
    .from("cf_email_delivery_events")
    .select("id, provider_key, provider_message_id, event_type, recipient, occurred_at, created_at")
    .eq("workspace_id", workspaceId)
    .order("occurred_at", { ascending: false })
    .limit(Math.min(300, Math.max(1, limit)));
  return (data ?? []) as Array<Record<string, unknown>>;
}

/** Resumo de entregabilidade por provedor (enviados, entregues, abertos, falhas). */
export async function emailDeliverySummary(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<Array<Record<string, unknown>>> {
  const [{ data: messages }, { data: events }] = await Promise.all([
    admin
      .from("cf_comm_messages")
      .select("provider_key, status")
      .eq("workspace_id", workspaceId)
      .eq("channel", "email")
      .limit(5000),
    admin
      .from("cf_email_delivery_events")
      .select("provider_key, event_type")
      .eq("workspace_id", workspaceId)
      .limit(5000),
  ]);
  const map = new Map<string, { sent: number; delivered: number; opened: number; bounced: number; failed: number }>();
  for (const m of (messages ?? []) as Array<Record<string, unknown>>) {
    const key = String(m["provider_key"] ?? "email");
    const cur = map.get(key) ?? { sent: 0, delivered: 0, opened: 0, bounced: 0, failed: 0 };
    const status = String(m["status"] ?? "");
    if (["sent", "delivered", "opened", "clicked"].includes(status)) cur.sent += 1;
    if (["delivered", "opened", "clicked"].includes(status)) cur.delivered += 1;
    if (status === "opened" || status === "clicked") cur.opened += 1;
    if (status === "bounced") cur.bounced += 1;
    if (status === "failed") cur.failed += 1;
    map.set(key, cur);
  }
  for (const e of (events ?? []) as Array<Record<string, unknown>>) {
    const key = String(e["provider_key"] ?? "email");
    const cur = map.get(key) ?? { sent: 0, delivered: 0, opened: 0, bounced: 0, failed: 0 };
    const type = String(e["event_type"] ?? "");
    if (type === "delivered") cur.delivered += 1;
    if (type === "opened" || type === "clicked") cur.opened += 1;
    if (type === "bounced" || type === "complained") cur.bounced += 1;
    map.set(key, cur);
  }
  return Array.from(map.entries()).map(([provider_key, v]) => ({ provider_key, ...v }));
}
