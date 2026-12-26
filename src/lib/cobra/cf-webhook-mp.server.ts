import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { verifyMercadoPagoSignature } from "./crypto.server";
import {
  loadMercadoPagoCredentials,
  sendPaymentConfirmedWhatsAppOnce,
  verifyAndSyncChargePayment,
} from "./mercadopago.server";
import { createAdminClient } from "./supabase.server";

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== "POST") {
    return jsonResponse(req, { data: null, error: "Método não permitido." }, 405);
  }

  try {
    const url = new URL(req.url);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const dataObj = (body.data ?? {}) as Record<string, unknown>;
    const dataId = String(
      dataObj.id ?? url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? "",
    ).trim();

    if (!dataId) {
      return jsonResponse(req, { data: { ignored: true, reason: "no_data_id" }, error: null }, 200);
    }

    const admin = await createAdminClient();
    // Etapa 36 — monitoramento de webhooks recebidos (Central de Saúde).
    const { recordInboundWebhook } = await import("./advanced/webhook-inbound.server");
    const mpEventType = String(body.type ?? body.action ?? body.topic ?? "payment");
    await recordInboundWebhook(admin, {
      provider: "mercadopago",
      eventId: dataId,
      eventType: mpEventType,
      status: "received",
      payload: { type: mpEventType },
    });

    // ETAPA 2 — pagamentos de assinatura de plano (reutiliza o mesmo webhook)
    const { processSubscriptionWebhook } = await import("./subscription-webhook.server");
    const subResult = await processSubscriptionWebhook({
      admin,
      dataId,
      xSignature: req.headers.get("x-signature"),
      xRequestId: req.headers.get("x-request-id"),
    }).catch(() => ({ handled: false as const }));
    if (subResult.handled) {
      // Etapa 32 — assinatura inválida nunca pode responder 200 como se tivesse sido processada.
      if (subResult.reason === "invalid_signature" || subResult.reason === "missing_webhook_secret") {
        await recordInboundWebhook(admin, {
          provider: "mercadopago",
          eventId: dataId,
          eventType: mpEventType,
          status: "rejected",
          signatureValid: false,
          error: "Assinatura de webhook inválida (assinatura de plano).",
        });
        return jsonResponse(req, { data: null, error: "Assinatura de webhook inválida." }, 401);
      }
      await recordInboundWebhook(admin, {
        provider: "mercadopago",
        eventId: dataId,
        eventType: mpEventType,
        status: "processed",
        signatureValid: true,
      });
      return jsonResponse(req, { data: { processed: true, scope: "subscription", ...subResult }, error: null });
    }

    // Compra pública de plano (antes da criação da conta)
    const { processPublicPurchaseWebhook } = await import("./public-plan-checkout.server");
    const purchaseResult = await processPublicPurchaseWebhook({
      admin,
      dataId,
      xSignature: req.headers.get("x-signature"),
      xRequestId: req.headers.get("x-request-id"),
    }).catch(() => ({ handled: false as const }));
    if (purchaseResult.handled) {
      if (purchaseResult.reason === "invalid_signature" || purchaseResult.reason === "missing_webhook_secret") {
        await recordInboundWebhook(admin, {
          provider: "mercadopago",
          eventId: dataId,
          eventType: mpEventType,
          status: "rejected",
          signatureValid: false,
          error: "Assinatura de webhook inválida (compra pública).",
        });
        return jsonResponse(req, { data: null, error: "Assinatura de webhook inválida." }, 401);
      }
      await recordInboundWebhook(admin, {
        provider: "mercadopago",
        eventId: dataId,
        eventType: mpEventType,
        status: "processed",
        signatureValid: true,
      });
      return jsonResponse(req, { data: { processed: true, scope: "plan_purchase", ...purchaseResult }, error: null });
    }

    const { data: charge } = await admin
      .from("cf_charges")
      .select("*, cf_clients(id, name, phone_sanitized)")
      .eq("mp_payment_id", dataId)
      .maybeSingle();

    if (!charge) {
      await recordInboundWebhook(admin, {
        provider: "mercadopago",
        eventId: dataId,
        eventType: mpEventType,
        status: "rejected",
        error: "Cobrança não encontrada para o pagamento informado.",
      });
      return jsonResponse(
        req,
        { data: { ignored: true, reason: "charge_not_found" }, error: null },
        200,
      );
    }

    const creds = await loadMercadoPagoCredentials(admin, String(charge.workspace_id));
    if (!creds) {
      await recordInboundWebhook(admin, {
        workspaceId: String(charge.workspace_id),
        provider: "mercadopago",
        eventId: dataId,
        eventType: mpEventType,
        status: "failed",
        error: "Credenciais Mercado Pago ausentes.",
      });
      return jsonResponse(req, { data: null, error: "Credenciais Mercado Pago ausentes." }, 400);
    }

    // Se Webhook Secret estiver configurado no Painel Admin, valida assinatura HMAC-SHA256
    if (!creds.webhookSecret) {
      await recordInboundWebhook(admin, {
        workspaceId: String(charge.workspace_id),
        provider: "mercadopago",
        eventId: dataId,
        eventType: mpEventType,
        status: "rejected",
        error: "Webhook Secret não configurado.",
      });
      return jsonResponse(req, { data: null, error: "Webhook não autorizado." }, 401);
    }
    {
      const validSig = await verifyMercadoPagoSignature({
        xSignature: req.headers.get("x-signature"),
        xRequestId: req.headers.get("x-request-id"),
        dataId,
        webhookSecret: creds.webhookSecret,
      });
      if (!validSig) {
        await recordInboundWebhook(admin, {
          workspaceId: String(charge.workspace_id),
          provider: "mercadopago",
          eventId: dataId,
          eventType: mpEventType,
          status: "rejected",
          signatureValid: false,
          error: "Assinatura de webhook inválida.",
        });
        return jsonResponse(req, { data: null, error: "Assinatura de webhook inválida." }, 401);
      }
    }

    // Reconsulta oficial GET /v1/payments/{id} + validação financeira + RPC FOR UPDATE
    let synced: Awaited<ReturnType<typeof verifyAndSyncChargePayment>>;
    try {
      synced = await verifyAndSyncChargePayment({
        admin,
        workspaceId: String(charge.workspace_id),
        charge,
        accessToken: creds.accessToken,
        source: "webhook",
      });
    } catch (verifyErr) {
      // Etapa 44 — divergência de valor/moeda/recebedor/referência nunca confirma o pagamento.
      // Registra como rejeitado e responde 200 para evitar tempestade de retentativas do MP.
      const message = verifyErr instanceof Error ? verifyErr.message : "Falha na validação do pagamento.";
      await recordInboundWebhook(admin, {
        workspaceId: String(charge.workspace_id),
        provider: "mercadopago",
        eventId: dataId,
        eventType: mpEventType,
        status: "rejected",
        signatureValid: true,
        error: message,
      });
      return jsonResponse(
        req,
        { data: { processed: false, reason: "validation_failed", detail: message }, error: null },
        200,
      );
    }

    // Fase 52 — webhook recebido encerra a fila de conciliação da cobrança (origem registrada).
    try {
      const { markReconciliationClosed, recordFinancialEvent } = await import("./advanced/pix-robustez.server");
      await markReconciliationClosed(admin, String(charge.id), synced.transitionedToPaid ? "confirmed" : "closed", {
        confirmed_source: "webhook",
        confirmed_at: synced.transitionedToPaid ? new Date().toISOString() : undefined,
        last_mp_status: synced.mpStatus,
        last_mp_status_detail: synced.mpStatusDetail,
        locked_by: "",
        locked_until: null,
      });
      await recordFinancialEvent(admin, {
        workspaceId: String(charge.workspace_id),
        chargeId: String(charge.id),
        mpPaymentId: dataId,
        eventType: synced.transitionedToPaid ? "payment_confirmed_by_webhook" : "webhook_processed",
        source: "webhook",
        amountCents: Number(charge.amount_cents ?? 0),
        previousStatus: String(charge.status ?? ""),
        newStatus: synced.transitionedToPaid ? "paid" : String(charge.status ?? ""),
        details: { mp_status: synced.mpStatus },
      });
    } catch {
      // registro best-effort
    }

    // Dispara comprovante automático no WhatsApp de forma atômica (no máximo 1 vez por cobrança)
    if (synced.transitionedToPaid) {
      await sendPaymentConfirmedWhatsAppOnce(
        admin,
        String(charge.workspace_id),
        charge,
        new URL(req.url).origin,
      );
      // Fases 55–56 — emissão fiscal automática (se habilitada) e integrações conectadas.
      try {
        const { afterPaymentConfirmed } = await import("./advanced/payment-hooks.server");
        await afterPaymentConfirmed({
          admin,
          workspaceId: String(charge.workspace_id),
          chargeId: String(charge.id),
          amountCents: Number(charge.amount_cents ?? 0),
          chargeCode: String(charge.charge_code ?? ""),
        });
      } catch {
        // ganchos nunca bloqueiam o webhook
      }
      // ETAPA 4 — webhooks assinados da empresa (charge.paid / payment.confirmed)
      try {
        const { dispatchWorkspaceWebhook } = await import("./advanced/webhooks.server");
        const payload = {
          charge_id: charge.id,
          charge_code: charge.charge_code,
          amount_cents: charge.amount_cents,
          paid_at: new Date().toISOString(),
          client_id: charge.client_id,
        };
        await dispatchWorkspaceWebhook({
          admin,
          workspaceId: String(charge.workspace_id),
          event: "charge.paid",
          dedupeKey: `charge.paid:${charge.id}`,
          data: payload,
        });
        await dispatchWorkspaceWebhook({
          admin,
          workspaceId: String(charge.workspace_id),
          event: "payment.confirmed",
          dedupeKey: `payment.confirmed:${charge.id}`,
          data: payload,
        });
      } catch {
        // falha de webhook nunca bloqueia a confirmação do pagamento
      }
    }

    // Etapa 60 — pagamento recusado/cancelado no provedor gera evento de saída (sem alterar valores).
    if (!synced.transitionedToPaid && ["rejected", "cancelled", "cancelled_by_user"].includes(String(synced.mpStatus ?? "").toLowerCase())) {
      try {
        const payload = {
          id: String(charge.id),
          charge_id: String(charge.id),
          charge_code: String(charge.charge_code ?? ""),
          mp_status: synced.mpStatus,
          mp_status_detail: synced.mpStatusDetail,
        };
        const { dispatchWorkspaceWebhook } = await import("./advanced/webhooks.server");
        await dispatchWorkspaceWebhook({
          admin,
          workspaceId: String(charge.workspace_id),
          event: "payment.rejected",
          dedupeKey: `payment.rejected:${String(charge.id)}:${String(synced.mpStatus)}`,
          data: payload,
        });
      } catch {
        // best-effort
      }
    }

    await recordInboundWebhook(admin, {
      workspaceId: String(charge.workspace_id),
      provider: "mercadopago",
      eventId: dataId,
      eventType: mpEventType,
      status: "processed",
      signatureValid: true,
    });
    return jsonResponse(req, { data: { processed: true }, error: null });
  } catch (err) {
    // Etapa 47 — auditoria: webhook nunca expõe detalhe técnico/segredo na resposta.
    const { sanitizeErrorText } = await import("./advanced/health-utils");
    return jsonResponse(
      req,
      {
        data: null,
        error: sanitizeErrorText(err instanceof Error ? err.message : "Erro ao processar webhook."),
      },
      500,
    );
  }
}
