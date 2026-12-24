import type { SupabaseClient } from "@supabase/supabase-js";
import { sanitizeErrorText } from "./health-utils";

/**
 * Etapa 36 — Registro dos webhooks RECEBIDOS (Mercado Pago, Evolution API etc.)
 * para a Central de Saúde. Best-effort: nunca interrompe o processamento do webhook.
 * A idempotência é garantida pelo índice único (provider, event_id) quando há event_id.
 */

export type InboundStatus = "received" | "processed" | "rejected" | "duplicate" | "failed";

export interface InboundInput {
  workspaceId?: string | null;
  provider: "mercadopago" | "evolution" | "unknown";
  eventId?: string;
  eventType?: string;
  status: InboundStatus;
  signatureValid?: boolean | null;
  error?: string;
  payload?: Record<string, unknown>;
}

export async function recordInboundWebhook(
  admin: SupabaseClient,
  input: InboundInput,
): Promise<void> {
  try {
    const eventId = String(input.eventId ?? "").slice(0, 160);
    const nowIso = new Date().toISOString();
    // Etapa 47 — auditoria: payload de webhook é gravado sem campos sensíveis.
    const safePayload = (() => {
      try {
        const raw = JSON.stringify(input.payload ?? {});
        return JSON.parse(
          raw.replace(
            /("(?:access_token|refresh_token|token|secret|webhook_secret|password|senha|api_key|apikey|authorization|x-signature|openai_key|client_secret)"\s*:\s*")[^"]*(")/gi,
            "$1[oculto]$2",
          ),
        ) as Record<string, unknown>;
      } catch {
        return {};
      }
    })();
    const base = {
      workspace_id: input.workspaceId ?? null,
      provider: input.provider,
      event_id: eventId,
      event_type: String(input.eventType ?? "").slice(0, 120),
      status: input.status,
      signature_valid: input.signatureValid ?? null,
      last_error: sanitizeErrorText(input.error ?? "", 300),
      payload: safePayload,
      updated_at: nowIso,
      ...(input.status === "processed" ? { processed_at: nowIso } : {}),
    };

    if (eventId) {
      const { data: existing } = await admin
        .from("cf_webhook_inbound_events")
        .select("id, status, attempts")
        .eq("provider", input.provider)
        .eq("event_id", eventId)
        .maybeSingle();
      if (existing) {
        const alreadyProcessed = existing.status === "processed";
        await admin
          .from("cf_webhook_inbound_events")
          .update({
            ...base,
            status: alreadyProcessed && input.status === "processed" ? "duplicate" : input.status,
            attempts: Number(existing.attempts ?? 0) + 1,
          })
          .eq("id", existing.id);
        return;
      }
    }
    await admin.from("cf_webhook_inbound_events").insert({ ...base, attempts: 1 });
  } catch {
    // Observabilidade best-effort.
  }
}
