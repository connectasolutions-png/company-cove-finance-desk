import { describe, it, expect } from "vitest";
import type { IntelData } from "@/lib/cobra/advanced/intelligence/data.server";
import { generateAlerts } from "@/lib/cobra/advanced/intelligence/alerts";
import { answerQuestion, detectIntent } from "@/lib/cobra/advanced/intelligence/assistant";
import { buildSmartReport } from "@/lib/cobra/advanced/intelligence/reports.server";

const TODAY = "2026-03-15";

function data(overrides: Partial<IntelData> = {}): IntelData {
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
    clients: [],
    negotiations: [],
    loadedAt: "2026-03-15T12:00:00Z",
    ...overrides,
  };
}

describe("Fase 6 — alertas inteligentes", () => {
  it("gera alertas com motivo, impacto, período e recomendação", () => {
    const alerts = generateAlerts(data(), TODAY);
    expect(alerts.length).toBeGreaterThan(0);
    for (const a of alerts) {
      expect(a.reason.length).toBeGreaterThan(0);
      expect(a.recommendation.length).toBeGreaterThan(0);
      expect(a.period_start).toBeTruthy();
      expect(a.period_end).toBeTruthy();
      expect(a.dedupe_key).toBeTruthy();
    }
    expect(alerts.some((a) => a.kind === "due_soon")).toBe(true);
    expect(alerts.some((a) => a.kind === "contract_ending")).toBe(true);
  });

  it("não gera alertas quando não há dados", () => {
    const empty = data({ charges: [], transactions: [], payables: [], contracts: [], clients: [], negotiations: [] });
    expect(generateAlerts(empty, TODAY)).toEqual([]);
  });
});

describe("Fase 6 — assistente financeiro", () => {
  it("detecta intenções em linguagem natural", () => {
    expect(detectIntent("Quanto recebi neste mês?")).toBe("received_this_month");
    expect(detectIntent("Quanto ainda tenho para receber?")).toBe("open_receivables");
    expect(detectIntent("Quanto tenho em cobranças vencidas?")).toBe("overdue_charges");
    expect(detectIntent("Qual foi meu faturamento nos últimos seis meses?")).toBe("revenue_six_months");
    expect(detectIntent("Qual é minha previsão de caixa para os próximos 30, 60 e 90 dias?")).toBe("cash_forecast");
    expect(detectIntent("Quais clientes apresentam maior risco de inadimplência?")).toBe("client_risk");
    expect(detectIntent("Quais despesas mais cresceram?")).toBe("expense_growth");
    expect(detectIntent("Qual é minha receita recorrente?")).toBe("recurring_revenue");
    expect(detectIntent("Quais contratos estão próximos do vencimento?")).toBe("contracts_ending");
  });

  it("responde com valores reais, critério e período", () => {
    const a = answerQuestion(data(), "Quanto recebi neste mês?", TODAY);
    expect(a.kind).toBe("realized");
    expect(a.answer).toContain("1.000,00");
    expect(a.criteria.length).toBeGreaterThan(0);
    expect(a.period.from).toBe("2026-03-01");
  });

  it("informa quando não há dados suficientes", () => {
    const empty = data({ charges: [], transactions: [], payables: [], contracts: [], clients: [], negotiations: [] });
    const a = answerQuestion(empty, "Quanto ainda tenho para receber?", TODAY);
    expect(a.insufficient_data).toBe(true);
    expect(a.answer).toContain("Não há cobranças pendentes");
  });

  it("diferencia previsto de realizado na previsão de caixa", () => {
    const a = answerQuestion(data(), "Qual é minha previsão de caixa para os próximos 30, 60 e 90 dias?", TODAY);
    expect(a.kind).toBe("estimated");
    expect(a.tables.length).toBe(3);
  });
});

describe("Fase 6 — relatórios inteligentes", () => {
  it("gera os seis modelos com linhas e colunas", () => {
    const kinds = ["monthly_summary", "delinquency", "revenue_expenses", "clients", "cash_forecast", "period_comparison"];
    for (const kind of kinds) {
      const r = buildSmartReport(data(), kind, "2026-03-01", "2026-03-15", TODAY);
      expect(r.title.length).toBeGreaterThan(0);
      expect(r.columns.length).toBeGreaterThan(0);
      expect(r.summary.length).toBeGreaterThan(0);
    }
  });
});

describe("Fase 6 — isolamento entre empresas", () => {
  it("cada conjunto de dados produz respostas apenas da própria empresa", () => {
    const a = data({ workspaceId: "ws-a" });
    const b = data({
      workspaceId: "ws-b",
      charges: [
        {
          id: "x1",
          charge_code: "CF-900",
          title: "Outro",
          amount_cents: 999900,
          paid_amount_cents: 999900,
          due_date: "2026-03-05",
          status: "paid",
          paid_at: "2026-03-05T12:00:00Z",
          client_id: "clx",
          contract_id: null,
          created_at: "2026-03-01T12:00:00Z",
          client_name: "Cliente Externo",
        },
      ],
    });
    const ansA = answerQuestion(a, "Quanto recebi neste mês?", TODAY);
    const ansB = answerQuestion(b, "Quanto recebi neste mês?", TODAY);
    expect(ansA.answer).toContain("1.000,00");
    expect(ansA.answer).not.toContain("9.999,00");
    expect(ansB.answer).toContain("9.999,00");
    expect(ansB.answer).not.toContain("1.000,00");
  });
});
