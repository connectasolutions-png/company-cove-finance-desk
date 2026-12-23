import { addDaysIso, lastMonths, monthKey, monthLabel, todayIso } from "../context";
import { buildForecast } from "./forecast";
import { computeClientRisks } from "./risk";
import { isOverdueCharge, openAmount, type IntelData } from "./data.server";

export interface AssistantTable {
  title: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}

export interface AssistantAnswer {
  intent: string;
  question: string;
  answer: string;
  criteria: string;
  period: { from: string; to: string };
  kind: "realized" | "forecast" | "estimated" | "mixed";
  tables: AssistantTable[];
  chart: { type: "bar" | "line"; label: string; points: Array<{ label: string; value: number }> } | null;
  insufficient_data: boolean;
  generated_at: string;
}

function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

export function detectIntent(question: string): string {
  const q = normalize(question);
  if (/(taxa de recuperacao|recuperacao)/.test(q)) return "recovery_rate";
  if (/(clientes).*(mais atrasad|atrasad|devendo|inadimplentes)/.test(q)) return "most_late_clients";
  if (/(previsao de recebimento|previsao de recebimentos|recebimentos previstos|quanto vou receber|previsao de receita)/.test(q)) return "receivables_forecast";
  if (/(fluxo de caixa|previsao|prever|proximos 30|proximos 60|proximos 90|saldo futuro)/.test(q)) return "cash_forecast";
  if (/(risco|inadimplencia.*cliente|clientes.*risco|atraso.*cliente)/.test(q)) return "client_risk";
  if (/(despesa).*(cresceram|cresceu|maior|aument)/.test(q) || /quais despesas/.test(q)) return "expense_growth";
  if (/(receita recorrente|mrr|recorrente)/.test(q)) return "recurring_revenue";
  if (/(contrato).*(vencimento|vencer|encerr|proxim)/.test(q)) return "contracts_ending";
  if (/(faturamento|receita|recebi|evolucao).*(seis meses|6 meses|semestre)/.test(q)) return "revenue_six_months";
  if (/(evolucao financeira|evolucao)/.test(q)) return "financial_evolution";
  if (/(quanto recebi|recebido|recebimentos).*(mes|mes atual)/.test(q) || /^quanto recebi/.test(q)) return "received_this_month";
  if (/(ainda tenho para receber|a receber|em aberto|pendente)/.test(q)) return "open_receivables";
  if (/(vencidas|cobrancas vencidas|em atraso|inadimplencia)/.test(q)) return "overdue_charges";
  return "general";
}

export function answerQuestion(data: IntelData, question: string, today = todayIso()): AssistantAnswer {
  const intent = detectIntent(question);
  const month = today.slice(0, 7);
  const base = {
    intent,
    question,
    generated_at: new Date().toISOString(),
    tables: [] as AssistantTable[],
    chart: null as AssistantAnswer["chart"],
    insufficient_data: false,
  };

  if (intent === "received_this_month") {
    const paid = data.charges.filter((c) => c.status === "paid" && monthKey(c.paid_at ?? c.due_date) === month);
    const total = paid.reduce((s, c) => s + c.amount_cents, 0);
    return {
      ...base,
      kind: "realized",
      period: { from: `${month}-01`, to: today },
      answer:
        paid.length === 0
          ? `Não há pagamentos confirmados registrados em ${monthLabel(month)}.`
          : `Você recebeu ${brl(total)} em ${paid.length} cobrança(s) paga(s) em ${monthLabel(month)}.`,
      criteria: "Cobranças com status 'paid' e data de pagamento (ou vencimento, quando ausente) dentro do mês atual.",
      insufficient_data: paid.length === 0,
      tables: [
        {
          title: "Recebimentos do mês",
          columns: ["Cliente", "Cobrança", "Pago em", "Valor"],
          rows: paid.slice(0, 20).map((c) => [c.client_name, c.charge_code, (c.paid_at ?? c.due_date).slice(0, 10), brl(c.amount_cents)]),
        },
      ],
    };
  }

  if (intent === "open_receivables") {
    const open = data.charges.filter((c) => c.status === "pending" && !isOverdueCharge(c, today));
    const total = open.reduce((s, c) => s + openAmount(c), 0);
    return {
      ...base,
      kind: "forecast",
      period: { from: today, to: addDaysIso(today, 90) },
      answer:
        open.length === 0
          ? "Não há cobranças pendentes em aberto no momento."
          : `Você ainda tem ${brl(total)} a receber em ${open.length} cobrança(s) pendente(s) e dentro do prazo.`,
      criteria: "Cobranças com status 'pending' e vencimento igual ou posterior à data atual.",
      insufficient_data: open.length === 0,
      tables: [
        {
          title: "Cobranças em aberto",
          columns: ["Cliente", "Cobrança", "Vencimento", "Em aberto"],
          rows: open.slice(0, 20).map((c) => [c.client_name, c.charge_code, c.due_date, brl(openAmount(c))]),
        },
      ],
    };
  }

  if (intent === "overdue_charges") {
    const overdue = data.charges.filter((c) => isOverdueCharge(c, today));
    const total = overdue.reduce((s, c) => s + openAmount(c), 0);
    return {
      ...base,
      kind: "realized",
      period: { from: addDaysIso(today, -365), to: today },
      answer:
        overdue.length === 0
          ? "Não há cobranças vencidas em aberto."
          : `Você tem ${brl(total)} em ${overdue.length} cobrança(s) vencida(s) em aberto.`,
      criteria: "Cobranças com status 'pending' ou 'overdue' e vencimento anterior à data atual.",
      insufficient_data: overdue.length === 0,
      tables: [
        {
          title: "Cobranças vencidas",
          columns: ["Cliente", "Cobrança", "Vencimento", "Em aberto"],
          rows: overdue.slice(0, 20).map((c) => [c.client_name, c.charge_code, c.due_date, brl(openAmount(c))]),
        },
      ],
    };
  }

  if (intent === "revenue_six_months" || intent === "financial_evolution") {
    const months = lastMonths(6);
    const points = months.map((m) => ({
      label: monthLabel(m),
      value: data.charges.filter((c) => c.status === "paid" && monthKey(c.paid_at ?? c.due_date) === m).reduce((s, c) => s + c.amount_cents, 0),
    }));
    const total = points.reduce((s, p) => s + p.value, 0);
    return {
      ...base,
      kind: "realized",
      period: { from: `${months[0]}-01`, to: today },
      answer:
        total === 0
          ? "Não há faturamento recebido registrado nos últimos seis meses."
          : `Seu faturamento recebido nos últimos seis meses foi de ${brl(total)}.`,
      criteria: "Soma das cobranças pagas por mês de pagamento nos últimos 6 meses.",
      insufficient_data: total === 0,
      chart: { type: "bar", label: "Faturamento recebido por mês", points },
      tables: [
        {
          title: "Faturamento mensal",
          columns: ["Mês", "Recebido"],
          rows: points.map((p) => [p.label, brl(p.value)]),
        },
      ],
    };
  }

  if (intent === "recovery_rate") {
    const due = data.charges.filter((c) => c.due_date <= today);
    const recovered = due.filter((c) => c.status === "paid");
    const rate = due.length > 0 ? Math.round((recovered.length / due.length) * 100) : 0;
    const recoveredCents = recovered.reduce((s, c) => s + c.amount_cents, 0);
    const dueCents = due.reduce((s, c) => s + c.amount_cents, 0);
    return {
      ...base,
      kind: "realized",
      period: { from: addDaysIso(today, -365), to: today },
      answer:
        due.length === 0
          ? "Não há cobranças vencidas até hoje para calcular a taxa de recuperação."
          : `Sua taxa de recuperação é de ${rate}%: ${recovered.length} de ${due.length} cobrança(s) já vencidas foram quitadas (${brl(recoveredCents)} de ${brl(dueCents)}).`,
      criteria: "Cobranças com vencimento até a data atual; recuperadas = status 'paid'.",
      insufficient_data: due.length === 0,
      tables: [
        {
          title: "Cobranças vencidas em aberto",
          columns: ["Cliente", "Cobrança", "Vencimento", "Em aberto"],
          rows: due
            .filter((c) => c.status !== "paid")
            .slice(0, 20)
            .map((c) => [c.client_name, c.charge_code, c.due_date, brl(openAmount(c))]),
        },
      ],
    };
  }

  if (intent === "most_late_clients") {
    const overdue = data.charges.filter((c) => isOverdueCharge(c, today));
    const byClient = new Map<string, { name: string; count: number; cents: number; maxDays: number }>();
    for (const c of overdue) {
      const e = byClient.get(c.client_id) ?? { name: c.client_name, count: 0, cents: 0, maxDays: 0 };
      e.count += 1;
      e.cents += openAmount(c);
      const d = Math.max(
        0,
        Math.round(
          (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${c.due_date.slice(0, 10)}T12:00:00Z`).getTime()) / 86400000,
        ),
      );
      e.maxDays = Math.max(e.maxDays, d);
      byClient.set(c.client_id, e);
    }
    const ranked = [...byClient.entries()]
      .map(([id, v]) => ({ id, ...v }))
      .sort((a, b) => b.cents - a.cents || b.maxDays - a.maxDays)
      .slice(0, 10);
    return {
      ...base,
      kind: "realized",
      period: { from: addDaysIso(today, -365), to: today },
      answer:
        ranked.length === 0
          ? "Não há clientes com cobranças vencidas em aberto."
          : `Os clientes com mais valores atrasados são: ${ranked.slice(0, 3).map((r) => `${r.name} (${brl(r.cents)} em ${r.count} cobrança(s), até ${r.maxDays} dias de atraso)`).join("; ")}.`,
      criteria: "Cobranças vencidas em aberto agrupadas por cliente, ordenadas por valor em atraso.",
      insufficient_data: ranked.length === 0,
      tables: [
        {
          title: "Clientes com maior atraso",
          columns: ["Cliente", "Cobranças vencidas", "Valor em aberto", "Maior atraso (dias)"],
          rows: ranked.map((r) => [r.name, r.count, brl(r.cents), r.maxDays]),
        },
      ],
    };
  }

  if (intent === "receivables_forecast") {
    const f = buildForecast(data, today);
    return {
      ...base,
      kind: "forecast",
      period: { from: today, to: addDaysIso(today, 90) },
      answer: `Previsão de recebimentos (estimativa, não garantida): ${brl(f.horizons[0]?.scenarios.probable.inflow_cents ?? 0)} em 30 dias; ${brl(f.horizons[1]?.scenarios.probable.inflow_cents ?? 0)} em 60 dias; ${brl(f.horizons[2]?.scenarios.probable.inflow_cents ?? 0)} em 90 dias.`,
      criteria: `Cobranças abertas, contratos ativos e taxa histórica de atraso (${f.historical_late_rate_pct}%). Confiança: ${f.confidence}.`,
      insufficient_data: data.charges.length === 0 && data.contracts.length === 0,
      tables: f.horizons.map((h) => ({
        title: `Recebimentos previstos — ${h.days} dias (até ${h.to})`,
        columns: ["Cenário", "Entradas previstas", "Em risco"],
        rows: (["conservative", "probable", "optimistic"] as const).map((k) => [
          h.scenarios[k].label,
          brl(h.scenarios[k].inflow_cents),
          brl(h.at_risk_cents),
        ]),
      })),
    };
  }

  if (intent === "cash_forecast") {
    const f = buildForecast(data, today);
    return {
      ...base,
      kind: "estimated",
      period: { from: today, to: addDaysIso(today, 90) },
      answer: `Previsão de caixa (estimativa, não garantida): em 30 dias o cenário provável projeta saldo de ${brl(f.horizons[0]?.scenarios.probable.projected_balance_cents ?? 0)}; em 60 dias, ${brl(f.horizons[1]?.scenarios.probable.projected_balance_cents ?? 0)}; em 90 dias, ${brl(f.horizons[2]?.scenarios.probable.projected_balance_cents ?? 0)}.`,
      criteria: `Cobranças abertas, contratos ativos, contas a pagar e taxa histórica de atraso (${f.historical_late_rate_pct}%). Confiança: ${f.confidence}.`,
      tables: f.horizons.map((h) => ({
        title: `Horizonte de ${h.days} dias (até ${h.to})`,
        columns: ["Cenário", "Entradas", "Saídas", "Saldo projetado"],
        rows: (["conservative", "probable", "optimistic"] as const).map((k) => [
          h.scenarios[k].label,
          brl(h.scenarios[k].inflow_cents),
          brl(h.scenarios[k].outflow_cents),
          brl(h.scenarios[k].projected_balance_cents),
        ]),
      })),
    };
  }

  if (intent === "client_risk") {
    const risks = computeClientRisks(data, undefined, today).slice(0, 10);
    return {
      ...base,
      kind: "estimated",
      period: { from: addDaysIso(today, -365), to: today },
      answer:
        risks.length === 0
          ? "Não há dados suficientes de cobranças para calcular risco por cliente."
          : `Os clientes com maior risco de inadimplência são: ${risks.slice(0, 3).map((r) => `${r.client_name} (${r.level_label}, score ${r.score})`).join("; ")}.`,
      criteria: "Score explicável por atrasos, tempo médio de atraso, valor vencido e acordos. Não usa dados pessoais sensíveis e não bloqueia clientes.",
      insufficient_data: risks.length === 0,
      tables: [
        {
          title: "Risco por cliente",
          columns: ["Cliente", "Classificação", "Score", "Vencidas", "Atraso médio (dias)"],
          rows: risks.map((r) => [r.client_name, r.level_label, r.score, r.overdue_count, r.avg_delay_days]),
        },
      ],
    };
  }

  if (intent === "expense_growth") {
    const months = lastMonths(4);
    const byMonth = months.map((m) => ({
      label: monthLabel(m),
      value: data.transactions.filter((t) => t.type === "expense" && monthKey(t.occurred_at) === m).reduce((s, t) => s + t.amount_cents, 0),
    }));
    const current = byMonth[byMonth.length - 1]?.value ?? 0;
    const prev = byMonth.slice(0, -1);
    const avg = prev.length > 0 ? prev.reduce((s, p) => s + p.value, 0) / prev.length : 0;
    const cats = new Map<string, { cur: number; prev: number }>();
    for (const t of data.transactions) {
      if (t.type !== "expense") continue;
      const mk = monthKey(t.occurred_at);
      const e = cats.get(t.category) ?? { cur: 0, prev: 0 };
      if (mk === months[months.length - 1]) e.cur += t.amount_cents;
      else if (prev.some((p) => p.label === monthLabel(mk))) e.prev += t.amount_cents;
      cats.set(t.category, e);
    }
    const ranked = [...cats.entries()]
      .map(([category, v]) => ({ category, delta: v.cur - v.prev, cur: v.cur }))
      .sort((a, b) => b.delta - a.delta)
      .slice(0, 8);
    return {
      ...base,
      kind: "realized",
      period: { from: `${months[0]}-01`, to: today },
      answer:
        current === 0 && avg === 0
          ? "Não há despesas registradas nos últimos meses."
          : `As despesas do mês atual somam ${brl(current)} (média dos 3 meses anteriores: ${brl(Math.round(avg))}).`,
      criteria: "Lançamentos de saída confirmados em cf_transactions, agrupados por categoria e mês.",
      insufficient_data: current === 0 && avg === 0,
      chart: { type: "bar", label: "Despesas por mês", points: byMonth },
      tables: [
        {
          title: "Categorias que mais cresceram",
          columns: ["Categoria", "Mês atual", "Variação"],
          rows: ranked.map((r) => [r.category, brl(r.cur), brl(r.delta)]),
        },
      ],
    };
  }

  if (intent === "recurring_revenue") {
    const active = data.contracts.filter((c) => c.status === "active");
    const mrr = active.reduce((s, c) => {
      const monthsMap: Record<string, number> = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 };
      return s + Math.round(c.amount_cents / (monthsMap[c.periodicity] ?? 1));
    }, 0);
    return {
      ...base,
      kind: "forecast",
      period: { from: today, to: addDaysIso(today, 30) },
      answer:
        active.length === 0
          ? "Não há contratos ativos para calcular receita recorrente."
          : `Sua receita recorrente mensal (MRR) é de ${brl(mrr)}, considerando ${active.length} contrato(s) ativo(s).`,
      criteria: "Valor mensal equivalente dos contratos ativos conforme a periodicidade.",
      insufficient_data: active.length === 0,
      tables: [
        {
          title: "Contratos ativos",
          columns: ["Contrato", "Cliente", "Periodicidade", "Valor"],
          rows: active.slice(0, 20).map((c) => [c.name, c.client_name, c.periodicity, brl(c.amount_cents)]),
        },
      ],
    };
  }

  if (intent === "contracts_ending") {
    const limit = addDaysIso(today, 60);
    const ending = data.contracts.filter((c) => c.status === "active" && c.end_date && c.end_date >= today && c.end_date <= limit);
    return {
      ...base,
      kind: "realized",
      period: { from: today, to: limit },
      answer:
        ending.length === 0
          ? "Não há contratos ativos com término nos próximos 60 dias."
          : `${ending.length} contrato(s) ativo(s) estão próximos do vencimento nos próximos 60 dias.`,
      criteria: "Contratos ativos com data de término entre hoje e 60 dias.",
      insufficient_data: ending.length === 0,
      tables: [
        {
          title: "Contratos próximos do vencimento",
          columns: ["Contrato", "Cliente", "Término", "Valor"],
          rows: ending.map((c) => [c.name, c.client_name, c.end_date ?? "", brl(c.amount_cents)]),
        },
      ],
    };
  }

  return {
    ...base,
    kind: "mixed",
    period: { from: addDaysIso(today, -30), to: today },
    answer:
      "Não identifiquei uma pergunta específica. Experimente perguntar: 'Quanto recebi neste mês?', 'Quanto ainda tenho para receber?', 'Qual é minha previsão de caixa para 30, 60 e 90 dias?' ou 'Quais clientes apresentam maior risco de inadimplência?'.",
    criteria: "Nenhum cálculo realizado.",
    insufficient_data: true,
  };
}
