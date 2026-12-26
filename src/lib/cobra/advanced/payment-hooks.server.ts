import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Fases 55 e 56 — Ganchos executados após a confirmação de pagamento.
 * 1. Emissão fiscal automática (somente se a empresa habilitou e a regra fiscal permitir).
 * 2. Despacho do evento payment.confirmed para as integrações conectadas (n8n, Make, Zapier, Slack, Telegram, Sheets).
 * Nunca lança exceção: falha em integração não pode bloquear a confirmação do pagamento.
 */
export async function afterPaymentConfirmed(params: {
  admin: SupabaseClient;
  workspaceId: string;
  userId?: string | null;
  chargeId: string;
  paymentId?: string | null;
  amountCents?: number;
  chargeCode?: string;
}): Promise<{ fiscal: { issued: boolean; reason: string }; integrations: { delivered: number; failed: number } }> {
  const { admin, workspaceId, userId, chargeId, paymentId, amountCents, chargeCode } = params;
  let fiscal = { issued: false, reason: "não executado" };
  let integrations = { delivered: 0, failed: 0 };
  try {
    const { maybeAutoIssueFiscal } = await import("./fiscal/server");
    fiscal = await maybeAutoIssueFiscal(admin, workspaceId, userId ?? null, chargeId, paymentId ?? null);
  } catch (err) {
    fiscal = { issued: false, reason: err instanceof Error ? err.message : "Falha na emissão fiscal." };
  }
  try {
    const { dispatchIntegrationEvent } = await import("./integrations/dispatch.server");
    const res = await dispatchIntegrationEvent(admin, workspaceId, "payment.confirmed", {
      id: chargeId,
      charge_id: chargeId,
      charge_code: chargeCode ?? "",
      payment_id: paymentId ?? null,
      amount_cents: amountCents ?? 0,
      confirmed_at: new Date().toISOString(),
    });
    integrations = { delivered: res.delivered, failed: res.failed };
  } catch {
    // best-effort
  }
  return { fiscal, integrations };
}
