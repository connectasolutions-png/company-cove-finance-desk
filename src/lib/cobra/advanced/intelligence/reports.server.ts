import { addDaysIso, monthKey, monthLabel } from "../context";
import { buildAnalytics } from "./analytics";
import { buildForecast } from "./forecast";
import { computeClientRisks } from "./risk";
import { isOverdueCharge, openAmount, type IntelData } from "./data.server";

export interface SmartReport {
  kind: string;
  title: string;
  period: { from: string; to: string };
  generated_at: string;
  summary: string;
  sections: Array<{ heading: string; lines: string[] }>;
  rows: Array<Record<string, string | number>>;
  columns: string[];
}

function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export const SMART_REPORT_KINDS: Array<{ key: string; label: string }> = [
  { key: "monthly_summary", label: "Resumo financeiro mensal" },
  { key: "delinquency", label: "Análise de inadimplência" },
  { key: "revenue_expenses", label: "Evolução de receitas e despesas" },
  { key: "clients", label: "Análise de clientes" },
  { key: "cash_forecast", label: "Previsão de caixa" },
  { key: "period_comparison", label: "Comparação de períodos" },
];

export function buildSmartReport(
  data: IntelData,
  kind: string,
  from: string,
  to: string,
  today: string,
): SmartReport {
  const analytics = buildAnalytics(data, { from, to }, today);
  const base = {
    kind,
    period: { from, to },
    generated_at: new Date().toISOString(),
  };

  if (kind === "delinquency") {
    const overdue = data.charges.filter((c) => isOverdueCharge(c, today));
    const risks = computeClientRisks(data, undefined, today).filter((r) => r.level !== "low");
    return {
      ...base,
      title: "Análise de inadimplência",
      summary: `${overdue.length} cobrança(s) vencida(s) somam ${brl(overdue.reduce((s, c) => s + openAmount(c), 0))}. ${risks.length} cliente(s) em atenção ou alto risco.`,
      sections: [
        {
          heading: "Critério",
          lines: ["Cobranças com status pendente/vencido e vencimento anterior à data atual; risco calculado por atrasos, tempo médio, valor vencido e acordos."],
        },
      ],
      columns: ["Cliente", "Classificação", "Score", "Vencidas", "Valor vencido"],
      rows: risks.map((r) => ({
        Cliente: r.client_name,
        Classificação: r.level_label,
        Score: r.score,
        Vencidas: r.overdue_count,
        "Valor vencido": brl(r.overdue_cents),
      })),
    };
  }

  if (kind === "cash_forecast") {
    const f = buildForecast(data, today);
    const rows: Array<Record<string, string | number>> = [];
    for (const h of f.horizons) {
      for (const k of ["conservative", "probable", "optimistic"] as const) {
        rows.push({
          Horizonte: `${h.days} dias`,
          Cenário: h.scenarios[k].label,
          Entradas: brl(h.scenarios[k].inflow_cents),
          Saídas: brl(h.scenarios[k].outflow_cents),
          "Saldo projetado": brl(h.scenarios[k].projected_balance_cents),
        });
      }
    }
    return {
      ...base,
      title: "Previsão de caixa",
      summary: `Saldo realizado atual: ${brl(f.current_balance_cents)}. Confiança: ${f.confidence}. ${f.disclaimer}`,
      sections: [{ heading: "Premissas", lines: f.horizons[0]?.assumptions ?? [] }],
      columns: ["Horizonte", "Cenário", "Entradas", "Saídas", "Saldo projetado"],
      rows,
    };
  }

  if (kind === "clients") {
    return {
      ...base,
      title: "Análise de clientes",
      summary: `${analytics.top_clients.length} cliente(s) com maior volume financeiro no período.`,
      sections: [{ heading: "Critério", lines: ["Soma das cobranças por cliente no período selecionado."] }],
      columns: ["Cliente", "Cobrado", "Recebido", "Em aberto"],
      rows: analytics.top_clients.map((c) => ({
        Cliente: c.name,
        Cobrado: brl(c.billed_cents),
        Recebido: brl(c.paid_cents),
        "Em aberto": brl(c.open_cents),
      })),
    };
  }

  if (kind === "revenue_expenses") {
    return {
      ...base,
      title: "Evolução de receitas e despesas",
      summary: `Recebido no período: ${brl(analytics.kpis.revenue_received_cents)}. Despesas: ${brl(analytics.kpis.expenses_cents)}. Resultado: ${brl(analytics.kpis.operating_result_cents)}.`,
      sections: [{ heading: "Critério", lines: ["Cobranças pagas e lançamentos de saída confirmados, agrupados por mês."] }],
      columns: ["Mês", "Recebido", "Previsto", "Despesas", "Resultado"],
      rows: analytics.revenue_evolution.map((r) => ({
        Mês: r.label,
        Recebido: brl(r.received_cents),
        Previsto: brl(r.forecast_cents),
        Despesas: brl(r.expenses_cents),
        Resultado: brl(r.result_cents),
      })),
    };
  }

  if (kind === "period_comparison") {
    const prevTo = addDaysIso(from, -1);
    const days = Math.max(1, Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86400000) + 1);
    const prevFrom = addDaysIso(prevTo, -(days - 1));
    return {
      ...base,
      title: "Comparação de períodos",
      summary: `Período atual (${from} a ${to}) vs anterior (${prevFrom} a ${prevTo}).`,
      sections: [{ heading: "Critério", lines: ["Comparação de recebimentos confirmados entre períodos de mesma duração."] }],
      columns: ["Indicador", "Período atual", "Período anterior", "Variação"],
      rows: [
        {
          Indicador: "Recebido",
          "Período atual": brl(analytics.comparison.current_received_cents),
          "Período anterior": brl(analytics.comparison.previous_received_cents),
          Variação: analytics.comparison.delta_pct === null ? "—" : `${analytics.comparison.delta_pct}%`,
        },
      ],
    };
  }

  // monthly_summary (padrão)
  const month = monthKey(to);
  return {
    ...base,
    title: "Resumo financeiro mensal",
    summary: `Em ${monthLabel(month)}: recebido ${brl(analytics.kpis.revenue_received_cents)}, previsto ${brl(analytics.kpis.revenue_forecast_cents)}, despesas ${brl(analytics.kpis.expenses_cents)}, resultado ${brl(analytics.kpis.operating_result_cents)}.`,
    sections: [
      {
        heading: "Indicadores",
        lines: [
          `Inadimplência: ${analytics.kpis.delinquency_rate_pct}%`,
          `MRR: ${brl(analytics.kpis.mrr_cents)}`,
          `Ticket médio: ${brl(analytics.kpis.average_ticket_cents)}`,
          `Taxa de recuperação: ${analytics.kpis.recovery_rate_pct}%`,
          `Contratos ativos: ${analytics.kpis.active_contracts} · cancelados: ${analytics.kpis.cancelled_contracts}`,
        ],
      },
    ],
    columns: ["Indicador", "Valor"],
    rows: [
      { Indicador: "Recebido", Valor: brl(analytics.kpis.revenue_received_cents) },
      { Indicador: "Previsto em aberto", Valor: brl(analytics.kpis.revenue_forecast_cents) },
      { Indicador: "Despesas", Valor: brl(analytics.kpis.expenses_cents) },
      { Indicador: "Resultado operacional", Valor: brl(analytics.kpis.operating_result_cents) },
      { Indicador: "Inadimplência", Valor: `${analytics.kpis.delinquency_rate_pct}%` },
      { Indicador: "MRR", Valor: brl(analytics.kpis.mrr_cents) },
    ],
  };
}
