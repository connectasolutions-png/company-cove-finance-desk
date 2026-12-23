import { describe, it, expect } from "vitest";
import type { IntelData } from "@/lib/cobra/advanced/intelligence/data.server";
import { buildForecast, computeMrr, historicalDelinquency } from "@/lib/cobra/advanced/intelligence/forecast";
import { computeClientRisks, DEFAULT_RISK_SETTINGS } from "@/lib/cobra/advanced/intelligence/risk";
import { buildAnalytics } from "@/lib/cobra/advanced/intelligence/analytics";

const TODAY = "2026-03-15";

function baseData(overrides: Partial<IntelData> = {}): IntelData {
  return {
    workspaceId: "ws-a",
    charges: [
      {
        id: "c1",
        charge_code: "CF-001",
        title: "Mensalidade",
        amount_cents: 100000,
        paid_amount_cents: 100000,
        due_date: "2026-03-05",
        status: "paid",
        paid_at: "2026-03-05T12:00:00Z",
        client_id: "cl1",
        contract_id: null,
        created_at: "2026-03-01T12:00:00Z",
        client_name: "Cliente Alfa",
      },
      {
        id: "c2",
        charge_code: "CF-002",
        title: "Mensalidade",
        amount_cents: 50000,
        paid_amount_cents: 0,
        due_date: "2026-03-20",
        status: "pending",
        paid_at: null,
        client_id: "cl2",
        contract_id: null,
        created_at: "2026-03-01T12:00:00Z",
        client_name: "Cliente Beta",
      },
      {
        id: "c3",
        charge_code: "CF-003",
        title: "Mensalidade",
        amount_cents: 80000,
        paid_amount_cents: 0,
        due_date: "2026-02-10",
        status: "overdue",
        paid_at: null,
        client_id: "cl2",
        contract_id: null,
        created_at: "2026-02-01T12:00:00Z",
        client_name: "Cliente Beta",
      },
    ],
    transactions: [
      { id: "t1", type: "income", category: "Cobranças", amount_cents: 100000, status: "confirmed", occurred_at: "2026-03-05" },
      { id: "t2", type: "expense", category: "Operacional", amount_cents: 30000, status: "confirmed", occurred_at: "2026-03-06" },
    ],
    payables: [
      { id: "p1", description: "Internet", category: "Operacional", amount_cents: 20000, due_date: "2026-03-25", status: "pending", paid_at: null, recurrence: "monthly" },
    ],
    contracts: [
      {
        id: "ct1",
        name: "Contrato Mensal",
        client_id: "cl1",
        client_name: "Cliente Alfa",
        amount_cents: 100000,
        periodicity: "monthly",
        status: "active",
        start_date: "2026-01-01",
        end_date: "2026-04-01",
        next_billing_date: "2026-03-20",
      },
    ],
    clients: [
      { id: "cl1", name: "Cliente Alfa", status: "active", total_billed_cents: 100000, total_paid_cents: 100000, created_at: "2026-01-01T12:00:00Z" },
      { id: "cl2", name: "Cliente Beta", status: "active", total_billed_cents: 130000, total_paid_cents: 0, created_at: "2026-01-01T12:00:00Z" },
    ],
    negotiations: [],
    loadedAt: "2026-03-15T12:00:00Z",
    ...overrides,
  };
}

describe("Fase 6 — previsão de caixa", () => {
  it("gera três horizontes e três cenários com premissas e confiança", () => {
    const f = buildForecast(baseData(), TODAY);
    expect(f.horizons.map((h) => h.days)).toEqual([30, 60, 90]);
    for (const h of f.horizons) {
      expect(h.scenarios.conservative.projected_balance_cents).toBeLessThanOrEqual(
        h.scenarios.optimistic.projected_balance_cents,
      );
      expect(h.assumptions.length).toBeGreaterThan(0);
    }
    expect(["low", "medium", "high"]).toContain(f.confidence);
    expect(f.disclaimer).toContain("não representam dinheiro garantido");
  });

  it("calcula MRR e taxa histórica de atraso", () => {
    const data = baseData();
    expect(computeMrr(data)).toBe(100000);
    const hist = historicalDelinquency(data);
    expect(hist.sample).toBe(1);
    expect(hist.lateRatePct).toBe(0);
  });

  it("não inventa dados quando a empresa não tem histórico", () => {
    const empty = baseData({ charges: [], transactions: [], payables: [], contracts: [], clients: [], negotiations: [] });
    const f = buildForecast(empty, TODAY);
    expect(f.confidence).toBe("low");
    expect(f.current_balance_cents).toBe(0);
    expect(f.horizons[0]?.scenarios.probable.inflow_cents).toBe(0);
  });
});

describe("Fase 6 — risco de inadimplência", () => {
  it("classifica clientes com score explicável e respeita limiares configuráveis", () => {
    const risks = computeClientRisks(baseData(), DEFAULT_RISK_SETTINGS, TODAY);
    const beta = risks.find((r) => r.client_id === "cl2");
    const alfa = risks.find((r) => r.client_id === "cl1");
    expect(beta).toBeDefined();
    expect(alfa).toBeDefined();
    expect(beta!.score).toBeGreaterThan(alfa!.score);
    expect(beta!.explanation.length).toBeGreaterThan(0);
    expect(beta!.overdue_count).toBe(1);
    expect(alfa!.level).toBe("low");
  });

  it("mudar limiares altera a classificação sem alterar o score", () => {
    const data = baseData();
    const normal = computeClientRisks(data, DEFAULT_RISK_SETTINGS, TODAY).find((r) => r.client_id === "cl2")!;
    const strict = computeClientRisks(data, { attention_score: 1, high_score: 2 }, TODAY).find((r) => r.client_id === "cl2")!;
    expect(strict.score).toBe(normal.score);
    expect(strict.level).toBe("high");
  });
});

describe("Fase 6 — dashboard analítico", () => {
  it("calcula KPIs reais do período e comparação", () => {
    const a = buildAnalytics(baseData(), { from: "2026-03-01", to: "2026-03-15" }, TODAY);
    expect(a.kpis.revenue_received_cents).toBe(100000);
    expect(a.kpis.expenses_cents).toBe(30000);
    expect(a.kpis.operating_result_cents).toBe(70000);
    expect(a.kpis.mrr_cents).toBe(100000);
    expect(a.kpis.active_contracts).toBe(1);
    expect(a.top_clients[0]?.name).toBe("Cliente Beta");
    expect(a.empty).toBe(false);
  });

  it("retorna estado vazio quando não há dados", () => {
    const empty = baseData({ charges: [], transactions: [], payables: [], contracts: [], clients: [], negotiations: [] });
    const a = buildAnalytics(empty, { from: "2026-03-01", to: "2026-03-15" }, TODAY);
    expect(a.empty).toBe(true);
    expect(a.kpis.revenue_received_cents).toBe(0);
  });
});
