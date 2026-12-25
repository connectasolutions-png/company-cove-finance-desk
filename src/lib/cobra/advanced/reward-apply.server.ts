import type { SupabaseClient } from "@supabase/supabase-js";
import { OFFICIAL_PLANS } from "@/lib/plans";
import { clampPct, nonNegativeInt } from "./campaign-rules";
import { loadReferralSettings } from "./campaigns.server";

/**
 * Etapa 50 — Aplicação efetiva das recompensas de indicação nas mensalidades,
 * expiração automática, liberação em cancelamento e manutenção promocional.
 */

export interface AppliedReward {
  rewardId: string;
  kind: string;
  percent: number;
  amountCents: number;
  durationDays: number;
  discountCents: number;
  finalCents: number;
  label: string;
}

function formatBRL(cents: number): string {
  return (Math.max(0, Math.round(cents)) / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function planBillingType(slug: string): string {
  return OFFICIAL_PLANS.find((p) => p.slug === slug)?.billingType ?? "monthly";
}

/** Marca como canceladas as recompensas disponíveis cujo prazo de validade expirou. */
export async function expireStaleRewards(admin: SupabaseClient): Promise<number> {
  const nowIso = new Date().toISOString();
  const { data } = await admin
    .from("cf_referral_rewards")
    .select("id, workspace_id, referral_id")
    .eq("status", "available")
    .not("expires_at", "is", null)
    .lt("expires_at", nowIso)
    .limit(500);
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  let expired = 0;
  for (const row of rows) {
    const { error } = await admin
      .from("cf_referral_rewards")
      .update({
        status: "cancelled",
        expired_at: nowIso,
        note: "Recompensa expirada pelo prazo de validade.",
        updated_at: nowIso,
      })
      .eq("id", String(row["id"]))
      .eq("status", "available");
    if (error) continue;
    expired += 1;
    await admin
      .from("cf_referral_events")
      .insert({
        referral_id: row["referral_id"] ?? null,
        event: "reward_expired",
        detail: "Recompensa expirada automaticamente.",
        metadata: { reward_id: row["id"], workspace_id: row["workspace_id"] },
      })
      .then(() => null, () => null);
  }
  return expired;
}

/**
 * Libera recompensas presas em checkouts abandonados: recompensa marcada como aplicada
 * (reservada) cujo pagamento continua pendente após 24 horas volta a ficar disponível.
 */
export async function releaseAbandonedRewards(admin: SupabaseClient): Promise<number> {
  const cutoff = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data } = await admin
    .from("cf_referral_rewards")
    .select("id, applied_payment_id")
    .eq("status", "applied")
    .is("applied_at", null)
    .not("applied_payment_id", "is", null)
    .limit(500);
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  let released = 0;
  for (const row of rows) {
    const paymentId = String(row["applied_payment_id"] ?? "");
    if (!paymentId) continue;
    const { data: payment } = await admin
      .from("cf_subscription_payments")
      .select("id, status, created_at")
      .eq("id", paymentId)
      .maybeSingle();
    if (!payment) continue;
    const isPending = String(payment.status ?? "") === "pending";
    const isOld = new Date(String(payment.created_at ?? 0)).getTime() < new Date(cutoff).getTime();
    if (!isPending || !isOld) continue;
    const { error } = await admin
      .from("cf_referral_rewards")
      .update({
        status: "available",
        applied_payment_id: null,
        applied_plan_slug: "",
        updated_at: new Date().toISOString(),
      })
      .eq("id", String(row["id"]))
      .eq("status", "applied");
    if (!error) released += 1;
  }
  return released;
}

/** Encerra campanhas cuja data de término já passou (status efetivo -> encerrada). */
export async function closeExpiredCampaigns(admin: SupabaseClient): Promise<number> {
  const nowIso = new Date().toISOString();
  const { data } = await admin
    .from("cf_promo_campaigns")
    .select("id")
    .in("status", ["active", "scheduled"])
    .not("ends_at", "is", null)
    .lt("ends_at", nowIso)
    .limit(200);
  const ids = ((data ?? []) as Array<Record<string, unknown>>).map((r) => String(r["id"]));
  if (ids.length === 0) return 0;
  const { error } = await admin
    .from("cf_promo_campaigns")
    .update({ status: "ended", updated_at: nowIso })
    .in("id", ids);
  return error ? 0 : ids.length;
}

/** Manutenção promocional global executada pelo cron (idempotente). */
export async function runPromoMaintenance(admin: SupabaseClient): Promise<{
  rewards_expired: number;
  rewards_released: number;
  campaigns_closed: number;
}> {
  const [rewards_expired, rewards_released, campaigns_closed] = await Promise.all([
    expireStaleRewards(admin).catch(() => 0),
    releaseAbandonedRewards(admin).catch(() => 0),
    closeExpiredCampaigns(admin).catch(() => 0),
  ]);
  return { rewards_expired, rewards_released, campaigns_closed };
}

/**
 * Encontra a melhor recompensa disponível do workspace para o plano informado.
 * Nunca aplica em plano gratuito/teste e respeita o teto máximo de desconto configurado.
 */
export async function findApplicableReward(
  admin: SupabaseClient,
  params: { workspaceId: string; planSlug: string; originalCents: number; now?: Date },
): Promise<AppliedReward | null> {
  const base = Math.max(0, Math.round(params.originalCents));
  if (base <= 0) return null;
  if (planBillingType(params.planSlug) === "trial") return null;
  const now = params.now ?? new Date();
  const settings = await loadReferralSettings(admin);
  const allowedPlans = Array.isArray(settings.reward_plan_slugs) ? settings.reward_plan_slugs : [];
  if (allowedPlans.length > 0 && !allowedPlans.includes(params.planSlug)) return null;

  const { data } = await admin
    .from("cf_referral_rewards")
    .select("id, kind, percent, amount_cents, duration_days, expires_at, created_at")
    .eq("workspace_id", params.workspaceId)
    .eq("status", "available")
    .order("created_at", { ascending: true })
    .limit(50);
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const capPct = clampPct(settings.reward_max_discount_pct || 100);
  const minFinal = base > 100 ? 100 : base;

  let best: AppliedReward | null = null;
  for (const row of rows) {
    const expiresAt = row["expires_at"] ? new Date(String(row["expires_at"])).getTime() : null;
    if (expiresAt !== null && Number.isFinite(expiresAt) && expiresAt < now.getTime()) continue;
    const kind = String(row["kind"] ?? "");
    const amountCents = nonNegativeInt(row["amount_cents"]);
    const percent = Math.min(clampPct(row["percent"]), capPct);
    let discount = 0;
    let label = "";
    if (kind === "fixed_credit") {
      discount = Math.min(amountCents, base - minFinal);
      label = `Crédito promocional de ${formatBRL(amountCents)}`;
    } else if (percent > 0) {
      discount = Math.min(Math.floor((base * percent) / 100), base - minFinal);
      label =
        kind === "tiered_period"
          ? `Recompensa de indicação — ${percent}% de desconto por ${nonNegativeInt(row["duration_days"]) || 30} dias`
          : `Recompensa de indicação — ${percent}% de desconto`;
    }
    if (discount <= 0) continue;
    if (!best || discount > best.discountCents) {
      best = {
        rewardId: String(row["id"]),
        kind,
        percent,
        amountCents,
        durationDays: nonNegativeInt(row["duration_days"]),
        discountCents: discount,
        finalCents: base - discount,
        label,
      };
    }
  }
  return best;
}

/** Reserva a recompensa para o pagamento em criação (impede uso duplicado em dois checkouts). */
export async function reserveRewardForPayment(
  admin: SupabaseClient,
  params: { rewardId: string; paymentId: string; planSlug: string },
): Promise<boolean> {
  const { error } = await admin
    .from("cf_referral_rewards")
    .update({
      status: "applied",
      applied_payment_id: params.paymentId,
      applied_plan_slug: params.planSlug,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.rewardId)
    .eq("status", "available");
  return !error;
}

/** Confirma o consumo da recompensa quando o pagamento é aprovado. */
export async function consumeRewardForPayment(
  admin: SupabaseClient,
  paymentId: string,
): Promise<void> {
  const nowIso = new Date().toISOString();
  const { data } = await admin
    .from("cf_referral_rewards")
    .select("id, referral_id, workspace_id")
    .eq("applied_payment_id", paymentId)
    .eq("status", "applied")
    .limit(1)
    .maybeSingle();
  if (!data) return;
  await admin
    .from("cf_referral_rewards")
    .update({ applied_at: nowIso, updated_at: nowIso })
    .eq("id", data.id);
  await admin
    .from("cf_referral_events")
    .insert({
      referral_id: data.referral_id ?? null,
      event: "reward_applied",
      detail: "Recompensa aplicada em mensalidade confirmada.",
      metadata: { reward_id: data.id, payment_id: paymentId, workspace_id: data.workspace_id },
    })
    .then(() => null, () => null);
}

/** Devolve a recompensa ao saldo disponível quando o pagamento é cancelado/rejeitado. */
export async function releaseRewardForPayment(
  admin: SupabaseClient,
  paymentId: string,
): Promise<void> {
  await admin
    .from("cf_referral_rewards")
    .update({
      status: "available",
      applied_payment_id: null,
      applied_plan_slug: "",
      updated_at: new Date().toISOString(),
    })
    .eq("applied_payment_id", paymentId)
    .eq("status", "applied")
    .is("applied_at", null);
}

/** Reverte a recompensa quando o pagamento que a consumiu é estornado. */
export async function reverseRewardForPayment(
  admin: SupabaseClient,
  paymentId: string,
  reason: string,
): Promise<void> {
  const nowIso = new Date().toISOString();
  const { data } = await admin
    .from("cf_referral_rewards")
    .select("id, status")
    .eq("applied_payment_id", paymentId)
    .limit(1)
    .maybeSingle();
  if (!data) return;
  if (data.status === "cancelled" || data.status === "reversed") return;
  await admin
    .from("cf_referral_rewards")
    .update({
      status: "reversed",
      note: reason.slice(0, 500),
      updated_at: nowIso,
    })
    .eq("id", data.id);
}
