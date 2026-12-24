import type { SupabaseClient } from "@supabase/supabase-js";
import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { createAdminClient, ResponseError } from "./supabase.server";
import {
  createSubscriptionPixPayment,
  loadPlatformMercadoPagoCredentials,
  mapMpStatusToPaymentStatus,
} from "./subscription.server";
import { extractMercadoPagoError } from "./mercadopago.server";
import { sha256Hex, verifyMercadoPagoSignature } from "./crypto.server";

const PLAN_SLUGS = ["gratuito", "basico", "pro", "business", "vitalicio"] as const;

function normalizeSlug(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function generateToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function loadPlanBySlug(admin: SupabaseClient, slug: string) {
  const { data } = await admin
    .from("cf_platform_plans")
    .select("*")
    .eq("slug", slug)
    .eq("active", true)
    .maybeSingle();
  return data as Record<string, unknown> | null;
}

/**
 * Processa webhook do Mercado Pago para compras públicas de plano (feitas antes da criação da conta).
 * Reconsulta o pagamento oficialmente e valida valor, moeda, referência e recebedor.
 */
export async function processPublicPurchaseWebhook(params: {
  admin: SupabaseClient;
  dataId: string;
  xSignature: string | null;
  xRequestId: string | null;
  skipSignatureCheck?: boolean;
}): Promise<{ handled: boolean; reason?: string; status?: string }> {
  const { admin, dataId } = params;
  const { data: purchase } = await admin
    .from("cf_plan_purchases")
    .select("*")
    .eq("mp_payment_id", dataId)
    .maybeSingle();
  if (!purchase) return { handled: false, reason: "not_plan_purchase" };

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
  if (!resp.ok) return { handled: true, reason: extractMercadoPagoError(mpData) };

  const mpStatus = String(mpData.status ?? "pending");
  const mpStatusDetail = String(mpData.status_detail ?? "");
  const mpAmountCents = Math.round(Number(mpData.transaction_amount ?? 0) * 100);
  const currency = String(mpData.currency_id ?? "BRL");
  const externalRef = String(mpData.external_reference ?? "");
  const collectorId = String(mpData.collector_id ?? "");

  if (currency !== "BRL") return { handled: true, reason: "invalid_currency" };
  // Etapa 44 — referência externa obrigatória e idêntica à registrada na compra.
  const expectedRef = String(purchase.mp_external_reference ?? "");
  if (expectedRef && externalRef !== expectedRef) {
    return { handled: true, reason: "reference_mismatch" };
  }
  if (mpAmountCents !== Number(purchase.amount_cents ?? 0)) {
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
  const alreadyApproved = String(purchase.status ?? "") === "approved";
  // Validação final: pagamento já aprovado nunca é rebaixado por notificação fora de ordem.
  if (alreadyApproved) {
    return { handled: true, status: "approved" };
  }

  await admin
    .from("cf_plan_purchases")
    .update({
      status: nextStatus,
      mp_status_detail: mpStatusDetail,
      paid_at:
        nextStatus === "approved" ? (purchase.paid_at ?? new Date().toISOString()) : purchase.paid_at,
      updated_at: new Date().toISOString(),
    })
    .eq("id", purchase.id);

  if (nextStatus === "approved") {
    const { confirmCouponRedemption, cancelCouponRedemption, convertReferral } = await import(
      "./commercial.server"
    );
    await confirmCouponRedemption(admin, { purchaseId: String(purchase.id) }).catch(() => null);
    await convertReferral(admin, {
      purchaseId: String(purchase.id),
      workspaceId: purchase.workspace_id ? String(purchase.workspace_id) : null,
      amountCents: Number(purchase.amount_cents ?? 0),
    }).catch(() => null);
    // Etapa 49 — aprova a indicação e libera a recompensa somente após pagamento confirmado.
    const { approveReferralOnPayment } = await import("./advanced/campaigns.server");
    await approveReferralOnPayment(admin, {
      purchaseId: String(purchase.id),
      workspaceId: purchase.workspace_id ? String(purchase.workspace_id) : null,
      amountCents: Number(purchase.amount_cents ?? 0),
      planSlug: String(purchase.plan_slug ?? ""),
    }).catch(() => null);
    // Etapa 49 — confirma o benefício promocional utilizado e contabiliza o uso da campanha.
    await admin
      .from("cf_promo_benefit_uses")
      .update({ status: "applied", updated_at: new Date().toISOString() })
      .eq("purchase_id", String(purchase.id))
      .eq("status", "reserved");
    if (purchase.campaign_id) {
      const { data: camp } = await admin
        .from("cf_promo_campaigns")
        .select("used_count")
        .eq("id", String(purchase.campaign_id))
        .maybeSingle();
      await admin
        .from("cf_promo_campaigns")
        .update({ used_count: Number(camp?.used_count ?? 0) + 1, updated_at: new Date().toISOString() })
        .eq("id", String(purchase.campaign_id));
    }

    // Etapa 19/37 — comissão automática somente sobre pagamento efetivamente aprovado,
    // incluindo a comissão hierárquica do parceiro ascendente quando houver sub-revenda.
    if (purchase.partner_id) {
      const { createHierarchyCommissions, markAttributionConverted } = await import(
        "./advanced/partner-commerce.server"
      );
      const { data: partnerRow } = await admin
        .from("cf_partners")
        .select("id, commission_pct, payout_hold_days, status, approval_status")
        .eq("id", String(purchase.partner_id))
        .maybeSingle();
      const { data: offerRow } = purchase.partner_offer_id
        ? await admin
            .from("cf_partner_offers")
            .select("id, commission_pct_override")
            .eq("id", String(purchase.partner_offer_id))
            .maybeSingle()
        : { data: null };
      if (partnerRow && partnerRow.status === "active" && (partnerRow.approval_status ?? "approved") === "approved") {
        const override =
          offerRow?.commission_pct_override === null || offerRow?.commission_pct_override === undefined
            ? null
            : Number(offerRow.commission_pct_override);
        await createHierarchyCommissions(admin, {
          partnerId: String(partnerRow.id),
          workspaceId: purchase.workspace_id ? String(purchase.workspace_id) : null,
          referenceType: "purchase",
          referenceId: String(purchase.id),
          baseCents: Number(purchase.amount_cents ?? 0),
          partnerPct: Number(partnerRow.commission_pct ?? 0),
          offerPctOverride: override,
          holdDays: Number(partnerRow.payout_hold_days ?? 0),
          transactionRef: dataId,
          note: `Compra pública do plano ${String(purchase.plan_slug ?? "")}`,
        }).catch(() => null);
      }
      await markAttributionConverted(admin, {
        purchaseId: String(purchase.id),
        workspaceId: purchase.workspace_id ? String(purchase.workspace_id) : null,
        offerId: purchase.partner_offer_id ? String(purchase.partner_offer_id) : null,
      }).catch(() => null);
    }
  } else if (nextStatus === "rejected" || nextStatus === "cancelled") {
    const { cancelCouponRedemption } = await import("./commercial.server");
    await cancelCouponRedemption(admin, { purchaseId: String(purchase.id) }).catch(() => null);
    // Etapa 49 — cancela o benefício promocional e a indicação vinculada à compra.
    await admin
      .from("cf_promo_benefit_uses")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("purchase_id", String(purchase.id))
      .eq("status", "reserved");
    const { reverseReferralOnPayment } = await import("./advanced/campaigns.server");
    await reverseReferralOnPayment(admin, {
      purchaseId: String(purchase.id),
      reason: `Compra cancelada (${mpStatusDetail || mpStatus})`,
      refunded: false,
    }).catch(() => null);
    // Etapa 37 — cancelamento de compra com parceiro também estorna a comissão (nunca apaga o histórico).
    if (purchase.partner_id) {
      const { reverseCommissionForReference } = await import("./advanced/partner-commerce.server");
      await reverseCommissionForReference(admin, {
        referenceType: "purchase",
        referenceId: String(purchase.id),
        reason: `Compra cancelada (${mpStatusDetail || mpStatus})`,
        kind: "cancellation",
      }).catch(() => null);
    }
  } else if (nextStatus === "refunded") {
    // Etapa 49 — estorno reverte o benefício promocional e a recompensa de indicação, preservando o histórico.
    await admin
      .from("cf_promo_benefit_uses")
      .update({ status: "refunded", updated_at: new Date().toISOString() })
      .eq("purchase_id", String(purchase.id))
      .in("status", ["reserved", "applied"]);
    const { reverseReferralOnPayment } = await import("./advanced/campaigns.server");
    await reverseReferralOnPayment(admin, {
      purchaseId: String(purchase.id),
      reason: `Pagamento estornado no Mercado Pago (${mpStatusDetail || mpStatus})`,
      refunded: true,
    }).catch(() => null);
    // Etapa 19/37 — estorno/chargeback/reembolso reverte a comissão sem apagar o histórico.
    const { reverseCommissionForReference } = await import("./advanced/partner-commerce.server");
    const kind = /chargeback/i.test(mpStatusDetail) ? "chargeback" : "refund";
    await reverseCommissionForReference(admin, {
      referenceType: "purchase",
      referenceId: String(purchase.id),
      reason: `Pagamento estornado no Mercado Pago (${mpStatusDetail || mpStatus})`,
      kind,
    }).catch(() => null);
  }

  return { handled: true, status: nextStatus };
}

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "";
    const admin = await createAdminClient();

    // POST ?action=create — inicia a compra do plano (gera PIX) antes da criação da conta
    if (req.method === "POST" && action === "create") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const slug = normalizeSlug(String(body.plan_slug ?? ""));
      if (!PLAN_SLUGS.includes(slug as (typeof PLAN_SLUGS)[number])) {
        throw new ResponseError("Plano selecionado inválido.", 400);
      }
      const name = String(body.name ?? "").trim().slice(0, 120);
      const email = String(body.email ?? "").trim().toLowerCase().slice(0, 160);
      const cpf = String(body.cpf ?? "").replace(/\D/g, "").slice(0, 11);
      if (name.length < 2) throw new ResponseError("Informe seu nome completo.", 400);
      if (!isValidEmail(email)) throw new ResponseError("Informe um e-mail válido.", 400);

      const plan = await loadPlanBySlug(admin, slug);
      if (!plan) throw new ResponseError("Plano não encontrado ou inativo.", 404);

      const billingType = String(plan.billing_type ?? "monthly");
      const priceCents = Number(plan.monthly_price_cents ?? 0);
      const planName = String(plan.name ?? slug);
      const accessToken = generateToken();
      const tokenHash = await sha256Hex(accessToken);
      const purchaseId = crypto.randomUUID();
      const couponCodeInput = String(body.coupon_code ?? "").trim();
      const referralCodeInput = String(body.referral_code ?? "").trim();
      const partnerCodeInput = String(body.partner_code ?? "").trim();
      const offerCodeInput = String(body.offer_code ?? "").trim();

      // Etapa 19 — atribuição de parceiro/oferta validada integralmente no servidor.
      const { resolvePartnerAttribution, recordAttribution } = await import(
        "./advanced/partner-commerce.server"
      );
      const attribution = await resolvePartnerAttribution(admin, {
        partnerCode: partnerCodeInput,
        offerCode: offerCodeInput,
        planSlug: slug,
        officialPriceCents: priceCents,
      });
      if (attribution.error) throw new ResponseError(attribution.error, 409);
      const attributedPriceCents = attribution.partner ? attribution.priceCents : priceCents;

      // Plano gratuito (trial): não há pagamento, segue direto para a criação da conta
      if (slug === "gratuito" || priceCents <= 0) {
        // Auditoria Etapa 5: impede reutilização do teste gratuito de 7 dias pelo mesmo e-mail.
        const { data: previousTrial } = await admin
          .from("cf_plan_purchases")
          .select("id, workspace_id, claimed_at")
          .eq("payer_email", email)
          .eq("billing_type", "trial")
          .eq("status", "approved")
          .limit(1)
          .maybeSingle();
        if (previousTrial) {
          throw new ResponseError(
            "O período de teste gratuito de 7 dias já foi utilizado com este e-mail. Escolha um plano pago para continuar.",
            409,
          );
        }
        const { error } = await admin.from("cf_plan_purchases").insert({
          id: purchaseId,
          plan_id: plan.id,
          plan_slug: slug,
          plan_name: planName,
          billing_type: "trial",
          amount_cents: 0,
          status: "approved",
          mp_external_reference: `pub_${purchaseId}`,
          payer_name: name,
          payer_email: email,
          payer_cpf: cpf,
          access_token_hash: tokenHash,
          paid_at: new Date().toISOString(),
          // Etapa 22 — o teste gratuito também preserva a origem de parceiro para o vínculo na ativação.
          partner_id: attribution.partner?.id ?? null,
          partner_offer_id: attribution.offer?.id ?? null,
          partner_code: attribution.code,
          attribution_source: attribution.source,
          partner_commission_pct: attribution.partner ? attribution.commissionPct : null,
        });
        if (error) throw new ResponseError("Não foi possível iniciar o teste gratuito.", 500);
        if (attribution.partner) {
          await recordAttribution(admin, {
            partnerId: attribution.partner.id,
            offerId: attribution.offer?.id ?? null,
            code: attribution.code,
            source: attribution.source,
            purchaseId,
            converted: true,
            planSlug: slug,
            amountCents: 0,
            offerCode: offerCodeInput,
            partnerCode: partnerCodeInput,
          });
        }
        if (referralCodeInput) {
          const { registerReferral } = await import("./commercial.server");
          await registerReferral(admin, {
            code: referralCodeInput,
            email,
            purchaseId,
          }).catch(() => null);
          // Etapa 49 — registra a atribuição do trial sem conceder recompensa financeira automática.
          const { registerReferralAttribution } = await import("./advanced/campaigns.server");
          await registerReferralAttribution(admin, {
            code: referralCodeInput,
            email,
            document: cpf,
            purchaseId,
            planSlug: slug,
          }).catch(() => null);
        }
        return jsonResponse(req, {
          data: {
            mode: "trial",
            purchase_id: purchaseId,
            access_token: accessToken,
            plan_slug: slug,
            plan_name: planName,
            billing_type: "trial",
            amount_cents: 0,
          },
          error: null,
        });
      }

      // Etapa 18 — idempotência: reaproveita PIX pendente e ainda válido do mesmo e-mail/plano
      // (evita cobranças duplicadas quando o visitante abandona o checkout e tenta de novo).
      const { data: reusable } = await admin
        .from("cf_plan_purchases")
        .select(
          "id,plan_slug,plan_name,billing_type,amount_cents,discount_cents,coupon_code,pix_qr_code,pix_qr_code_base64,pix_ticket_url,pix_expires_at,partner_id,partner_offer_id",
        )
        .eq("payer_email", email)
        .eq("plan_slug", slug)
        .eq("status", "pending")
        .gt("pix_expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const sameAttribution =
        String(reusable?.partner_id ?? "") === String(attribution.partner?.id ?? "") &&
        String(reusable?.partner_offer_id ?? "") === String(attribution.offer?.id ?? "");
      if (reusable && reusable.pix_qr_code && sameAttribution) {
        const freshToken = generateToken();
        const freshHash = await sha256Hex(freshToken);
        await admin
          .from("cf_plan_purchases")
          .update({ access_token_hash: freshHash, updated_at: new Date().toISOString() })
          .eq("id", reusable.id);
        return jsonResponse(req, {
          data: {
            mode: "checkout",
            purchase_id: reusable.id,
            access_token: freshToken,
            plan_slug: reusable.plan_slug,
            plan_name: reusable.plan_name,
            billing_type: reusable.billing_type,
            amount_cents: reusable.amount_cents,
            original_amount_cents: priceCents,
            discount_cents: reusable.discount_cents ?? 0,
            coupon_code: reusable.coupon_code ?? "",
            pix_qr_code: reusable.pix_qr_code,
            pix_qr_code_base64: reusable.pix_qr_code_base64 ?? "",
            pix_ticket_url: reusable.pix_ticket_url ?? "",
            pix_expires_at: reusable.pix_expires_at,
            reused: true,
          },
          error: null,
        });
      }

      const creds = await loadPlatformMercadoPagoCredentials(admin);
      if (!creds) {
        throw new ResponseError(
          "O pagamento PIX da plataforma ainda não está configurado. Fale com o suporte.",
          503,
        );
      }

      // Etapa 49 — benefícios promocionais (campanha, indicação e cupom) resolvidos e validados
      // exclusivamente no servidor, com prioridade configurável e sem acúmulo indevido.
      // Nunca altera o preço oficial do plano: apenas aplica o desconto sobre o preço-base vigente.
      const { resolveCheckoutBenefit, registerReferralAttribution } = await import(
        "./advanced/campaigns.server"
      );
      const benefit = await resolveCheckoutBenefit(admin, {
        planSlug: slug,
        billingType,
        originalCents: attributedPriceCents,
        referralCode: referralCodeInput,
        couponCode: couponCodeInput,
        email,
        document: cpf,
      });
      const finalCents = benefit.selection.finalCents;
      const discountCents = benefit.selection.discountCents;
      let appliedCoupon: import("./commercial.server").CouponRow | undefined;
      if (benefit.benefitType === "manual_coupon" && couponCodeInput) {
        const { validateCoupon } = await import("./commercial.server");
        const check = await validateCoupon(admin, {
          code: couponCodeInput,
          planSlug: slug,
          billingType,
          amountCents: attributedPriceCents,
          email,
        });
        if (check.ok) appliedCoupon = check.coupon;
      }
      const effectiveReferralCode =
        benefit.benefitType === "referral_new_customer" ? benefit.referralCode : "";

      const externalReference = `pub_${purchaseId}`;
      const { error: insertError } = await admin.from("cf_plan_purchases").insert({
        id: purchaseId,
        plan_id: plan.id,
        plan_slug: slug,
        plan_name: planName,
        billing_type: billingType,
        amount_cents: finalCents,
        original_amount_cents: attributedPriceCents,
        status: "pending",
        mp_external_reference: externalReference,
        payer_name: name,
        payer_email: email,
        payer_cpf: cpf,
        access_token_hash: tokenHash,
        coupon_id: appliedCoupon?.id ?? null,
        coupon_code: appliedCoupon?.code ?? "",
        discount_cents: discountCents,
        referral_code: effectiveReferralCode,
        campaign_id: benefit.campaignId,
        benefit_type: benefit.benefitType,
        benefit_label: benefit.benefitLabel,
        partner_id: attribution.partner?.id ?? null,
        partner_offer_id: attribution.offer?.id ?? null,
        partner_code: attribution.code,
        attribution_source: attribution.source,
        partner_commission_pct: attribution.partner ? attribution.commissionPct : null,
      });
      if (insertError) {
        throw new ResponseError("Não foi possível registrar a compra do plano.", 500);
      }
      if (attribution.partner) {
        await recordAttribution(admin, {
          partnerId: attribution.partner.id,
          offerId: attribution.offer?.id ?? null,
          code: attribution.code,
          source: attribution.source,
          purchaseId,
          converted: false,
          planSlug: slug,
          amountCents: finalCents,
          offerCode: offerCodeInput,
          partnerCode: partnerCodeInput,
        });
      }

      // Registro idempotente do benefício utilizado (um único registro por compra).
      await admin
        .from("cf_promo_benefit_uses")
        .upsert(
          {
            workspace_id: null,
            purchase_id: purchaseId,
            campaign_id: benefit.campaignId,
            referral_id: null,
            benefit_type: benefit.benefitType,
            benefit_label: benefit.benefitLabel,
            plan_slug: slug,
            original_amount_cents: attributedPriceCents,
            discount_cents: discountCents,
            final_amount_cents: finalCents,
            status: "reserved",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "purchase_id" },
        )
        .then(() => null, () => null);

      if (appliedCoupon) {
        const { reserveCouponRedemption } = await import("./commercial.server");
        await reserveCouponRedemption(admin, {
          coupon: appliedCoupon,
          purchaseId,
          payerEmail: email,
          originalCents: priceCents,
          discountCents,
        }).catch(() => null);
      }
      if (effectiveReferralCode) {
        const attributionResult = await registerReferralAttribution(admin, {
          code: effectiveReferralCode,
          email,
          document: cpf,
          purchaseId,
          planSlug: slug,
          campaignId: benefit.campaignId,
          discountType: benefit.referralDiscountType,
          discountValue: benefit.referralDiscountValue,
          discountCents: benefit.referralDiscountCents,
        }).catch(() => ({ ok: false as const }));
        if (attributionResult.ok && attributionResult.referralId) {
          await admin
            .from("cf_promo_benefit_uses")
            .update({ referral_id: attributionResult.referralId })
            .eq("purchase_id", purchaseId);
        }
      }

      const pix = await createSubscriptionPixPayment({
        creds,
        paymentRowId: purchaseId,
        externalReference,
        amountCents: finalCents,
        description: `Connect Finance · Plano ${planName}${billingType === "lifetime" ? " (pagamento único)" : " (mensal)"}`,
        payerEmail: email,
        payerName: name,
        payerCpf: cpf,
        origin: url.origin,
      });

      await admin
        .from("cf_plan_purchases")
        .update({
          mp_payment_id: pix.mpPaymentId,
          pix_qr_code: pix.qrCode,
          pix_qr_code_base64: pix.qrCodeBase64,
          pix_ticket_url: pix.ticketUrl,
          pix_expires_at: pix.expiresAt,
          updated_at: new Date().toISOString(),
        })
        .eq("id", purchaseId);

      return jsonResponse(req, {
        data: {
          mode: "checkout",
          purchase_id: purchaseId,
          access_token: accessToken,
          plan_slug: slug,
          plan_name: planName,
          billing_type: billingType,
          amount_cents: finalCents,
          original_amount_cents: attributedPriceCents,
          discount_cents: discountCents,
          coupon_code: appliedCoupon?.code ?? "",
          benefit_type: benefit.benefitType,
          benefit_label: benefit.benefitLabel,
          campaign_id: benefit.campaignId ?? "",
          referral_code: effectiveReferralCode,
          benefit_notes: benefit.notes,
          partner_code: attribution.partner ? attribution.code : "",
          pix_qr_code: pix.qrCode,
          pix_qr_code_base64: pix.qrCodeBase64,
          pix_ticket_url: pix.ticketUrl,
          pix_expires_at: pix.expiresAt,
        },
        error: null,
      });
    }

    // GET ?action=coupon&code=...&plan_slug=... — validação pública de cupom (sem revelar dados sensíveis)
    if (req.method === "GET" && action === "coupon") {
      const code = url.searchParams.get("code") ?? "";
      const slug = normalizeSlug(url.searchParams.get("plan_slug") ?? "");
      const plan = await loadPlanBySlug(admin, slug);
      if (!plan) throw new ResponseError("Plano não encontrado ou inativo.", 404);
      const { validateCoupon } = await import("./commercial.server");
      const check = await validateCoupon(admin, {
        code,
        planSlug: slug,
        billingType: String(plan.billing_type ?? "monthly"),
        amountCents: Number(plan.monthly_price_cents ?? 0),
      });
      return jsonResponse(req, {
        data: {
          valid: check.ok,
          error: check.error ?? null,
          code: check.coupon?.code ?? "",
          discount_type: check.coupon?.discount_type ?? "",
          discount_value: check.coupon?.discount_value ?? 0,
          original_amount_cents: Number(plan.monthly_price_cents ?? 0),
          discount_cents: check.discountCents,
          final_amount_cents: check.finalCents,
        },
        error: null,
      });
    }

    // GET ?action=partner-offer&offer_code=...&partner_code=...&plan_slug=...
    // Etapa 37 — valida a elegibilidade da oferta/parceiro no checkout público e devolve
    // apenas o preço autorizado pelo servidor (nunca aceita preço ou desconto do navegador).
    if (req.method === "GET" && action === "partner-offer") {
      const slug = normalizeSlug(url.searchParams.get("plan_slug") ?? "");
      const plan = await loadPlanBySlug(admin, slug);
      if (!plan) throw new ResponseError("Plano não encontrado ou inativo.", 404);
      const officialPriceCents = Number(plan.monthly_price_cents ?? 0);
      const { resolvePartnerAttribution } = await import("./advanced/partner-commerce.server");
      const attribution = await resolvePartnerAttribution(admin, {
        partnerCode: url.searchParams.get("partner_code") ?? "",
        offerCode: url.searchParams.get("offer_code") ?? "",
        planSlug: slug,
        officialPriceCents,
      });
      return jsonResponse(req, {
        data: {
          valid: !attribution.error && Boolean(attribution.partner),
          error: attribution.error,
          partner_name: attribution.partner?.commercial_name ?? "",
          partner_slug: attribution.partner?.slug ?? "",
          offer_name: attribution.offer?.name ?? "",
          source: attribution.source,
          official_amount_cents: officialPriceCents,
          amount_cents: attribution.partner ? attribution.priceCents : officialPriceCents,
          discount_cents: attribution.partner
            ? Math.max(0, officialPriceCents - attribution.priceCents)
            : 0,
        },
        error: null,
      });
    }

    // GET ?action=benefit-preview&plan_slug=...&referral_code=...&coupon_code=...
    // Etapa 49 — pré-visualização do benefício aplicável (campanha, indicação ou cupom),
    // sempre calculada no servidor. O navegador nunca define o valor final.
    if (req.method === "GET" && action === "benefit-preview") {
      const slug = normalizeSlug(url.searchParams.get("plan_slug") ?? "");
      const plan = await loadPlanBySlug(admin, slug);
      if (!plan) throw new ResponseError("Plano não encontrado ou inativo.", 404);
      const officialPriceCents = Number(plan.monthly_price_cents ?? 0);
      const { resolveCheckoutBenefit } = await import("./advanced/campaigns.server");
      const benefit = await resolveCheckoutBenefit(admin, {
        planSlug: slug,
        billingType: String(plan.billing_type ?? "monthly"),
        originalCents: officialPriceCents,
        referralCode: url.searchParams.get("referral_code") ?? "",
        couponCode: url.searchParams.get("coupon_code") ?? "",
        email: url.searchParams.get("email") ?? "",
      });
      return jsonResponse(req, {
        data: {
          plan_slug: slug,
          original_amount_cents: officialPriceCents,
          discount_cents: benefit.selection.discountCents,
          final_amount_cents: benefit.selection.finalCents,
          benefit_type: benefit.benefitType,
          benefit_label: benefit.benefitLabel,
          campaign_id: benefit.campaignId,
          referral_code: benefit.referralCode,
          notes: benefit.notes,
          rejected: benefit.selection.rejected,
        },
        error: null,
      });
    }

    // GET ?action=status&id=...&token=... — consulta pública do status da compra
    if (req.method === "GET" && action === "status") {
      const id = url.searchParams.get("id") ?? "";
      const token = url.searchParams.get("token") ?? "";
      if (!id || !token) throw new ResponseError("Compra não informada.", 400);
      const tokenHash = await sha256Hex(token);
      const { data: purchase } = await admin
        .from("cf_plan_purchases")
        .select("id,status,mp_payment_id,plan_slug,plan_name,billing_type,amount_cents,paid_at,workspace_id")
        .eq("id", id)
        .eq("access_token_hash", tokenHash)
        .maybeSingle();
      if (!purchase) throw new ResponseError("Compra não encontrada.", 404);

      if (purchase.status !== "approved" && purchase.mp_payment_id) {
        await processPublicPurchaseWebhook({
          admin,
          dataId: String(purchase.mp_payment_id),
          xSignature: null,
          xRequestId: null,
          skipSignatureCheck: true,
        }).catch(() => null);
      }

      const { data: fresh } = await admin
        .from("cf_plan_purchases")
        .select("id,status,plan_slug,plan_name,billing_type,amount_cents,paid_at,workspace_id")
        .eq("id", id)
        .maybeSingle();

      return jsonResponse(req, {
        data: {
          purchase_id: id,
          status: fresh?.status ?? purchase.status,
          plan_slug: fresh?.plan_slug ?? purchase.plan_slug,
          plan_name: fresh?.plan_name ?? purchase.plan_name,
          billing_type: fresh?.billing_type ?? purchase.billing_type,
          amount_cents: fresh?.amount_cents ?? purchase.amount_cents,
          paid_at: fresh?.paid_at ?? purchase.paid_at,
          claimed: Boolean(fresh?.workspace_id ?? purchase.workspace_id),
        },
        error: null,
      });
    }

    throw new ResponseError("Operação de compra inválida.", 400);
  } catch (err) {
    const status = err instanceof ResponseError ? err.status : 500;
    return jsonResponse(
      req,
      {
        data: null,
        error:
          err instanceof ResponseError
            ? err.message
            : "Não foi possível concluir a operação de compra do plano.",
      },
      status,
    );
  }
}
