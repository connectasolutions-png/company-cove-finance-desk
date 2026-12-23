import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { addDaysIso, isIsoDate, todayIso, type AdvCtx } from "../context";
import { compareBudget, inPeriod } from "./calc";
import { costCenterNameMap, loadPlanningData, type PlanningData } from "./data.server";
import { buildProfitability } from "./profitability";
import { normalizeScenarioParams, simulateScenario } from "./scenarios";

export const PLANNING_REPORT_KINDS = [
  { key: "budget_vs_actual", label: "Orçado versus realizado" },
  { key: "cost_center_result", label: "Resultado por centro de custo" },
  { key: "profitability", label: "Rentabilidade" },
  { key: "goals", label: "Metas" },
  { key: "expenses_by_category", label: "Despesas por categoria" },
  { key: "financial_projection", label: "Projeção financeira" },
] as const;

export interface PlanningReport {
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

export function buildPlanningReport(
  data: PlanningData,
  kind: string,
  from: string,
  to: string,
  today: string,
): PlanningReport {
  const base = { kind, period: { from, to }, generated_at: new Date().toISOString() };

  if (kind === "budget_vs_actual") {
    const budget =
      data.budgets.find((b) => b.status === "active" && inPeriod(today, b.period_start, b.period_end)) ??
      data.budgets[0];
    if (!budget) {
      return {
        ...base,
        title: "Orçado versus realizado",
        summary: "Nenhum orçamento cadastrado para o período.",
        sections: [],
        rows: [],
        columns: [],
      };
    }
    const cmp = compareBudget({
      budget,
      lines: data.budgetLines.filter((l) => l.budget_id === budget.id),
      transactions: data.transactions,
      allocations: data.allocations,
      costCenterNames: costCenterNameMap(data),
    });
    return {
      ...base,
      title: `Orçado versus realizado — ${budget.name}`,
      period: { from: budget.period_start, to: budget.period_end },
      summary: `Orçado ${brl(cmp.totals.planned_expense_cents)} em despesas e ${brl(cmp.totals.planned_income_cents)} em receitas; realizado ${brl(cmp.totals.actual_expense_cents)} e ${brl(cmp.totals.actual_income_cents)}.`,
      sections: [
        {
          heading: "Alertas de orçamento",
          lines:
            cmp.alerts.length > 0
              ? cmp.alerts.map(
                  (a) =>
                    `${a.kind === "income" ? "Receita" : "Despesa"} · ${a.category} (${a.cost_center_name}): ${a.usage_pct}% do orçado${a.over_cents > 0 ? ` — estouro de ${brl(a.over_cents)}` : ""}`,
                )
              : ["Nenhum estouro de orçamento identificado."],
        },
      ],
      columns: ["Tipo", "Categoria", "Centro de custo", "Orçado", "Realizado", "Variação", "Uso %", "Situação"],
      rows: cmp.lines.map((l) => ({
        Tipo: l.kind === "income" ? "Receita" : "Despesa",
        Categoria: l.category,
        "Centro de custo": l.cost_center_name,
        Orçado: brl(l.planned_cents),
        Realizado: brl(l.actual_cents),
        Variação: brl(l.variance_cents),
        "Uso %": l.usage_pct === null ? "—" : `${l.usage_pct}%`,
        Situação: l.status === "over" ? "Estouro" : l.status === "warning" ? "Atenção" : "OK",
      })),
    };
  }

  if (kind === "cost_center_result") {
    const active = data.transactions.filter(
      (t) => t.status !== "cancelled" && inPeriod(t.occurred_at, from, to),
    );
    const names = costCenterNameMap(data);
    const map = new Map<string, { income: number; expense: number }>();
    for (const tx of active) {
      const key = tx.cost_center_id ?? "";
      const e = map.get(key) ?? { income: 0, expense: 0 };
      if (tx.type === "income") e.income += tx.amount_cents;
      else e.expense += tx.amount_cents;
      map.set(key, e);
    }
    const rows = Array.from(map.entries())
      .map(([key, v]) => ({
        "Centro de custo": key ? names[key] ?? "—" : "Sem centro de custo",
        Receitas: brl(v.income),
        Despesas: brl(v.expense),
        Resultado: brl(v.income - v.expense),
      }))
      .sort((a, b) => String(a["Centro de custo"]).localeCompare(String(b["Centro de custo"])));
    return {
      ...base,
      title: "Resultado por centro de custo",
      summary: `${rows.length} centro(s) com movimentação no período.`,
      sections: [],
      columns: ["Centro de custo", "Receitas", "Despesas", "Resultado"],
      rows,
    };
  }

  if (kind === "profitability") {
    const p = buildProfitability(data, from, to);
    return {
      ...base,
      title: "Rentabilidade gerencial",
      summary: `Receita ${brl(p.totals.revenue_cents)}, custos ${brl(p.totals.cost_cents)}, margem gerencial ${p.totals.margin_pct === null ? "—" : `${p.totals.margin_pct}%`}. ${p.disclaimer}`,
      sections: [
        {
          heading: "Receita recorrente",
          lines: [
            `MRR: ${brl(p.recurring.mrr_cents)} · Contratos ativos: ${p.recurring.active_contracts}`,
            `Participação recorrente: ${p.recurring.recurring_share_pct === null ? "—" : `${p.recurring.recurring_share_pct}%`}`,
          ],
        },
      ],
      columns: ["Cliente", "Receita", "Custos rateados", "Margem", "Margem %", "Em aberto"],
      rows: p.by_client.map((r) => ({
        Cliente: r.name,
        Receita: brl(r.revenue_cents),
        "Custos rateados": brl(r.cost_cents),
        Margem: brl(r.margin_cents),
        "Margem %": r.margin_pct === null ? "—" : `${r.margin_pct}%`,
        "Em aberto": brl(r.open_cents),
      })),
    };
  }

  if (kind === "goals") {
    const goals = data.goals ?? [];
    return {
      ...base,
      title: "Metas financeiras",
      summary:
        goals.length === 0
          ? "Nenhuma meta cadastrada."
          : `${goals.length} meta(s) cadastrada(s).`,
      sections: [],
      columns: ["Meta", "Tipo", "Alvo", "Realizado", "Progresso", "Prazo", "Situação"],
      rows: goals.map((g) => ({
        Meta: g.title || g.label,
        Tipo: g.label,
        Alvo: g.unit === "pct" ? `${g.target_value}%` : brl(g.target_value),
        Realizado: g.unit === "pct" ? `${g.current_value}%` : brl(g.current_value),
        Progresso: `${g.progress_pct}%`,
        Prazo: g.period_end,
        Situação: g.achieved ? "Atingida" : g.status === "cancelled" ? "Cancelada" : "Em andamento",
      })),
    };
  }

  if (kind === "expenses_by_category") {
    const active = data.transactions.filter(
      (t) => t.status !== "cancelled" && t.type === "expense" && inPeriod(t.occurred_at, from, to),
    );
    const map = new Map<string, { cents: number; count: number }>();
    for (const tx of active) {
      const e = map.get(tx.category) ?? { cents: 0, count: 0 };
      e.cents += tx.amount_cents;
      e.count += 1;
      map.set(tx.category, e);
    }
    const total = active.reduce((s, t) => s + t.amount_cents, 0);
    const rows = Array.from(map.entries())
      .map(([cat, v]) => ({
        Categoria: cat,
        Lançamentos: v.count,
        Total: brl(v.cents),
        "Participação %": total > 0 ? `${Math.round((v.cents / total) * 1000) / 10}%` : "—",
      }))
      .sort((a, b) => String(b.Total).localeCompare(String(a.Total)));
    return {
      ...base,
      title: "Despesas por categoria",
      summary: `Total de despesas no período: ${brl(total)}.`,
      sections: [],
      columns: ["Categoria", "Lançamentos", "Total", "Participação %"],
      rows,
    };
  }

  // financial_projection
  const sim = simulateScenario(data, normalizeScenarioParams({}), 6, today);
  return {
    ...base,
    title: "Projeção financeira (6 meses)",
    summary: `Saldo realizado atual ${brl(sim.baseline.current_balance_cents)}; saldo projetado em 6 meses ${brl(sim.totals.projected_balance_cents)}. ${sim.disclaimer}`,
    sections: [{ heading: "Premissas", lines: sim.assumptions }],
    columns: ["Mês", "Receita projetada", "Despesa projetada", "Resultado", "Acumulado"],
    rows: sim.months.map((m) => ({
      Mês: m.label,
      "Receita projetada": brl(m.simulated_income_cents),
      "Despesa projetada": brl(m.simulated_expense_cents),
      Resultado: brl(m.simulated_net_cents),
      Acumulado: brl(m.cumulative_cents),
    })),
  };
}

export async function handlePlanningReports(ctx: AdvCtx): Promise<Response> {
  const { req, url } = ctx;
  assertCan(ctx.access, "finance", "view");
  const today = todayIso();
  const to = isIsoDate(url.searchParams.get("to")) ? String(url.searchParams.get("to")) : today;
  const from = isIsoDate(url.searchParams.get("from"))
    ? String(url.searchParams.get("from"))
    : addDaysIso(to, -89);
  const kind = String(url.searchParams.get("kind") ?? "budget_vs_actual");
  const data = await loadPlanningData(ctx);
  return jsonResponse(req, {
    data: buildPlanningReport(data, kind, from, to, today),
    error: null,
  });
}
