import type { SupabaseClient } from "@supabase/supabase-js";
import { verifyMercadoPagoSignature } from "./crypto.server";
import { extractMercadoPagoError } from "./mercadopago.server";
import { loadPlatformMercadoPagoCredentials, mapMpStatusToPaymentStatus } from "./subscription.server";

/**
 * Processa webhook do Mercado Pago para pagamentos de ASSINATURA de plano.
 * Reconsulta o pagamento oficialmente, valida valor/moeda/recebedor/referência e
 * ativa o plano de forma idempotente (apenas quando status = approved).
 */
export async function processSubscriptionWebhook(params: {
  admin: SupabaseClient;
  dataId: string;
  xSignature: string | null;
  xRequestId: string | null;
  skipSignatureCheck?: boolean;
}): Promise<{ handled: boolean; reason?: string; status?: string }> {
  const { admin, dataId } = params;
  const { data: payment } = await admin
    .from("cf_subscription_payments")
    .select("*")
    .eq("mp_payment_id", dataId)
    .maybeSingle();
  if (!payment) return { handled: false, reason: "not_subscription_payment" };

  const creds = await loadPlatformMercadoPagoCredentials(admin);
  if (!creds) return { handled: true, reason: "missing_credentials" };

  // Etapa 44 — assinatura HMAC obrigatória (mesma regra do webhook de cobranças).
  if (!params.skipSignatureCheck) {
    if (!creds.webhookSecret) return { handled: true, reason: "missing_webhook_secret" };
    const valid = await verifyMercadoPagoSignature({
      xSignature: params.xSignature,
      xRequestId: params.xRequestId,
      dataId,
      webhookSecret: creds.webhookSecret,
    });
    if (!valid) return { handled: true, reason: "invalid_signature" };
  }

  const resp = await fetch(
    `https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${creds.accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    },
  );
  const mpData = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    return { handled: true, reason: extractMercadoPagoError(mpData) };
  }

  const mpStatus = String(mpData.status ?? "pending");
  const mpStatusDetail = String(mpData.status_detail ?? "");
  const mpAmountCents = Math.round(Number(mpData.transaction_amount ?? 0) * 100);
  const currency = String(mpData.currency_id ?? "BRL");
  const externalRef = String(mpData.external_reference ?? "");
  const collectorId = String(mpData.collector_id ?? "");

  if (currency !== "BRL") return { handled: true, reason: "invalid_currency" };
  // Etapa 44 — referência externa obrigatória e idêntica à registrada no pagamento.
  const expectedRef = String(payment.mp_external_reference ?? "");
  if (expectedRef && externalRef !== expectedRef) {
    return { handled: true, reason: "reference_mismatch" };
  }
  if (mpAmountCents !== Number(payment.amount_cents ?? 0)) {
    return { handled: true, reason: "amount_mismatch" };
  }
  // Etapa 44 — identidade do recebedor obrigatória (collector_id presente).
  if (!collectorId) return { handled: true, reason: "collector_missing" };
  if (creds.sourceWorkspaceId) {
    const { data: mpCred } = await admin
      .from("cf_mp_credentials")
      .select("mp_user_id")
      .eq("workspace_id", creds.sourceWorkspaceId)
      .maybeSingle();
    const expectedCollector = String(mpCred?.mp_user_id ?? "").trim();
    if (expectedCollector && collectorId !== expectedCollector) {
      return { handled: true, reason: "collector_mismatch" };
    }
  }

  const nextStatus = mapMpStatusToPaymentStatus(mpStatus);
  const alreadyApproved = String(payment.status ?? "") === "approved";
  // Validação final: pagamento já aprovado nunca é rebaixado nem reaplicado (idempotência).
  if (alreadyApproved) {
    return { handled: true, status: "approved" };
  }

  await admin
    .from("cf_subscription_payments")
    .update({
      status: nextStatus,
      mp_status_detail: mpStatusDetail,
      paid_at: nextStatus === "approved" ? (payment.paid_at ?? new Date().toISOString()) : payment.paid_at,
      updated_at: new Date().toISOString(),
    })
    .eq("id", payment.id);

  if (nextStatus !== "approved") {
    if (nextStatus === "refunded") {
      // Etapa 19/37 — estorno/chargeback/reembolso reverte a comissão da assinatura sem apagar o histórico.
      const { reverseCommissionForReference } = await import("./advanced/partner-commerce.server");
      const kind = /chargeback/i.test(mpStatusDetail) ? "chargeback" : "refund";
      await reverseCommissionForReference(admin, {
        referenceType: "subscription_payment",
        referenceId: String(payment.id),
        reason: `Pagamento de assinatura estornado no Mercado Pago (${mpStatusDetail || mpStatus})`,
        kind,
      }).catch(() => null);
      // Etapa 50 — estorno reverte a recompensa de indicação aplicada e a indicação originada.
      const { reverseRewardForPayment } = await import("./advanced/reward-apply.server");
      await reverseRewardForPayment(
        admin,
        String(payment.id),
        `Pagamento de assinatura estornado (${mpStatusDetail || mpStatus})`,
      ).catch(() => null);
      const { reverseReferralOnSubscriptionPayment } = await import("./advanced/campaigns.server");
      await reverseReferralOnSubscriptionPayment(admin, {
        paymentId: String(payment.id),
        reason: `Pagamento de assinatura estornado (${mpStatusDetail || mpStatus})`,
        refunded: true,
      }).catch(() => null);
    }
    if (nextStatus === "rejected" || nextStatus === "cancelled") {
      const { cancelCouponRedemption, logSubscriptionEvent } = await import("./commercial.server");
      await cancelCouponRedemption(admin, { paymentId: String(payment.id) }).catch(() => null);
      // Etapa 50 — pagamento não concluído devolve a recompensa reservada e cancela a indicação pendente.
      const { releaseRewardForPayment } = await import("./advanced/reward-apply.server");
      await releaseRewardForPayment(admin, String(payment.id)).catch(() => null);
      const { reverseReferralOnSubscriptionPayment } = await import("./advanced/campaigns.server");
      await reverseReferralOnSubscriptionPayment(admin, {
        paymentId: String(payment.id),
        reason: `Pagamento de assinatura não concluído (${mpStatusDetail || mpStatus})`,
        refunded: false,
      }).catch(() => null);
      await logSubscriptionEvent(admin, {
        workspaceId: String(payment.workspace_id),
        eventType: "payment_failed",
        toPlanSlug: String(payment.plan_slug ?? ""),
        amountCents: Number(payment.amount_cents ?? 0),
        metadata: { payment_id: payment.id, mp_status: mpStatus, detail: mpStatusDetail },
      }).catch(() => null);
      // Etapa 37 — pagamento cancelado/rejeitado com parceiro estorna comissão eventualmente já criada.
      if (payment.partner_id) {
        const { reverseCommissionForReference } = await import("./advanced/partner-commerce.server");
        await reverseCommissionForReference(admin, {
          referenceType: "subscription_payment",
          referenceId: String(payment.id),
          reason: `Pagamento de assinatura cancelado (${mpStatusDetail || mpStatus})`,
          kind: "cancellation",
        }).catch(() => null);
      }
    }
    return { handled: true, status: nextStatus };
  }

  // Ativação idempotente: só ativa se ainda não houver pagamento aprovado aplicado
  const { data: fresh } = await admin
    .from("cf_subscription_payments")
    .select("status,plan_id,plan_slug,billing_type,amount_cents,workspace_id")
    .eq("id", payment.id)
    .maybeSingle();
  if (!fresh || fresh.status !== "approved") return { handled: true, status: nextStatus };

  const now = new Date();
  const isLifetime = String(fresh.billing_type ?? "") === "lifetime";
  const nextDue = isLifetime ? null : new Date(now.getTime() + 30 * 86400000).toISOString();

  // Etapa 18 — proteção contra rebaixamento: Vitalício ativo nunca é substituído por plano mensal,
  // e plano pago superior ativo não é rebaixado por pagamento de plano inferior.
  const { data: currentSub } = await admin
    .from("cf_workspace_subscriptions")
    .select("status, billing_type, cf_platform_plans(slug)")
    .eq("workspace_id", fresh.workspace_id)
    .maybeSingle();
  const currentSlug = String(
    ((currentSub?.cf_platform_plans as { slug?: string } | null)?.slug ?? ""),
  );
  const { planRank, logSubscriptionEvent: logEvent } = await import("./commercial.server");
  const currentActive = currentSub?.status === "active";
  const currentIsLifetime = String(currentSub?.billing_type ?? "") === "lifetime";
  const wouldDowngrade =
    currentActive &&
    ((currentIsLifetime && !isLifetime) ||
      (!currentIsLifetime && planRank(currentSlug) > planRank(String(fresh.plan_slug ?? ""))));
  if (wouldDowngrade) {
    await logEvent(admin, {
      workspaceId: String(fresh.workspace_id),
      eventType: "payment_approved",
      fromPlanSlug: currentSlug,
      toPlanSlug: String(fresh.plan_slug ?? ""),
      amountCents: Number(fresh.amount_cents ?? 0),
      metadata: {
        payment_id: payment.id,
        mp_payment_id: dataId,
        skipped_activation: "downgrade_blocked",
      },
      actorUserId: payment.created_by ?? null,
    }).catch(() => null);
    return { handled: true, status: "approved", reason: "downgrade_blocked" };
  }

  const { error: subError } = await admin.from("cf_workspace_subscriptions").upsert(
    {
      workspace_id: fresh.workspace_id,
      plan_id: fresh.plan_id,
      status: "active",
      billing_type: String(fresh.billing_type ?? "monthly"),
      price_cents: Number(fresh.amount_cents ?? 0),
      starts_at: now.toISOString(),
      ends_at: isLifetime ? null : nextDue,
      next_due_at: nextDue,
      cancelled_at: null,
      mp_payment_id: dataId,
      mp_external_reference: externalRef,
      mp_status_detail: mpStatusDetail,
      last_payment_id: payment.id,
      updated_at: now.toISOString(),
    },
    { onConflict: "workspace_id" },
  );
  if (subError) return { handled: true, reason: "subscription_upsert_failed" };

  await admin.from("cf_platform_audit_logs").insert({
    actor_user_id: payment.created_by ?? null,
    action: "subscription.activated",
    details: {
      workspace_id: fresh.workspace_id,
      plan_slug: fresh.plan_slug,
      billing_type: fresh.billing_type,
      amount_cents: fresh.amount_cents,
      mp_payment_id: dataId,
    },
  });

  const { confirmCouponRedemption } = await import("./commercial.server");
  await confirmCouponRedemption(admin, { paymentId: String(payment.id) }).catch(() => null);
  // Etapa 50 — confirma o consumo da recompensa de indicação aplicada e aprova a indicação originada.
  const { consumeRewardForPayment } = await import("./advanced/reward-apply.server");
  await consumeRewardForPayment(admin, String(payment.id)).catch(() => null);
  const { approveReferralOnSubscriptionPayment } = await import("./advanced/campaigns.server");
  await approveReferralOnSubscriptionPayment(admin, {
    paymentId: String(payment.id),
    workspaceId: String(fresh.workspace_id),
    amountCents: Number(fresh.amount_cents ?? 0),
    planSlug: String(fresh.plan_slug ?? ""),
  }).catch(() => null);
  const fromRank = planRank(currentSlug);
  const toRank = planRank(String(fresh.plan_slug ?? ""));
  const eventType =
    currentActive && !currentIsLifetime
      ? toRank > fromRank
        ? "upgrade"
        : toRank < fromRank
          ? "downgrade"
          : "renewal"
      : "payment_approved";
  await logEvent(admin, {
    workspaceId: String(fresh.workspace_id),
    eventType,
    fromPlanSlug: currentSlug,
    toPlanSlug: String(fresh.plan_slug ?? ""),
    amountCents: Number(fresh.amount_cents ?? 0),
    metadata: { payment_id: payment.id, mp_payment_id: dataId },
    actorUserId: payment.created_by ?? null,
  }).catch(() => null);

  // Etapa 19/37 — comissão automática da assinatura (idempotente por pagamento), incluindo
  // a comissão hierárquica do parceiro ascendente quando a venda vier de um sub-revendedor.
  if (payment.partner_id) {
    const { createHierarchyCommissions } = await import("./advanced/partner-commerce.server");
    const { data: partnerRow } = await admin
      .from("cf_partners")
      .select("id, commission_pct, payout_hold_days, status, approval_status")
      .eq("id", String(payment.partner_id))
      .maybeSingle();
    if (partnerRow && partnerRow.status === "active" && (partnerRow.approval_status ?? "approved") === "approved") {
      await createHierarchyCommissions(admin, {
        partnerId: String(partnerRow.id),
        workspaceId: String(fresh.workspace_id),
        referenceType: "subscription_payment",
        referenceId: String(payment.id),
        baseCents: Number(fresh.amount_cents ?? 0),
        partnerPct: Number(partnerRow.commission_pct ?? 0),
        holdDays: Number(partnerRow.payout_hold_days ?? 0),
        transactionRef: dataId,
        note: `Assinatura do plano ${String(fresh.plan_slug ?? "")}`,
      }).catch(() => null);
    }
  }

  return { handled: true, status: "approved" };
}
