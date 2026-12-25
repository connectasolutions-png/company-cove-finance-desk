import { describe, expect, it } from "vitest";
import {
  backoffMinutes,
  canRegeneratePix,
  computeFeeBreakdown,
  decideReconcile,
  evaluateAntifraud,
  isLocallyExpired,
  MAX_RECONCILE_ATTEMPTS,
  nextCheckAt,
  normalizeExpirationMinutes,
} from "@/lib/cobra/advanced/pix-rules";

const baseSnapshot = {
  status: "approved",
  status_detail: "accredited",
  transaction_amount: 150,
  currency_id: "BRL",
  external_reference: "cf_charge_1",
  collector_id: "123456",
  payment_method_id: "pix",
};

describe("Fase 52 — regras do PIX robusto", () => {
  it("normaliza a expiração configurável dentro dos limites do PSP", () => {
    expect(normalizeExpirationMinutes(15)).toBe(15);
    expect(normalizeExpirationMinutes(1440)).toBe(1440);
    expect(normalizeExpirationMinutes(1)).toBe(5);
    expect(normalizeExpirationMinutes(99999)).toBe(1440);
    expect(normalizeExpirationMinutes("abc")).toBe(30);
  });

  it("aplica backoff exponencial com teto de 60 minutos", () => {
    expect(backoffMinutes(0)).toBe(1);
    expect(backoffMinutes(1)).toBe(2);
    expect(backoffMinutes(2)).toBe(4);
    expect(backoffMinutes(3)).toBe(8);
    expect(backoffMinutes(10)).toBe(60);
    const now = new Date("2026-01-01T12:00:00.000Z");
    expect(nextCheckAt(2, now)).toBe("2026-01-01T12:04:00.000Z");
  });

  it("confirma PIX aprovado com valor, moeda, referência e recebedor válidos", () => {
    const decision = decideReconcile({
      snapshot: baseSnapshot,
      expectedAmountCents: 15000,
      expectedExternalRef: "cf_charge_1",
      expectedCollectorId: "123456",
    });
    expect(decision).toEqual({ kind: "confirm_paid", nextStatus: "paid" });
  });

  it("nunca confirma pagamento com valor divergente", () => {
    const decision = decideReconcile({
      snapshot: { ...baseSnapshot, transaction_amount: 149.99 },
      expectedAmountCents: 15000,
      expectedExternalRef: "cf_charge_1",
      expectedCollectorId: "123456",
    });
    expect(decision.kind).toBe("divergent");
  });

  it("nunca confirma pagamento com recebedor divergente", () => {
    const decision = decideReconcile({
      snapshot: { ...baseSnapshot, collector_id: "999" },
      expectedAmountCents: 15000,
      expectedExternalRef: "cf_charge_1",
      expectedCollectorId: "123456",
    });
    expect(decision.kind).toBe("divergent");
  });

  it("nunca confirma pagamento com referência externa divergente", () => {
    const decision = decideReconcile({
      snapshot: { ...baseSnapshot, external_reference: "outra" },
      expectedAmountCents: 15000,
      expectedExternalRef: "cf_charge_1",
      expectedCollectorId: "123456",
    });
    expect(decision.kind).toBe("divergent");
  });

  it("não confirma quando a resposta do provedor está incompleta", () => {
    expect(
      decideReconcile({
        snapshot: null,
        expectedAmountCents: 15000,
        expectedExternalRef: "cf_charge_1",
        expectedCollectorId: "123456",
      }).kind,
    ).toBe("divergent");
    expect(
      decideReconcile({
        snapshot: { ...baseSnapshot, status: "" },
        expectedAmountCents: 15000,
        expectedExternalRef: "cf_charge_1",
        expectedCollectorId: "123456",
      }).kind,
    ).toBe("divergent");
  });

  it("mantém pendente e marca vencida quando o prazo local passou", () => {
    const now = new Date("2026-01-10T12:00:00.000Z");
    const pending = decideReconcile({
      snapshot: { ...baseSnapshot, status: "pending" },
      expectedAmountCents: 15000,
      expectedExternalRef: "cf_charge_1",
      expectedCollectorId: "123456",
      dueDateIso: "2026-01-15",
      now,
    });
    expect(pending).toEqual({ kind: "still_pending", nextStatus: "pending" });
    const overdue = decideReconcile({
      snapshot: { ...baseSnapshot, status: "pending" },
      expectedAmountCents: 15000,
      expectedExternalRef: "cf_charge_1",
      expectedCollectorId: "123456",
      dueDateIso: "2026-01-05",
      now,
    });
    expect(overdue).toEqual({ kind: "still_pending", nextStatus: "overdue" });
  });

  it("trata estorno e cancelamento sem confirmar recebimento", () => {
    expect(
      decideReconcile({
        snapshot: { ...baseSnapshot, status: "refunded" },
        expectedAmountCents: 15000,
        expectedExternalRef: "cf_charge_1",
        expectedCollectorId: "123456",
      }).kind,
    ).toBe("refunded");
    expect(
      decideReconcile({
        snapshot: { ...baseSnapshot, status: "cancelled" },
        expectedAmountCents: 15000,
        expectedExternalRef: "cf_charge_1",
        expectedCollectorId: "123456",
      }).kind,
    ).toBe("cancelled");
  });

  it("distingue expiração local de cancelamento bancário", () => {
    const now = new Date("2026-01-01T12:00:00.000Z");
    expect(isLocallyExpired("2026-01-01T11:59:00.000Z", now)).toBe(true);
    expect(isLocallyExpired("2026-01-01T12:01:00.000Z", now)).toBe(false);
    expect(isLocallyExpired(null, now)).toBe(false);
  });

  it("limita tentativas de conciliação", () => {
    expect(MAX_RECONCILE_ATTEMPTS).toBeGreaterThanOrEqual(6);
  });

  it("separa taxas oficiais do PSP de estimativas", () => {
    const psp = computeFeeBreakdown({ grossCents: 10000, pspFeeCents: 99, pspNetCents: 9901 });
    expect(psp.source).toBe("psp");
    expect(psp.fee_cents).toBe(99);
    expect(psp.net_cents).toBe(9901);
    expect(psp.effective_pct).toBe(0.99);

    const estimate = computeFeeBreakdown({ grossCents: 10000, estimatedPct: 1.2 });
    expect(estimate.source).toBe("estimate");
    expect(estimate.fee_cents).toBe(120);
    expect(estimate.net_cents).toBe(9880);
  });

  it("bloqueia por lista de bloqueio e por limites configurados", () => {
    const settings = {
      enabled: true,
      maxChargesPerClientDay: 5,
      maxAmountCentsPerClientDay: 100000,
      maxPixAttemptsPerHour: 10,
    };
    expect(
      evaluateAntifraud(settings, {
        clientChargesToday: 0,
        clientAmountCentsToday: 0,
        pixAttemptsLastHour: 0,
        chargeAmountCents: 1000,
        blocked: true,
        blockReason: "Fraude confirmada",
      }).action,
    ).toBe("block");
    expect(
      evaluateAntifraud(settings, {
        clientChargesToday: 5,
        clientAmountCentsToday: 0,
        pixAttemptsLastHour: 0,
        chargeAmountCents: 1000,
        blocked: false,
      }).ruleKey,
    ).toBe("max_charges_per_client_day");
    expect(
      evaluateAntifraud(settings, {
        clientChargesToday: 0,
        clientAmountCentsToday: 99000,
        pixAttemptsLastHour: 0,
        chargeAmountCents: 5000,
        blocked: false,
      }).ruleKey,
    ).toBe("max_amount_per_client_day");
    expect(
      evaluateAntifraud(settings, {
        clientChargesToday: 0,
        clientAmountCentsToday: 0,
        pixAttemptsLastHour: 10,
        chargeAmountCents: 1000,
        blocked: false,
      }).ruleKey,
    ).toBe("max_pix_attempts_per_hour");
    expect(
      evaluateAntifraud(settings, {
        clientChargesToday: 4,
        clientAmountCentsToday: 0,
        pixAttemptsLastHour: 0,
        chargeAmountCents: 1000,
        blocked: false,
      }).action,
    ).toBe("flag");
    expect(
      evaluateAntifraud(settings, {
        clientChargesToday: 1,
        clientAmountCentsToday: 0,
        pixAttemptsLastHour: 1,
        chargeAmountCents: 1000,
        blocked: false,
      }).action,
    ).toBe("allow");
  });

  it("impede regeneração de PIX pago, ativo ou acima do limite", () => {
    expect(
      canRegeneratePix({
        allowRegeneration: true,
        regenerationCount: 0,
        maxRegenerations: 3,
        chargeStatus: "paid",
        hasActivePayment: false,
      }).allowed,
    ).toBe(false);
    expect(
      canRegeneratePix({
        allowRegeneration: true,
        regenerationCount: 0,
        maxRegenerations: 3,
        chargeStatus: "pending",
        hasActivePayment: true,
      }).allowed,
    ).toBe(false);
    expect(
      canRegeneratePix({
        allowRegeneration: true,
        regenerationCount: 3,
        maxRegenerations: 3,
        chargeStatus: "pending",
        hasActivePayment: false,
      }).allowed,
    ).toBe(false);
    expect(
      canRegeneratePix({
        allowRegeneration: true,
        regenerationCount: 1,
        maxRegenerations: 3,
        chargeStatus: "pending",
        hasActivePayment: false,
      }).allowed,
    ).toBe(true);
  });
});
