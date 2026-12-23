import type { SupabaseClient } from "@supabase/supabase-js";
import { OFFICIAL_PLANS } from "@/lib/plans";
import {
  availableForPayout,
  computeAutomaticCommission,
  conversionRate,
  isPartnerOperational,
  validateOfferForCheckout,
} from "./partner-commerce";

/**
 * Etapa 19 — Operação comercial de parceiros: atribuição de vendas, comissões
 * automáticas idempotentes, estornos, carteira e solicitações de repasse.
 * Toda decisão é tomada no servidor; nada depende de parâmetros do navegador.
 */

export interface ResolvedAttribution {
  partner: { id: string; slug: string; commercial_name: string; commission_pct: number; payout_hold_days: number } | null;
  offer: { id: string; name: string; price_cents: number; commission_pct_override: number | null } | null;
  priceCents: number;
  commissionPct: number;
  source: "link" | "offer" | "invite" | "manual" | "";
  code: string;
  error: string | null;
}

function officialPriceCents(slug: string): number | null {
  const plan = OFFICIAL_PLANS.find((p) => p.slug === slug);
  return plan ? plan.priceCents : null;
}

/**
 * Resolve a atribuição de uma compra a partir do código de parceiro e/ou da oferta.
 * Retorna erro quando o parceiro está inativo/não aprovado ou a oferta é inválida.
 */
export async function resolvePartnerAttribution(
  admin: SupabaseClient,
  input: { partnerCode?: string; offerCode?: string; planSlug: string; officialPriceCents?: number },
): Promise<ResolvedAttribution> {
  const basePrice = input.officialPriceCents ?? officialPriceCents(input.planSlug) ?? 0;
  const empty: ResolvedAttribution = {
    partner: null,
    offer: null,
    priceCents: basePrice,
    commissionPct: 0,
    source: "",
    code: "",
    error: null,
  };
  const partnerCode = String(input.partnerCode ?? "").trim().toLowerCase().slice(0, 64);
  const offerCode = String(input.offerCode ?? "").trim().toLowerCase().slice(0, 64);
  if (!partnerCode && !offerCode) return empty;

  let offer: Record<string, unknown> | null = null;
  if (offerCode) {
    const { data } = await admin
      .from("cf_partner_offers")
      .select("*")
      .ilike("offer_code", offerCode)
      .maybeSingle();
    offer = (data as Record<string, unknown> | null) ?? null;
    if (!offer) return { ...empty, error: "Oferta não encontrada." };
  }

  const partnerId = offer ? String(offer.partner_id) : "";
  let partnerQuery = admin.from("cf_partners").select("*");
  partnerQuery = partnerId ? partnerQuery.eq("id", partnerId) : partnerQuery.eq("slug", partnerCode);
  const { data: partnerRow } = await partnerQuery.maybeSingle();
  const partner = (partnerRow as Record<string, unknown> | null) ?? null;
  if (!partner) return { ...empty, error: "Parceiro não encontrado." };
  if (!isPartnerOperational({ status: String(partner.status ?? ""), approval_status: partner.approval_status as string | null })) {
    return { ...empty, error: "Parceiro inativo ou aguardando aprovação." };
  }
  if (partnerCode && String(partner.slug) !== partnerCode) {
    return { ...empty, error: "Código de parceiro não corresponde à oferta." };
  }

  const partnerInfo = {
    id: String(partner.id),
    slug: String(partner.slug),
    commercial_name: String(partner.commercial_name ?? ""),
    commission_pct: Number(partner.commission_pct ?? 0),
    payout_hold_days: Number(partner.payout_hold_days ?? 0),
  };

  if (!offer) {
    return {
      partner: partnerInfo,
      offer: null,
      priceCents: basePrice,
      commissionPct: partnerInfo.commission_pct,
      source: "link",
      code: partnerInfo.slug,
      error: null,
    };
  }

  const check = validateOfferForCheckout(
    {
      active: Boolean(offer.active),
      expiresAt: offer.expires_at ? String(offer.expires_at) : null,
      maxRedemptions: Number(offer.max_redemptions ?? 0),
      redemptionsCount: Number(offer.redemptions_count ?? 0),
      planSlug: input.planSlug,
      priceCents: Number(offer.price_cents ?? 0),
      officialPriceCents: basePrice,
      allowedPlanSlugs: Array.isArray(partner.allowed_plan_slugs) ? (partner.allowed_plan_slugs as string[]) : [],
      licenseCostCents: Number(partner.license_cost_cents ?? 0),
      maxDiscountPct: Number(partner.max_discount_pct ?? 0),
      canSetPrices: Boolean(partner.can_set_prices),
      canCreateOffers: Boolean(partner.can_create_offers),
    },
    Date.now(),
  );
  if (!check.ok) return { ...empty, error: check.error };
  if (String(offer.plan_slug) !== input.planSlug) {
    return { ...empty, error: "A oferta não corresponde ao plano escolhido." };
  }

  const override =
    offer.commission_pct_override === null || offer.commission_pct_override === undefined
      ? null
      : Number(offer.commission_pct_override);

  return {
    partner: partnerInfo,
    offer: {
      id: String(offer.id),
      name: String(offer.name ?? ""),
      price_cents: Number(offer.price_cents ?? 0),
      commission_pct_override: override,
    },
    priceCents: Number(offer.price_cents ?? 0),
    commissionPct: override !== null ? override : partnerInfo.commission_pct,
    source: "offer",
    code: String(offer.offer_code ?? offerCode),
    error: null,
  };
}

/** Registra a atribuição da venda (origem da contratação e taxa de conversão). */
export async function recordAttribution(
  admin: SupabaseClient,
  params: {
    partnerId: string;
    offerId?: string | null;
    code: string;
    source: string;
    purchaseId?: string | null;
    workspaceId?: string | null;
    converted?: boolean;
  },
): Promise<void> {
  await admin
    .from("cf_partner_attributions")
    .insert({
      partner_id: params.partnerId,
      offer_id: params.offerId ?? null,
      code: params.code,
      source: params.source || "link",
      purchase_id: params.purchaseId ?? null,
      workspace_id: params.workspaceId ?? null,
      converted: Boolean(params.converted),
      converted_at: params.converted ? new Date().toISOString() : null,
    })
    .then(() => undefined, () => undefined);
}

/** Marca a atribuição como convertida e incrementa o uso da oferta (uma única vez). */
export async function markAttributionConverted(
  admin: SupabaseClient,
  params: { purchaseId: string; workspaceId?: string | null; offerId?: string | null },
): Promise<void> {
  const { data: rows } = await admin
    .from("cf_partner_attributions")
    .select("id, converted")
    .eq("purchase_id", params.purchaseId);
  let convertedNow = 0;
  for (const row of rows ?? []) {
    if (row.converted) {
      // Etapa 22 — atribuição já convertida no pagamento recebe a empresa quando o vínculo acontece.
      if (params.workspaceId) {
        await admin
          .from("cf_partner_attributions")
          .update({ workspace_id: params.workspaceId })
          .eq("id", row.id)
          .is("workspace_id", null)
          .then(() => undefined, () => undefined);
      }
      continue;
    }
    const { data: updated } = await admin
      .from("cf_partner_attributions")
      .update({
        converted: true,
        converted_at: new Date().toISOString(),
        workspace_id: params.workspaceId ?? null,
      })
      .eq("id", row.id)
      .eq("converted", false)
      .select("id");
    if (Array.isArray(updated) ? updated.length > 0 : Boolean(updated)) convertedNow += 1;
  }
  // Etapa 22 — o uso da oferta só é contado quando a atribuição realmente converteu
  // (webhook de pagamento + vínculo da compra à empresa não podem contar em dobro).
  if (params.offerId && convertedNow > 0) {
    const { data: offer } = await admin
      .from("cf_partner_offers")
      .select("id, redemptions_count")
      .eq("id", params.offerId)
      .maybeSingle();
    if (offer) {
      await admin
        .from("cf_partner_offers")
        .update({ redemptions_count: Number(offer.redemptions_count ?? 0) + 1 })
        .eq("id", offer.id);
    }
  }
}

async function auditCommission(
  admin: SupabaseClient,
  params: { commissionId: string; partnerId: string; action: string; actorUserId?: string | null; details?: Record<string, unknown> },
): Promise<void> {
  await admin
    .from("cf_partner_commission_audit")
    .insert({
      commission_id: params.commissionId,
      partner_id: params.partnerId,
      action: params.action,
      actor_user_id: params.actorUserId ?? null,
      details: params.details ?? {},
    })
    .then(() => undefined, () => undefined);
}

/**
 * Cria a comissão automática de um pagamento aprovado. Idempotente: a chave
 * (partner_id, reference_type, reference_id) impede duplicidade por webhook repetido.
 */
export async function createAutomaticCommission(
  admin: SupabaseClient,
  params: {
    partnerId: string;
    workspaceId?: string | null;
    referenceType: "purchase" | "subscription_payment" | "renewal";
    referenceId: string;
    baseCents: number;
    partnerPct: number;
    offerPctOverride?: number | null;
    holdDays?: number;
    transactionRef?: string;
    note?: string;
  },
): Promise<{ created: boolean; commissionId?: string; amountCents?: number }> {
  if (!params.partnerId || !params.referenceId) return { created: false };
  const { data: existing } = await admin
    .from("cf_partner_commissions")
    .select("id")
    .eq("partner_id", params.partnerId)
    .eq("reference_type", params.referenceType)
    .eq("reference_id", params.referenceId)
    .maybeSingle();
  if (existing?.id) return { created: false, commissionId: String(existing.id) };

  const calc = computeAutomaticCommission({
    baseCents: params.baseCents,
    partnerPct: params.partnerPct,
    offerPctOverride: params.offerPctOverride ?? null,
    holdDays: params.holdDays ?? 0,
    paidAtMs: Date.now(),
  });
  if (calc.amountCents <= 0) return { created: false };

  const { data, error } = await admin
    .from("cf_partner_commissions")
    .insert({
      partner_id: params.partnerId,
      workspace_id: params.workspaceId ?? null,
      reference_type: params.referenceType,
      reference_id: params.referenceId,
      base_cents: calc.baseCents,
      gross_cents: calc.baseCents,
      pct: calc.pct,
      amount_cents: calc.amountCents,
      status: "pending",
      rule: calc.rule,
      transaction_ref: params.transactionRef ?? params.referenceId,
      available_at: calc.availableAt,
      note: params.note ?? "",
    })
    .select("id")
    .single();
  if (error || !data) return { created: false };
  await auditCommission(admin, {
    commissionId: String(data.id),
    partnerId: params.partnerId,
    action: "created",
    details: { base_cents: calc.baseCents, pct: calc.pct, amount_cents: calc.amountCents, rule: calc.rule },
  });
  return { created: true, commissionId: String(data.id), amountCents: calc.amountCents };
}

/**
 * Estorna (reverte) a comissão de uma transação cujo pagamento foi estornado,
 * cancelado ou sofreu chargeback. Nunca apaga o registro histórico.
 */
export async function reverseCommissionForReference(
  admin: SupabaseClient,
  params: { referenceType: string; referenceId: string; reason: string; actorUserId?: string | null },
): Promise<{ reversed: number }> {
  const { data: rows } = await admin
    .from("cf_partner_commissions")
    .select("id, partner_id, status, amount_cents")
    .eq("reference_type", params.referenceType)
    .eq("reference_id", params.referenceId);
  let reversed = 0;
  for (const row of rows ?? []) {
    if (row.status === "reversed" || row.status === "cancelled") continue;
    await admin
      .from("cf_partner_commissions")
      .update({
        status: "reversed",
        reversed_at: new Date().toISOString(),
        reversal_reason: params.reason.slice(0, 300),
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    await auditCommission(admin, {
      commissionId: String(row.id),
      partnerId: String(row.partner_id),
      action: "reversed",
      actorUserId: params.actorUserId ?? null,
      details: { reason: params.reason, previous_status: row.status, amount_cents: row.amount_cents },
    });
    reversed += 1;
  }
  return { reversed };
}

/** Carteira consolidada do parceiro (escopo já validado pelo chamador). */
export async function loadPartnerWallet(admin: SupabaseClient, partnerIds: string[]) {
  const [attrRes, payoutsRes, requestsRes, commissionsRes] = await Promise.all([
    admin
      .from("cf_partner_attributions")
      .select("id, partner_id, offer_id, code, source, purchase_id, workspace_id, converted, created_at, converted_at")
      .in("partner_id", partnerIds)
      .order("created_at", { ascending: false })
      .limit(300),
    admin
      .from("cf_partner_payouts")
      .select("id, partner_id, amount_cents, commissions_count, method, reference, note, status, paid_at, created_at")
      .in("partner_id", partnerIds)
      .order("paid_at", { ascending: false })
      .limit(100),
    admin
      .from("cf_partner_payout_requests")
      .select("id, partner_id, amount_cents, status, method, external_reference, receipt_url, note, review_note, reviewed_at, paid_at, created_at")
      .in("partner_id", partnerIds)
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("cf_partner_commissions")
      .select("id, partner_id, workspace_id, reference_type, reference_id, base_cents, gross_cents, pct, amount_cents, status, rule, transaction_ref, available_at, reversed_at, reversal_reason, note, created_at")
      .in("partner_id", partnerIds)
      .order("created_at", { ascending: false })
      .limit(300),
  ]);
  const attributions = attrRes.data ?? [];
  const commissions = commissionsRes.data ?? [];
  const converted = attributions.filter((a) => a.converted).length;
  const sum = (status: string) =>
    commissions
      .filter((c) => c.status === status)
      .reduce((acc, c) => acc + Number(c.amount_cents ?? 0), 0);
  const availableCents = availableForPayout(
    commissions.map((c) => ({
      status: String(c.status),
      amount_cents: Number(c.amount_cents ?? 0),
      available_at: c.available_at ? String(c.available_at) : null,
    })),
    Date.now(),
  );
  return {
    attributions,
    payouts: payoutsRes.data ?? [],
    payout_requests: requestsRes.data ?? [],
    commissions,
    wallet_summary: {
      attributions: attributions.length,
      converted,
      conversion_rate: conversionRate(attributions.length, converted),
      pending_cents: sum("pending"),
      approved_cents: sum("approved"),
      available_cents: availableCents,
      paid_cents: sum("paid"),
      reversed_cents: sum("reversed"),
    },
  };
}
