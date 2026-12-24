import { describe, it, expect } from "vitest";
import {
  checkReferralFraud,
  computePlanDiscount,
  computeReferralReward,
  currentProgressiveTier,
  effectiveCampaignStatus,
  evaluatePlanRule,
  evaluateReferredBenefit,
  isCampaignLive,
  parseProgressiveTiers,
  referralLifecycleAfterPayment,
  rewardStatusAfterReversal,
  selectBestBenefit,
  type BenefitCandidate,
  type PlanDiscountRule,
  type RewardRule,
} from "@/lib/cobra/advanced/campaign-rules";
import { OFFICIAL_PLANS } from "@/lib/plans";

const NOW = new Date("2026-06-15T12:00:00.000Z");

describe("Etapa 49 — campanhas promocionais e descontos por plano", () => {
  it("calcula desconto percentual e valor fixo sem alterar o preço oficial", () => {
    const pct = computePlanDiscount(3990, "percent", 20);
    expect(pct.discountCents).toBe(798);
    expect(pct.finalCents).toBe(3192);
    expect(pct.savedPct).toBe(20);

    const fixed = computePlanDiscount(6990, "fixed", 1500);
    expect(fixed.discountCents).toBe(1500);
    expect(fixed.finalCents).toBe(5490);
  });

  it("nunca zera a cobrança de um plano pago", () => {
    const calc = computePlanDiscount(2990, "fixed", 999999);
    expect(calc.finalCents).toBe(100);
    expect(calc.discountCents).toBe(2890);
  });

  it("aplica descontos diferentes por plano e ignora o plano gratuito", () => {
    const rules: PlanDiscountRule[] = [
      { plan_slug: "gratuito", participates: true, discount_type: "percent", discount_value: 50, promo_text: "" },
      { plan_slug: "basico", participates: true, discount_type: "percent", discount_value: 15, promo_text: "" },
      { plan_slug: "pro", participates: true, discount_type: "percent", discount_value: 20, promo_text: "" },
      { plan_slug: "business", participates: true, discount_type: "fixed", discount_value: 1500, promo_text: "" },
      { plan_slug: "vitalicio", participates: true, discount_type: "percent", discount_value: 10, promo_text: "" },
    ];
    const results = rules.map((r) => evaluatePlanRule(r));
    expect(results[0]!.eligible).toBe(false);
    expect(results[1]!.finalCents).toBe(2542);
    expect(results[2]!.finalCents).toBe(3192);
    expect(results[3]!.finalCents).toBe(5490);
    expect(results[4]!.finalCents).toBe(8991);
    // Preços oficiais permanecem intactos.
    expect(OFFICIAL_PLANS.find((p) => p.slug === "pro")!.priceCents).toBe(3990);
  });

  it("distingue campanha programada, ativa, expirada e pausada", () => {
    expect(
      effectiveCampaignStatus({ status: "active", starts_at: "2026-07-01T00:00:00Z", ends_at: null }, NOW),
    ).toBe("scheduled");
    expect(
      effectiveCampaignStatus({ status: "active", starts_at: "2026-06-01T00:00:00Z", ends_at: "2026-06-30T00:00:00Z" }, NOW),
    ).toBe("active");
    expect(
      effectiveCampaignStatus({ status: "active", starts_at: "2026-05-01T00:00:00Z", ends_at: "2026-06-01T00:00:00Z" }, NOW),
    ).toBe("ended");
    expect(
      effectiveCampaignStatus({ status: "paused", starts_at: "2026-06-01T00:00:00Z", ends_at: null }, NOW),
    ).toBe("paused");
    expect(isCampaignLive({ status: "draft" }, NOW)).toBe(false);
  });

  it("impede acúmulo de descontos por padrão e respeita a prioridade configurada", () => {
    const candidates: BenefitCandidate[] = [
      { type: "campaign", label: "Campanha 15%", discountCents: 598, finalCents: 3392 },
      { type: "referral_new_customer", label: "Indicação 20%", discountCents: 798, finalCents: 3192 },
      { type: "manual_coupon", label: "Cupom 10%", discountCents: 399, finalCents: 3591 },
    ];
    const noStack = selectBestBenefit(candidates, ["campaign", "referral_new_customer", "manual_coupon"], false, 3990);
    expect(noStack.applied?.type).toBe("campaign");
    expect(noStack.discountCents).toBe(598);
    expect(noStack.rejected).toHaveLength(2);

    const referralFirst = selectBestBenefit(
      candidates,
      ["referral_new_customer", "campaign", "manual_coupon"],
      false,
      3990,
    );
    expect(referralFirst.applied?.type).toBe("referral_new_customer");
    expect(referralFirst.finalCents).toBe(3192);

    const stacked = selectBestBenefit(candidates, ["campaign"], true, 3990);
    expect(stacked.discountCents).toBe(598 + 798 + 399);
    expect(stacked.finalCents).toBe(3990 - (598 + 798 + 399));
  });

  it("nunca aplica o mesmo desconto duas vezes quando não há candidatos", () => {
    const empty = selectBestBenefit([], ["campaign"], false, 3990);
    expect(empty.applied).toBeNull();
    expect(empty.discountCents).toBe(0);
    expect(empty.finalCents).toBe(3990);
  });
});

describe("Etapa 49 — programa de indicação e recompensas", () => {
  const baseRule: RewardRule = {
    reward_model: "next_invoice_percent",
    reward_percent: 20,
    reward_fixed_cents: 0,
    reward_duration_days: 30,
    reward_validity_days: 90,
    reward_max_discount_pct: 100,
    progressive_tiers: [],
  };

  it("calcula recompensa dos modelos A, B, C e D", () => {
    expect(computeReferralReward(baseRule, 1)).toMatchObject({ kind: "percent_next_invoice", percent: 20 });
    expect(
      computeReferralReward({ ...baseRule, reward_model: "fixed_credit", reward_fixed_cents: 1500 }, 1),
    ).toMatchObject({ kind: "fixed_credit", amountCents: 1500 });
    expect(
      computeReferralReward({ ...baseRule, reward_model: "tiered_period", reward_percent: 50, reward_duration_days: 30 }, 3),
    ).toMatchObject({ kind: "tiered_period", percent: 50, durationDays: 30 });

    const tiers = parseProgressiveTiers([
      { referrals: 1, percent: 10 },
      { referrals: 2, percent: 20 },
      { referrals: 3, percent: 30 },
      { referrals: 5, percent: 50 },
    ]);
    const progressive: RewardRule = { ...baseRule, reward_model: "progressive", progressive_tiers: tiers };
    expect(computeReferralReward(progressive, 2)).toMatchObject({ kind: "progressive", percent: 20 });
    expect(computeReferralReward(progressive, 4)).toMatchObject({ percent: 30 });
    expect(computeReferralReward(progressive, 5)).toMatchObject({ percent: 50 });
    expect(currentProgressiveTier(tiers, 2)).toMatchObject({
      current: { referrals: 2, percent: 20 },
      next: { referrals: 3, percent: 30 },
    });
  });

  it("respeita o limite máximo de desconto da recompensa", () => {
    const capped = computeReferralReward({ ...baseRule, reward_percent: 80, reward_max_discount_pct: 30 }, 1);
    expect(capped?.percent).toBe(30);
  });

  it("valida o desconto do indicado apenas para planos pagos elegíveis", () => {
    const rule = {
      referred_discount_type: "percent" as const,
      referred_discount_value: 20,
      referred_plan_slugs: ["pro", "business"],
      referred_valid_until: "2026-12-31T00:00:00Z",
      referred_first_purchase_only: true,
      referred_new_companies_only: true,
      referred_auto_apply: true,
      referred_promo_code: "",
      referred_max_uses: 10,
      referred_used_count: 0,
    };
    expect(evaluateReferredBenefit(rule, "pro", 3990, NOW)).toMatchObject({
      eligible: true,
      discountCents: 798,
      finalCents: 3192,
    });
    expect(evaluateReferredBenefit(rule, "basico", 2990, NOW).eligible).toBe(false);
    expect(evaluateReferredBenefit(rule, "gratuito", 0, NOW).eligible).toBe(false);
    expect(
      evaluateReferredBenefit({ ...rule, referred_used_count: 10 }, "pro", 3990, NOW).eligible,
    ).toBe(false);
    expect(
      evaluateReferredBenefit({ ...rule, referred_valid_until: "2026-01-01T00:00:00Z" }, "pro", 3990, NOW).eligible,
    ).toBe(false);
  });

  it("bloqueia autoindicação, duplicidade de e-mail, documento e compra", () => {
    expect(
      checkReferralFraud({
        referrerWorkspaceId: "ws-1",
        referrerEmail: "a@empresa.com",
        referrerDocument: "12345678000199",
        referredEmail: "a@empresa.com",
        referredDocument: "",
      }).blocked,
    ).toBe(true);
    expect(
      checkReferralFraud({
        referrerWorkspaceId: "ws-1",
        referrerEmail: "a@empresa.com",
        referrerDocument: "12345678000199",
        referredEmail: "b@empresa.com",
        referredDocument: "12345678000199",
      }).blocked,
    ).toBe(true);
    expect(
      checkReferralFraud({
        referrerWorkspaceId: "ws-1",
        referrerEmail: "a@empresa.com",
        referrerDocument: "",
        referredEmail: "b@empresa.com",
        referredDocument: "",
        existingReferralForPurchase: true,
      }).blocked,
    ).toBe(true);
    expect(
      checkReferralFraud({
        referrerWorkspaceId: "ws-1",
        referrerEmail: "a@empresa.com",
        referrerDocument: "",
        referredEmail: "b@empresa.com",
        referredDocument: "",
        existingReferralForEmail: true,
      }).blocked,
    ).toBe(true);
    expect(
      checkReferralFraud({
        referrerWorkspaceId: "ws-1",
        referrerEmail: "a@empresa.com",
        referrerDocument: "11111111000111",
        referredEmail: "b@empresa.com",
        referredDocument: "22222222000122",
      }).blocked,
    ).toBe(false);
  });

  it("reverte recompensa e atualiza o ciclo de vida após estorno/cancelamento", () => {
    expect(rewardStatusAfterReversal("available")).toBe("cancelled");
    expect(rewardStatusAfterReversal("applied")).toBe("reversed");
    expect(referralLifecycleAfterPayment("approved", "awaiting_confirmation")).toBe("approved");
    expect(referralLifecycleAfterPayment("refunded", "reward_released")).toBe("refunded");
    expect(referralLifecycleAfterPayment("cancelled", "purchase_pending")).toBe("cancelled");
    expect(referralLifecycleAfterPayment("pending", "purchase_pending")).toBe("awaiting_confirmation");
  });
});
