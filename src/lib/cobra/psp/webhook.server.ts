/**
 * Fase 54 — Webhooks multi-PSP padronizados: validação de assinatura, idempotência,
 * proteção contra replay, consulta complementar ao provedor e registro de eventos.
 */
import { jsonResponse } from "../cors.server";
import { createAdminClient } from "../supabase.server";
import { PSP_ADAPTERS } from "./adapters.server";
import { loadPspRow, openPspCredentials, recordSplitTransfers } from "./service.server";
import type { PaymentMethod } from "./types";

async function hmacHex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function extractEventInfo(pspKey: string, payload: Record<string, unknown>): { eventId: string; eventType: string; pspChargeId: string } {
  if (pspKey === "mercadopago") {
    const data = (payload["data"] ?? {}) as Record<string, unknown>;
    const id = String(data["id"] ?? payload["id"] ?? "");
    return { eventId: String(payload["id"] ?? `${id}:${payload["action"] ?? ""}`), eventType: String(payload["action"] ?? payload["type"] ?? ""), pspChargeId: id };
  }
  if (pspKey === "asaas") {
    const payment = (payload["payment"] ?? {}) as Record<string, unknown>;
    return { eventId: String(payload["id"] ?? ""), eventType: String(payload["event"] ?? ""), pspChargeId: String(payment["id"] ?? "") };
  }
  if (pspKey === "efi") {
    const pix = (payload["pix"] ?? []) as Array<Record<string, unknown>>;
    return { eventId: String(payload["id"] ?? ""), eventType: String(payload["evento"] ?? ""), pspChargeId: String(pix[0]?.["txid"] ?? "") };
  }
  if (pspKey === "pagbank") {
    const charges = (payload["charges"] ?? []) as Array<Record<string, unknown>>;
    return { eventId: String(payload["id"] ?? ""), eventType: String(payload["event"] ?? ""), pspChargeId: String(charges[0]?.["id"] ?? payload["id"] ?? "") };
  }
  if (pspKey === "pagarme") {
    const data = (payload["data"] ?? {}) as Record<string, unknown>;
    return {
      eventId: String(payload["id"] ?? `${String(payload["type"] ?? "")}:${String(data["id"] ?? "")}`),
      eventType: String(payload["type"] ?? ""),
      pspChargeId: String(data["id"] ?? ""),
    };
  }
  if (pspKey === "stripe") {
    const data = (payload["data"] ?? {}) as Record<string, unknown>;
    const object = (data["object"] ?? {}) as Record<string, unknown>;
    return {
      eventId: String(payload["id"] ?? ""),
      eventType: String(payload["type"] ?? ""),
      pspChargeId: String(object["id"] ?? ""),
    };
  }
  return { eventId: String(payload["id"] ?? ""), eventType: String(payload["event"] ?? ""), pspChargeId: "" };
}

export async function handlePspWebhook(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const workspaceId = url.searchParams.get("workspace") ?? "";
  const pspKey = url.searchParams.get("psp") ?? "";
  if (!workspaceId || !pspKey) {
    return jsonResponse(req, { data: null, error: "Workspace ou PSP não informado." }, 400);
  }
  const admin = await createAdminClient();
  const row = await loadPspRow(admin, workspaceId, pspKey);
  if (!row) return jsonResponse(req, { data: null, error: "PSP não configurado para esta empresa." }, 404);

  const rawBody = await req.text();
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(rawBody || "{}") as Record<string, unknown>;
  } catch {
    payload = {};
  }

  // Validação de assinatura (quando o PSP oferece segredo configurado).
  const creds = await openPspCredentials(row);
  const secret = String(creds["webhook_secret"] ?? "");
  let signatureValid = true;
  if (secret) {
    const provided =
      req.headers.get("x-signature") ??
      req.headers.get("asaas-access-token") ??
      req.headers.get("x-pagbank-signature") ??
      req.headers.get("x-hub-signature-256")?.replace(/^sha256=/i, "") ??
      req.headers.get("x-hub-signature")?.replace(/^sha1=/i, "") ??
      "";
    const expected = await hmacHex(secret, rawBody);
    signatureValid = provided === expected || provided === secret;
    if (!signatureValid) {
      await admin.from("cf_psp_webhook_events").insert({
        workspace_id: workspaceId,
        psp_key: pspKey,
        event_id: "",
        event_type: "invalid_signature",
        signature_valid: false,
        processed: false,
        process_error: "Assinatura inválida.",
        payload,
      });
      return jsonResponse(req, { data: null, error: "Assinatura inválida." }, 401);
    }
  }

  const info = extractEventInfo(pspKey, payload);
  if (info.eventId) {
    const { data: existing } = await admin
      .from("cf_psp_webhook_events")
      .select("id, processed")
      .eq("psp_key", pspKey)
      .eq("event_id", info.eventId)
      .maybeSingle();
    if (existing?.processed) {
      return jsonResponse(req, { data: { received: true, duplicate: true }, error: null });
    }
  }

  const { data: eventRow } = await admin
    .from("cf_psp_webhook_events")
    .insert({
      workspace_id: workspaceId,
      psp_key: pspKey,
      event_id: info.eventId,
      event_type: info.eventType,
      signature_valid: signatureValid,
      processed: false,
      payload,
    })
    .select("id")
    .maybeSingle();

  try {
    const adapter = PSP_ADAPTERS[pspKey];
    if (!adapter) throw new Error("Adaptador não implementado.");
    // Consulta complementar ao provedor: nunca confirma pagamento apenas pelo webhook.
    const snapshot = info.pspChargeId
      ? await adapter.getPayment(info.pspChargeId, creds, {})
      : null;
    if (!snapshot) throw new Error("Não foi possível confirmar o evento junto ao PSP.");

    const { data: record } = await admin
      .from("cf_psp_charges")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("psp_key", pspKey)
      .eq("psp_charge_id", info.pspChargeId)
      .maybeSingle();

    if (record) {
      const nowIso = new Date().toISOString();
      await admin
        .from("cf_psp_charges")
        .update({
          status: snapshot.status,
          fee_cents: snapshot.feeCents ?? record.fee_cents,
          net_amount_cents: snapshot.netAmountCents ?? record.net_amount_cents,
          fee_source: snapshot.feeCents !== undefined ? "psp" : record.fee_source,
          paid_at: snapshot.paidAt ?? record.paid_at,
          settled_at: snapshot.settledAt ?? record.settled_at,
          updated_at: nowIso,
        })
        .eq("id", record.id);

      if (snapshot.status === "paid") {
        await admin
          .from("cf_charges")
          .update({ status: "paid", paid_at: snapshot.paidAt ?? nowIso, updated_at: nowIso })
          .eq("id", String(record.charge_id))
          .eq("workspace_id", workspaceId)
          .neq("status", "paid");
        await recordSplitTransfers({
          admin,
          workspaceId,
          chargeId: String(record.charge_id),
          pspChargeRecordId: String(record.id),
          pspKey,
          method: String(record.method) as PaymentMethod,
          amountCents: Number(record.amount_cents ?? 0),
          nativeSplit: ["asaas", "pagbank"].includes(pspKey),
        });
      }
    }

    if (eventRow?.id) {
      await admin
        .from("cf_psp_webhook_events")
        .update({ processed: true, processed_at: new Date().toISOString() })
        .eq("id", eventRow.id);
    }
    return jsonResponse(req, { data: { received: true, status: snapshot.status }, error: null });
  } catch (err) {
    if (eventRow?.id) {
      await admin
        .from("cf_psp_webhook_events")
        .update({ process_error: err instanceof Error ? err.message.slice(0, 400) : "Erro ao processar." })
        .eq("id", eventRow.id);
    }
    return jsonResponse(req, { data: { received: true, processed: false }, error: null });
  }
}
