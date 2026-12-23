import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  PARTNER_MODELS,
  availableForPayout,
  computeAutomaticCommission,
  conversionRate,
  isPartnerModel,
  isPartnerOperational,
  partnerModelLabel,
  validateOfferForCheckout,
  wouldCreateCycle,
  type OfferCheckInput,
} from "@/lib/cobra/advanced/partner-commerce";
import {
  createAutomaticCommission,
  resolvePartnerAttribution,
  reverseCommissionForReference,
} from "@/lib/cobra/advanced/partner-commerce.server";

type Op = { method: string; args: unknown[] };
type Result = { data?: unknown; error?: unknown };

function fakeDb(resolver: (table: string, ops: Op[]) => Result) {
  const calls: Array<{ table: string; ops: Op[] }> = [];
  const from = (table: string) => {
    const ops: Op[] = [];
    calls.push({ table, ops });
    const resolve = () => resolver(table, ops);
    const builder: Record<string, unknown> = {};
    for (const m of ["select", "eq", "neq", "gte", "lte", "gt", "lt", "is", "in", "ilike", "order", "limit"]) {
      builder[m] = (...args: unknown[]) => {
        ops.push({ method: m, args });
        return builder;
      };
    }
    builder.insert = (values: unknown) => {
      ops.push({ method: "insert", args: [values] });
      return builder;
    };
    builder.update = (values: unknown) => {
      ops.push({ method: "update", args: [values] });
      return builder;
    };
    builder.maybeSingle = async () => {
      const r = resolve();
      return { data: r.data ?? null, error: r.error ?? null };
    };
    builder.single = async () => {
      const r = resolve();
      return { data: r.data ?? null, error: r.error ?? null };
    };
    builder.then = (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) => {
      const r = resolve();
      return Promise.resolve({ data: r.data ?? null, error: r.error ?? null }).then(onFulfilled, onRejected);
    };
    return builder;
  };
  return { db: { from } as unknown as SupabaseClient, calls };
}

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

function offerInput(overrides: Partial<OfferCheckInput> = {}): OfferCheckInput {
  return {
    active: true,
    expiresAt: null,
    maxRedemptions: 0,
    redemptionsCount: 0,
    planSlug: "pro",
    priceCents: 3990,
    officialPriceCents: 3990,
    allowedPlanSlugs: ["pro", "business"],
    licenseCostCents: 2000,
    maxDiscountPct: 10,
    canSetPrices: true,
    canCreateOffers: true,
    ...overrides,
  };
}

describe("Etapa 19 — modelos comerciais", () => {
  it("reconhece os quatro modelos e seus rótulos", () => {
    expect(isPartnerModel("referral")).toBe(true);
    expect(isPartnerModel("reseller")).toBe(true);
    expect(isPartnerModel("white_label")).toBe(true);
    expect(isPartnerModel("sub_reseller")).toBe(true);
    expect(isPartnerModel("outro")).toBe(false);
    expect(partnerModelLabel("white_label")).toBe(PARTNER_MODELS.white_label.label);
    expect(partnerModelLabel("desconhecido")).toBe("Indicação com comissão");
  });

  it("somente parceiro ativo e aprovado pode operar", () => {
    expect(isPartnerOperational({ status: "active", approval_status: "approved" })).toBe(true);
    expect(isPartnerOperational({ status: "active", approval_status: "pending" })).toBe(false);
    expect(isPartnerOperational({ status: "suspended", approval_status: "approved" })).toBe(false);
    expect(isPartnerOperational({ status: "cancelled", approval_status: "approved" })).toBe(false);
  });
});

describe("Etapa 19 — validação de oferta no checkout", () => {
  it("aceita oferta ativa dentro do piso", () => {
    expect(validateOfferForCheckout(offerInput(), NOW).ok).toBe(true);
  });

  it("rejeita oferta inativa, expirada e esgotada", () => {
    expect(validateOfferForCheckout(offerInput({ active: false }), NOW).ok).toBe(false);
    expect(
      validateOfferForCheckout(offerInput({ expiresAt: new Date(NOW - 1000).toISOString() }), NOW).ok,
    ).toBe(false);
    expect(
      validateOfferForCheckout(offerInput({ maxRedemptions: 5, redemptionsCount: 5 }), NOW).ok,
    ).toBe(false);
  });

  it("rejeita preço abaixo do piso, acima do oficial e plano não liberado", () => {
    expect(validateOfferForCheckout(offerInput({ priceCents: 3000 }), NOW).ok).toBe(false);
    expect(validateOfferForCheckout(offerInput({ priceCents: 4990 }), NOW).ok).toBe(false);
    expect(validateOfferForCheckout(offerInput({ planSlug: "business" }), NOW).ok).toBe(false);
  });

  it("parceiro sem permissão de preço só vende pelo preço oficial", () => {
    expect(validateOfferForCheckout(offerInput({ canSetPrices: false, priceCents: 3990 }), NOW).ok).toBe(true);
    expect(validateOfferForCheckout(offerInput({ canSetPrices: false, priceCents: 3890 }), NOW).ok).toBe(false);
  });

  it("respeita o custo de licença como piso absoluto", () => {
    expect(
      validateOfferForCheckout(offerInput({ licenseCostCents: 3900, maxDiscountPct: 50, priceCents: 3800 }), NOW).ok,
    ).toBe(false);
  });
});

describe("Etapa 19 — comissões automáticas", () => {
  it("calcula em centavos inteiros com arredondamento para baixo", () => {
    const r = computeAutomaticCommission({ baseCents: 3990, partnerPct: 20, paidAtMs: NOW });
    expect(r.amountCents).toBe(798);
    expect(r.pct).toBe(20);
    expect(r.baseCents).toBe(3990);
    expect(r.rule).toContain("20.00%");
  });

  it("aplica override da oferta e janela de liquidação", () => {
    const r = computeAutomaticCommission({
      baseCents: 10000,
      partnerPct: 20,
      offerPctOverride: 12.5,
      holdDays: 30,
      paidAtMs: NOW,
    });
    expect(r.amountCents).toBe(1250);
    expect(new Date(r.availableAt).getTime()).toBe(NOW + 30 * 86400_000);
  });

  it("não gera comissão sobre base zero ou percentual zero", () => {
    expect(computeAutomaticCommission({ baseCents: 0, partnerPct: 20, paidAtMs: NOW }).amountCents).toBe(0);
    expect(computeAutomaticCommission({ baseCents: 3990, partnerPct: 0, paidAtMs: NOW }).amountCents).toBe(0);
  });

  it("saldo disponível ignora pendentes, estornadas e ainda em liquidação", () => {
    const rows = [
      { status: "pending", amount_cents: 500, available_at: null },
      { status: "approved", amount_cents: 700, available_at: new Date(NOW - 1000).toISOString() },
      { status: "approved", amount_cents: 300, available_at: new Date(NOW + 86400_000).toISOString() },
      { status: "reversed", amount_cents: 900, available_at: null },
      { status: "paid", amount_cents: 400, available_at: null },
    ];
    expect(availableForPayout(rows, NOW)).toBe(700);
  });

  it("taxa de conversão é segura com zero atribuições", () => {
    expect(conversionRate(0, 0)).toBe(0);
    expect(conversionRate(4, 1)).toBe(25);
  });
});

describe("Etapa 19 — hierarquia de sub-revendedores", () => {
  const rows = [
    { id: "a", parent_partner_id: null },
    { id: "b", parent_partner_id: "a" },
    { id: "c", parent_partner_id: "b" },
  ];

  it("impede ciclo e auto-vínculo", () => {
    expect(wouldCreateCycle(rows, "a", "a")).toBe(true);
    expect(wouldCreateCycle(rows, "a", "c")).toBe(true);
    expect(wouldCreateCycle(rows, "c", "a")).toBe(false);
  });
});

describe("Etapa 19 — atribuição no servidor", () => {
  it("venda direta sem parceiro mantém preço oficial", async () => {
    const { db } = fakeDb(() => ({ data: null }));
    const res = await resolvePartnerAttribution(db, { planSlug: "pro", officialPriceCents: 3990 });
    expect(res.partner).toBeNull();
    expect(res.priceCents).toBe(3990);
    expect(res.error).toBeNull();
  });

  it("rejeita parceiro inativo ou não aprovado", async () => {
    const { db } = fakeDb((table) => {
      if (table === "cf_partners") {
        return { data: { id: "p1", slug: "acme", status: "active", approval_status: "pending", commission_pct: 20 } };
      }
      return { data: null };
    });
    const res = await resolvePartnerAttribution(db, {
      partnerCode: "acme",
      planSlug: "pro",
      officialPriceCents: 3990,
    });
    expect(res.partner).toBeNull();
    expect(res.error).toContain("inativo");
  });

  it("venda por indicação usa preço oficial e comissão contratual", async () => {
    const { db } = fakeDb((table) => {
      if (table === "cf_partners") {
        return {
          data: {
            id: "p1",
            slug: "acme",
            commercial_name: "Acme",
            status: "active",
            approval_status: "approved",
            commission_pct: 15,
            payout_hold_days: 7,
          },
        };
      }
      return { data: null };
    });
    const res = await resolvePartnerAttribution(db, {
      partnerCode: "acme",
      planSlug: "pro",
      officialPriceCents: 3990,
    });
    expect(res.error).toBeNull();
    expect(res.source).toBe("link");
    expect(res.priceCents).toBe(3990);
    expect(res.commissionPct).toBe(15);
  });

  it("venda por oferta de revenda usa o preço da oferta validado no piso", async () => {
    const { db } = fakeDb((table) => {
      if (table === "cf_partner_offers") {
        return {
          data: {
            id: "o1",
            partner_id: "p1",
            name: "Pro promocional",
            plan_slug: "pro",
            price_cents: 3690,
            active: true,
            offer_code: "pro-2026",
            expires_at: null,
            max_redemptions: 0,
            redemptions_count: 0,
            commission_pct_override: 18,
          },
        };
      }
      if (table === "cf_partners") {
        return {
          data: {
            id: "p1",
            slug: "acme",
            commercial_name: "Acme",
            status: "active",
            approval_status: "approved",
            commission_pct: 20,
            license_cost_cents: 2000,
            max_discount_pct: 10,
            can_set_prices: true,
            can_create_offers: true,
            allowed_plan_slugs: ["pro"],
            payout_hold_days: 0,
          },
        };
      }
      return { data: null };
    });
    const res = await resolvePartnerAttribution(db, {
      offerCode: "pro-2026",
      planSlug: "pro",
      officialPriceCents: 3990,
    });
    expect(res.error).toBeNull();
    expect(res.source).toBe("offer");
    expect(res.priceCents).toBe(3690);
    expect(res.commissionPct).toBe(18);
  });

  it("rejeita oferta expirada", async () => {
    const { db } = fakeDb((table) => {
      if (table === "cf_partner_offers") {
        return {
          data: {
            id: "o1",
            partner_id: "p1",
            plan_slug: "pro",
            price_cents: 3690,
            active: true,
            offer_code: "pro-2026",
            expires_at: new Date(Date.now() - 86400_000).toISOString(),
            max_redemptions: 0,
            redemptions_count: 0,
          },
        };
      }
      if (table === "cf_partners") {
        return {
          data: {
            id: "p1",
            slug: "acme",
            status: "active",
            approval_status: "approved",
            commission_pct: 20,
            license_cost_cents: 2000,
            max_discount_pct: 10,
            can_set_prices: true,
            can_create_offers: true,
            allowed_plan_slugs: ["pro"],
          },
        };
      }
      return { data: null };
    });
    const res = await resolvePartnerAttribution(db, {
      offerCode: "pro-2026",
      planSlug: "pro",
      officialPriceCents: 3990,
    });
    expect(res.error).toContain("expirou");
  });
});

describe("Etapa 19 — idempotência e estorno de comissão", () => {
  it("não duplica comissão quando já existe registro para a transação", async () => {
    const { db, calls } = fakeDb((table) => {
      if (table === "cf_partner_commissions") return { data: { id: "c1" } };
      return { data: null };
    });
    const res = await createAutomaticCommission(db, {
      partnerId: "p1",
      referenceType: "purchase",
      referenceId: "purchase-1",
      baseCents: 3990,
      partnerPct: 20,
    });
    expect(res.created).toBe(false);
    expect(calls.some((c) => c.ops.some((o) => o.method === "insert"))).toBe(false);
  });

  it("cria comissão com regra, transação e trilha de auditoria", async () => {
    const { db, calls } = fakeDb((table, ops) => {
      if (table === "cf_partner_commissions") {
        if (ops.some((o) => o.method === "insert")) return { data: { id: "c2" } };
        return { data: null };
      }
      return { data: null };
    });
    const res = await createAutomaticCommission(db, {
      partnerId: "p1",
      referenceType: "purchase",
      referenceId: "purchase-2",
      baseCents: 3990,
      partnerPct: 20,
      transactionRef: "mp-123",
    });
    expect(res.created).toBe(true);
    expect(res.amountCents).toBe(798);
    const insert = calls.find((c) => c.table === "cf_partner_commissions")?.ops.find((o) => o.method === "insert");
    const values = insert?.args[0] as Record<string, unknown>;
    expect(values.rule).toContain("20.00%");
    expect(values.transaction_ref).toBe("mp-123");
    expect(values.gross_cents).toBe(3990);
    expect(calls.some((c) => c.table === "cf_partner_commission_audit")).toBe(true);
  });

  it("estorno reverte comissão sem apagar o registro", async () => {
    const { db, calls } = fakeDb((table) => {
      if (table === "cf_partner_commissions") {
        return { data: [{ id: "c3", partner_id: "p1", status: "approved", amount_cents: 798 }] };
      }
      return { data: null };
    });
    const res = await reverseCommissionForReference(db, {
      referenceType: "purchase",
      referenceId: "purchase-3",
      reason: "Estorno no Mercado Pago",
    });
    expect(res.reversed).toBe(1);
    const update = calls.find((c) => c.table === "cf_partner_commissions")?.ops.find((o) => o.method === "update");
    const values = update?.args[0] as Record<string, unknown>;
    expect(values.status).toBe("reversed");
    expect(values.reversal_reason).toContain("Estorno");
    expect(calls.some((c) => c.table === "cf_partner_commission_audit")).toBe(true);
  });

  it("estorno não altera comissão já estornada", async () => {
    const { db, calls } = fakeDb((table) => {
      if (table === "cf_partner_commissions") {
        return { data: [{ id: "c4", partner_id: "p1", status: "reversed", amount_cents: 798 }] };
      }
      return { data: null };
    });
    const res = await reverseCommissionForReference(db, {
      referenceType: "purchase",
      referenceId: "purchase-4",
      reason: "Webhook repetido",
    });
    expect(res.reversed).toBe(0);
    expect(calls.some((c) => c.ops.some((o) => o.method === "update"))).toBe(false);
  });
});

// Garante que o módulo de servidor não depende de variáveis de ambiente no carregamento.
vi.stubEnv("NODE_ENV", "test");
