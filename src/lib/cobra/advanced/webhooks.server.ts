import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, sha256Hex } from "../crypto.server";

const MAX_ATTEMPTS = 4;

/**
 * Enfileira e tenta entregar um evento para os webhooks ativos da empresa.
 * - Assinatura HMAC-like: X-CF-Signature = sha256(secret + "." + body)
 * - Deduplicação por (webhook_id, dedupe_key) — protege contra repetição de eventos
 * - Tentativas controladas com backoff; histórico em cf_webhook_deliveries
 */
export async function dispatchWorkspaceWebhook(params: {
  admin: SupabaseClient;
  workspaceId: string;
  event: string;
  dedupeKey: string;
  data: Record<string, unknown>;
}): Promise<{ queued: number; delivered: number; failed: number }> {
  const { admin, workspaceId, event, dedupeKey, data } = params;
  const { data: hooks } = await admin
    .from("cf_webhooks")
    .select("id, url, secret_ciphertext, events, is_active")
    .eq("workspace_id", workspaceId)
    .eq("is_active", true)
    .limit(50);
  const targets = (hooks ?? []).filter((h) => {
    const events = Array.isArray(h.events) ? (h.events as string[]) : [];
    return events.includes(event) || events.includes("*");
  });
  let delivered = 0;
  let failed = 0;
  for (const hook of targets) {
    const { data: existing } = await admin
      .from("cf_webhook_deliveries")
      .select("id, status, attempts")
      .eq("webhook_id", hook.id)
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();
    if (existing && existing.status === "delivered") continue;

    const payload = {
      event,
      workspace_id: workspaceId,
      created_at: new Date().toISOString(),
      data,
    };
    const raw = JSON.stringify(payload);
    const secret = await decryptSecret(String(hook.secret_ciphertext ?? ""), "webhook-secret");
    const signature = await sha256Hex(`${secret}.${raw}`);

    let deliveryId = existing?.id as string | undefined;
    const attempts = Number(existing?.attempts ?? 0) + 1;
    if (!deliveryId) {
      const { data: inserted } = await admin
        .from("cf_webhook_deliveries")
        .insert({
          workspace_id: workspaceId,
          webhook_id: hook.id,
          event,
          dedupe_key: dedupeKey,
          payload,
          status: "pending",
          attempts: 0,
        })
        .select("id")
        .single();
      deliveryId = inserted?.id as string | undefined;
    }
    if (!deliveryId) continue;

    let statusCode = 0;
    let errorText = "";
    let responseBody = "";
    const startedAt = Date.now();
    try {
      const resp = await fetch(String(hook.url), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CF-Event": event,
          "X-CF-Signature": signature,
          "X-CF-Delivery": String(deliveryId),
        },
        body: raw,
        signal: AbortSignal.timeout(10_000),
      });
      statusCode = resp.status;
      responseBody = (await resp.text().catch(() => "")).slice(0, 300);
      if (!resp.ok) errorText = `HTTP ${resp.status}`;
    } catch (err) {
      errorText = err instanceof Error ? err.message : "Falha de rede";
    }
    const durationMs = Date.now() - startedAt;

    const ok = !errorText;
    if (ok) delivered += 1;
    else failed += 1;
    if (!ok) {
      const { recordOpsEvent } = await import("./ops.server");
      await recordOpsEvent(admin, {
        workspaceId,
        category: "webhook",
        severity: attempts >= MAX_ATTEMPTS ? "error" : "warn",
        source: "webhooks.dispatch",
        message: `Falha ao entregar ${event}: ${errorText || "erro desconhecido"}`,
        context: { event, delivery_id: deliveryId, attempts, status_code: statusCode },
        dedupeKey: `webhook_fail_${deliveryId}`,
      });
    }
    const nextAttempt =
      !ok && attempts < MAX_ATTEMPTS
        ? new Date(Date.now() + attempts * 5 * 60_000).toISOString()
        : null;
    await admin
      .from("cf_webhook_deliveries")
      .update({
        status: ok ? "delivered" : attempts >= MAX_ATTEMPTS ? "failed" : "pending",
        attempts,
        last_status_code: statusCode || null,
        last_error: errorText,
        response_body: responseBody,
        duration_ms: durationMs,
        next_attempt_at: nextAttempt,
        delivered_at: ok ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", deliveryId);
  }
  return { queued: targets.length, delivered, failed };
}

/**
 * Etapa 20 — Retentativa das entregas pendentes cujo next_attempt_at já venceu.
 * Mantém o mesmo payload, assinatura e contador de tentativas (máx. MAX_ATTEMPTS).
 */
export async function retryDueWebhookDeliveries(params: {
  admin: SupabaseClient;
  workspaceId: string;
  limit?: number;
}): Promise<{ retried: number; delivered: number; failed: number }> {
  const { admin, workspaceId } = params;
  const nowIso = new Date().toISOString();
  const { data: due } = await admin
    .from("cf_webhook_deliveries")
    .select("id, webhook_id, event, payload, attempts")
    .eq("workspace_id", workspaceId)
    .eq("status", "pending")
    .lte("next_attempt_at", nowIso)
    .order("next_attempt_at", { ascending: true })
    .limit(params.limit ?? 25);

  let retried = 0;
  let delivered = 0;
  let failed = 0;
  for (const delivery of due ?? []) {
    const attempts = Number(delivery.attempts ?? 0);
    if (attempts >= MAX_ATTEMPTS) continue;
    const { data: hook } = await admin
      .from("cf_webhooks")
      .select("id, url, secret_ciphertext, is_active")
      .eq("id", delivery.webhook_id)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!hook || !hook.is_active) continue;
    const raw = JSON.stringify(delivery.payload ?? {});
    const secret = await decryptSecret(String(hook.secret_ciphertext ?? ""), "webhook-secret");
    const signature = await sha256Hex(`${secret}.${raw}`);
    let statusCode = 0;
    let errorText = "";
    try {
      const resp = await fetch(String(hook.url), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CF-Event": String(delivery.event ?? ""),
          "X-CF-Signature": signature,
          "X-CF-Delivery": String(delivery.id),
        },
        body: raw,
        signal: AbortSignal.timeout(10_000),
      });
      statusCode = resp.status;
      if (!resp.ok) errorText = `HTTP ${resp.status}`;
    } catch (err) {
      errorText = err instanceof Error ? err.message : "Falha de rede";
    }
    const ok = !errorText;
    const nextAttempts = attempts + 1;
    retried += 1;
    if (ok) delivered += 1;
    else failed += 1;
    await admin
      .from("cf_webhook_deliveries")
      .update({
        status: ok ? "delivered" : nextAttempts >= MAX_ATTEMPTS ? "failed" : "pending",
        attempts: nextAttempts,
        last_status_code: statusCode || null,
        last_error: errorText,
        next_attempt_at:
          !ok && nextAttempts < MAX_ATTEMPTS
            ? new Date(Date.now() + nextAttempts * 5 * 60_000).toISOString()
            : null,
        delivered_at: ok ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", delivery.id);
  }
  return { retried, delivered, failed };
}
