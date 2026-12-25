import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { assertAdminRole, requireAuthContext, ResponseError } from "./supabase.server";
import { loadWorkspacePlanLimits } from "./plan-limits.server";
import {
  createSubscriptionPixPayment,
  loadPlatformMercadoPagoCredentials,
  mapMpStatusToPaymentStatus,
} from "./subscription.server";

const PLAN_SLUGS = ["gratuito", "basico", "pro", "business", "vitalicio"] as const;

function normalizeSlug(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

async function loadPlanBySlug(admin: Awaited<ReturnType<typeof requireAuthContext>>["admin"], slug: string) {
  const { data } = await admin
    .from("cf_platform_plans")
    .select("*")
    .eq("slug", slug)
    .eq("active", true)
    .maybeSingle();
  return data as Record<string, unknown> | null;
}

async function buildSubscriptionSummary(
  admin: Awaited<ReturnType<typeof requireAuthContext>>["admin"],
  workspaceId: string,
) {
  const limits = await loadWorkspacePlanLimits(admin, workspaceId);
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [clients, charges, messages, members, payments, sub, purchases] = await Promise.all([
    admin.from("cf_clients").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
    admin
      .from("cf_charges")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .gte("created_at", monthStart.toISOString()),
    admin
      .from("cf_messages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("direction", "outbound")
      .eq("status", "sent")
      .gte("created_at", monthStart.toISOString()),
    admin
      .from("cf_workspace_members")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("status", "active"),
    admin
      .from("cf_subscription_payments")
      .select("id,plan_slug,plan_name,billing_type,amount_cents,status,mp_payment_id,mp_status_detail,created_at,paid_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(30),
    admin
      .from("cf_workspace_subscriptions")
      .select("id,status,starts_at,ends_at,next_due_at,cancelled_at,billing_type,price_cents,updated_at")
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    admin
      .from("cf_plan_purchases")
      .select("id,plan_slug,plan_name,billing_type,amount_cents,status,paid_at,claimed_at,created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);
  return {
    plan: limits,
    subscription: sub.data ?? null,
    usage: {
      clients: clients.count ?? 0,
      charges: charges.count ?? 0,
      messages: messages.count ?? 0,
      members: members.count ?? 0,
    },
    payments: payments.data ?? [],
    purchases: purchases.data ?? [],
  };
}

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  try {
    const { auth, admin } = await requireAuthContext(req);
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "summary";

    if (req.method === "GET" && action === "summary") {
      const data = await buildSubscriptionSummary(admin, auth.workspaceId);
      return jsonResponse(req, { data, error: null });
    }

    // GET ?action=verify&payment_id=... — reconsulta o Mercado Pago no backend
    if (req.method === "GET" && action === "verify") {
      const paymentId = url.searchParams.get("payment_id") ?? "";
      if (!paymentId) throw new ResponseError("Pagamento não informado.", 400);
      const { data: payment } = await admin
        .from("cf_subscription_payments")
        .select("id,mp_payment_id,status,workspace_id")
        .eq("id", paymentId)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();
      if (!payment) throw new ResponseError("Pagamento não encontrado.", 404);
      if (payment.mp_payment_id && payment.status !== "approved") {
        const { processSubscriptionWebhook } = await import("./subscription-webhook.server");
        await processSubscriptionWebhook({
          admin,
          dataId: String(payment.mp_payment_id),
          xSignature: null,
          xRequestId: null,
          skipSignatureCheck: true,
        }).catch(() => null);
      }
      const { data: fresh } = await admin
        .from("cf_subscription_payments")
        .select("id,status,mp_status_detail,plan_slug,plan_name,billing_type,amount_cents,paid_at")
        .eq("id", paymentId)
        .maybeSingle();
      const summary = await buildSubscriptionSummary(admin, auth.workspaceId);
      return jsonResponse(req, { data: { payment: fresh, ...summary }, error: null });
    }

    // POST ?action=cancel — cancela assinatura mensal (Vitalício não é cancelável)
    if (req.method === "POST" && action === "cancel") {
      assertAdminRole(auth);
      const limits = await loadWorkspacePlanLimits(admin, auth.workspaceId);
      if (limits.billingType === "lifetime") {
        throw new ResponseError(
          "O plano Vitalício é pagamento único e não possui renovação ou cancelamento.",
          400,
        );
      }
      const { error } = await admin
        .from("cf_workspace_subscriptions")
        .update({
          status: "cancelled",
          cancelled_at: new Date().toISOString(),
          next_due_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("workspace_id", auth.workspaceId);
      if (error) throw new ResponseError("Não foi possível cancelar a assinatura.", 500);
      const { logSubscriptionEvent } = await import("./commercial.server");
      await logSubscriptionEvent(admin, {
        workspaceId: auth.workspaceId,
        eventType: "cancellation",
        fromPlanSlug: limits.planSlug,
        actorUserId: auth.userId,
      }).catch(() => null);
      // Etapa 37 — cancelamento da assinatura estorna comissões de parceiro ainda não pagas
      // vinculadas à empresa (comissões já pagas permanecem no histórico financeiro).
      const { data: openCommissions } = await admin
        .from("cf_partner_commissions")
        .select("id, reference_type, reference_id, status")
        .eq("workspace_id", auth.workspaceId)
        .in("status", ["pending", "approved"]);
      const { reverseCommissionForReference } = await import("./advanced/partner-commerce.server");
      const seen = new Set<string>();
      for (const row of openCommissions ?? []) {
        const key = `${String(row.reference_type)}:${String(row.reference_id)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await reverseCommissionForReference(admin, {
          referenceType: String(row.reference_type),
          referenceId: String(row.reference_id),
          reason: "Assinatura cancelada pelo cliente",
          kind: "cancellation",
          actorUserId: auth.userId,
        }).catch(() => null);
      }
      const summary = await buildSubscriptionSummary(admin, auth.workspaceId);
      return jsonResponse(req, { data: summary, error: null });
    }

    // POST ?action=claim — vincula à empresa do usuário uma compra pública já paga
    if (req.method === "POST" && action === "claim") {
      assertAdminRole(auth);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const purchaseIdInput = String(body.purchase_id ?? "").trim();
      const accessToken = String(body.access_token ?? "").trim();
      const requestedWorkspaceId = String(body.workspace_id ?? "").trim();
      const { normalizeEmail } = await import("./commercial.server");
      let purchaseId = purchaseIdInput;
      // Etapa 18 — recupera compra paga e não vinculada pelo e-mail autenticado
      // (cobre o caso de o visitante ter abandonado o checkout após pagar).
      if (!purchaseId) {
        const { data: orphan } = await admin
          .from("cf_plan_purchases")
          .select("id")
          .eq("payer_email", normalizeEmail(auth.email))
          .eq("status", "approved")
          .is("workspace_id", null)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!orphan?.id) {
          throw new ResponseError("Nenhuma compra pendente de ativação para este e-mail.", 404);
        }
        purchaseId = String(orphan.id);
      }

      // Etapa 18 — usuário com mais de uma empresa precisa escolher explicitamente o destino.
      const { data: memberships } = await admin
        .from("cf_workspace_members")
        .select("workspace_id, role, status, cf_workspaces(name)")
        .eq("user_id", auth.userId)
        .eq("status", "active")
        .order("created_at", { ascending: true });
      const adminMemberships = (memberships ?? []).filter(
        (m) => m.role === "owner" || m.role === "admin",
      );
      let targetWorkspaceId = auth.workspaceId;
      if (requestedWorkspaceId) {
        const allowed = adminMemberships.some((m) => String(m.workspace_id) === requestedWorkspaceId);
        if (!allowed) {
          throw new ResponseError("Você não tem permissão de administrador nesta empresa.", 403);
        }
        targetWorkspaceId = requestedWorkspaceId;
      } else if (adminMemberships.length > 1) {
        return jsonResponse(
          req,
          {
            data: {
              requires_workspace_selection: true,
              purchase_id: purchaseId,
              workspaces: adminMemberships.map((m) => ({
                id: String(m.workspace_id),
                name: String(
                  (m.cf_workspaces as { name?: string } | null)?.name ?? "Minha empresa",
                ),
                role: String(m.role),
              })),
            },
            error: "Selecione a empresa que receberá o plano contratado.",
          },
          409,
        );
      }

      const { sha256Hex } = await import("./crypto.server");
      const tokenHash = accessToken ? await sha256Hex(accessToken) : "";
      const { data: purchase } = await admin
        .from("cf_plan_purchases")
        .select(
          "id,plan_id,plan_slug,plan_name,billing_type,amount_cents,status,workspace_id,access_token_hash,payer_email,mp_payment_id,mp_external_reference,claimed_at,partner_id,partner_offer_id",
        )
        .eq("id", purchaseId)
        .maybeSingle();
      if (!purchase) throw new ResponseError("Compra não encontrada.", 404);
      const tokenOk = Boolean(tokenHash) && String(purchase.access_token_hash ?? "") === tokenHash;
      // Compra paga e ainda não vinculada pode ser reivindicada pelo e-mail autenticado (e-mail já confirmado no login).
      const emailOk =
        !purchase.workspace_id &&
        normalizeEmail(purchase.payer_email) === normalizeEmail(auth.email);
      if (!tokenOk && !emailOk) {
        throw new ResponseError("Compra não encontrada.", 404);
      }
      if (purchase.status !== "approved") {
        throw new ResponseError("O pagamento desta compra ainda não foi confirmado.", 402);
      }
      // Idempotência: compra já vinculada à mesma empresa não reaplica o plano nem reinicia o período.
      if (purchase.workspace_id) {
        if (String(purchase.workspace_id) !== targetWorkspaceId) {
          throw new ResponseError("Esta compra já foi vinculada a outra empresa.", 409);
        }
        const summary = await buildSubscriptionSummary(admin, targetWorkspaceId);
        return jsonResponse(req, { data: summary, error: null });
      }

      const now = new Date();
      const isLifetime = String(purchase.billing_type ?? "") === "lifetime";
      const isTrial = String(purchase.billing_type ?? "") === "trial";
      const { logSubscriptionEvent, planRank } = await import("./commercial.server");
      const currentLimits = await loadWorkspacePlanLimits(admin, targetWorkspaceId);

      // Auditoria Etapa 5: uma compra de teste gratuito não pode rebaixar uma empresa que já tem plano pago ativo.
      if (isTrial && currentLimits.status === "active" && currentLimits.billingType !== "trial") {
        throw new ResponseError(
          "Sua empresa já possui um plano pago ativo. O teste gratuito não pode ser aplicado sobre ele.",
          409,
        );
      }
      // Etapa 18 — Vitalício é definitivo e compra de plano inferior não rebaixa plano pago ativo.
      if (currentLimits.status === "active" && currentLimits.billingType === "lifetime" && !isLifetime) {
        throw new ResponseError(
          "Sua empresa já possui o plano Vitalício, que é definitivo e não precisa de nova contratação.",
          409,
        );
      }
      if (
        !isTrial &&
        !isLifetime &&
        currentLimits.status === "active" &&
        planRank(currentLimits.planSlug) > planRank(String(purchase.plan_slug ?? ""))
      ) {
        throw new ResponseError(
          "Sua empresa já possui um plano superior ativo. Escolha um plano igual ou superior para continuar.",
          409,
        );
      }

      const nextDue = isLifetime
        ? null
        : new Date(now.getTime() + (isTrial ? 7 : 30) * 86400000).toISOString();
      const { error: subError } = await admin.from("cf_workspace_subscriptions").upsert(
        {
          workspace_id: targetWorkspaceId,
          plan_id: purchase.plan_id,
          status: isTrial ? "trial" : "active",
          billing_type: String(purchase.billing_type ?? "monthly"),
          price_cents: Number(purchase.amount_cents ?? 0),
          starts_at: now.toISOString(),
          ends_at: nextDue,
          next_due_at: nextDue,
          cancelled_at: null,
          mp_payment_id: purchase.mp_payment_id ?? null,
          mp_external_reference: String(purchase.mp_external_reference ?? ""),
          updated_at: now.toISOString(),
        },
        { onConflict: "workspace_id" },
      );
      if (subError) throw new ResponseError("Não foi possível ativar o plano na sua empresa.", 500);
      await admin
        .from("cf_plan_purchases")
        .update({
          workspace_id: targetWorkspaceId,
          claimed_at: now.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq("id", purchaseId)
        .is("claimed_at", null);
      const { convertReferral } = await import("./commercial.server");
      await convertReferral(admin, {
        purchaseId,
        workspaceId: targetWorkspaceId,
        amountCents: Number(purchase.amount_cents ?? 0),
      }).catch(() => null);

      // Etapa 19 — vincula a empresa ao parceiro da compra (uma empresa tem no máximo um parceiro)
      // e marca a atribuição como convertida. Nunca sobrescreve vínculo existente de outro parceiro.
      if (purchase.partner_id) {
        const { data: existingLink } = await admin
          .from("cf_partner_workspaces")
          .select("id, partner_id")
          .eq("workspace_id", targetWorkspaceId)
          .maybeSingle();
        if (!existingLink) {
          await admin
            .from("cf_partner_workspaces")
            .insert({
              partner_id: String(purchase.partner_id),
              workspace_id: targetWorkspaceId,
              status: "active",
              notes: "Vínculo automático pela contratação do plano.",
              assigned_by: auth.userId,
            })
            .then(() => undefined, () => undefined);
        }
        const { markAttributionConverted, createHierarchyCommissions } = await import(
          "./advanced/partner-commerce.server"
        );
        // Etapa 22 — a comissão nasce no pagamento (webhook) e é vinculada à empresa na ativação.
        // Se o parceiro só foi aprovado depois do pagamento, a comissão é criada aqui (idempotente).
        const { data: partnerRow } = await admin
          .from("cf_partners")
          .select("id, commission_pct, payout_hold_days, status, approval_status")
          .eq("id", String(purchase.partner_id))
          .maybeSingle();
        if (
          partnerRow &&
          partnerRow.status === "active" &&
          String(partnerRow.approval_status ?? "approved") === "approved"
        ) {
          const { data: offerRow } = purchase.partner_offer_id
            ? await admin
                .from("cf_partner_offers")
                .select("id, commission_pct_override")
                .eq("id", String(purchase.partner_offer_id))
                .maybeSingle()
            : { data: null };
          const override =
            offerRow?.commission_pct_override === null || offerRow?.commission_pct_override === undefined
              ? null
              : Number(offerRow.commission_pct_override);
          await createHierarchyCommissions(admin, {
            partnerId: String(partnerRow.id),
            workspaceId: targetWorkspaceId,
            referenceType: "purchase",
            referenceId: purchaseId,
            baseCents: Number(purchase.amount_cents ?? 0),
            partnerPct: Number(partnerRow.commission_pct ?? 0),
            offerPctOverride: override,
            holdDays: Number(partnerRow.payout_hold_days ?? 0),
            transactionRef: String(purchase.mp_payment_id ?? ""),
            note: `Compra pública do plano ${String(purchase.plan_slug ?? "")}`,
          }).catch(() => null);
        }
        await admin
          .from("cf_partner_commissions")
          .update({ workspace_id: targetWorkspaceId, updated_at: now.toISOString() })
          .eq("partner_id", String(purchase.partner_id))
          .eq("reference_type", "purchase")
          .eq("reference_id", purchaseId)
          .is("workspace_id", null)
          .then(() => undefined, () => undefined);
        await markAttributionConverted(admin, {
          purchaseId,
          workspaceId: targetWorkspaceId,
          offerId: purchase.partner_offer_id ? String(purchase.partner_offer_id) : null,
        }).catch(() => null);
      }
      const fromRank = planRank(currentLimits.planSlug);
      const toRank = planRank(String(purchase.plan_slug ?? ""));
      const eventType = isTrial
        ? "trial_started"
        : currentLimits.status === "active" && currentLimits.billingType !== "trial"
          ? toRank > fromRank
            ? "upgrade"
            : toRank < fromRank
              ? "downgrade"
              : "renewal"
          : "purchase";
      await logSubscriptionEvent(admin, {
        workspaceId: targetWorkspaceId,
        eventType,
        fromPlanSlug: currentLimits.planSlug,
        toPlanSlug: String(purchase.plan_slug ?? ""),
        amountCents: Number(purchase.amount_cents ?? 0),
        metadata: {
          purchase_id: purchaseId,
          billing_type: purchase.billing_type,
          mp_payment_id: purchase.mp_payment_id ?? "",
        },
        actorUserId: auth.userId,
      }).catch(() => null);
      const summary = await buildSubscriptionSummary(admin, targetWorkspaceId);
      return jsonResponse(req, { data: summary, error: null });
    }

    if (req.method === "POST" && action === "checkout") {
      assertAdminRole(auth);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const slug = normalizeSlug(String(body.plan_slug ?? ""));
      if (!PLAN_SLUGS.includes(slug as (typeof PLAN_SLUGS)[number])) {
        throw new ResponseError("Plano selecionado inválido.", 400);
      }
      const plan = await loadPlanBySlug(admin, slug);
      if (!plan) throw new ResponseError("Plano não encontrado ou inativo.", 404);

      const billingType = String(plan.billing_type ?? "monthly");
      const priceCents = Number(plan.monthly_price_cents ?? 0);

      if (slug === "gratuito" || priceCents <= 0) {
        // Auditoria Etapa 5: o teste gratuito de 7 dias só pode ser iniciado uma única vez por empresa.
        const { data: existingSub } = await admin
          .from("cf_workspace_subscriptions")
          .select("status, billing_type, ends_at")
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();
        if (existingSub) {
          const isTrial = String(existingSub.billing_type ?? "") === "trial";
          const endsAt = existingSub.ends_at ? new Date(String(existingSub.ends_at)).getTime() : 0;
          if (isTrial && existingSub.status === "trial" && endsAt > Date.now()) {
            return jsonResponse(req, {
              data: { mode: "trial", trial_ends_at: String(existingSub.ends_at) },
              error: null,
            });
          }
          if (isTrial) {
            throw new ResponseError(
              "O período de teste gratuito de 7 dias desta empresa já foi utilizado. Escolha um plano pago para continuar.",
              402,
            );
          }
          if (existingSub.status === "active") {
            throw new ResponseError(
              "Sua empresa já possui um plano ativo. Use a opção de alterar plano na página de assinatura.",
              409,
            );
          }
        }
        const trialEnds = new Date(Date.now() + 7 * 86400000).toISOString();
        const { error } = await admin.from("cf_workspace_subscriptions").upsert(
          {
            workspace_id: auth.workspaceId,
            plan_id: plan.id,
            status: "trial",
            billing_type: "trial",
            price_cents: 0,
            starts_at: new Date().toISOString(),
            ends_at: trialEnds,
            next_due_at: trialEnds,
            cancelled_at: null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "workspace_id" },
        );
        if (error) throw new ResponseError("Não foi possível iniciar o teste gratuito.", 500);
        return jsonResponse(req, { data: { mode: "trial", trial_ends_at: trialEnds }, error: null });
      }

      // Etapa 18 — regras de ciclo de assinatura antes de gerar nova cobrança.
      const { logSubscriptionEvent, planRank } = await import("./commercial.server");
      const currentLimits = await loadWorkspacePlanLimits(admin, auth.workspaceId);
      if (currentLimits.status === "active" && currentLimits.billingType === "lifetime") {
        throw new ResponseError(
          "Sua empresa já possui o plano Vitalício, que é definitivo e não precisa de nova contratação.",
          409,
        );
      }
      if (
        currentLimits.status === "active" &&
        currentLimits.billingType !== "trial" &&
        planRank(currentLimits.planSlug) > planRank(slug)
      ) {
        throw new ResponseError(
          "Sua empresa já possui um plano superior ativo. Escolha um plano igual ou superior para continuar.",
          409,
        );
      }

      // Idempotência: reaproveita PIX pendente e ainda válido do mesmo plano (evita cobranças duplicadas).
      const { data: pendingPayment } = await admin
        .from("cf_subscription_payments")
        .select(
          "id,mp_payment_id,plan_slug,plan_name,billing_type,amount_cents,original_amount_cents,discount_cents,coupon_code,pix_qr_code,pix_qr_code_base64,pix_ticket_url,pix_expires_at",
        )
        .eq("workspace_id", auth.workspaceId)
        .eq("plan_slug", slug)
        .eq("status", "pending")
        .gt("pix_expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (pendingPayment && pendingPayment.pix_qr_code) {
        return jsonResponse(req, {
          data: {
            mode: "checkout",
            payment_id: pendingPayment.id,
            mp_payment_id: pendingPayment.mp_payment_id,
            plan_slug: pendingPayment.plan_slug,
            plan_name: pendingPayment.plan_name,
            billing_type: pendingPayment.billing_type,
            amount_cents: pendingPayment.amount_cents,
            original_amount_cents: pendingPayment.original_amount_cents ?? pendingPayment.amount_cents,
            discount_cents: pendingPayment.discount_cents ?? 0,
            coupon_code: pendingPayment.coupon_code ?? "",
            pix_qr_code: pendingPayment.pix_qr_code,
            pix_qr_code_base64: pendingPayment.pix_qr_code_base64 ?? "",
            pix_ticket_url: pendingPayment.pix_ticket_url ?? "",
            pix_expires_at: pendingPayment.pix_expires_at,
            reused: true,
          },
          error: null,
        });
      }

      const creds = await loadPlatformMercadoPagoCredentials(admin);
      if (!creds) {
        throw new ResponseError(
          "O Mercado Pago da plataforma ainda não está configurado. Fale com o suporte.",
          503,
        );
      }

      // Cupom de desconto (opcional) — validado no servidor; preço oficial do plano não é alterado.
      let finalCents = priceCents;
      let discountCents = 0;
      let appliedCoupon: import("./commercial.server").CouponRow | undefined;
      const couponCodeInput = String(body.coupon_code ?? "").trim();
      if (couponCodeInput) {
        const { validateCoupon } = await import("./commercial.server");
        const check = await validateCoupon(admin, {
          code: couponCodeInput,
          planSlug: slug,
          billingType,
          amountCents: priceCents,
          workspaceId: auth.workspaceId,
          email: auth.email,
        });
        if (!check.ok) throw new ResponseError(check.error ?? "Cupom inválido.", 400);
        finalCents = check.finalCents;
        discountCents = check.discountCents;
        appliedCoupon = check.coupon;
      }

      // Etapa 50 — campanha promocional, indicação e recompensa de indicação também valem no
      // checkout interno (/assinatura), respeitando a prioridade e o não acúmulo configurados.
      const { selectBestBenefit } = await import("./advanced/campaign-rules");
      const { loadReferralSettings, resolveCheckoutBenefit } = await import("./advanced/campaigns.server");
      const { findApplicableReward, reserveRewardForPayment } = await import("./advanced/reward-apply.server");
      const referralCodeInput = String(body.referral_code ?? "").trim();
      const [settings, benefit, reward] = await Promise.all([
        loadReferralSettings(admin),
        resolveCheckoutBenefit(admin, {
          planSlug: slug,
          billingType,
          originalCents: priceCents,
          referralCode: referralCodeInput || undefined,
          email: auth.email,
          workspaceId: auth.workspaceId,
        }).catch(() => null),
        findApplicableReward(admin, {
          workspaceId: auth.workspaceId,
          planSlug: slug,
          originalCents: priceCents,
        }).catch(() => null),
      ]);
      const candidates: import("./advanced/campaign-rules").BenefitCandidate[] = [];
      if (appliedCoupon) {
        candidates.push({
          type: "manual_coupon",
          label: `Cupom ${appliedCoupon.code}`,
          discountCents,
          finalCents,
          couponId: appliedCoupon.id,
        });
      }
      if (benefit?.selection.applied) candidates.push(benefit.selection.applied);
      if (reward) {
        candidates.push({
          type: "referral_reward",
          label: reward.label,
          discountCents: reward.discountCents,
          finalCents: reward.finalCents,
        });
      }
      const chosen = selectBestBenefit(candidates, settings.priority_order, settings.allow_stacking, priceCents);
      const winner = chosen.applied;
      const appliedReward = winner?.type === "referral_reward" ? reward : null;
      const appliedReferral = winner?.type === "referral_new_customer" ? benefit : null;
      const appliedCampaign = winner?.type === "campaign" ? benefit : null;
      if (winner) {
        finalCents = chosen.finalCents;
        discountCents = chosen.discountCents;
      }
      if (winner?.type !== "manual_coupon") appliedCoupon = undefined;
      const benefitType = winner?.type ?? "none";
      const benefitLabel = winner?.label ?? "";

      const externalReference = `sub_${auth.workspaceId}_${slug}_${Date.now()}`;
      const { data: paymentRow, error: insertError } = await admin
        .from("cf_subscription_payments")
        .insert({
          workspace_id: auth.workspaceId,
          plan_id: plan.id,
          plan_slug: slug,
          plan_name: String(plan.name ?? slug),
          billing_type: billingType,
          amount_cents: finalCents,
          original_amount_cents: priceCents,
          discount_cents: discountCents,
          coupon_id: appliedCoupon?.id ?? null,
          coupon_code: appliedCoupon?.code ?? "",
          reward_id: appliedReward?.rewardId ?? null,
          benefit_type: benefitType,
          benefit_label: benefitLabel,
          status: "pending",
          mp_external_reference: externalReference,
          payer_email: auth.email,
          created_by: auth.userId,
        })
        .select("id")
        .single();
      if (insertError || !paymentRow) {
        throw new ResponseError("Não foi possível registrar a cobrança da assinatura.", 500);
      }

      if (appliedCoupon) {
        const { reserveCouponRedemption } = await import("./commercial.server");
        await reserveCouponRedemption(admin, {
          coupon: appliedCoupon,
          workspaceId: auth.workspaceId,
          paymentId: String(paymentRow.id),
          payerEmail: auth.email,
          originalCents: priceCents,
          discountCents,
        }).catch(() => null);
      }
      if (appliedReward) {
        const reserved = await reserveRewardForPayment(admin, {
          rewardId: appliedReward.rewardId,
          paymentId: String(paymentRow.id),
          planSlug: slug,
        }).catch(() => false);
        if (!reserved) {
          // Recompensa consumida em paralelo: desfaz o desconto e mantém a cobrança pelo preço cheio.
          finalCents = priceCents;
          discountCents = 0;
          await admin
            .from("cf_subscription_payments")
            .update({
              amount_cents: priceCents,
              discount_cents: 0,
              reward_id: null,
              benefit_type: "none",
              benefit_label: "",
              updated_at: new Date().toISOString(),
            })
            .eq("id", paymentRow.id);
        }
      }
      if (appliedCampaign?.campaignId) {
        await admin
          .from("cf_promo_benefit_uses")
          .insert({
            workspace_id: auth.workspaceId,
            payment_id: paymentRow.id,
            campaign_id: appliedCampaign.campaignId,
            benefit_type: "campaign",
            benefit_label: benefitLabel,
            plan_slug: slug,
            original_amount_cents: priceCents,
            discount_cents: discountCents,
            final_amount_cents: finalCents,
            status: "reserved",
          })
          .then(() => null, () => null);
      }
      if (appliedReferral?.referralCode) {
        const { registerReferralAttribution } = await import("./advanced/campaigns.server");
        const attribution = await registerReferralAttribution(admin, {
          code: appliedReferral.referralCode,
          email: auth.email,
          purchaseId: String(paymentRow.id),
          planSlug: slug,
          campaignId: appliedCampaign?.campaignId ?? null,
          discountType: appliedReferral.referralDiscountType,
          discountValue: appliedReferral.referralDiscountValue,
          discountCents: appliedReferral.referralDiscountCents,
        }).catch(() => null);
        if (attribution?.ok && attribution.referralId) {
          await admin
            .from("cf_referrals")
            .update({
              referred_subscription_payment_id: paymentRow.id,
              referred_workspace_id: auth.workspaceId,
              updated_at: new Date().toISOString(),
            })
            .eq("id", attribution.referralId)
            .then(() => null, () => null);
          await admin
            .from("cf_subscription_payments")
            .update({ referral_id: attribution.referralId })
            .eq("id", paymentRow.id)
            .then(() => null, () => null);
        }
      }

      const pix = await createSubscriptionPixPayment({
        creds,
        paymentRowId: String(paymentRow.id),
        externalReference,
        amountCents: finalCents,
        description: `Connect Finance · Plano ${String(plan.name ?? slug)}${billingType === "lifetime" ? " (pagamento único)" : " (mensal)"}`,
        payerEmail: auth.email,
        payerName: auth.displayName,
        payerCpf: String(body.cpf ?? "").replace(/\D/g, ""),
        origin: new URL(req.url).origin,
      });

      await admin
        .from("cf_subscription_payments")
        .update({
          mp_payment_id: pix.mpPaymentId,
          pix_qr_code: pix.qrCode,
          pix_qr_code_base64: pix.qrCodeBase64,
          pix_ticket_url: pix.ticketUrl,
          pix_expires_at: pix.expiresAt,
          updated_at: new Date().toISOString(),
        })
        .eq("id", paymentRow.id);

      // Histórico comercial: classifica compra, upgrade ou downgrade em relação ao plano atual.
      const currentRank = planRank(currentLimits.planSlug);
      const nextRank = planRank(slug);
      const eventType =
        currentLimits.status === "active" && currentRank > 0
          ? nextRank > currentRank
            ? "upgrade"
            : nextRank < currentRank
              ? "downgrade"
              : "renewal"
          : "purchase";
      await logSubscriptionEvent(admin, {
        workspaceId: auth.workspaceId,
        eventType,
        fromPlanSlug: currentLimits.planSlug,
        toPlanSlug: slug,
        amountCents: finalCents,
        metadata: { payment_id: paymentRow.id, coupon_code: appliedCoupon?.code ?? "" },
        actorUserId: auth.userId,
      }).catch(() => null);

      return jsonResponse(req, {
        data: {
          mode: "checkout",
          payment_id: paymentRow.id,
          mp_payment_id: pix.mpPaymentId,
          plan_slug: slug,
          plan_name: String(plan.name ?? slug),
          billing_type: billingType,
          amount_cents: finalCents,
          original_amount_cents: priceCents,
          discount_cents: discountCents,
          coupon_code: appliedCoupon?.code ?? "",
          benefit_type: benefitType,
          benefit_label: benefitLabel,
          pix_qr_code: pix.qrCode,
          pix_qr_code_base64: pix.qrCodeBase64,
          pix_ticket_url: pix.ticketUrl,
          pix_expires_at: pix.expiresAt,
        },
        error: null,
      });
    }

    throw new ResponseError("Operação de assinatura inválida.", 400);
  } catch (err) {
    const status = err instanceof ResponseError ? err.status : 500;
    return jsonResponse(
      req,
      {
        data: null,
        error:
          err instanceof ResponseError
            ? err.message
            : "Não foi possível concluir a operação de assinatura.",
      },
      status,
    );
  }
}

export { mapMpStatusToPaymentStatus };
