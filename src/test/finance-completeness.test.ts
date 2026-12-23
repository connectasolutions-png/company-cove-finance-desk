import { describe, expect, it } from "vitest";
import { computeChargeAmounts } from "@/utils/chargeCalc";
import {
  contractChargeCode,
  dueBillings,
  nextBillingAfter,
  periodicityMonths,
} from "@/utils/contractRecurrence";
import { bestCollectionHours, unusualReceipts } from "@/lib/cobra/advanced/intelligence/patterns";
import { isValidCnpj, formatCnpjInput } from "@/utils/validators";
import { computePeriodMetrics, buildPeriodRange } from "@/utils/dashboard";
import type { Charge, Client, MessageLog } from "@/types";

function makeCharge(over: Partial<Charge>): Charge {
  return {
    id: "ch1",
    workspace_id: "ws1",
    client_id: "cl1",
    charge_code: "CF-1",
    title: "Cobrança",
    description: "",
    amount_cents: 10000,
    due_date: "2026-03-10",
    status: "pending",
    payment_method: "pix",
    installment_number: 1,
    installment_total: 1,
    mp_payment_id: null,
    mp_external_reference: null,
    mp_status_detail: null,
    mp_last_checked_at: null,
    pix_qr_code: "",
    pix_qr_code_base64: "",
    pix_ticket_url: "",
    pix_expires_at: null,
    paid_at: null,
    whatsapp_sent_at: null,
    whatsapp_send_count: 0,
    auto_send_whatsapp: false,
    attachment_url: "",
    notes: "",
    created_at: "2026-03-01T12:00:00Z",
    ...over,
  };
}

describe("Etapa 20 — indicadores do dashboard financeiro", () => {
  const range = buildPeriodRange("30d", new Date("2026-03-20T12:00:00Z"));
  const clients: Client[] = [];
  const messages: MessageLog[] = [];

  it("calcula taxa de recebimento, inadimplentes e próximos vencimentos", () => {
    const charges: Charge[] = [
      makeCharge({ id: "a", status: "paid", amount_cents: 10000, paid_at: "2026-03-15", due_date: "2026-03-10" }),
      makeCharge({ id: "b", status: "pending", amount_cents: 5000, due_date: "2026-03-01", client_id: "cl2" }),
      makeCharge({ id: "c", status: "pending", amount_cents: 8000, due_date: "2026-03-22", client_id: "cl3" }),
      makeCharge({ id: "d", status: "pending", amount_cents: 7000, due_date: "2026-04-20", client_id: "cl4" }),
    ];
    const m = computePeriodMetrics({
      charges,
      clients,
      contracts: [],
      messages,
      range,
      todayIso: "2026-03-20",
    });
    expect(m.receivedCents).toBe(10000);
    expect(m.overdueCents).toBe(5000);
    expect(m.overdueCount).toBe(1);
    expect(m.delinquentClientsCount).toBe(1);
    expect(m.receiptRatePct).toBe(67);
    expect(m.delinquencyRate).toBe(33);
    expect(m.upcomingDueCents).toBe(8000);
    expect(m.upcomingDueCount).toBe(1);
  });

  it("considera pagamento parcial no saldo em aberto", () => {
    const charges: Charge[] = [
      makeCharge({ id: "p", status: "pending", amount_cents: 10000, paid_amount_cents: 4000, due_date: "2026-03-15" }),
    ];
    const m = computePeriodMetrics({
      charges,
      clients,
      contracts: [],
      messages,
      range,
      todayIso: "2026-03-15",
    });
    expect(m.openCents).toBe(6000);
    expect(m.upcomingDueCents).toBe(6000);
  });
});

describe("Etapa 20 — encargos e desconto de cobrança", () => {
  it("não aplica multa nem juros antes do vencimento", () => {
    const r = computeChargeAmounts(
      { amount_cents: 10000, due_date: "2026-03-10", status: "pending", fine_pct: 2, interest_pct_month: 1 },
      "2026-03-05",
    );
    expect(r.days_late).toBe(0);
    expect(r.fine_cents).toBe(0);
    expect(r.interest_cents).toBe(0);
    expect(r.total_due_cents).toBe(10000);
  });

  it("calcula multa e juros proporcionais aos dias de atraso", () => {
    const r = computeChargeAmounts(
      { amount_cents: 10000, due_date: "2026-03-01", status: "pending", fine_pct: 2, interest_pct_month: 1 },
      "2026-03-31",
    );
    expect(r.days_late).toBe(30);
    expect(r.fine_cents).toBe(200);
    expect(r.interest_cents).toBe(100);
    expect(r.total_due_cents).toBe(10300);
  });

  it("aplica desconto somente até a data limite", () => {
    const dentro = computeChargeAmounts(
      { amount_cents: 10000, due_date: "2026-03-10", status: "pending", discount_pct: 10, discount_until: "2026-03-08" },
      "2026-03-08",
    );
    expect(dentro.discount_applied).toBe(true);
    expect(dentro.discount_cents).toBe(1000);
    expect(dentro.total_due_cents).toBe(9000);

    const fora = computeChargeAmounts(
      { amount_cents: 10000, due_date: "2026-03-10", status: "pending", discount_pct: 10, discount_until: "2026-03-08" },
      "2026-03-09",
    );
    expect(fora.discount_applied).toBe(false);
    expect(fora.discount_cents).toBe(0);
    expect(fora.total_due_cents).toBe(10000);
  });

  it("considera pagamento parcial no saldo em aberto", () => {
    const r = computeChargeAmounts(
      { amount_cents: 10000, paid_amount_cents: 4000, due_date: "2026-03-01", status: "pending", fine_pct: 10 },
      "2026-03-11",
    );
    expect(r.open_base_cents).toBe(6000);
    expect(r.fine_cents).toBe(600);
    expect(r.total_due_cents).toBe(6600);
  });

  it("não cobra encargos de cobrança paga ou cancelada", () => {
    const paga = computeChargeAmounts(
      { amount_cents: 10000, due_date: "2026-01-01", status: "paid", fine_pct: 5, interest_pct_month: 2 },
      "2026-03-01",
    );
    expect(paga.fine_cents).toBe(0);
    expect(paga.interest_cents).toBe(0);
    expect(paga.total_due_cents).toBe(10000);
  });
});

describe("Etapa 20 — recorrência de contratos", () => {
  it("lista competências vencidas respeitando periodicidade e término", () => {
    const list = dueBillings(
      {
        id: "c1",
        periodicity: "monthly",
        next_billing_date: "2026-01-10",
        end_date: "2026-03-31",
        status: "active",
        auto_generate: true,
      },
      "2026-04-15",
    );
    expect(list).toEqual(["2026-01-10", "2026-02-10", "2026-03-10"]);
  });

  it("ignora contrato pausado, sem auto_generate ou sem próxima data", () => {
    const base = {
      id: "c1",
      periodicity: "monthly",
      next_billing_date: "2026-01-10",
      status: "active",
      auto_generate: true,
    };
    expect(dueBillings({ ...base, status: "paused" }, "2026-04-15")).toEqual([]);
    expect(dueBillings({ ...base, auto_generate: false }, "2026-04-15")).toEqual([]);
    expect(dueBillings({ ...base, next_billing_date: null }, "2026-04-15")).toEqual([]);
  });

  it("avança a próxima cobrança conforme a periodicidade", () => {
    expect(periodicityMonths("quarterly")).toBe(3);
    expect(nextBillingAfter("monthly", "2026-01-31")).toBe("2026-02-28");
    expect(nextBillingAfter("annual", "2026-02-10")).toBe("2027-02-10");
  });

  it("gera código determinístico por contrato e competência", () => {
    const a = contractChargeCode("12345678-aaaa-bbbb-cccc-123456789000", "2026-03-10");
    const b = contractChargeCode("12345678-aaaa-bbbb-cccc-123456789000", "2026-03-10");
    const c = contractChargeCode("12345678-aaaa-bbbb-cccc-123456789000", "2026-04-10");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toBe("CT-12345678-20260310");
  });
});

describe("Etapa 20 — padrões financeiros", () => {
  it("identifica o melhor horário de cobrança com amostra suficiente", () => {
    const messages = [
      { id: "m1", charge_id: "c1", status: "sent", created_at: "2026-03-01T13:00:00Z" }, // 10h Brasília
      { id: "m2", charge_id: "c2", status: "sent", created_at: "2026-03-01T13:30:00Z" },
      { id: "m3", charge_id: "c3", status: "sent", created_at: "2026-03-01T13:45:00Z" },
      { id: "m4", charge_id: "c4", status: "sent", created_at: "2026-03-01T20:00:00Z" }, // 17h Brasília
      { id: "m5", charge_id: "c5", status: "sent", created_at: "2026-03-01T20:10:00Z" },
    ];
    const charges = [
      { id: "c1", status: "paid", paid_at: "2026-03-02T12:00:00Z", amount_cents: 1000, due_date: "2026-03-01" },
      { id: "c2", status: "paid", paid_at: "2026-03-03T12:00:00Z", amount_cents: 1000, due_date: "2026-03-01" },
      { id: "c3", status: "paid", paid_at: "2026-03-04T12:00:00Z", amount_cents: 1000, due_date: "2026-03-01" },
      { id: "c4", status: "pending", paid_at: null, amount_cents: 1000, due_date: "2026-03-01" },
      { id: "c5", status: "pending", paid_at: null, amount_cents: 1000, due_date: "2026-03-01" },
    ];
    const res = bestCollectionHours(messages, charges, 3);
    expect(res.sufficient_data).toBe(true);
    expect(res.best_hour).toBe(10);
    expect(res.best_conversion_pct).toBe(100);
  });

  it("não recomenda horário sem amostra mínima", () => {
    const res = bestCollectionHours(
      [{ id: "m1", charge_id: "c1", status: "sent", created_at: "2026-03-01T13:00:00Z" }],
      [{ id: "c1", status: "paid", paid_at: "2026-03-02T12:00:00Z", amount_cents: 1000, due_date: "2026-03-01" }],
      5,
    );
    expect(res.sufficient_data).toBe(false);
    expect(res.best_hour).toBeNull();
  });

  it("detecta variação incomum de recebimentos e exige histórico mínimo", () => {
    const charges = [
      { id: "1", status: "paid", paid_at: "2026-01-10", amount_cents: 100000, due_date: "2026-01-10" },
      { id: "2", status: "paid", paid_at: "2026-02-10", amount_cents: 100000, due_date: "2026-02-10" },
      { id: "3", status: "paid", paid_at: "2026-03-10", amount_cents: 100000, due_date: "2026-03-10" },
      { id: "4", status: "paid", paid_at: "2026-04-10", amount_cents: 400000, due_date: "2026-04-10" },
    ];
    const res = unusualReceipts(charges, "2026-04-20", 4);
    expect(res.sufficient_data).toBe(true);
    expect(res.items.some((i) => i.month === "2026-04" && i.direction === "above")).toBe(true);

    const curto = unusualReceipts(charges.slice(0, 2), "2026-02-20", 4);
    expect(curto.sufficient_data).toBe(false);
  });
});

describe("Etapa 20 — validação de CNPJ", () => {
  it("aceita CNPJ válido e rejeita inválido", () => {
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCnpj("11222333000181")).toBe(true);
    expect(isValidCnpj("11.222.333/0001-80")).toBe(false);
    expect(isValidCnpj("11111111111111")).toBe(false);
    expect(isValidCnpj("123")).toBe(false);
  });

  it("formata CNPJ progressivamente", () => {
    expect(formatCnpjInput("11222333000181")).toBe("11.222.333/0001-81");
    expect(formatCnpjInput("11222")).toBe("11.222");
  });
});
