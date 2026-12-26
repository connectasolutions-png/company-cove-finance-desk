import type { SupabaseClient } from "@supabase/supabase-js";
import { OFFICIAL_PLANS } from "@/lib/plans";
import {
  type BenefitCandidate,
  type BenefitSelection,
  type CampaignStatus,
  type DiscountType,
  type PlanDiscountRule,
  type ProgressiveTier,
  type ReferredBenefitRule,
  type RewardModel,
  type RewardRule,
  checkReferralFraud,
  clampPct,
  computeReferralReward,
  effectiveCampaignStatus,
  evaluatePlanRule,
  evaluateReferredBenefit,
  isCampaignLive,
  nonNegativeInt,
  normalizeDocument,
  normalizeReferralCode,
  parseProgressiveTiers,
  selectBestBenefit,
} from "./campaign-rules";

export interface CampaignRow {
  id: string;
  name: string;
  banner_title: string;
  promo_text: string;
  description: string;
  image_url: string;
  accent_color: string;
  button_label: string;
  button_url: string;
  starts_at: string | null;
  ends_at: string | null;
  status: CampaignStatus;
  show_home: boolean;
  show_plans: boolean;
  show_plan_cards: boolean;
  banner_position: string;
  priority: number;
  max_uses: number;
  used_count: number;
  allow_stacking: boolean;
  created_at: string;
  updated_at: string;
}

export interface CampaignPlanRow extends PlanDiscountRule {
  id: string;
  campaign_id: string;
}

export interface ReferralSettingsRow extends RewardRule, ReferredBenefitRule {
  id: string;
  enabled: boolean;
  client_area_enabled: boolean;
  allow_stacking: boolean;
  priority_order: string[];
  max_referrals_per_campaign: number;
  reward_on_trial: boolean;
  reward_plan_slugs: string[];
  updated_at: string;
}

const DEFAULT_PRIORITY = ["campaign", "referral_new_customer", "referral_reward", "manual_coupon"];

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export function normalizeReferralSettings(raw: unknown): ReferralSettingsRow {
  const r = asRecord(raw);
  const tiers = parseProgressiveTiers(r["progressive_tiers"]);
  const order = Array.isArray(r["priority_order"])
    ? (r["priority_order"] as unknown[]).map((v) => String(v)).filter(Boolean)
    : DEFAULT_PRIORITY;
  return {
    id: String(r["id"] ?? "default"),
    enabled: Boolean(r["enabled"] ?? false),
    client_area_enabled: Boolean(r["client_area_enabled"] ?? true),
    reward_model: (String(r["reward_model"] ?? "next_invoice_percent") as RewardModel),
    reward_percent: clampPct(r["reward_percent"]),
    reward_fixed_cents: nonNegativeInt(r["reward_fixed_cents"]),
    reward_duration_days: nonNegativeInt(r["reward_duration_days"]),
    reward_validity_days: nonNegativeInt(r["reward_validity_days"]),
    reward_max_discount_pct: clampPct(r["reward_max_discount_pct"] ?? 100),
    reward_plan_slugs: Array.isArray(r["reward_plan_slugs"])
      ? (r["reward_plan_slugs"] as unknown[]).map((v) => String(v))
      : [],
    progressive_tiers: tiers,
    referred_discount_type: (String(r["referred_discount_type"] ?? "percent") as DiscountType),
    referred_discount_value: nonNegativeInt(r["referred_discount_value"]),
    referred_plan_slugs: Array.isArray(r["referred_plan_slugs"])
      ? (r["referred_plan_slugs"] as unknown[]).map((v) => String(v))
      : [],
    referred_valid_until: r["referred_valid_until"] ? String(r["referred_valid_until"]) : null,
    referred_first_purchase_only: Boolean(r["referred_first_purchase_only"] ?? true),
    referred_new_companies_only: Boolean(r["referred_new_companies_only"] ?? true),
    referred_auto_apply: Boolean(r["referred_auto_apply"] ?? true),
    referred_promo_code: String(r["referred_promo_code"] ?? ""),
    referred_max_uses: nonNegativeInt(r["referred_max_uses"]),
    referred_used_count: nonNegativeInt(r["referred_used_count"]),
    max_referrals_per_campaign: nonNegativeInt(r["max_referrals_per_campaign"]),
    allow_stacking: Boolean(r["allow_stacking"] ?? false),
    priority_order: order.length ? order : DEFAULT_PRIORITY,
    reward_on_trial: Boolean(r["reward_on_trial"] ?? false),
    updated_at: String(r["updated_at"] ?? new Date().toISOString()),
  };
}

export async function loadReferralSettings(admin: SupabaseClient): Promise<ReferralSettingsRow> {
  const { data } = await admin
    .from("cf_referral_program_settings")
    .select("*")
    .eq("id", "default")
    .maybeSingle();
  return normalizeReferralSettings(data);
}

export async function loadCampaigns(admin: SupabaseClient): Promise<{
  campaigns: CampaignRow[];
  plans: CampaignPlanRow[];
}> {
  const [cRes, pRes] = await Promise.all([
    admin.from("cf_promo_campaigns").select("*").order("priority", { ascending: true }).limit(200),
    admin.from("cf_promo_campaign_plans").select("*").limit(1000),
  ]);
  return {
    campaigns: (cRes.data ?? []) as unknown as CampaignRow[],
    plans: (pRes.data ?? []) as unknown as CampaignPlanRow[],
  };
}

export interface PublicPlanPromo {
  plan_slug: string;
  original_cents: number;
  final_cents: number;
  discount_cents: number;
  saved_pct: number;
  label: string;
  promo_text: string;
  campaign_id: string;
  campaign_name: string;
  ends_at: string | null;
  accent_color: string;
}

export interface PublicBanner {
  id: string;
  kind: "campaign" | "referral";
  title: string;
  text: string;
  description: string;
  image_url: string;
  accent_color: string;
  button_label: string;
  button_url: string;
  ends_at: string | null;
  position: string;
  show_home: boolean;
  show_plans: boolean;
}

export interface PublicPromoPayload {
  banners: PublicBanner[];
  plan_promos: PublicPlanPromo[];
  referral: {
    enabled: boolean;
    discount_label: string;
    discount_type: DiscountType;
    discount_value: number;
    plan_slugs: string[];
    valid_until: string | null;
    auto_apply: boolean;
    promo_code: string;
    message: string;
  };
  notices: Array<{
    id: string;
    title: string;
    body: string;
    image_url: string;
    accent_color: string;
    button_label: string;
    button_url: string;
    pages: string[];
    referral_program: boolean;
  }>;
}

/** Monta o payload público (banners, promoções por plano, aviso de indicação e avisos). */
export async function loadPublicPromo(
  admin: SupabaseClient,
  options: { referralCode?: string; now?: Date } = {},
): Promise<PublicPromoPayload> {
  const now = options.now ?? new Date();
  const [settings, { campaigns, plans }, noticesRes] = await Promise.all([
    loadReferralSettings(admin),
    loadCampaigns(admin),
    admin
      .from("cf_promo_notices")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const live = campaigns
    .filter((c) => isCampaignLive(c, now))
    .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));

  const banners: PublicBanner[] = [];
  const planPromos: PublicPlanPromo[] = [];
  const seenPlans = new Set<string>();

  for (const c of live) {
    if (c.max_uses > 0 && c.used_count >= c.max_uses) continue;
    banners.push({
      id: c.id,
      kind: "campaign",
      title: c.banner_title || c.name,
      text: c.promo_text,
      description: c.description,
      image_url: c.image_url,
      accent_color: c.accent_color,
      button_label: c.button_label,
      button_url: c.button_url,
      ends_at: c.ends_at,
      position: c.banner_position,
      show_home: c.show_home,
      show_plans: c.show_plans,
    });
    if (!c.show_plan_cards) continue;
    for (const rule of plans.filter((p) => p.campaign_id === c.id)) {
      if (seenPlans.has(rule.plan_slug)) continue;
      const result = evaluatePlanRule(rule);
      if (!result.eligible) continue;
      seenPlans.add(rule.plan_slug);
      planPromos.push({
        plan_slug: rule.plan_slug,
        original_cents: result.originalCents,
        final_cents: result.finalCents,
        discount_cents: result.discountCents,
        saved_pct: result.savedPct,
        label: result.label,
        promo_text: rule.promo_text,
        campaign_id: c.id,
        campaign_name: c.name,
        ends_at: c.ends_at,
        accent_color: c.accent_color,
      });
    }
  }

  const referralEnabled = settings.enabled && settings.client_area_enabled;
  const referralRule: ReferredBenefitRule = settings;
  const sample = evaluateReferredBenefit(referralRule, "pro", 3990, now);
  const referral = {
    enabled: referralEnabled && sample.eligible,
    discount_label: sample.label,
    discount_type: settings.referred_discount_type,
    discount_value: settings.referred_discount_value,
    plan_slugs: settings.referred_plan_slugs,
    valid_until: settings.referred_valid_until ?? null,
    auto_apply: settings.referred_auto_apply,
    promo_code: settings.referred_promo_code,
    message: "Você foi indicado! Aproveite uma condição especial para começar a usar o Connect Finance.",
  };

  if (referral.enabled) {
    banners.push({
      id: "referral-program",
      kind: "referral",
      title: "Indique o Connect Finance e ganhe descontos!",
      text: "Convide outras empresas para conhecer o Connect Finance e conquiste benefícios exclusivos.",
      description: "Quanto mais empresas você indicar, maiores poderão ser seus descontos!",
      image_url: "",
      accent_color: "#0ea5e9",
      button_label: "Conhecer os planos",
      button_url: "#planos",
      ends_at: settings.referred_valid_until ?? null,
      position: "both",
      show_home: true,
      show_plans: true,
    });
  }

  const notices = ((noticesRes.data ?? []) as Array<Record<string, unknown>>)
    .filter((n) => {
      const start = n["starts_at"] ? new Date(String(n["starts_at"])).getTime() : null;
      const end = n["ends_at"] ? new Date(String(n["ends_at"])).getTime() : null;
      if (start !== null && Number.isFinite(start) && now.getTime() < start) return false;
      if (end !== null && Number.isFinite(end) && now.getTime() > end) return false;
      // Avisos públicos nunca incluem conteúdo restrito à área autenticada.
      const audience = String(n["audience"] ?? "public");
      if (audience !== "public" && audience !== "both") return false;
      return true;
    })
    .map((n) => ({
      id: String(n["id"]),
      title: String(n["title"] ?? ""),
      body: String(n["body"] ?? ""),
      image_url: String(n["image_url"] ?? ""),
      accent_color: String(n["accent_color"] ?? "#2563eb"),
      button_label: String(n["button_label"] ?? ""),
      button_url: String(n["button_url"] ?? ""),
      pages: Array.isArray(n["pages"]) ? (n["pages"] as unknown[]).map((v) => String(v)) : [],
      referral_program: Boolean(n["referral_program"] ?? false),
    }));

  return { banners, plan_promos: planPromos, referral, notices };
}

export interface CheckoutBenefitInput {
  planSlug: string;
  billingType: string;
  originalCents: number;
  referralCode?: string;
  couponCode?: string;
  email: string;
  document?: string;
  workspaceId?: string | null;
  now?: Date;
}

export interface CheckoutBenefitResult {
  selection: BenefitSelection;
  campaignId: string | null;
  referralId: string | null;
  referralCode: string;
  benefitType: string;
  benefitLabel: string;
  referralDiscountCents: number;
  referralDiscountType: string;
  referralDiscountValue: number;
  notes: string[];
}

/**
 * Resolve o benefício aplicável no checkout (campanha, indicação ou cupom manual),
 * aplicando prioridade e impedindo acúmulo indevido. Nunca confia em valores do navegador.
 */
export async function resolveCheckoutBenefit(
  admin: SupabaseClient,
  input: CheckoutBenefitInput,
): Promise<CheckoutBenefitResult> {
  const now = input.now ?? new Date();
  const base = Math.max(0, Math.round(input.originalCents));
  const notes: string[] = [];
  const candidates: BenefitCandidate[] = [];
  let campaignId: string | null = null;
  let referralId: string | null = null;
  let referralDiscountCents = 0;
  let referralDiscountType = "";
  let referralDiscountValue = 0;
  let referralCode = normalizeReferralCode(input.referralCode ?? "");

  const settings = await loadReferralSettings(admin);
  const { campaigns, plans } = await loadCampaigns(admin);
  const live = campaigns
    .filter((c) => isCampaignLive(c, now))
    .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));

  // 1) Campanha promocional vigente para o plano
  for (const c of live) {
    if (c.max_uses > 0 && c.used_count >= c.max_uses) continue;
    const rule = plans.find((p) => p.campaign_id === c.id && p.plan_slug === input.planSlug);
    if (!rule) continue;
    const result = evaluatePlanRule(rule);
    if (!result.eligible) continue;
    candidates.push({
      type: "campaign",
      label: `Campanha ${c.name} — ${result.label}`,
      discountCents: result.discountCents,
      finalCents: result.finalCents,
      campaignId: c.id,
    });
    campaignId = c.id;
    break;
  }

  // 2) Desconto de indicação para o novo cliente
  if (referralCode && settings.enabled) {
    const { data: codeRow } = await admin
      .from("cf_referral_codes")
      .select("workspace_id, code, is_active")
      .eq("code", referralCode)
      .maybeSingle();
    if (codeRow && codeRow.is_active) {
      const referrerWorkspaceId = String(codeRow.workspace_id);
      const { data: referrerWs } = await admin
        .from("cf_workspaces")
        .select("email, document_cnpj")
        .eq("id", referrerWorkspaceId)
        .maybeSingle();
      const fraud = checkReferralFraud({
        referrerWorkspaceId,
        referrerEmail: String(referrerWs?.email ?? ""),
        referrerDocument: String(referrerWs?.document_cnpj ?? ""),
        referredEmail: input.email,
        referredDocument: input.document ?? "",
        referredWorkspaceId: input.workspaceId ?? null,
      });
      if (fraud.blocked) {
        notes.push(fraud.reason);
        referralCode = "";
      } else {
        const benefit = evaluateReferredBenefit(settings, input.planSlug, base, now);
        if (benefit.eligible) {
          candidates.push({
            type: "referral_new_customer",
            label: `Indicação — ${benefit.label}`,
            discountCents: benefit.discountCents,
            finalCents: benefit.finalCents,
          });
          referralDiscountCents = benefit.discountCents;
          referralDiscountType = settings.referred_discount_type;
          referralDiscountValue = settings.referred_discount_value;
        } else if (benefit.reason) {
          notes.push(benefit.reason);
        }
      }
    } else {
      notes.push("Código de indicação inválido ou inativo.");
      referralCode = "";
    }
  }

  // 3) Cupom promocional manual (validado pelo serviço comercial existente)
  if (input.couponCode) {
    const { validateCoupon } = await import("../commercial.server");
    const check = await validateCoupon(admin, {
      code: input.couponCode,
      planSlug: input.planSlug,
      billingType: input.billingType,
      amountCents: base,
      email: input.email,
    });
    if (check.ok && check.coupon) {
      candidates.push({
        type: "manual_coupon",
        label: `Cupom ${check.coupon.code}`,
        discountCents: check.discountCents,
        finalCents: check.finalCents,
        couponId: check.coupon.id,
      });
    } else if (check.error) {
      notes.push(check.error);
    }
  }

  const selection = selectBestBenefit(candidates, settings.priority_order, settings.allow_stacking, base);
  const applied = selection.applied;
  if (applied?.type !== "referral_new_customer") {
    referralDiscountCents = 0;
    referralDiscountType = "";
    referralDiscountValue = 0;
  }
  if (applied?.type !== "campaign") campaignId = null;

  return {
    selection,
    campaignId,
    referralId,
    referralCode,
    benefitType: applied?.type ?? "none",
    benefitLabel: applied?.label ?? "",
    referralDiscountCents,
    referralDiscountType,
    referralDiscountValue,
    notes,
  };
}

/** Registra a atribuição da indicação no momento do checkout (sem liberar recompensa). */
export async function registerReferralAttribution(
  admin: SupabaseClient,
  params: {
    code: string;
    email: string;
    document?: string;
    purchaseId: string;
    planSlug: string;
    campaignId?: string | null;
    discountType?: string;
    discountValue?: number;
    discountCents?: number;
  },
): Promise<{ ok: boolean; referralId?: string; reason?: string }> {
  const code = normalizeReferralCode(params.code);
  if (!code) return { ok: false, reason: "Código vazio." };
  const { data: codeRow } = await admin
    .from("cf_referral_codes")
    .select("workspace_id, is_active")
    .eq("code", code)
    .maybeSingle();
  if (!codeRow || !codeRow.is_active) return { ok: false, reason: "Código inválido." };
  const referrerWorkspaceId = String(codeRow.workspace_id);
  const { data: referrerWs } = await admin
    .from("cf_workspaces")
    .select("email, document_cnpj")
    .eq("id", referrerWorkspaceId)
    .maybeSingle();
  const email = params.email.trim().toLowerCase();
  const { data: existingPurchase } = await admin
    .from("cf_referrals")
    .select("id")
    .eq("referred_purchase_id", params.purchaseId)
    .maybeSingle();
  const { data: existingEmail } = await admin
    .from("cf_referrals")
    .select("id")
    .eq("referrer_workspace_id", referrerWorkspaceId)
    .eq("referred_email", email)
    .limit(1)
    .maybeSingle();
  const fraud = checkReferralFraud({
    referrerWorkspaceId,
    referrerEmail: String(referrerWs?.email ?? ""),
    referrerDocument: String(referrerWs?.document_cnpj ?? ""),
    referredEmail: email,
    referredDocument: params.document ?? "",
    existingReferralForPurchase: Boolean(existingPurchase),
    existingReferralForEmail: Boolean(existingEmail),
  });
  if (fraud.blocked) {
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: null,
      action: "referral.fraud_blocked",
      details: { reason: fraud.reason, purchase_id: params.purchaseId, code },
    });
    return { ok: false, reason: fraud.reason };
  }
  // Etapa 50 — antifraude: documento do indicado não pode pertencer a empresa já cadastrada.
  const referredDoc = normalizeDocument(params.document ?? "");
  if (referredDoc) {
    const { data: docMatch } = await admin
      .from("cf_workspaces")
      .select("id")
      .eq("document_cnpj", referredDoc)
      .neq("id", referrerWorkspaceId)
      .limit(1)
      .maybeSingle();
    if (docMatch) {
      await admin.from("cf_platform_audit_logs").insert({
        actor_user_id: null,
        action: "referral.fraud_blocked",
        details: {
          reason: "Documento do indicado já pertence a uma empresa cadastrada.",
          purchase_id: params.purchaseId,
          code,
        },
      });
      return { ok: false, reason: "Documento do indicado já pertence a uma empresa cadastrada." };
    }
  }
  // Limite de indicações por campanha configurado pelo Administrador Geral (Etapa 50: por campanha).
  const settings = await loadReferralSettings(admin);
  if (settings.max_referrals_per_campaign > 0) {
    let countQuery = admin
      .from("cf_referrals")
      .select("id", { count: "exact", head: true })
      .eq("referrer_workspace_id", referrerWorkspaceId)
      .in("lifecycle_status", ["approved", "reward_released", "purchase_pending", "awaiting_confirmation"]);
    countQuery = params.campaignId
      ? countQuery.eq("campaign_id", params.campaignId)
      : countQuery.is("campaign_id", null);
    const { count } = await countQuery;
    if ((count ?? 0) >= settings.max_referrals_per_campaign) {
      return { ok: false, reason: "Limite de indicações por campanha atingido para este indicador." };
    }
  }
  const { data: inserted, error } = await admin
    .from("cf_referrals")
    .insert({
      referrer_workspace_id: referrerWorkspaceId,
      referral_code: code,
      referred_email: email,
      referred_purchase_id: params.purchaseId,
      referred_document: normalizeDocument(params.document ?? ""),
      referred_plan_slug: params.planSlug,
      campaign_id: params.campaignId ?? null,
      referred_discount_type: params.discountType ?? "",
      referred_discount_value: params.discountValue ?? 0,
      referred_discount_cents: params.discountCents ?? 0,
      status: "checkout_started",
      lifecycle_status: "purchase_pending",
    })
    .select("id")
    .single();
  if (error || !inserted) return { ok: false, reason: "Não foi possível registrar a indicação." };
  // Etapa 50 — o limite de utilizações do benefício do indicado só é consumido na confirmação
  // do pagamento (approveReferralOnPayment), evitando esgotamento por checkouts abandonados.
  await admin
    .from("cf_referral_events")
    .insert({
      referral_id: inserted.id,
      referral_code: code,
      event: "purchase_pending",
      detail: "Checkout iniciado com código de indicação.",
      metadata: { purchase_id: params.purchaseId, plan_slug: params.planSlug },
    })
    .then(() => null, () => null);
  return { ok: true, referralId: String(inserted.id) };
}

/** Aprova a indicação e libera a recompensa somente após pagamento confirmado. */
export async function approveReferralOnPayment(
  admin: SupabaseClient,
  params: { purchaseId: string; workspaceId?: string | null; amountCents: number; planSlug?: string },
): Promise<void> {
  const { data: referral } = await admin
    .from("cf_referrals")
    .select("id, referrer_workspace_id, status, lifecycle_status, fraud_flag, campaign_id, referred_discount_cents")
    .eq("referred_purchase_id", params.purchaseId)
    .maybeSingle();
  if (!referral) return;
  if (referral.fraud_flag) return;
  if (referral.lifecycle_status === "approved" || referral.lifecycle_status === "reward_released") return;
  const referrerWorkspaceId = String(referral.referrer_workspace_id);
  if (params.workspaceId && params.workspaceId === referrerWorkspaceId) return;

  const settings = await loadReferralSettings(admin);
  const isTrial = params.amountCents <= 0;
  const nowIso = new Date().toISOString();

  await admin
    .from("cf_referrals")
    .update({
      status: "converted",
      lifecycle_status: "approved",
      converted_at: nowIso,
      approved_at: nowIso,
      referred_workspace_id: params.workspaceId ?? null,
      referred_plan_slug: params.planSlug ?? "",
      updated_at: nowIso,
    })
    .eq("id", referral.id);

  // Etapa 50 — consome o limite de utilizações do benefício do indicado somente na aprovação.
  if (Number(referral.referred_discount_cents ?? 0) > 0) {
    await admin
      .from("cf_referral_program_settings")
      .update({
        referred_used_count: settings.referred_used_count + 1,
        updated_at: nowIso,
      })
      .eq("id", "default")
      .then(() => null, () => null);
  }
  await admin
    .from("cf_referral_events")
    .insert({
      referral_id: referral.id,
      event: "approved",
      detail: "Pagamento confirmado e indicação aprovada.",
      metadata: { purchase_id: params.purchaseId, plan_slug: params.planSlug ?? "" },
    })
    .then(() => null, () => null);

  if (!settings.enabled) return;
  if (isTrial && !settings.reward_on_trial) return;

  const { count } = await admin
    .from("cf_referrals")
    .select("id", { count: "exact", head: true })
    .eq("referrer_workspace_id", referrerWorkspaceId)
    .in("lifecycle_status", ["approved", "reward_released"]);
  const approvedCount = Math.max(1, count ?? 1);
  const reward = computeReferralReward(settings, approvedCount);
  if (!reward) return;

  const expiresAt =
    settings.reward_validity_days > 0
      ? new Date(Date.now() + settings.reward_validity_days * 86400000).toISOString()
      : null;

  // Etapa 51 — Modelo C (período) vale para várias faturas consecutivas dentro do período.
  const periodUses =
    reward.kind === "tiered_period" ? Math.max(1, Math.ceil(Math.max(1, reward.durationDays) / 30)) : 1;
  const { data: insertedReward, error } = await admin
    .from("cf_referral_rewards")
    .insert({
      workspace_id: referrerWorkspaceId,
      referral_id: referral.id,
      campaign_id: referral.campaign_id ?? null,
      kind: reward.kind,
      percent: reward.percent,
      amount_cents: reward.amountCents,
      duration_days: reward.durationDays,
      status: "available",
      note: reward.note,
      expires_at: expiresAt,
      uses_total: periodUses,
      uses_remaining: periodUses,
    })
    .select("id")
    .maybeSingle();
  if (!error && insertedReward) {
    const { notifyRewardEvent } = await import("./reward-notify.server");
    const valueLabel =
      reward.amountCents > 0
        ? `R$ ${(reward.amountCents / 100).toFixed(2).replace(".", ",")}`
        : `${reward.percent}%`;
    await notifyRewardEvent(admin, {
      workspaceId: referrerWorkspaceId,
      rewardId: String(insertedReward.id),
      kind: "reward_released",
      dedupeKey: `reward-released:${String(referral.id)}`,
      subject: "Você recebeu uma recompensa por indicação aprovada",
      text: `Uma indicação sua foi aprovada e você recebeu uma recompensa de ${valueLabel}. Ela será aplicada automaticamente na sua próxima mensalidade do Connect Finance.`,
      whatsappText: `Connect Finance: indicação aprovada! Você recebeu uma recompensa de ${valueLabel}, aplicada automaticamente na sua próxima mensalidade.`,
    }).catch(() => null);
  }
  if (!error) {
    await admin
      .from("cf_referrals")
      .update({ lifecycle_status: "reward_released", reward_released_at: nowIso, updated_at: nowIso })
      .eq("id", referral.id);
  }
}

/** Reverte a indicação e a recompensa quando o pagamento é estornado ou cancelado. */
export async function reverseReferralOnPayment(
  admin: SupabaseClient,
  params: { purchaseId: string; reason: string; refunded: boolean },
): Promise<void> {
  const { data: referral } = await admin
    .from("cf_referrals")
    .select("id, lifecycle_status")
    .eq("referred_purchase_id", params.purchaseId)
    .maybeSingle();
  if (!referral) return;
  const nowIso = new Date().toISOString();
  const next = params.refunded ? "refunded" : "cancelled";
  await admin
    .from("cf_referrals")
    .update({
      lifecycle_status: next,
      status: params.refunded ? "blocked" : "expired",
      refunded_at: params.refunded ? nowIso : null,
      cancelled_at: params.refunded ? null : nowIso,
      review_note: params.reason.slice(0, 500),
      updated_at: nowIso,
    })
    .eq("id", referral.id);
  const { data: rewards } = await admin
    .from("cf_referral_rewards")
    .select("id, status")
    .eq("referral_id", referral.id);
  for (const reward of rewards ?? []) {
    if (reward.status === "cancelled" || reward.status === "reversed") continue;
    await admin
      .from("cf_referral_rewards")
      .update({
        status: reward.status === "applied" ? "reversed" : "cancelled",
        note: params.reason.slice(0, 500),
        updated_at: nowIso,
      })
      .eq("id", reward.id);
  }
  await admin
    .from("cf_referral_events")
    .insert({
      referral_id: referral.id,
      event: next,
      detail: params.reason.slice(0, 500),
      metadata: { purchase_id: params.purchaseId },
    })
    .then(() => null, () => null);
}

/**
 * Etapa 50 — registra o visitante que chegou pelo link de indicação (?ref=CODIGO).
 * Cria o registro no início do funil (visitor_identified) sem liberar qualquer recompensa.
 */
export async function recordReferralVisitor(
  admin: SupabaseClient,
  params: { code: string; visitorToken: string },
): Promise<{ ok: boolean; valid: boolean; reason?: string }> {
  const code = normalizeReferralCode(params.code);
  const token = String(params.visitorToken ?? "").trim().slice(0, 64);
  if (!code) return { ok: false, valid: false, reason: "Código vazio." };
  const { data: codeRow } = await admin
    .from("cf_referral_codes")
    .select("workspace_id, is_active")
    .eq("code", code)
    .maybeSingle();
  if (!codeRow || !codeRow.is_active) return { ok: false, valid: false, reason: "Código inválido." };
  if (token) {
    const { data: existing } = await admin
      .from("cf_referrals")
      .select("id")
      .eq("visitor_token", token)
      .eq("referral_code", code)
      .limit(1)
      .maybeSingle();
    if (existing) return { ok: true, valid: true };
  }
  const nowIso = new Date().toISOString();
  const { data: inserted } = await admin
    .from("cf_referrals")
    .insert({
      referrer_workspace_id: String(codeRow.workspace_id),
      referral_code: code,
      referred_email: "",
      status: "registered",
      lifecycle_status: "visitor_identified",
      visitor_token: token,
      visitor_identified_at: nowIso,
    })
    .select("id")
    .single();
  if (inserted) {
    await admin
      .from("cf_referral_events")
      .insert({
        referral_id: inserted.id,
        referral_code: code,
        event: "visitor_identified",
        detail: "Visitante chegou pelo link de indicação.",
      })
      .then(() => null, () => null);
  }
  return { ok: Boolean(inserted), valid: true };
}

/** Etapa 50 — marca o início do cadastro para o visitante identificado pelo código. */
export async function markReferralSignupStarted(
  admin: SupabaseClient,
  params: { code: string; email: string; visitorToken?: string },
): Promise<void> {
  const code = normalizeReferralCode(params.code);
  const email = params.email.trim().toLowerCase();
  if (!code || !email || !params.visitorToken?.trim()) return;
  const nowIso = new Date().toISOString();
  let query = admin
    .from("cf_referrals")
    .select("id, lifecycle_status")
    .eq("referral_code", code)
    .eq("lifecycle_status", "visitor_identified")
    .order("created_at", { ascending: false })
    .limit(1);
  if (params.visitorToken) query = query.eq("visitor_token", params.visitorToken);
  const { data: row } = await query.maybeSingle();
  if (!row) return;
  await admin
    .from("cf_referrals")
    .update({
      referred_email: email,
      lifecycle_status: "signup_started",
      signup_started_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", row.id);
  await admin
    .from("cf_referral_events")
    .insert({
      referral_id: row.id,
      referral_code: code,
      event: "signup_started",
      detail: "Cadastro iniciado pelo visitante indicado.",
    })
    .then(() => null, () => null);
}

/**
 * Etapa 50 — aprova a indicação originada por pagamento de ASSINATURA (painel /assinatura),
 * registrando a recompensa do indicador e o vínculo com o pagamento.
 */
export async function approveReferralOnSubscriptionPayment(
  admin: SupabaseClient,
  params: { paymentId: string; workspaceId: string; amountCents: number; planSlug: string },
): Promise<void> {
  const { data: referral } = await admin
    .from("cf_referrals")
    .select("id, referrer_workspace_id, lifecycle_status, fraud_flag, campaign_id, referred_discount_cents")
    .eq("referred_subscription_payment_id", params.paymentId)
    .maybeSingle();
  if (!referral) return;
  if (referral.fraud_flag) return;
  if (referral.lifecycle_status === "approved" || referral.lifecycle_status === "reward_released") return;
  const referrerWorkspaceId = String(referral.referrer_workspace_id);
  if (params.workspaceId === referrerWorkspaceId) return;

  const settings = await loadReferralSettings(admin);
  const isTrial = params.amountCents <= 0;
  const nowIso = new Date().toISOString();

  await admin
    .from("cf_referrals")
    .update({
      status: "converted",
      lifecycle_status: "approved",
      converted_at: nowIso,
      approved_at: nowIso,
      referred_workspace_id: params.workspaceId,
      referred_plan_slug: params.planSlug,
      updated_at: nowIso,
    })
    .eq("id", referral.id);

  if (Number(referral.referred_discount_cents ?? 0) > 0) {
    await admin
      .from("cf_referral_program_settings")
      .update({
        referred_used_count: settings.referred_used_count + 1,
        updated_at: nowIso,
      })
      .eq("id", "default")
      .then(() => null, () => null);
  }
  await admin
    .from("cf_referral_events")
    .insert({
      referral_id: referral.id,
      event: "approved",
      detail: "Pagamento de assinatura confirmado e indicação aprovada.",
      metadata: { payment_id: params.paymentId, plan_slug: params.planSlug },
    })
    .then(() => null, () => null);

  if (!settings.enabled) return;
  if (isTrial && !settings.reward_on_trial) return;

  const { count } = await admin
    .from("cf_referrals")
    .select("id", { count: "exact", head: true })
    .eq("referrer_workspace_id", referrerWorkspaceId)
    .in("lifecycle_status", ["approved", "reward_released"]);
  const approvedCount = Math.max(1, count ?? 1);
  const reward = computeReferralReward(settings, approvedCount);
  if (!reward) return;
  const expiresAt =
    settings.reward_validity_days > 0
      ? new Date(Date.now() + settings.reward_validity_days * 86400000).toISOString()
      : null;
  // Etapa 51 — Modelo C (período) vale para várias faturas consecutivas dentro do período.
  const periodUses =
    reward.kind === "tiered_period" ? Math.max(1, Math.ceil(Math.max(1, reward.durationDays) / 30)) : 1;
  const { data: insertedReward, error } = await admin
    .from("cf_referral_rewards")
    .insert({
      workspace_id: referrerWorkspaceId,
      referral_id: referral.id,
      campaign_id: referral.campaign_id ?? null,
      kind: reward.kind,
      percent: reward.percent,
      amount_cents: reward.amountCents,
      duration_days: reward.durationDays,
      status: "available",
      note: reward.note,
      expires_at: expiresAt,
      uses_total: periodUses,
      uses_remaining: periodUses,
    })
    .select("id")
    .maybeSingle();
  if (!error && insertedReward) {
    const { notifyRewardEvent } = await import("./reward-notify.server");
    const valueLabel =
      reward.amountCents > 0
        ? `R$ ${(reward.amountCents / 100).toFixed(2).replace(".", ",")}`
        : `${reward.percent}%`;
    await notifyRewardEvent(admin, {
      workspaceId: referrerWorkspaceId,
      rewardId: String(insertedReward.id),
      kind: "reward_released",
      dedupeKey: `reward-released:${String(referral.id)}`,
      subject: "Você recebeu uma recompensa por indicação aprovada",
      text: `Uma indicação sua foi aprovada e você recebeu uma recompensa de ${valueLabel}. Ela será aplicada automaticamente na sua próxima mensalidade do Connect Finance.`,
      whatsappText: `Connect Finance: indicação aprovada! Você recebeu uma recompensa de ${valueLabel}, aplicada automaticamente na sua próxima mensalidade.`,
    }).catch(() => null);
  }
  if (!error) {
    await admin
      .from("cf_referrals")
      .update({ lifecycle_status: "reward_released", reward_released_at: nowIso, updated_at: nowIso })
      .eq("id", referral.id);
    await admin
      .from("cf_referral_events")
      .insert({
        referral_id: referral.id,
        event: "reward_released",
        detail: "Recompensa liberada para o indicador.",
        metadata: { payment_id: params.paymentId },
      })
      .then(() => null, () => null);
  }
}

/** Etapa 50 — reverte indicação originada por pagamento de assinatura estornado/cancelado. */
export async function reverseReferralOnSubscriptionPayment(
  admin: SupabaseClient,
  params: { paymentId: string; reason: string; refunded: boolean },
): Promise<void> {
  const { data: referral } = await admin
    .from("cf_referrals")
    .select("id")
    .eq("referred_subscription_payment_id", params.paymentId)
    .maybeSingle();
  if (!referral) return;
  const nowIso = new Date().toISOString();
  const next = params.refunded ? "refunded" : "cancelled";
  await admin
    .from("cf_referrals")
    .update({
      lifecycle_status: next,
      status: params.refunded ? "blocked" : "expired",
      refunded_at: params.refunded ? nowIso : null,
      cancelled_at: params.refunded ? null : nowIso,
      review_note: params.reason.slice(0, 500),
      updated_at: nowIso,
    })
    .eq("id", referral.id);
  const { data: rewards } = await admin
    .from("cf_referral_rewards")
    .select("id, status")
    .eq("referral_id", referral.id);
  for (const reward of rewards ?? []) {
    if (reward.status === "cancelled" || reward.status === "reversed") continue;
    await admin
      .from("cf_referral_rewards")
      .update({
        status: reward.status === "applied" ? "reversed" : "cancelled",
        note: params.reason.slice(0, 500),
        updated_at: nowIso,
      })
      .eq("id", reward.id);
  }
  await admin
    .from("cf_referral_events")
    .insert({
      referral_id: referral.id,
      event: next,
      detail: params.reason.slice(0, 500),
      metadata: { payment_id: params.paymentId },
    })
    .then(() => null, () => null);
}

export function planSlugsValid(raw: unknown): string[] {
  const valid = new Set(OFFICIAL_PLANS.map((p) => p.slug));
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.map((v) => String(v)).filter((v) => valid.has(v))));
}

export function normalizeTiersInput(raw: unknown): ProgressiveTier[] {
  return parseProgressiveTiers(raw);
}

export function campaignStatusOf(row: CampaignRow, now = new Date()): CampaignStatus {
  return effectiveCampaignStatus(row, now);
}
