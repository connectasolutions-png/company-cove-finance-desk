import { describe, expect, it } from "vitest";
import {
  DEFAULT_COLLECTION_SETTINGS,
  WL_MODULES,
  WL_MODULE_KEYS,
  canAccessAdminArea,
  canGrantModuleToWorkspace,
  classifyOverdue,
  growthPct,
  isManagerLevel,
  normalizeCollectionSettings,
  resolveExecutivePeriod,
  validateNegotiationLimits,
} from "@/lib/cobra/advanced/white-label-rules";

describe("Etapa 62 — três níveis de acesso White Label", () => {
  it("somente administrador principal e proprietário/admin White Label são gestores", () => {
    expect(isManagerLevel("global_admin")).toBe(true);
    expect(isManagerLevel("white_label_owner")).toBe(true);
    expect(isManagerLevel("white_label_admin")).toBe(true);
    expect(isManagerLevel("client")).toBe(false);
  });

  it("cliente final nunca acessa área administrativa", () => {
    expect(canAccessAdminArea("client")).toBe(false);
    expect(canAccessAdminArea("white_label_owner")).toBe(true);
    expect(canAccessAdminArea("global_admin")).toBe(true);
  });

  it("catálogo de módulos cobre os recursos exigidos e não tem chaves duplicadas", () => {
    const required = [
      "financial_intelligence",
      "smart_collection",
      "financial_command",
      "bank_reconciliation",
      "open_finance",
      "erp_integrations",
      "fiscal_integrations",
      "automation",
      "advanced_reports",
      "ai",
      "communication",
      "contracts",
      "recurrence",
    ];
    for (const key of required) expect(WL_MODULE_KEYS).toContain(key);
    expect(new Set(WL_MODULE_KEYS).size).toBe(WL_MODULES.length);
  });

  it("não permite liberar módulo fora da licença ou desativado pelo comprador", () => {
    expect(canGrantModuleToWorkspace({ licenseActive: false, licenseAllows: true, partnerEnabled: true }).allowed).toBe(false);
    expect(canGrantModuleToWorkspace({ licenseActive: true, licenseAllows: false, partnerEnabled: true }).allowed).toBe(false);
    expect(canGrantModuleToWorkspace({ licenseActive: true, licenseAllows: true, partnerEnabled: false }).allowed).toBe(false);
    expect(canGrantModuleToWorkspace({ licenseActive: true, licenseAllows: true, partnerEnabled: true }).allowed).toBe(true);
  });
});

describe("Etapa 62 — cobrança inteligente", () => {
  it("normaliza configurações com limites seguros", () => {
    const s = normalizeCollectionSettings({
      classification: { attention_days: 999, high_days: -5, critical_days: "x" },
      dunning: { after_due_days: [1, 3, 999], max_attempts_per_charge: 500 },
      negotiation: { max_discount_pct: 250, max_installments: 99 },
    });
    expect(s.classification.attention_days).toBe(60);
    expect(s.classification.high_days).toBe(1);
    expect(s.classification.critical_days).toBe(DEFAULT_COLLECTION_SETTINGS.classification.critical_days);
    expect(s.dunning.after_due_days).toEqual([1, 3, 120]);
    expect(s.dunning.max_attempts_per_charge).toBe(20);
    expect(s.negotiation.max_discount_pct).toBe(100);
    expect(s.negotiation.max_installments).toBe(24);
  });

  it("classifica inadimplência por dias de atraso com critérios transparentes", () => {
    const s = DEFAULT_COLLECTION_SETTINGS;
    expect(classifyOverdue(0, s).level).toBe("current");
    expect(classifyOverdue(1, s).level).toBe("mild");
    expect(classifyOverdue(3, s).level).toBe("attention");
    expect(classifyOverdue(15, s).level).toBe("high");
    expect(classifyOverdue(30, s).level).toBe("critical");
  });

  it("bloqueia desconto e parcelamento acima do limite autorizado", () => {
    const settings = normalizeCollectionSettings({ negotiation: { max_discount_pct: 10, max_installments: 3, min_installment_cents: 5000 } });
    const over = validateNegotiationLimits({ openCents: 100000, discountPct: 20, installments: 5, settings });
    expect(over.allowed).toBe(false);
    expect(over.errors.length).toBeGreaterThanOrEqual(2);
    const ok = validateNegotiationLimits({ openCents: 100000, discountPct: 10, installments: 2, settings });
    expect(ok.allowed).toBe(true);
    expect(ok.total_cents).toBe(90000);
    expect(ok.installment_cents).toBe(45000);
  });

  it("rejeita parcela abaixo do mínimo permitido", () => {
    const settings = normalizeCollectionSettings({ negotiation: { max_discount_pct: 50, max_installments: 12, min_installment_cents: 10000 } });
    const res = validateNegotiationLimits({ openCents: 20000, discountPct: 0, installments: 4, settings });
    expect(res.allowed).toBe(false);
    expect(res.errors.some((e) => e.includes("mínimo"))).toBe(true);
  });
});

describe("Etapa 62 — centro de comando executivo", () => {
  it("resolve períodos de comparação corretamente", () => {
    expect(resolveExecutivePeriod("today", "2026-03-18").from).toBe("2026-03-18");
    expect(resolveExecutivePeriod("month", "2026-03-18").from).toBe("2026-03-01");
    expect(resolveExecutivePeriod("prev_month", "2026-03-18")).toEqual({ from: "2026-02-01", to: "2026-02-28", label: "Mês anterior" });
    expect(resolveExecutivePeriod("quarter", "2026-05-10").from).toBe("2026-04-01");
    expect(resolveExecutivePeriod("year", "2026-05-10").from).toBe("2026-01-01");
    expect(resolveExecutivePeriod("custom", "2026-05-10", "2026-01-15", "2026-02-20")).toEqual({
      from: "2026-01-15",
      to: "2026-02-20",
      label: "Período personalizado",
    });
  });

  it("calcula crescimento sem dividir por zero", () => {
    expect(growthPct(120, 100)).toBe(20);
    expect(growthPct(80, 100)).toBe(-20);
    expect(growthPct(100, 0)).toBeNull();
  });
});
