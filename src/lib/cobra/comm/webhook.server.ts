/**
 * Fase 53 — Webhooks de status dos provedores de comunicação.
 * Twilio (SMS/Voz), SendGrid (eventos), Resend (eventos) e Meta WhatsApp Cloud API.
 */
import { jsonResponse } from "../cors.server";
import { createAdminClient } from "../supabase.server";
import { loadProviderRow, openProviderCredentials } from "./service.server";

function mapTwilioStatus(status: string): string {
  const s = status.toLowerCase();
  if (s === "delivered") return "delivered";
  if (s === "read") return "read";
  if (s === "failed" || s === "undelivered") return "failed";
  if (s === "sent") return "sent";
  if (s === "queued" || s === "accepted" || s === "sending") return "queued";
  return "sent";
}

function mapSendgridEvent(event: string): string {
  if (event === "delivered") return "delivered";
  if (event === "open") return "opened";
  if (event === "click") return "clicked";
  if (event === "bounce" || event === "dropped") return "bounced";
  if (event === "deferred") return "queued";
  if (event === "spamreport" || event === "unsubscribe") return "failed";
  return "sent";
}

function mapResendEvent(event: string): string {
  if (event === "email.delivered") return "delivered";
  if (event === "email.opened") return "opened";
  if (event === "email.clicked") return "clicked";
  if (event === "email.bounced" || event === "email.complained") return "bounced";
  if (event === "email.delivery_delayed") return "queued";
  return "sent";
}

function mapMetaStatus(status: string): string {
  if (status === "delivered") return "delivered";
  if (status === "read") return "read";
  if (status === "failed") return "failed";
  if (status === "sent") return "sent";
  return "queued";
}

async function applyStatus(params: {
  admin: Awaited<ReturnType<typeof createAdminClient>>;
  workspaceId: string;
  providerKey: string;
  providerMessageId: string;
  status: string;
  eventType: string;
  providerEventId: string;
  payload: Record<string, unknown>;
}): Promise<boolean> {
  const { admin, workspaceId, providerKey, providerMessageId, status, eventType, providerEventId, payload } = params;
  if (providerEventId) {
    const { data: existing } = await admin
      .from("cf_comm_events")
      .select("id")
      .eq("provider_key", providerKey)
      .eq("provider_event_id", providerEventId)
      .maybeSingle();
    if (existing) return true; // replay ignorado
  }
  const { data: message } = await admin
    .from("cf_comm_messages")
    .select("id, status, workspace_id")
    .eq("workspace_id", workspaceId)
    .eq("provider_message_id", providerMessageId)
    .maybeSingle();
  if (!message) return false;

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = { status, updated_at: nowIso };
  if (status === "delivered") patch["delivered_at"] = nowIso;
  if (status === "opened") patch["opened_at"] = nowIso;
  if (status === "clicked") patch["clicked_at"] = nowIso;
  await admin.from("cf_comm_messages").update(patch).eq("id", message.id);
  await admin.from("cf_comm_events").insert({
    workspace_id: workspaceId,
    message_id: message.id,
    provider_key: providerKey,
    event_type: eventType,
    provider_event_id: providerEventId,
    payload,
  });
  return true;
}

export async function handleCommWebhook(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const workspaceId = url.searchParams.get("workspace") ?? "";
  const providerKey = url.searchParams.get("provider") ?? "";
  if (!workspaceId || !providerKey) {
    return jsonResponse(req, { data: null, error: "Workspace ou provedor não informado." }, 400);
  }
  const admin = await createAdminClient();
  const row = await loadProviderRow(admin, workspaceId, providerKey);
  if (!row) return jsonResponse(req, { data: null, error: "Provedor não configurado." }, 404);
  const creds = await openProviderCredentials(row);
  const rawBody = await req.text();
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(rawBody || "{}") as Record<string, unknown>;
  } catch {
    payload = {};
  }

  // Validação de assinatura quando o provedor oferece.
  if (providerKey === "whatsapp_cloud") {
    const appSecret = String(creds["app_secret"] ?? "");
    if (appSecret) {
      const signature = req.headers.get("x-hub-signature-256") ?? "";
      const expected = await (async () => {
        const key = await crypto.subtle.importKey(
          "raw",
          new TextEncoder().encode(appSecret),
          { name: "HMAC", hash: "SHA-256" },
          false,
          ["sign"],
        );
        const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
        return `sha256=${Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
      })();
      if (signature !== expected) {
        return jsonResponse(req, { data: null, error: "Assinatura inválida." }, 401);
      }
    }
  }

  if (providerKey === "sms_twilio" || providerKey === "voice_twilio") {
    const entries = Array.from(new URLSearchParams(rawBody).entries());
    const form = Object.fromEntries(entries);
    const messageSid = String(form["MessageSid"] ?? form["CallSid"] ?? "");
    const status = mapTwilioStatus(String(form["MessageStatus"] ?? form["CallStatus"] ?? "sent"));
    if (messageSid) {
      await applyStatus({
        admin,
        workspaceId,
        providerKey,
        providerMessageId: messageSid,
        status,
        eventType: `twilio.${String(form["MessageStatus"] ?? form["CallStatus"] ?? "")}`,
        providerEventId: `${messageSid}:${String(form["MessageStatus"] ?? form["CallStatus"] ?? "")}`,
        payload: form,
      });
    }
    return jsonResponse(req, { data: { received: true }, error: null });
  }

  if (providerKey === "email_sendgrid") {
    const events = Array.isArray(payload) ? (payload as Array<Record<string, unknown>>) : [payload];
    const { recordEmailDeliveryEvent } = await import("../advanced/email-events.server");
    for (const ev of events) {
      const msgId = String(ev["sg_message_id"] ?? "").split(".")[0] ?? "";
      if (!msgId) continue;
      const eventType = String(ev["event"] ?? "");
      await applyStatus({
        admin,
        workspaceId,
        providerKey,
        providerMessageId: msgId,
        status: mapSendgridEvent(eventType),
        eventType: `sendgrid.${eventType}`,
        providerEventId: String(ev["sg_event_id"] ?? ""),
        payload: ev,
      });
      // Etapa 61 — registra o evento de entrega confirmado pelo provedor.
      await recordEmailDeliveryEvent(admin, {
        workspaceId,
        providerKey,
        providerMessageId: msgId,
        eventType: eventType || "unknown",
        recipient: String(ev["email"] ?? ""),
        occurredAt: ev["timestamp"] ? new Date(Number(ev["timestamp"]) * 1000).toISOString() : undefined,
        raw: ev,
      }).catch(() => undefined);
    }
    return jsonResponse(req, { data: { received: true }, error: null });
  }

  if (providerKey === "email_resend") {
    const type = String(payload["type"] ?? "");
    const data = (payload["data"] ?? {}) as Record<string, unknown>;
    const msgId = String(data["email_id"] ?? "");
    if (msgId) {
      await applyStatus({
        admin,
        workspaceId,
        providerKey,
        providerMessageId: msgId,
        status: mapResendEvent(type),
        eventType: type,
        providerEventId: String(payload["id"] ?? `${msgId}:${type}`),
        payload,
      });
      // Etapa 61 — evento de entrega confirmado pelo Resend.
      const { recordEmailDeliveryEvent } = await import("../advanced/email-events.server");
      const toList = Array.isArray(data["to"]) ? (data["to"] as unknown[]).map(String) : [];
      await recordEmailDeliveryEvent(admin, {
        workspaceId,
        providerKey,
        providerMessageId: msgId,
        eventType: type.replace(/^email\./, "") || "unknown",
        recipient: toList[0] ?? "",
        occurredAt: payload["created_at"] ? String(payload["created_at"]) : undefined,
        raw: payload,
      }).catch(() => undefined);
    }
    return jsonResponse(req, { data: { received: true }, error: null });
  }

  if (providerKey === "whatsapp_cloud") {
    const entries = (payload["entry"] ?? []) as Array<Record<string, unknown>>;
    for (const entry of entries) {
      const changes = (entry["changes"] ?? []) as Array<Record<string, unknown>>;
      for (const change of changes) {
        const value = (change["value"] ?? {}) as Record<string, unknown>;
        const statuses = (value["statuses"] ?? []) as Array<Record<string, unknown>>;
        for (const st of statuses) {
          const id = String(st["id"] ?? "");
          if (!id) continue;
          await applyStatus({
            admin,
            workspaceId,
            providerKey,
            providerMessageId: id,
            status: mapMetaStatus(String(st["status"] ?? "")),
            eventType: `meta.${String(st["status"] ?? "")}`,
            providerEventId: `${id}:${String(st["status"] ?? "")}:${String(st["timestamp"] ?? "")}`,
            payload: st,
          });
        }
        // Mensagens recebidas do cliente: registra como inbound e aplica opt-out por palavra-chave.
        const messages = (value["messages"] ?? []) as Array<Record<string, unknown>>;
        for (const msg of messages) {
          const from = String(msg["from"] ?? "");
          const text = String((msg["text"] as Record<string, unknown> | undefined)?.["body"] ?? "");
          if (!from) continue;
          await admin.from("cf_comm_messages").insert({
            workspace_id: workspaceId,
            channel: "whatsapp",
            provider_key: providerKey,
            direction: "inbound",
            recipient: from,
            body: text.slice(0, 4000),
            status: "delivered",
            event_type: "inbound_reply",
            provider_message_id: String(msg["id"] ?? ""),
            metadata: { raw: msg },
          });
          if (/^\s*(parar|sair|descadastrar|cancelar|stop)\b/i.test(text)) {
            await admin.from("cf_comm_consents").upsert(
              {
                workspace_id: workspaceId,
                channel: "whatsapp",
                recipient: `+${from.replace(/\D/g, "")}`,
                status: "opted_out",
                source: "inbound_keyword",
                reason: text.slice(0, 200),
                updated_at: new Date().toISOString(),
              },
              { onConflict: "workspace_id,channel,recipient" },
            );
          }
        }
      }
    }
    return jsonResponse(req, { data: { received: true }, error: null });
  }

  return jsonResponse(req, { data: { received: true }, error: null });
}
