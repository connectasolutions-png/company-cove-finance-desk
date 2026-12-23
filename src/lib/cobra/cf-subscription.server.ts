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
  const [clients, charges, messages, members, payments, sub] = await Promise.all([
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
      const summary = await buildSubscriptionSummary(admin, auth.workspaceId);
      return jsonResponse(req, { data: summary, error: null });
    }

    // POST ?action=claim — vincula à empresa recém-criada uma compra pública já paga
    if (req.method === "POST" && action === "claim") {
      assertAdminRole(auth);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const purchaseId = String(body.purchase_id ?? "").trim();
      const accessToken = String(body.access_token ?? "").trim();
      if (!purchaseId || !accessToken) {
        throw new ResponseError("Compra não informada.", 400);
      }
      const { sha256Hex } = await import("./crypto.server");
      const tokenHash = await sha256Hex(accessToken);
      const { data: purchase } = await admin
        .from("cf_plan_purchases")
        .select("id,plan_id,plan_slug,plan_name,billing_type,amount_cents,status,workspace_id,access_token_hash")
        .eq("id", purchaseId)
        .maybeSingle();
      if (!purchase || String(purchase.access_token_hash ?? "") !== tokenHash) {
        throw new ResponseError("Compra não encontrada.", 404);
      }
      if (purchase.status !== "approved") {
        throw new ResponseError("O pagamento desta compra ainda não foi confirmado.", 402);
      }
      if (purchase.workspace_id && String(purchase.workspace_id) !== auth.workspaceId) {
        throw new ResponseError("Esta compra já foi vinculada a outra empresa.", 409);
      }
      const now = new Date();
      const isLifetime = String(purchase.billing_type ?? "") === "lifetime";
      const isTrial = String(purchase.billing_type ?? "") === "trial";
      // Auditoria Etapa 5: uma compra de teste gratuito não pode rebaixar uma empresa que já tem plano pago ativo.
      if (isTrial) {
        const { data: currentSub } = await admin
          .from("cf_workspace_subscriptions")
          .select("status, billing_type")
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();
        if (
          currentSub &&
          currentSub.status === "active" &&
          String(currentSub.billing_type ?? "") !== "trial"
        ) {
          throw new ResponseError(
            "Sua empresa já possui um plano pago ativo. O teste gratuito não pode ser aplicado sobre ele.",
            409,
          );
        }
      }
      const nextDue = isLifetime ? null : new Date(now.getTime() + (isTrial ? 7 : 30) * 86400000).toISOString();
      const { error: subError } = await admin.from("cf_workspace_subscriptions").upsert(
        {
          workspace_id: auth.workspaceId,
          plan_id: purchase.plan_id,
          status: isTrial ? "trial" : "active",
          billing_type: String(purchase.billing_type ?? "monthly"),
          price_cents: Number(purchase.amount_cents ?? 0),
          starts_at: now.toISOString(),
          ends_at: nextDue,
          next_due_at: nextDue,
          cancelled_at: null,
          updated_at: now.toISOString(),
        },
        { onConflict: "workspace_id" },
      );
      if (subError) throw new ResponseError("Não foi possível ativar o plano na sua empresa.", 500);
      await admin
        .from("cf_plan_purchases")
        .update({ workspace_id: auth.workspaceId, claimed_at: now.toISOString(), updated_at: now.toISOString() })
        .eq("id", purchaseId);
      const { convertReferral, logSubscriptionEvent } = await import("./commercial.server");
      await convertReferral(admin, {
        purchaseId,
        workspaceId: auth.workspaceId,
        amountCents: Number(purchase.amount_cents ?? 0),
      }).catch(() => null);
      await logSubscriptionEvent(admin, {
        workspaceId: auth.workspaceId,
        eventType: "purchase",
        toPlanSlug: String(purchase.plan_slug ?? ""),
        amountCents: Number(purchase.amount_cents ?? 0),
        metadata: { purchase_id: purchaseId, billing_type: purchase.billing_type },
        actorUserId: auth.userId,
      }).catch(() => null);
      const summary = await buildSubscriptionSummary(admin, auth.workspaceId);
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
      const { logSubscriptionEvent, planRank } = await import("./commercial.server");
      const currentLimits = await loadWorkspacePlanLimits(admin, auth.workspaceId);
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
