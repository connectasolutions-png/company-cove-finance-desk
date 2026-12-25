import type { SupabaseClient } from "@supabase/supabase-js";
import { OFFICIAL_PLANS } from "@/lib/plans";
import { clampPct, nonNegativeInt } from "./campaign-rules";
import { loadReferralSettings } from "./campaigns.server";
import { notifyRewardEvent } from "./reward-notify.server";

/**
 * Etapa 50/51 — Aplicação efetiva das recompensas de indicação nas mensalidades,
 * expiração automática, liberação em cancelamento, manutenção promocional,
 * recompensa de período (Modelo C) em várias faturas e histórico de aplicações.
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
  usesRemaining: number;
  periodEndsAt: string | null;
}

export interface RewardApplicationRow {
  id: string;
  reward_id: string;
  payment_id: string | null;
  plan_slug: string;
  percent: number;
  original_amount_cents: number;
  discount_cents: number;
  final_amount_cents: number;
  status: string;
  note: string;
  applied_at: string;
  reversed_at: string | null;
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
  // Etapa 51 — encerra também recompensas de período (Modelo C) cujo período contratado terminou.
  const { data: periodRows } = await admin
    .from("cf_referral_rewards")
    .select("id, workspace_id, referral_id")
    .eq("status", "available")
    .not("period_ends_at", "is", null)
    .lt("period_ends_at", nowIso)
    .limit(500);
  for (const row of (periodRows ?? []) as Array<Record<string, unknown>>) {
    const { error } = await admin
      .from("cf_referral_rewards")
      .update({
        status: "cancelled",
        expired_at: nowIso,
        uses_remaining: 0,
        note: "Período de utilização da recompensa encerrado.",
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
        event: "reward_period_ended",
        detail: "Período de utilização da recompensa encerrado automaticamente.",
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

/**
 * Etapa 51 — avisa por e-mail/WhatsApp as recompensas disponíveis que vencem em até 7 dias.
 * Deduplicado por recompensa + data de validade (cada aviso é enviado uma única vez).
 */
export async function notifyExpiringRewards(admin: SupabaseClient): Promise<number> {
  const now = Date.now();
  const limitIso = new Date(now + 7 * 86400_000).toISOString();
  const nowIso = new Date(now).toISOString();
  const { data } = await admin
    .from("cf_referral_rewards")
    .select("id, workspace_id, kind, percent, amount_cents, expires_at")
    .eq("status", "available")
    .not("expires_at", "is", null)
    .gte("expires_at", nowIso)
    .lte("expires_at", limitIso)
    .limit(200);
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  let sent = 0;
  for (const row of rows) {
    const expiresAt = String(row["expires_at"] ?? "");
    const value =
      Number(row["amount_cents"] ?? 0) > 0
        ? formatBRL(Number(row["amount_cents"] ?? 0))
        : `${Number(row["percent"] ?? 0)}%`;
    const days = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 86400_000));
    const res = await notifyRewardEvent(admin, {
      workspaceId: String(row["workspace_id"]),
      rewardId: String(row["id"]),
      kind: "reward_expiring",
      dedupeKey: `reward-expiring:${String(row["id"])}:${expiresAt}`,
      subject: "Sua recompensa de indicação está perto de vencer",
      text: `Sua recompensa de ${value} por indicação aprovada vence em ${days} dia(s). Ela é aplicada automaticamente na sua próxima mensalidade do Connect Finance.`,
      whatsappText: `Connect Finance: sua recompensa de ${value} por indicação vence em ${days} dia(s). Ela será aplicada automaticamente na sua próxima mensalidade.`,
    }).catch(() => ({ email: "skipped" as const, whatsapp: "skipped" as const }));
    if (res.email === "sent" || res.whatsapp === "sent") sent += 1;
  }
  return sent;
}

/** Manutenção promocional global executada pelo cron (idempotente). */
export async function runPromoMaintenance(admin: SupabaseClient): Promise<{
  rewards_expired: number;
  rewards_released: number;
  campaigns_closed: number;
  rewards_notified: number;
}> {
  const [rewards_expired, rewards_released, campaigns_closed, rewards_notified] = await Promise.all([
    expireStaleRewards(admin).catch(() => 0),
    releaseAbandonedRewards(admin).catch(() => 0),
    closeExpiredCampaigns(admin).catch(() => 0),
    notifyExpiringRewards(admin).catch(() => 0),
  ]);
  return { rewards_expired, rewards_released, campaigns_closed, rewards_notified };
}

/**
 * Encontra a melhor recompensa disponível do workspace para o plano informado.
 * Nunca aplica em plano gratuito/teste e respeita o teto máximo de desconto configurado.
 * Etapa 51 — recompensas de período (Modelo C) continuam elegíveis enquanto houver
 * saldo de utilizações e o período configurado não tiver terminado.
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
    .select(
      "id, kind, percent, amount_cents, duration_days, expires_at, created_at, uses_remaining, period_ends_at",
    )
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
    const periodEndsAt = row["period_ends_at"] ? String(row["period_ends_at"]) : null;
    if (periodEndsAt && new Date(periodEndsAt).getTime() < now.getTime()) continue;
    const usesRemaining = Math.max(0, nonNegativeInt(row["uses_remaining"] ?? 1));
    if (usesRemaining <= 0) continue;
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
        usesRemaining,
        periodEndsAt,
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

/**
 * Confirma o consumo da recompensa quando o pagamento é aprovado.
 * Etapa 51 — registra a aplicação no histórico (pagamento em que foi usada), consome uma
 * utilização e, no Modelo C (período), mantém a recompensa disponível para as próximas faturas
 * até o fim do período contratado. Também dispara a notificação de recompensa aplicada.
 */
export async function consumeRewardForPayment(
  admin: SupabaseClient,
  paymentId: string,
): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();
  const { data } = await admin
    .from("cf_referral_rewards")
    .select(
      "id, referral_id, workspace_id, kind, percent, amount_cents, duration_days, uses_total, uses_remaining, period_ends_at, applications_count",
    )
    .eq("applied_payment_id", paymentId)
    .eq("status", "applied")
    .limit(1)
    .maybeSingle();
  if (!data) return;

  const { data: payment } = await admin
    .from("cf_subscription_payments")
    .select("id, plan_slug, amount_cents, original_amount_cents, discount_cents, workspace_id")
    .eq("id", paymentId)
    .maybeSingle();
  const originalCents = Number(payment?.original_amount_cents ?? 0);
  const finalCents = Number(payment?.amount_cents ?? 0);
  const discountCents = Math.max(0, Number(payment?.discount_cents ?? 0));
  const planSlug = String(payment?.plan_slug ?? "");

  const usesTotal = Math.max(1, nonNegativeInt(data.uses_total ?? 1));
  const currentRemaining = Math.max(1, nonNegativeInt(data.uses_remaining ?? 1));
  const nextRemaining = Math.max(0, currentRemaining - 1);
  const isPeriod = String(data.kind ?? "") === "tiered_period";
  const durationDays = Math.max(1, nonNegativeInt(data.duration_days ?? 30));
  const periodEndsAt =
    isPeriod && !data.period_ends_at
      ? new Date(now.getTime() + durationDays * 86400_000).toISOString()
      : (data.period_ends_at as string | null);

  const { data: existingApp } = await admin
    .from("cf_referral_reward_applications")
    .select("id")
    .eq("payment_id", paymentId)
    .limit(1)
    .maybeSingle();
  const applicationPayload = {
    reward_id: data.id,
    workspace_id: data.workspace_id,
    payment_id: paymentId,
    plan_slug: planSlug,
    percent: nonNegativeInt(data.percent),
    original_amount_cents: originalCents,
    discount_cents: discountCents,
    final_amount_cents: finalCents,
    status: "applied",
    applied_at: nowIso,
  };
  if (existingApp) {
    await admin
      .from("cf_referral_reward_applications")
      .update(applicationPayload)
      .eq("id", existingApp.id)
      .then(
        () => null,
        () => null,
      );
  } else {
    await admin
      .from("cf_referral_reward_applications")
      .insert(applicationPayload)
      .then(
        () => null,
        () => null,
      );
  }

  const keepAvailable = nextRemaining > 0;
  await admin
    .from("cf_referral_rewards")
    .update({
      applied_at: nowIso,
      last_applied_at: nowIso,
      applications_count: nonNegativeInt(data.applications_count ?? 0) + 1,
      uses_total: usesTotal,
      uses_remaining: nextRemaining,
      period_ends_at: periodEndsAt,
      status: keepAvailable ? "available" : "applied",
      applied_payment_id: keepAvailable ? null : paymentId,
      applied_plan_slug: keepAvailable ? "" : planSlug,
      updated_at: nowIso,
    })
    .eq("id", data.id);

  await admin
    .from("cf_referral_events")
    .insert({
      referral_id: data.referral_id ?? null,
      event: "reward_applied",
      detail: keepAvailable
        ? `Recompensa aplicada em mensalidade confirmada. Restam ${nextRemaining} utilização(ões) no período.`
        : "Recompensa aplicada em mensalidade confirmada.",
      metadata: {
        reward_id: data.id,
        payment_id: paymentId,
        workspace_id: data.workspace_id,
        uses_remaining: nextRemaining,
      },
    })
    .then(() => null, () => null);

  const value =
    Number(data.amount_cents ?? 0) > 0
      ? formatBRL(Number(data.amount_cents ?? 0))
      : `${Number(data.percent ?? 0)}%`;
  await notifyRewardEvent(admin, {
    workspaceId: String(data.workspace_id),
    rewardId: String(data.id),
    kind: "reward_applied",
    dedupeKey: `reward-applied:${String(data.id)}:${paymentId}`,
    subject: "Sua recompensa de indicação foi aplicada",
    text: `A recompensa de ${value} por indicação foi aplicada na sua mensalidade${planSlug ? ` do plano ${planSlug}` : ""}. Desconto concedido: ${formatBRL(discountCents)}. Valor pago: ${formatBRL(finalCents)}.${keepAvailable ? ` Restam ${nextRemaining} aplicação(ões) no período.` : ""}`,
    whatsappText: `Connect Finance: sua recompensa de ${value} por indicação foi aplicada na mensalidade${planSlug ? ` do plano ${planSlug}` : ""}. Desconto de ${formatBRL(discountCents)}.${keepAvailable ? ` Restam ${nextRemaining} aplicação(ões).` : ""}`,
  }).catch(() => null);
}

/**
 * Devolve a recompensa ao saldo disponível quando o pagamento é cancelado/rejeitado.
 * Se a recompensa já tinha sido consumida (pagamento aprovado e depois cancelado),
 * devolve também a utilização ao saldo e marca a aplicação como estornada.
 */
export async function releaseRewardForPayment(
  admin: SupabaseClient,
  paymentId: string,
): Promise<void> {
  const nowIso = new Date().toISOString();
  const { data: reward } = await admin
    .from("cf_referral_rewards")
    .select("id, applied_at, uses_remaining, uses_total, applications_count")
    .eq("applied_payment_id", paymentId)
    .eq("status", "applied")
    .limit(1)
    .maybeSingle();
  if (!reward) return;
  if (reward.applied_at) {
    await reverseRewardForPayment(admin, paymentId, "Pagamento cancelado após a aplicação da recompensa.");
    return;
  }
  await admin
    .from("cf_referral_rewards")
    .update({
      status: "available",
      applied_payment_id: null,
      applied_plan_slug: "",
      updated_at: nowIso,
    })
    .eq("id", reward.id)
    .eq("status", "applied");
}

/** Reverte a recompensa quando o pagamento que a consumiu é estornado. */
export async function reverseRewardForPayment(
  admin: SupabaseClient,
  paymentId: string,
  reason: string,
): Promise<void> {
  const nowIso = new Date().toISOString();
  const { data: application } = await admin
    .from("cf_referral_reward_applications")
    .select("id, reward_id")
    .eq("payment_id", paymentId)
    .limit(1)
    .maybeSingle();
  if (application) {
    await admin
      .from("cf_referral_reward_applications")
      .update({ status: "reversed", reversed_at: nowIso, note: reason.slice(0, 500) })
      .eq("id", application.id);
    const { data: reward } = await admin
      .from("cf_referral_rewards")
      .select("id, status, uses_remaining, applications_count, expires_at, period_ends_at")
      .eq("id", application.reward_id)
      .maybeSingle();
    if (reward) {
      const restored = nonNegativeInt(reward.uses_remaining ?? 0) + 1;
      const nowMs = Date.now();
      const expiredByDate =
        (reward.expires_at && new Date(String(reward.expires_at)).getTime() < nowMs) ||
        (reward.period_ends_at && new Date(String(reward.period_ends_at)).getTime() < nowMs);
      const wasCancelled = reward.status === "cancelled";
      await admin
        .from("cf_referral_rewards")
        .update({
          uses_remaining: restored,
          applications_count: Math.max(0, nonNegativeInt(reward.applications_count ?? 1) - 1),
          status: wasCancelled || expiredByDate ? "cancelled" : "available",
          applied_payment_id: null,
          applied_plan_slug: "",
          note: reason.slice(0, 500),
          updated_at: nowIso,
        })
        .eq("id", reward.id);
    }
    return;
  }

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

/** Etapa 51 — histórico de aplicações das recompensas do workspace (tela do cliente). */
export async function listRewardApplications(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<RewardApplicationRow[]> {
  const { data } = await admin
    .from("cf_referral_reward_applications")
    .select(
      "id, reward_id, payment_id, plan_slug, percent, original_amount_cents, discount_cents, final_amount_cents, status, note, applied_at, reversed_at",
    )
    .eq("workspace_id", workspaceId)
    .order("applied_at", { ascending: false })
    .limit(100);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r["id"]),
    reward_id: String(r["reward_id"]),
    payment_id: r["payment_id"] ? String(r["payment_id"]) : null,
    plan_slug: String(r["plan_slug"] ?? ""),
    percent: Number(r["percent"] ?? 0),
    original_amount_cents: Number(r["original_amount_cents"] ?? 0),
    discount_cents: Number(r["discount_cents"] ?? 0),
    final_amount_cents: Number(r["final_amount_cents"] ?? 0),
    status: String(r["status"] ?? ""),
    note: String(r["note"] ?? ""),
    applied_at: String(r["applied_at"] ?? ""),
    reversed_at: r["reversed_at"] ? String(r["reversed_at"]) : null,
  }));
}
