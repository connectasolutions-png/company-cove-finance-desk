import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import { OFFICIAL_PLANS } from "@/lib/plans";
import {
  type CampaignStatus,
  type DiscountType,
  type RewardModel,
  clampPct,
  effectiveCampaignStatus,
  nonNegativeInt,
  sanitizeColor,
  sanitizeUrl,
} from "./campaign-rules";
import {
  loadCampaigns,
  loadReferralSettings,
  normalizeTiersInput,
  planSlugsValid,
} from "./campaigns.server";

/**
 * Etapa 49 — Central administrativa de campanhas, descontos e indicações.
 * Somente Administrador Geral (validado em cf-admin.server.ts via requireGlobalAdmin).
 */

const STATUSES: CampaignStatus[] = ["draft", "scheduled", "active", "paused", "ended"];
const REWARD_MODELS: RewardModel[] = [
  "next_invoice_percent",
  "fixed_credit",
  "tiered_period",
  "progressive",
];

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

function isoOrNull(raw: unknown): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

async function audit(
  admin: SupabaseClient,
  userId: string,
  action: string,
  details: Record<string, unknown>,
) {
  await admin.from("cf_platform_audit_logs").insert({
    actor_user_id: userId,
    action,
    details,
  });
}

async function loadOverview(admin: SupabaseClient) {
  const [settings, { campaigns, plans }, referralsRes, rewardsRes, usesRes, noticesRes, purchasesRes] =
    await Promise.all([
      loadReferralSettings(admin),
      loadCampaigns(admin),
      admin
        .from("cf_referrals")
        .select(
          "id, referrer_workspace_id, referral_code, referred_email, referred_workspace_id, referred_purchase_id, referred_plan_slug, referred_discount_cents, status, lifecycle_status, fraud_flag, fraud_reason, campaign_id, created_at, converted_at, approved_at, reward_released_at, review_note, visitor_identified_at, signup_started_at",
        )
        .order("created_at", { ascending: false })
        .limit(500),
      admin
        .from("cf_referral_rewards")
        .select("id, workspace_id, referral_id, kind, percent, amount_cents, duration_days, status, note, expires_at, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
      admin
        .from("cf_promo_benefit_uses")
        .select("id, workspace_id, purchase_id, campaign_id, referral_id, benefit_type, benefit_label, plan_slug, original_amount_cents, discount_cents, final_amount_cents, status, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
      admin.from("cf_promo_notices").select("*").order("created_at", { ascending: false }).limit(100),
      admin
        .from("cf_plan_purchases")
        .select("id, plan_slug, amount_cents, discount_cents, status, campaign_id, benefit_type, created_at")
        .eq("status", "approved")
        .order("created_at", { ascending: false })
        .limit(1000),
    ]);

  const referrals = (referralsRes.data ?? []) as Array<Record<string, unknown>>;
  const rewards = (rewardsRes.data ?? []) as Array<Record<string, unknown>>;
  const uses = (usesRes.data ?? []) as Array<Record<string, unknown>>;
  const purchases = (purchasesRes.data ?? []) as Array<Record<string, unknown>>;

  const now = new Date();
  const statusCounts: Record<string, number> = { draft: 0, scheduled: 0, active: 0, paused: 0, ended: 0 };
  for (const c of campaigns) {
    const st = effectiveCampaignStatus(
      { status: c.status, starts_at: c.starts_at, ends_at: c.ends_at },
      now,
    );
    statusCounts[st] = (statusCounts[st] ?? 0) + 1;
  }

  const lifecycle = (r: Record<string, unknown>) => String(r["lifecycle_status"] ?? "");
  const approvedReferrals = referrals.filter((r) => ["approved", "reward_released"].includes(lifecycle(r)));
  const converted = referrals.filter((r) => r["status"] === "converted" || approvedReferrals.includes(r));
  const awaiting = referrals.filter((r) => lifecycle(r) === "awaiting_confirmation" || lifecycle(r) === "purchase_pending");
  const rewardsAccumulated = rewards
    .filter((r) => r["status"] !== "cancelled" && r["status"] !== "reversed")
    .reduce((sum, r) => sum + Number(r["amount_cents"] ?? 0), 0);
  const discountsGranted = uses
    .filter((u) => u["status"] === "applied")
    .reduce((sum, u) => sum + Number(u["discount_cents"] ?? 0), 0);
  const purchaseDiscounts = purchases.reduce((sum, p) => sum + Number(p["discount_cents"] ?? 0), 0);
  const revenueFromPromos = purchases
    .filter((p) => Number(p["discount_cents"] ?? 0) > 0)
    .reduce((sum, p) => sum + Number(p["amount_cents"] ?? 0), 0);

  const byCampaign: Record<string, { uses: number; discount_cents: number; revenue_cents: number }> = {};
  for (const u of uses) {
    const cid = String(u["campaign_id"] ?? "");
    if (!cid) continue;
    const entry = (byCampaign[cid] ??= { uses: 0, discount_cents: 0, revenue_cents: 0 });
    entry.uses += 1;
    entry.discount_cents += Number(u["discount_cents"] ?? 0);
    entry.revenue_cents += Number(u["final_amount_cents"] ?? 0);
  }
  const byPlan: Record<string, { uses: number; discount_cents: number }> = {};
  for (const u of uses) {
    const slug = String(u["plan_slug"] ?? "");
    if (!slug) continue;
    const entry = (byPlan[slug] ??= { uses: 0, discount_cents: 0 });
    entry.uses += 1;
    entry.discount_cents += Number(u["discount_cents"] ?? 0);
  }
  const byReferrer: Record<string, { total: number; approved: number }> = {};
  for (const r of referrals) {
    const ws = String(r["referrer_workspace_id"] ?? "");
    if (!ws) continue;
    const entry = (byReferrer[ws] ??= { total: 0, approved: 0 });
    entry.total += 1;
    if (["approved", "reward_released"].includes(lifecycle(r))) entry.approved += 1;
  }

  // Etapa 51 — relatório de coorte: tempo entre clique, cadastro e pagamento aprovado.
  const hoursBetween = (from: unknown, to: unknown): number | null => {
    if (!from || !to) return null;
    const a = new Date(String(from)).getTime();
    const b = new Date(String(to)).getTime();
    if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
    return Math.round(((b - a) / 3600_000) * 10) / 10;
  };
  const avg = (values: number[]): number | null =>
    values.length ? Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10 : null;
  const visitorToSignup: number[] = [];
  const signupToApproved: number[] = [];
  const visitorToApproved: number[] = [];
  let visitors = 0;
  let signups = 0;
  for (const r of referrals) {
    const lc = lifecycle(r);
    const identifiedAt = r["visitor_identified_at"] ?? r["created_at"];
    const signupAt = r["signup_started_at"];
    const approvedAt = r["approved_at"];
    if (lc !== "visitor_identified" || r["visitor_identified_at"]) visitors += 1;
    if (signupAt || ["signup_started", "purchase_pending", "awaiting_confirmation", "approved", "reward_released"].includes(lc)) signups += 1;
    const h1 = hoursBetween(identifiedAt, signupAt);
    if (h1 !== null) visitorToSignup.push(h1);
    const h2 = hoursBetween(signupAt, approvedAt);
    if (h2 !== null) signupToApproved.push(h2);
    const h3 = hoursBetween(identifiedAt, approvedAt);
    if (h3 !== null) visitorToApproved.push(h3);
  }
  const cohort = {
    visitors,
    signups,
    approved: approvedReferrals.length,
    visitor_to_signup_pct: visitors ? Math.round((signups / visitors) * 1000) / 10 : 0,
    signup_to_approved_pct: signups ? Math.round((approvedReferrals.length / signups) * 1000) / 10 : 0,
    visitor_to_approved_pct: visitors ? Math.round((approvedReferrals.length / visitors) * 1000) / 10 : 0,
    avg_hours_visitor_to_signup: avg(visitorToSignup),
    avg_hours_signup_to_approved: avg(signupToApproved),
    avg_hours_visitor_to_approved: avg(visitorToApproved),
  };

  return {
    settings,
    campaigns,
    campaign_plans: plans,
    notices: noticesRes.data ?? [],
    referrals,
    rewards,
    benefit_uses: uses,
    official_plans: OFFICIAL_PLANS.map((p) => ({
      slug: p.slug,
      name: p.name,
      price_cents: p.priceCents,
      price_label: p.priceLabel,
      billing_type: p.billingType,
    })),
    metrics: {
      campaigns_active: statusCounts["active"] ?? 0,
      campaigns_scheduled: statusCounts["scheduled"] ?? 0,
      campaigns_ended: statusCounts["ended"] ?? 0,
      campaigns_paused: statusCounts["paused"] ?? 0,
      campaigns_draft: statusCounts["draft"] ?? 0,
      referrals_total: referrals.length,
      referrals_converted: converted.length,
      referrals_awaiting_payment: awaiting.length,
      referrals_approved: approvedReferrals.length,
      referrals_rejected: referrals.filter((r) => lifecycle(r) === "rejected").length,
      referrals_fraud: referrals.filter((r) => r["fraud_flag"] === true).length,
      discounts_granted_cents: Math.max(discountsGranted, purchaseDiscounts),
      rewards_accumulated_cents: rewardsAccumulated,
      total_savings_cents: Math.max(discountsGranted, purchaseDiscounts) + rewardsAccumulated,
      conversion_pct: referrals.length
        ? Math.round((converted.length / referrals.length) * 10000) / 100
        : 0,
      revenue_from_promos_cents: revenueFromPromos,
    },
    reports: {
      by_campaign: byCampaign,
      by_plan: byPlan,
      by_referrer: byReferrer,
      cohort,
    },
  };
}

async function saveCampaign(
  admin: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
) {
  const name = String(body["name"] ?? "").trim().slice(0, 120);
  if (name.length < 2) throw new ResponseError("Informe o nome da campanha.", 400);
  const statusRaw = String(body["status"] ?? "draft") as CampaignStatus;
  const status = STATUSES.includes(statusRaw) ? statusRaw : "draft";
  const startsAt = isoOrNull(body["starts_at"]);
  const endsAt = isoOrNull(body["ends_at"]);
  if (startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
    throw new ResponseError("A data de encerramento deve ser posterior à data de início.", 400);
  }
  const positionRaw = String(body["banner_position"] ?? "top");
  const bannerPosition = ["top", "plans", "both"].includes(positionRaw) ? positionRaw : "top";

  const payload = {
    name,
    banner_title: String(body["banner_title"] ?? "").trim().slice(0, 160),
    promo_text: String(body["promo_text"] ?? "").trim().slice(0, 400),
    description: String(body["description"] ?? "").trim().slice(0, 1200),
    image_url: sanitizeUrl(body["image_url"]),
    accent_color: sanitizeColor(body["accent_color"]),
    button_label: String(body["button_label"] ?? "").trim().slice(0, 60),
    button_url: sanitizeUrl(body["button_url"]),
    starts_at: startsAt,
    ends_at: endsAt,
    status,
    show_home: Boolean(body["show_home"] ?? true),
    show_plans: Boolean(body["show_plans"] ?? true),
    show_plan_cards: Boolean(body["show_plan_cards"] ?? true),
    banner_position: bannerPosition,
    priority: nonNegativeInt(body["priority"]) || 100,
    max_uses: nonNegativeInt(body["max_uses"]),
    allow_stacking: Boolean(body["allow_stacking"] ?? false),
    updated_at: new Date().toISOString(),
  };

  const id = String(body["id"] ?? "").trim();
  let campaignId = id;
  if (id) {
    const { error } = await admin.from("cf_promo_campaigns").update(payload).eq("id", id);
    if (error) throw new ResponseError("Não foi possível salvar a campanha.", 500);
  } else {
    const { data, error } = await admin
      .from("cf_promo_campaigns")
      .insert({ ...payload, created_by: userId })
      .select("id")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível criar a campanha.", 500);
    campaignId = String(data.id);
  }

  const planRules = Array.isArray(body["plans"]) ? (body["plans"] as unknown[]) : [];
  for (const raw of planRules) {
    const rule = asRecord(raw);
    const slug = String(rule["plan_slug"] ?? "");
    if (!OFFICIAL_PLANS.some((p) => p.slug === slug)) continue;
    const type = String(rule["discount_type"] ?? "percent") as DiscountType;
    const discountType: DiscountType = type === "fixed" ? "fixed" : "percent";
    const value =
      discountType === "percent"
        ? clampPct(rule["discount_value"])
        : nonNegativeInt(rule["discount_value"]);
    const participates = Boolean(rule["participates"]) && value > 0 && slug !== "gratuito";
    const { error } = await admin.from("cf_promo_campaign_plans").upsert(
      {
        campaign_id: campaignId,
        plan_slug: slug,
        participates,
        discount_type: discountType,
        discount_value: value,
        promo_text: String(rule["promo_text"] ?? "").trim().slice(0, 200),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "campaign_id,plan_slug" },
    );
    if (error) throw new ResponseError("Não foi possível salvar os descontos por plano.", 500);
  }

  await audit(admin, userId, id ? "campaign.updated" : "campaign.created", {
    campaign_id: campaignId,
    name,
    status,
  });
  return { id: campaignId, saved: true };
}

async function saveReferralSettings(
  admin: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
) {
  const modelRaw = String(body["reward_model"] ?? "next_invoice_percent") as RewardModel;
  const rewardModel = REWARD_MODELS.includes(modelRaw) ? modelRaw : "next_invoice_percent";
  const discountTypeRaw = String(body["referred_discount_type"] ?? "percent");
  const referredDiscountType: DiscountType = discountTypeRaw === "fixed" ? "fixed" : "percent";
  const priorityRaw = Array.isArray(body["priority_order"])
    ? (body["priority_order"] as unknown[]).map((v) => String(v))
    : ["campaign", "referral_new_customer", "referral_reward", "manual_coupon"];
  const allowedPriority = ["campaign", "referral_new_customer", "referral_reward", "manual_coupon"];
  const priority = priorityRaw.filter((v) => allowedPriority.includes(v));

  const payload = {
    id: "default",
    enabled: Boolean(body["enabled"] ?? false),
    client_area_enabled: Boolean(body["client_area_enabled"] ?? true),
    reward_model: rewardModel,
    reward_percent: clampPct(body["reward_percent"]),
    reward_fixed_cents: nonNegativeInt(body["reward_fixed_cents"]),
    reward_duration_days: nonNegativeInt(body["reward_duration_days"]),
    reward_validity_days: nonNegativeInt(body["reward_validity_days"]),
    reward_max_discount_pct: clampPct(body["reward_max_discount_pct"] ?? 100),
    reward_plan_slugs: planSlugsValid(body["reward_plan_slugs"]),
    progressive_tiers: normalizeTiersInput(body["progressive_tiers"]),
    referred_discount_type: referredDiscountType,
    referred_discount_value:
      referredDiscountType === "percent"
        ? clampPct(body["referred_discount_value"])
        : nonNegativeInt(body["referred_discount_value"]),
    referred_plan_slugs: planSlugsValid(body["referred_plan_slugs"]),
    referred_valid_until: isoOrNull(body["referred_valid_until"]),
    referred_first_purchase_only: Boolean(body["referred_first_purchase_only"] ?? true),
    referred_new_companies_only: Boolean(body["referred_new_companies_only"] ?? true),
    referred_auto_apply: Boolean(body["referred_auto_apply"] ?? true),
    referred_promo_code: String(body["referred_promo_code"] ?? "").trim().toUpperCase().slice(0, 32),
    referred_max_uses: nonNegativeInt(body["referred_max_uses"]),
    max_referrals_per_campaign: nonNegativeInt(body["max_referrals_per_campaign"]),
    allow_stacking: Boolean(body["allow_stacking"] ?? false),
    priority_order: priority.length ? priority : allowedPriority,
    reward_on_trial: Boolean(body["reward_on_trial"] ?? false),
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("cf_referral_program_settings").upsert(payload, { onConflict: "id" });
  if (error) throw new ResponseError("Não foi possível salvar as regras do programa de indicação.", 500);
  await audit(admin, userId, "referral.settings_updated", {
    enabled: payload.enabled,
    reward_model: payload.reward_model,
    allow_stacking: payload.allow_stacking,
  });
  return { saved: true };
}

async function saveNotice(admin: SupabaseClient, userId: string, body: Record<string, unknown>) {
  const audienceRaw = String(body["audience"] ?? "public");
  const audience = ["public", "authenticated", "both"].includes(audienceRaw) ? audienceRaw : "public";
  const pages = Array.isArray(body["pages"])
    ? (body["pages"] as unknown[]).map((v) => String(v)).filter((v) => ["home", "plans", "dashboard", "referral"].includes(v))
    : ["home"];
  const payload = {
    title: String(body["title"] ?? "").trim().slice(0, 160),
    body: String(body["body"] ?? "").trim().slice(0, 600),
    image_url: sanitizeUrl(body["image_url"]),
    accent_color: sanitizeColor(body["accent_color"]),
    button_label: String(body["button_label"] ?? "").trim().slice(0, 60),
    button_url: sanitizeUrl(body["button_url"]),
    audience,
    pages: pages.length ? pages : ["home"],
    campaign_id: String(body["campaign_id"] ?? "") || null,
    referral_program: Boolean(body["referral_program"] ?? false),
    is_active: Boolean(body["is_active"] ?? true),
    starts_at: isoOrNull(body["starts_at"]),
    ends_at: isoOrNull(body["ends_at"]),
    updated_at: new Date().toISOString(),
  };
  if (!payload.title) throw new ResponseError("Informe o título do aviso.", 400);
  const id = String(body["id"] ?? "").trim();
  if (id) {
    const { error } = await admin.from("cf_promo_notices").update(payload).eq("id", id);
    if (error) throw new ResponseError("Não foi possível salvar o aviso.", 500);
  } else {
    const { error } = await admin.from("cf_promo_notices").insert({ ...payload, created_by: userId });
    if (error) throw new ResponseError("Não foi possível criar o aviso.", 500);
  }
  await audit(admin, userId, id ? "promo_notice.updated" : "promo_notice.created", { id, title: payload.title });
  return { saved: true };
}

async function reviewReferral(
  admin: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
) {
  const id = String(body["id"] ?? "").trim();
  const decision = String(body["decision"] ?? "");
  const note = String(body["note"] ?? "").slice(0, 500);
  if (!id) throw new ResponseError("Indicação não informada.", 400);
  if (!["approve", "reject", "block", "cancel"].includes(decision)) {
    throw new ResponseError("Decisão inválida.", 400);
  }
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = { review_note: note, updated_at: nowIso };
  if (decision === "approve") {
    patch["lifecycle_status"] = "approved";
    patch["status"] = "converted";
    patch["approved_at"] = nowIso;
    patch["fraud_flag"] = false;
  } else if (decision === "reject") {
    patch["lifecycle_status"] = "rejected";
    patch["status"] = "blocked";
  } else if (decision === "block") {
    patch["fraud_flag"] = true;
    patch["fraud_reason"] = note || "Bloqueada manualmente pelo Administrador Geral.";
    patch["lifecycle_status"] = "rejected";
    patch["status"] = "blocked";
  } else {
    patch["lifecycle_status"] = "cancelled";
    patch["status"] = "expired";
    patch["cancelled_at"] = nowIso;
  }
  const { error } = await admin.from("cf_referrals").update(patch).eq("id", id);
  if (error) throw new ResponseError("Não foi possível atualizar a indicação.", 500);
  if (decision === "reject" || decision === "block" || decision === "cancel") {
    const { data: rewards } = await admin
      .from("cf_referral_rewards")
      .select("id, status")
      .eq("referral_id", id);
    for (const reward of rewards ?? []) {
      if (reward.status === "cancelled" || reward.status === "reversed") continue;
      await admin
        .from("cf_referral_rewards")
        .update({
          status: reward.status === "applied" ? "reversed" : "cancelled",
          note: note || "Recompensa revertida pela administração.",
          updated_at: nowIso,
        })
        .eq("id", reward.id);
    }
  }
  await audit(admin, userId, `referral.${decision}`, { referral_id: id, note });
  return { saved: true };
}

export async function handleAdminCampaigns(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "";
  const body =
    req.method === "GET" ? {} : ((await req.json().catch(() => ({}))) as Record<string, unknown>);

  if (action === "campaigns-overview" && req.method === "GET") {
    return jsonResponse(req, { data: await loadOverview(admin), error: null });
  }
  if (action === "campaigns-save" && req.method === "POST") {
    return jsonResponse(req, { data: await saveCampaign(admin, userId, body), error: null });
  }
  if (action === "campaigns-status" && req.method === "POST") {
    const id = String(body["id"] ?? "").trim();
    const status = String(body["status"] ?? "") as CampaignStatus;
    if (!id || !STATUSES.includes(status)) throw new ResponseError("Campanha ou status inválido.", 400);
    const { error } = await admin
      .from("cf_promo_campaigns")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw new ResponseError("Não foi possível alterar o status da campanha.", 500);
    await audit(admin, userId, "campaign.status_changed", { campaign_id: id, status });
    return jsonResponse(req, { data: { saved: true }, error: null });
  }
  if (action === "campaigns-delete" && req.method === "POST") {
    const id = String(body["id"] ?? "").trim();
    if (!id) throw new ResponseError("Campanha não informada.", 400);
    const { error } = await admin.from("cf_promo_campaigns").delete().eq("id", id);
    if (error) throw new ResponseError("Não foi possível excluir a campanha.", 500);
    await audit(admin, userId, "campaign.deleted", { campaign_id: id });
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }
  if (action === "referral-settings-save" && req.method === "POST") {
    return jsonResponse(req, { data: await saveReferralSettings(admin, userId, body), error: null });
  }
  if (action === "referral-review" && req.method === "POST") {
    return jsonResponse(req, { data: await reviewReferral(admin, userId, body), error: null });
  }
  if (action === "promo-notices-save" && req.method === "POST") {
    return jsonResponse(req, { data: await saveNotice(admin, userId, body), error: null });
  }
  if (action === "promo-notices-delete" && req.method === "POST") {
    const id = String(body["id"] ?? "").trim();
    if (!id) throw new ResponseError("Aviso não informado.", 400);
    const { error } = await admin.from("cf_promo_notices").delete().eq("id", id);
    if (error) throw new ResponseError("Não foi possível excluir o aviso.", 500);
    await audit(admin, userId, "promo_notice.deleted", { id });
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }
  // Etapa 50 — gestão de recompensas de indicação e manutenção promocional.
  if (action === "rewards-list" && req.method === "GET") {
    const { data } = await admin
      .from("cf_referral_rewards")
      .select(
        "id, workspace_id, referral_id, campaign_id, kind, percent, amount_cents, duration_days, status, note, expires_at, applied_at, applied_payment_id, applied_plan_slug, expired_at, created_at, uses_total, uses_remaining, period_ends_at, last_applied_at, applications_count, cf_workspaces(name)",
      )
      .order("created_at", { ascending: false })
      .limit(300);
    const rows = ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      id: String(r["id"]),
      workspace_id: String(r["workspace_id"]),
      workspace_name: String((r["cf_workspaces"] as { name?: string } | null)?.name ?? "Empresa"),
      referral_id: r["referral_id"] ? String(r["referral_id"]) : null,
      kind: String(r["kind"] ?? ""),
      percent: Number(r["percent"] ?? 0),
      amount_cents: Number(r["amount_cents"] ?? 0),
      duration_days: Number(r["duration_days"] ?? 0),
      status: String(r["status"] ?? ""),
      note: String(r["note"] ?? ""),
      expires_at: r["expires_at"] ? String(r["expires_at"]) : null,
      applied_at: r["applied_at"] ? String(r["applied_at"]) : null,
      applied_payment_id: r["applied_payment_id"] ? String(r["applied_payment_id"]) : null,
      applied_plan_slug: String(r["applied_plan_slug"] ?? ""),
      uses_total: Number(r["uses_total"] ?? 1),
      uses_remaining: Number(r["uses_remaining"] ?? 1),
      period_ends_at: r["period_ends_at"] ? String(r["period_ends_at"]) : null,
      last_applied_at: r["last_applied_at"] ? String(r["last_applied_at"]) : null,
      applications_count: Number(r["applications_count"] ?? 0),
      created_at: String(r["created_at"] ?? ""),
    }));
    return jsonResponse(req, { data: { rewards: rows }, error: null });
  }
  if (action === "rewards-maintenance" && req.method === "POST") {
    const { runPromoMaintenance } = await import("./reward-apply.server");
    const result = await runPromoMaintenance(admin);
    await audit(admin, userId, "rewards.maintenance", result as unknown as Record<string, unknown>);
    return jsonResponse(req, { data: result, error: null });
  }
  if (action === "reward-update" && req.method === "POST") {
    const id = String(body["id"] ?? "").trim();
    const nextStatus = String(body["status"] ?? "").trim();
    if (!id || !["available", "cancelled", "reversed"].includes(nextStatus)) {
      throw new ResponseError("Recompensa ou status inválido.", 400);
    }
    const note = String(body["note"] ?? "").trim().slice(0, 500);
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = { status: nextStatus, updated_at: nowIso };
    if (note) patch["note"] = note;
    if (nextStatus === "cancelled") patch["expired_at"] = nowIso;
    if (nextStatus === "available") {
      // Etapa 51 — ao reativar, garante saldo de utilizações para a recompensa voltar a valer.
      const { data: current } = await admin
        .from("cf_referral_rewards")
        .select("uses_total, uses_remaining")
        .eq("id", id)
        .maybeSingle();
      const total = Math.max(1, Number(current?.uses_total ?? 1));
      if (Number(current?.uses_remaining ?? 0) <= 0) {
        patch["uses_total"] = total;
        patch["uses_remaining"] = total;
      }
      patch["applied_payment_id"] = null;
      patch["applied_plan_slug"] = "";
    }
    const { error } = await admin.from("cf_referral_rewards").update(patch).eq("id", id);
    if (error) throw new ResponseError("Não foi possível atualizar a recompensa.", 500);
    await audit(admin, userId, "reward.status_changed", { reward_id: id, status: nextStatus, note });
    return jsonResponse(req, { data: { saved: true }, error: null });
  }
  throw new ResponseError("Ação administrativa de campanhas não encontrada.", 404);
}
