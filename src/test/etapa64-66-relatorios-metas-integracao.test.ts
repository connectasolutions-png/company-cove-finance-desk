import { describe, expect, it } from "vitest";
import {
  REPORT_KINDS,
  buildCsv,
  computeNextRun,
  csvEscape,
  isAuthorizedRecipient,
  normalizeRecipients,
  normalizeScheduleInput,
  normalizeTime,
  resolveReportPeriod,
  safeFilename,
  validateScheduleInput,
} from "@/lib/cobra/advanced/reports-rules";
import { buildArtifact, buildPdfText, buildXlsxBase64 } from "@/lib/cobra/advanced/report-export";
import { computeGoalMetrics, GOAL_KIND_KEYS } from "@/lib/cobra/advanced/goals-intel.server";
import type { PlanningData } from "@/lib/cobra/advanced/planning/data.server";

const NOW = new Date("2026-10-25T11:00:00.000Z"); // 08:00 em Brasília

describe("Etapa 64 — relatórios automáticos (regras)", () => {
  it("cobre os dez modelos de relatório pedidos", () => {
    const keys = REPORT_KINDS.map((k) => k.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        "daily_summary",
        "weekly_summary",
        "monthly_summary",
        "cashflow",
        "delinquency",
        "receipts",
        "expenses",
        "profitability",
        "business_performance",
        "financial_forecast",
      ]),
    );
  });

  it("normaliza destinatários, remove duplicados e rejeita e-mails inválidos", () => {
    const list = normalizeRecipients([
      "Diretoria@Empresa.com.br",
      { email: "diretoria@empresa.com.br", name: "Diretoria" },
      "invalido",
      { email: "financeiro@empresa.com.br", name: "Financeiro" },
    ]);
    expect(list).toHaveLength(2);
    expect(list[0]!.email).toBe("diretoria@empresa.com.br");
    expect(list[1]!.name).toBe("Financeiro");
  });

  it("valida agendamento sem destinatários e normaliza horário", () => {
    const input = normalizeScheduleInput({ name: "Resumo", report_kind: "daily_summary", frequency: "daily", send_time: "7:5", recipients: [] });
    expect(input.send_time).toBe("08:00");
    expect(validateScheduleInput(input).some((e) => e.includes("destinatário"))).toBe(true);
    expect(normalizeTime("25:99")).toBe("23:59");
  });

  it("calcula próxima execução diária, semanal e mensal no fuso de Brasília", () => {
    const daily = computeNextRun({ frequency: "daily", weekday: 1, day_of_month: 1, send_time: "08:00", timezone: "America/Sao_Paulo" }, NOW);
    expect(daily.toISOString()).toBe("2026-10-26T11:00:00.000Z");
    const weekly = computeNextRun({ frequency: "weekly", weekday: 1, day_of_month: 1, send_time: "08:00", timezone: "America/Sao_Paulo" }, NOW);
    expect(weekly.getUTCDay()).toBe(1);
    expect(weekly.getTime()).toBeGreaterThan(NOW.getTime());
    const monthly = computeNextRun({ frequency: "monthly", weekday: 1, day_of_month: 5, send_time: "09:30", timezone: "America/Sao_Paulo" }, NOW);
    expect(monthly.toISOString()).toBe("2026-11-05T12:30:00.000Z");
  });

  it("resolve o período conforme o modo escolhido", () => {
    expect(resolveReportPeriod("last_7_days", "daily", "2026-10-25")).toEqual({ from: "2026-10-19", to: "2026-10-25" });
    expect(resolveReportPeriod("current_month", "daily", "2026-10-25")).toEqual({ from: "2026-10-01", to: "2026-10-25" });
    expect(resolveReportPeriod("previous_month", "monthly", "2026-10-25")).toEqual({ from: "2026-09-01", to: "2026-09-30" });
    expect(resolveReportPeriod("auto", "weekly", "2026-10-25")).toEqual({ from: "2026-10-19", to: "2026-10-25" });
  });

  it("autoriza somente destinatários da lista do agendamento", () => {
    const authorized = [{ email: "diretoria@empresa.com.br", name: "" }];
    expect(isAuthorizedRecipient("DIRETORIA@empresa.com.br", authorized)).toBe(true);
    expect(isAuthorizedRecipient("terceiro@fora.com", authorized)).toBe(false);
  });

  it("gera CSV, PDF e XLSX reais sem dependências externas", () => {
    const doc = {
      title: "Resumo financeiro diário",
      subtitle: "Período: 2026-10-24 a 2026-10-25",
      summary: "Recebido R$ 1.000,00",
      sections: [{ heading: "Critério", lines: ["Somente valores confirmados."] }],
      columns: ["Indicador", "Valor"],
      rows: [{ Indicador: "Recebimentos", Valor: "R$ 1.000,00" }],
    };
    const csv = buildArtifact(doc, "csv", "resumo diário");
    expect(csv.filename).toBe("resumo-diario.csv");
    expect(csv.content_text).toContain("Indicador;Valor");
    expect(csv.content_text).toContain('Recebimentos;"R$ 1.000,00"');
    const pdf = buildArtifact(doc, "pdf", "resumo");
    expect(pdf.content_text.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf.content_text).toContain("%%EOF");
    const xlsx = buildArtifact(doc, "xlsx", "resumo");
    expect(xlsx.filename).toBe("resumo.xlsx");
    expect(xlsx.content_text.length).toBeGreaterThan(100);
    expect(buildPdfText(doc)).toContain("Resumo financeiro");
    expect(buildXlsxBase64("Resumo", ["A"], [{ A: 1 }]).length).toBeGreaterThan(50);
  });

  it("escapa CSV e sanitiza nome de arquivo", () => {
    expect(csvEscape('a;b"c')).toBe('"a;b""c"');
    expect(buildCsv(["A"], [{ A: "x" }])).toContain("A\r\nx");
    expect(safeFilename("../../Relatório ção 2026")).toBe("Relatorio-cao-2026");
  });
});

function planningFixture(): PlanningData {
  return {
    workspaceId: "ws-1",
    transactions: [
      { id: "t1", type: "income", category: "Serviços", description: "", amount_cents: 100000, status: "confirmed", occurred_at: "2026-10-10", cost_center_id: null, payable_id: null, charge_id: null },
      { id: "t2", type: "expense", category: "Operacional", description: "", amount_cents: 40000, status: "confirmed", occurred_at: "2026-10-12", cost_center_id: null, payable_id: null, charge_id: null },
    ],
    allocations: [],
    payables: [],
    charges: [
      { id: "c1", charge_code: "C1", title: "Mensalidade", amount_cents: 50000, paid_amount_cents: 50000, due_date: "2026-10-05", status: "paid", paid_at: "2026-10-09", client_id: "cl1", contract_id: null, client_name: "Cliente A" },
      { id: "c2", charge_code: "C2", title: "Mensalidade", amount_cents: 50000, paid_amount_cents: 0, due_date: "2026-10-01", status: "overdue", paid_at: null, client_id: "cl2", contract_id: null, client_name: "Cliente B" },
    ],
    contracts: [{ id: "ct1", name: "Contrato A", client_id: "cl1", client_name: "Cliente A", amount_cents: 30000, periodicity: "monthly", status: "active" }],
    budgets: [],
    budgetLines: [],
    costCenters: [],
    categories: [],
    goals: [],
    loadedAt: "2026-10-25T12:00:00.000Z",
  };
}

describe("Etapa 65 — metas e indicadores empresariais", () => {
  const base = {
    id: "g1",
    title: "Meta",
    target_cents: 0,
    target_pct: 0,
    period_start: "2026-10-01",
    period_end: "2026-10-31",
    status: "active",
    notes: "",
    scope_type: "company",
    scope_ref: "",
    responsible_user_id: null,
    alert_threshold_pct: 70,
    alert_enabled: true,
    baseline_cents: 0,
    last_alert_at: null,
  };

  it("cobre todos os tipos de meta pedidos", () => {
    expect(GOAL_KIND_KEYS).toEqual(
      expect.arrayContaining([
        "revenue",
        "receipts",
        "expense_reduction",
        "delinquency_reduction",
        "receivable_recovery",
        "recurring_revenue_growth",
        "profitability",
        "cashflow",
      ]),
    );
  });

  it("calcula progresso com dados reais sem alterar lançamentos", () => {
    const data = planningFixture();
    const revenue = computeGoalMetrics(data, { ...base, kind: "revenue", target_cents: 200000 }, "2026-10-25");
    expect(revenue.current_value).toBe(100000);
    expect(revenue.progress_pct).toBe(50);
    expect(revenue.remaining).toBe(100000);
    expect(revenue.achieved).toBe(false);
    expect(revenue.at_risk).toBe(true);

    const recovery = computeGoalMetrics(data, { ...base, kind: "receivable_recovery", target_cents: 50000 }, "2026-10-25");
    expect(recovery.current_value).toBe(50000);
    expect(recovery.achieved).toBe(true);

    const delinquency = computeGoalMetrics(data, { ...base, kind: "delinquency_reduction", target_pct: 40 }, "2026-10-25");
    expect(delinquency.unit).toBe("pct");
    expect(delinquency.current_value).toBe(50);
    expect(delinquency.achieved).toBe(false);

    const growth = computeGoalMetrics(data, { ...base, kind: "recurring_revenue_growth", target_pct: 10, baseline_cents: 25000 }, "2026-10-25");
    expect(growth.current_value).toBe(20);
    expect(growth.achieved).toBe(true);

    const cash = computeGoalMetrics(data, { ...base, kind: "cashflow", target_cents: 60000 }, "2026-10-25");
    expect(cash.current_value).toBe(60000);
    expect(cash.achieved).toBe(true);
    // Os lançamentos originais permanecem intactos.
    expect(data.transactions).toHaveLength(2);
  });
});
