import type { SupabaseClient } from "@supabase/supabase-js";

export interface CommercialSettings {
  referralProgramEnabled: boolean;
  referralCommissionPct: number;
  referralBenefitDays: number;
  referralBenefitCents: number;
  referralRules: string;
  couponsEnabled: boolean;
}

export interface CouponRow {
  id: string;
  code: string;
  description: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  plan_slugs: string[];
  billing_types: string[];
  max_uses: number;
  max_uses_per_workspace: number;
  used_count: number;
  valid_from: string | null;
  valid_until: string | null;
  is_active: boolean;
  campaign_id: string | null;
}

export function normalizeCode(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32);
}

export function normalizeEmail(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 160);
}

export async function loadCommercialSettings(admin: SupabaseClient): Promise<CommercialSettings> {
  const { data } = await admin
    .from("cf_platform_commercial_settings")
    .select("referral_program_enabled,referral_commission_pct,referral_benefit_days,referral_benefit_cents,referral_rules,coupons_enabled")
    .eq("id", "commercial")
    .maybeSingle();
  return {
    referralProgramEnabled: Boolean(data?.referral_program_enabled ?? false),
    referralCommissionPct: Number(data?.referral_commission_pct ?? 0),
    referralBenefitDays: Number(data?.referral_benefit_days ?? 0),
    referralBenefitCents: Number(data?.referral_benefit_cents ?? 0),
    referralRules: String(data?.referral_rules ?? ""),
    couponsEnabled: Boolean(data?.coupons_enabled ?? false),
  };
}

export function computeDiscountCents(coupon: CouponRow, amountCents: number): number {
  const base = Math.max(0, Math.round(amountCents));
  if (base <= 0) return 0;
  let discount =
    coupon.discount_type === "percent"
      ? Math.floor((base * Math.max(0, Math.min(100, Number(coupon.discount_value)))) / 100)
      : Math.max(0, Math.round(Number(coupon.discount_value)));
  // O desconto nunca zera a cobrança: o valor final mínimo é R$ 1,00 quando há valor original.
  const minFinal = base > 100 ? 100 : base;
  discount = Math.min(discount, base - minFinal);
  return Math.max(0, discount);
}

export interface CouponValidation {
  ok: boolean;
  error?: string;
  coupon?: CouponRow;
  discountCents: number;
  finalCents: number;
}

export async function validateCoupon(
  admin: SupabaseClient,
  params: {
    code: string;
    planSlug: string;
    billingType: string;
    amountCents: number;
    workspaceId?: string | null;
    email?: string | null;
  },
): Promise<CouponValidation> {
  const code = normalizeCode(params.code);
  const base = Math.max(0, Math.round(params.amountCents));
  if (!code) return { ok: false, error: "Informe o código do cupom.", discountCents: 0, finalCents: base };
  const settings = await loadCommercialSettings(admin);
  if (!settings.couponsEnabled) {
    return { ok: false, error: "Os cupons estão desativados pela administração da plataforma.", discountCents: 0, finalCents: base };
  }
  const { data } = await admin.from("cf_coupons").select("*").eq("code", code).maybeSingle();
  if (!data) return { ok: false, error: "Cupom não encontrado.", discountCents: 0, finalCents: base };
  const coupon = data as unknown as CouponRow;
  if (!coupon.is_active) return { ok: false, error: "Este cupom não está mais ativo.", discountCents: 0, finalCents: base };
  const now = Date.now();
  if (coupon.valid_from && new Date(coupon.valid_from).getTime() > now) {
    return { ok: false, error: "Este cupom ainda não está válido.", discountCents: 0, finalCents: base };
  }
  if (coupon.valid_until && new Date(coupon.valid_until).getTime() < now) {
    return { ok: false, error: "Este cupom expirou.", discountCents: 0, finalCents: base };
  }
  const plans = Array.isArray(coupon.plan_slugs) ? coupon.plan_slugs : [];
  if (plans.length > 0 && !plans.includes(params.planSlug)) {
    return { ok: false, error: "Este cupom não é válido para o plano selecionado.", discountCents: 0, finalCents: base };
  }
  const billings = Array.isArray(coupon.billing_types) ? coupon.billing_types : [];
  if (billings.length > 0 && !billings.includes(params.billingType)) {
    return { ok: false, error: "Este cupom não é válido para esta forma de contratação.", discountCents: 0, finalCents: base };
  }
  if (Number(coupon.max_uses) > 0 && Number(coupon.used_count) >= Number(coupon.max_uses)) {
    return { ok: false, error: "Este cupom atingiu o limite de utilizações.", discountCents: 0, finalCents: base };
  }
  if (params.workspaceId && Number(coupon.max_uses_per_workspace) > 0) {
    const { count } = await admin
      .from("cf_coupon_redemptions")
      .select("id", { count: "exact", head: true })
      .eq("coupon_id", coupon.id)
      .eq("workspace_id", params.workspaceId)
      .neq("status", "cancelled");
    if ((count ?? 0) >= Number(coupon.max_uses_per_workspace)) {
      return { ok: false, error: "Este cupom já foi utilizado por esta empresa.", discountCents: 0, finalCents: base };
    }
  }
  if (params.email) {
    const { count } = await admin
      .from("cf_coupon_redemptions")
      .select("id", { count: "exact", head: true })
      .eq("coupon_id", coupon.id)
      .eq("payer_email", normalizeEmail(params.email))
      .neq("status", "cancelled");
    if ((count ?? 0) >= Math.max(1, Number(coupon.max_uses_per_workspace) || 1)) {
      return { ok: false, error: "Este cupom já foi utilizado com este e-mail.", discountCents: 0, finalCents: base };
    }
  }
  const discountCents = computeDiscountCents(coupon, base);
  return { ok: true, coupon, discountCents, finalCents: base - discountCents };
}

export async function reserveCouponRedemption(
  admin: SupabaseClient,
  params: {
    coupon: CouponRow;
    workspaceId?: string | null;
    purchaseId?: string | null;
    paymentId?: string | null;
    payerEmail: string;
    originalCents: number;
    discountCents: number;
  },
): Promise<void> {
  const finalCents = Math.max(0, params.originalCents - params.discountCents);
  const { error } = await admin.from("cf_coupon_redemptions").insert({
    coupon_id: params.coupon.id,
    coupon_code: params.coupon.code,
    workspace_id: params.workspaceId ?? null,
    purchase_id: params.purchaseId ?? null,
    payment_id: params.paymentId ?? null,
    payer_email: normalizeEmail(params.payerEmail),
    original_amount_cents: params.originalCents,
    discount_cents: params.discountCents,
    final_amount_cents: finalCents,
    status: "reserved",
  });
  if (!error) {
    await admin
      .from("cf_coupons")
      .update({ used_count: Number(params.coupon.used_count ?? 0) + 1, updated_at: new Date().toISOString() })
      .eq("id", params.coupon.id);
  }
}

export async function confirmCouponRedemption(
  admin: SupabaseClient,
  params: { purchaseId?: string | null; paymentId?: string | null },
): Promise<void> {
  const patch = { status: "applied", applied_at: new Date().toISOString() };
  if (params.purchaseId) {
    await admin
      .from("cf_coupon_redemptions")
      .update(patch)
      .eq("purchase_id", params.purchaseId)
      .eq("status", "reserved");
  }
  if (params.paymentId) {
    await admin
      .from("cf_coupon_redemptions")
      .update(patch)
      .eq("payment_id", params.paymentId)
      .eq("status", "reserved");
  }
}

export async function cancelCouponRedemption(
  admin: SupabaseClient,
  params: { purchaseId?: string | null; paymentId?: string | null },
): Promise<void> {
  const query = admin.from("cf_coupon_redemptions").select("id, coupon_id").eq("status", "reserved");
  const { data } = params.purchaseId
    ? await query.eq("purchase_id", params.purchaseId)
    : await query.eq("payment_id", params.paymentId ?? "");
  for (const row of data ?? []) {
    await admin.from("cf_coupon_redemptions").update({ status: "cancelled" }).eq("id", row.id);
    const { data: coupon } = await admin
      .from("cf_coupons")
      .select("used_count")
      .eq("id", row.coupon_id)
      .maybeSingle();
    if (coupon) {
      await admin
        .from("cf_coupons")
        .update({ used_count: Math.max(0, Number(coupon.used_count ?? 1) - 1) })
        .eq("id", row.coupon_id);
    }
  }
}

export interface ReferralRegistration {
  ok: boolean;
  reason?: string;
  referralId?: string;
  fraud?: boolean;
}

/**
 * Registra um indicado a partir do código de indicação.
 * Regras antifraude: bloqueia autoindicação (mesma empresa, mesmo e-mail do dono do código),
 * e-mail já indicado pelo mesmo código e código inexistente/inativo.
 */
export async function registerReferral(
  admin: SupabaseClient,
  params: {
    code: string;
    email: string;
    purchaseId?: string | null;
    workspaceId?: string | null;
  },
): Promise<ReferralRegistration> {
  const code = normalizeCode(params.code);
  const email = normalizeEmail(params.email);
  if (!code) return { ok: false, reason: "Código de indicação vazio." };
  const { data: codeRow } = await admin
    .from("cf_referral_codes")
    .select("workspace_id, code, is_active")
    .eq("code", code)
    .maybeSingle();
  if (!codeRow || !codeRow.is_active) return { ok: false, reason: "Código de indicação inválido." };
  const referrerWorkspaceId = String(codeRow.workspace_id);
  if (params.workspaceId && params.workspaceId === referrerWorkspaceId) {
    return { ok: false, reason: "Autoindicação não é permitida.", fraud: true };
  }
  const { data: referrerWs } = await admin
    .from("cf_workspaces")
    .select("email, document_cnpj")
    .eq("id", referrerWorkspaceId)
    .maybeSingle();
  const referrerEmail = normalizeEmail(referrerWs?.email);
  if (referrerEmail && email && referrerEmail === email) {
    return { ok: false, reason: "Autoindicação não é permitida.", fraud: true };
  }
  if (params.purchaseId) {
    const { data: existing } = await admin
      .from("cf_referrals")
      .select("id")
      .eq("referred_purchase_id", params.purchaseId)
      .maybeSingle();
    if (existing) return { ok: true, referralId: String(existing.id) };
  }
  const { data: duplicate } = await admin
    .from("cf_referrals")
    .select("id")
    .eq("referrer_workspace_id", referrerWorkspaceId)
    .eq("referred_email", email)
    .limit(1)
    .maybeSingle();
  if (duplicate) {
    return { ok: false, reason: "Este e-mail já foi indicado por este código.", fraud: true };
  }
  const { data: inserted, error } = await admin
    .from("cf_referrals")
    .insert({
      referrer_workspace_id: referrerWorkspaceId,
      referral_code: code,
      referred_email: email,
      referred_workspace_id: params.workspaceId ?? null,
      referred_purchase_id: params.purchaseId ?? null,
      status: "registered",
    })
    .select("id")
    .single();
  if (error || !inserted) return { ok: false, reason: "Não foi possível registrar a indicação." };
  return { ok: true, referralId: String(inserted.id) };
}

/**
 * Converte a indicação quando o pagamento é aprovado. Benefícios só são gerados
 * quando o programa de indicação estiver ativado pela Central Administrativa.
 */
export async function convertReferral(
  admin: SupabaseClient,
  params: { purchaseId?: string | null; workspaceId?: string | null; amountCents: number },
): Promise<void> {
  let referral: Record<string, unknown> | null = null;
  if (params.purchaseId) {
    const { data } = await admin
      .from("cf_referrals")
      .select("id, referrer_workspace_id, status, fraud_flag")
      .eq("referred_purchase_id", params.purchaseId)
      .maybeSingle();
    referral = (data as Record<string, unknown> | null) ?? null;
  }
  if (!referral && params.workspaceId) {
    const { data } = await admin
      .from("cf_referrals")
      .select("id, referrer_workspace_id, status, fraud_flag")
      .eq("referred_workspace_id", params.workspaceId)
      .eq("status", "registered")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    referral = (data as Record<string, unknown> | null) ?? null;
  }
  if (!referral || referral.status === "converted" || referral.fraud_flag) return;
  const referrerWorkspaceId = String(referral.referrer_workspace_id);
  if (params.workspaceId && params.workspaceId === referrerWorkspaceId) return;

  await admin
    .from("cf_referrals")
    .update({
      status: "converted",
      converted_at: new Date().toISOString(),
      referred_workspace_id: params.workspaceId ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", referral.id);

  const settings = await loadCommercialSettings(admin);
  if (!settings.referralProgramEnabled) return;
  const commissionCents = Math.round(
    (Math.max(0, params.amountCents) * Math.max(0, settings.referralCommissionPct)) / 100,
  );
  if (commissionCents > 0) {
    await admin.from("cf_referral_benefits").insert({
      workspace_id: referrerWorkspaceId,
      referral_id: referral.id,
      kind: "commission",
      amount_cents: commissionCents,
      status: "pending",
      note: "Comissão de indicação convertida (pendente de aprovação).",
    });
  }
  if (settings.referralBenefitCents > 0 || settings.referralBenefitDays > 0) {
    await admin.from("cf_referral_benefits").insert({
      workspace_id: referrerWorkspaceId,
      referral_id: referral.id,
      kind: settings.referralBenefitCents > 0 ? "credit" : "discount_days",
      amount_cents: settings.referralBenefitCents,
      days: settings.referralBenefitDays,
      status: "pending",
      note: "Benefício de indicação (pendente de aprovação).",
    });
  }
}

export async function logSubscriptionEvent(
  admin: SupabaseClient,
  params: {
    workspaceId: string;
    eventType: string;
    fromPlanSlug?: string;
    toPlanSlug?: string;
    amountCents?: number;
    metadata?: Record<string, unknown>;
    actorUserId?: string | null;
  },
): Promise<void> {
  await admin.from("cf_subscription_events").insert({
    workspace_id: params.workspaceId,
    event_type: params.eventType,
    from_plan_slug: params.fromPlanSlug ?? "",
    to_plan_slug: params.toPlanSlug ?? "",
    amount_cents: Math.round(params.amountCents ?? 0),
    metadata: params.metadata ?? {},
    actor_user_id: params.actorUserId ?? null,
  });
}

export function planRank(slug: string): number {
  const order: Record<string, number> = { gratuito: 0, basico: 1, pro: 2, business: 3, vitalicio: 4 };
  return order[slug] ?? 0;
}
