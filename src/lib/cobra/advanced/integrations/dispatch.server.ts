import type { SupabaseClient } from "@supabase/supabase-js";
import { openIntegration } from "../../integration-secrets.server";
import { sanitizeErrorText } from "../health-utils";

/**
 * Fase 56 — Despacho de eventos para integrações conectadas (n8n, Make, Zapier, Slack,
 * Telegram, CRM, Google Sheets/Calendar). Registra cada tentativa em cf_integration_events
 * com idempotência por dedupe_key e nunca lança exceção para o chamador.
 */

interface ConnRow {
  id: string;
  provider: string;
  config: Record<string, unknown> | null;
  credentials_ciphertext: string;
  is_active: boolean;
  events?: string[] | null;
}

async function credsOf(sealed: string): Promise<Record<string, string>> {
  if (!sealed) return {};
  try {
    return JSON.parse(await openIntegration(sealed)) as Record<string, string>;
  } catch {
    return {};
  }
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<{ ok: boolean; status: number; text: string }> {
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });
    const text = await resp.text();
    return { ok: resp.ok, status: resp.status, text: text.slice(0, 500) };
  } catch (err) {
    return { ok: false, status: 0, text: sanitizeErrorText(err instanceof Error ? err.message : "Falha de rede") };
  }
}

const EVENT_LABEL: Record<string, string> = {
  "client.created": "Cliente criado",
  "charge.created": "Cobrança criada",
  "pix.issued": "PIX emitido",
  "payment.confirmed": "Pagamento confirmado",
  "payment.overdue": "Pagamento atrasado",
  "payment.refunded": "Estorno",
  "contract.created": "Contrato criado",
  "subscription.cancelled": "Assinatura cancelada",
  "fiscal.issued": "Nota fiscal emitida",
  "integration.failed": "Falha de integração",
  "bank.divergence": "Divergência bancária",
  "psp.unavailable": "PSP indisponível",
  "cron.failed": "Falha crítica do cron",
};

export async function dispatchIntegrationEvent(
  admin: SupabaseClient,
  workspaceId: string,
  event: string,
  payload: Record<string, unknown>,
  onlyProvider?: string,
): Promise<{ delivered: number; failed: number; skipped: number }> {
  let q = admin
    .from("cf_integration_connections")
    .select("id, provider, config, credentials_ciphertext, is_active, events")
    .eq("workspace_id", workspaceId)
    .eq("is_active", true);
  if (onlyProvider) q = q.eq("provider", onlyProvider);
  const { data } = await q;
  const conns = (data ?? []) as unknown as ConnRow[];
  let delivered = 0;
  let failed = 0;
  let skipped = 0;
  for (const conn of conns) {
    const config = (conn.config ?? {}) as Record<string, unknown>;
    const columnEvents = Array.isArray(conn.events) ? conn.events.map(String) : [];
    const configEvents = Array.isArray(config["events"]) ? (config["events"] as unknown[]).map(String) : [];
    const events = columnEvents.length > 0 ? columnEvents : configEvents;
    if (events.length > 0 && !events.includes(event) && !events.includes("*")) {
      skipped += 1;
      continue;
    }
    const creds = await credsOf(conn.credentials_ciphertext);
    const started = Date.now();
    let ok = false;
    let error = "";
    let response: Record<string, unknown> = {};
    if (["n8n", "make", "zapier"].includes(conn.provider)) {
      const url = String(config["url"] ?? "");
      if (!url) {
        skipped += 1;
        continue;
      }
      const r = await post(url, creds.secret ? { "X-CF-Secret": creds.secret } : {}, {
        event,
        workspace_id: workspaceId,
        sent_at: new Date().toISOString(),
        data: payload,
      });
      ok = r.ok;
      error = ok ? "" : r.text;
      response = { status: r.status };
    } else if (conn.provider === "slack") {
      const channel = String(config["channel"] ?? "");
      const r = await post(
        "https://slack.com/api/chat.postMessage",
        { Authorization: `Bearer ${creds.bot_token ?? ""}` },
        { channel, text: `*${EVENT_LABEL[event] ?? event}* — ${JSON.stringify(payload).slice(0, 400)}` },
      );
      ok = r.ok && r.text.includes('"ok":true');
      error = ok ? "" : r.text;
    } else if (conn.provider === "telegram") {
      const chatId = String(config["chat_id"] ?? "");
      const r = await post(`https://api.telegram.org/bot${creds.bot_token ?? ""}/sendMessage`, {}, {
        chat_id: chatId,
        text: `${EVENT_LABEL[event] ?? event}\n${JSON.stringify(payload).slice(0, 400)}`,
      });
      ok = r.ok;
      error = ok ? "" : r.text;
    } else if (conn.provider === "google_sheets") {
      const sheetId = String(config["spreadsheet_id"] ?? "");
      const range = String(config["range"] ?? "Eventos!A:F");
      if (!creds.access_token || !sheetId) {
        skipped += 1;
        continue;
      }
      const r = await post(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED`,
        { Authorization: `Bearer ${creds.access_token}` },
        { values: [[new Date().toISOString(), event, JSON.stringify(payload).slice(0, 500)]] },
      );
      ok = r.ok;
      error = ok ? "" : r.text;
    } else {
      skipped += 1;
      continue;
    }
    const duration = Date.now() - started;
    const dedupe = `${event}:${String(payload["id"] ?? payload["charge_id"] ?? payload["client_id"] ?? "")}:${conn.id}`;
    await admin.from("cf_integration_events").insert({
      workspace_id: workspaceId,
      connection_id: conn.id,
      provider: conn.provider,
      event,
      direction: "out",
      status: ok ? "processed" : "failed",
      dedupe_key: dedupe,
      payload,
      response,
      attempts: 1,
      error: error.slice(0, 400),
      duration_ms: duration,
      processed_at: ok ? new Date().toISOString() : null,
    });
    if (ok) delivered += 1;
    else failed += 1;
  }
  return { delivered, failed, skipped };
}
