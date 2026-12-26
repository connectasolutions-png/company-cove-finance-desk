import { describe, expect, it } from "vitest";
import {
  canAddCompany,
  canAddUser,
  canGrantModuleWithinLimit,
  canUseAi,
  isLicenseUsable,
  missingDependencies,
  normalizeAddonInput,
  normalizePlanInput,
  periodEnd,
  resolveEntitlement,
  validateAddonInput,
  validatePlanInput,
  type WlCatalogItem,
} from "@/lib/cobra/advanced/wl-licensing-rules";

const NOW = "2026-10-24T12:00:00.000Z";

const CATALOG: WlCatalogItem[] = [
  {
    module_key: "financial_management",
    label: "Gestão financeira",
    category: "Financeiro",
    description: "",
    dependencies: [],
    requirements: [],
    commercially_available: true,
    is_addon: false,
    is_active: true,
    sort_order: 10,
  },
  {
    module_key: "smart_collection",
    label: "Cobrança inteligente",
    category: "Cobrança",
    description: "",
    dependencies: ["billing_pix", "communication"],
    requirements: [],
    commercially_available: true,
    is_addon: false,
    is_active: true,
    sort_order: 50,
  },
  {
    module_key: "billing_pix",
    label: "Cobranças e PIX",
    category: "Cobrança",
    description: "",
    dependencies: ["financial_management"],
    requirements: [],
    commercially_available: true,
    is_addon: false,
    is_active: true,
    sort_order: 20,
  },
  {
    module_key: "communication",
    label: "Comunicação",
    category: "Cobrança",
    description: "",
    dependencies: [],
    requirements: [],
    commercially_available: true,
    is_addon: false,
    is_active: true,
    sort_order: 150,
  },
];

describe("Etapa 63 — catálogo de módulos e planos", () => {
  it("normaliza plano e rejeita código/nome inválidos", () => {
    const plan = normalizePlanInput({
      code: "WL Pro!",
      name: "White Label Pro",
      price_cents: 49900,
      periodicity: "annual",
      trial_days: 14,
      limits: { max_companies: 50, max_users: 200, max_ai_requests_month: 5000 },
      included_modules: ["financial_management", "billing_pix", "modulo_inexistente"],
    });
    expect(plan.code).toBe("wl_pro_");
    expect(plan.included_modules).toEqual(["financial_management", "billing_pix"]);
    expect(validatePlanInput(plan)).toEqual([]);
    expect(validatePlanInput(normalizePlanInput({ code: "x", name: "" })).length).toBeGreaterThan(0);
  });

  it("identifica dependências ausentes no plano", () => {
    const missing = missingDependencies(["smart_collection"], CATALOG);
    expect(missing).toEqual([{ module: "smart_collection", missing: ["billing_pix", "communication"] }]);
    expect(missingDependencies(["financial_management", "billing_pix", "communication", "smart_collection"], CATALOG)).toEqual([]);
  });

  it("normaliza adicional e exige algum benefício", () => {
    const addon = normalizeAddonInput({
      code: "ADD_20_EMPRESAS",
      name: "Pacote 20 empresas",
      price_cents: 9900,
      extra_companies: 20,
      extra_module_grants: { predictive: 10, invalido: 5 },
    });
    expect(addon.code).toBe("add_20_empresas");
    expect(addon.extra_module_grants).toEqual({ predictive: 10 });
    expect(validateAddonInput(addon)).toEqual([]);
    expect(validateAddonInput(normalizeAddonInput({ code: "add_vazio", name: "Vazio" })).length).toBeGreaterThan(0);
  });

  it("calcula o fim do período conforme periodicidade", () => {
    expect(periodEnd("monthly", "2026-10-24")).toBe("2026-11-24");
    expect(periodEnd("annual", "2026-10-24")).toBe("2027-10-24");
    expect(periodEnd("lifetime", "2026-10-24")).toBeNull();
  });
});

describe("Etapa 63 — licenciamento e limites por comprador", () => {
  const baseLicense = {
    status: "active",
    plan_name: "White Label Pro",
    max_companies: 50,
    max_users: 100,
    max_ai_requests_month: 1000,
    allowed_modules: ["financial_management", "billing_pix", "communication"],
    expires_at: "2027-10-24T00:00:00.000Z",
    trial_ends_at: null,
  };

  it("licença suspensa, cancelada ou vencida bloqueia todos os módulos", () => {
    expect(isLicenseUsable("suspended", null, null, NOW)).toBe(false);
    expect(isLicenseUsable("cancelled", null, null, NOW)).toBe(false);
    expect(isLicenseUsable("active", "2026-01-01T00:00:00.000Z", null, NOW)).toBe(false);
    expect(isLicenseUsable("trial", null, "2026-11-01T00:00:00.000Z", NOW)).toBe(true);
    expect(isLicenseUsable("trial", null, "2026-10-01T00:00:00.000Z", NOW)).toBe(false);

    const ent = resolveEntitlement({
      license: { ...baseLicense, status: "suspended" },
      plan: null,
      addons: [],
      nowIso: NOW,
    });
    expect(ent.license_active).toBe(false);
    expect(ent.effective_modules).toEqual([]);
  });

  it("adicionais somam limites e módulos sem remover o que já existe", () => {
    const ent = resolveEntitlement({
      license: baseLicense,
      plan: null,
      addons: [
        {
          status: "active",
          extra_companies: 20,
          extra_users: 50,
          extra_ai_requests_month: 500,
          module_key: "smart_collection",
          extra_module_grants: { predictive: 10 },
        },
        {
          status: "cancelled",
          extra_companies: 100,
          extra_users: 100,
          extra_ai_requests_month: 100,
          module_key: "ai",
          extra_module_grants: {},
        },
      ],
      nowIso: NOW,
    });
    expect(ent.max_companies).toBe(70);
    expect(ent.max_users).toBe(150);
    expect(ent.max_ai_requests_month).toBe(1500);
    expect(ent.effective_modules).toContain("smart_collection");
    expect(ent.effective_modules).not.toContain("ai");
    expect(ent.module_grants).toEqual({ predictive: 10 });
  });

  it("comprador não concede módulo fora da licença nem acima do limite contratado", () => {
    const ent = resolveEntitlement({ license: baseLicense, plan: null, addons: [], nowIso: NOW });
    expect(canGrantModuleWithinLimit({ entitlement: ent, moduleKey: "ai", alreadyGrantedCount: 0 }).allowed).toBe(false);
    expect(canGrantModuleWithinLimit({ entitlement: ent, moduleKey: "billing_pix", alreadyGrantedCount: 0 }).allowed).toBe(true);

    const withGrant = resolveEntitlement({
      license: baseLicense,
      plan: null,
      addons: [
        {
          status: "active",
          extra_companies: 0,
          extra_users: 0,
          extra_ai_requests_month: 0,
          module_key: "",
          extra_module_grants: { predictive: 20 },
        },
      ],
      nowIso: NOW,
    });
    expect(canGrantModuleWithinLimit({ entitlement: withGrant, moduleKey: "predictive", alreadyGrantedCount: 19 }).allowed).toBe(true);
    expect(canGrantModuleWithinLimit({ entitlement: withGrant, moduleKey: "predictive", alreadyGrantedCount: 20 }).allowed).toBe(false);
  });

  it("valida limites de empresas, usuários e IA", () => {
    const ent = resolveEntitlement({ license: baseLicense, plan: null, addons: [], nowIso: NOW });
    expect(canAddCompany(ent, 49).allowed).toBe(true);
    expect(canAddCompany(ent, 50).allowed).toBe(false);
    expect(canAddUser(ent, 99).allowed).toBe(true);
    expect(canAddUser(ent, 100).allowed).toBe(false);
    expect(canUseAi(ent, 999).allowed).toBe(true);
    expect(canUseAi(ent, 1000).allowed).toBe(false);
  });

  it("múltiplos compradores permanecem isolados em seus próprios direitos", () => {
    const buyerA = resolveEntitlement({
      license: { ...baseLicense, allowed_modules: ["financial_management"] },
      plan: null,
      addons: [],
      nowIso: NOW,
    });
    const buyerB = resolveEntitlement({
      license: { ...baseLicense, allowed_modules: ["financial_management", "predictive"] },
      plan: null,
      addons: [],
      nowIso: NOW,
    });
    expect(buyerA.effective_modules).toEqual(["financial_management"]);
    expect(buyerB.effective_modules).toContain("predictive");
    expect(buyerA.effective_modules).not.toContain("predictive");
  });
});
