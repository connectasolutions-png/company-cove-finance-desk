/**
 * Etapa 80 — Regra 50/30/20 e ajuda para economizar.
 * 50% necessidades essenciais · 30% desejos e crescimento · 20% reserva, investimentos e dívidas.
 * Referência: Elizabeth Warren e Amelia Warren Tyagi, "All Your Worth" (2005), adaptada
 * para a gestão financeira empresarial. O cálculo é gerencial e usa os lançamentos reais
 * do workspace (cf_transactions) — nunca altera dados.
 */
import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { addMonthsIso, monthKey, monthLabel, toInt, todayIso, type AdvCtx } from "../context";
import { monthKeysBetween } from "./calc";
import { loadPlanningData, type PlanningData } from "./data.server";

type BucketKey = "needs" | "wants" | "savings";

const BUCKETS: BucketKey[] = ["needs", "wants", "savings"];

const BUCKET_META: Record<BucketKey, { label: string; description: string }> = {
  needs: {
    label: "Necessidades essenciais",
    description:
      "Custos que mantêm a operação funcionando: aluguel, folha, impostos, fornecedores, energia, internet, contabilidade e obrigações.",
  },
  wants: {
    label: "Desejos e crescimento",
    description:
      "Gastos flexíveis que podem ser ajustados: lazer, eventos, marketing discricionário, equipamentos, reformas e assinaturas opcionais.",
  },
  savings: {
    label: "Reserva e investimentos",
    description:
      "Aportes em reserva, investimentos, capital de giro e pagamento de dívidas que fortalecem o caixa.",
  },
};

const SAVINGS_KEYWORDS = [
  "reserva",
  "investimento",
  "investir",
  "aplicacao",
  "poupanca",
  "previdencia",
  "capital de giro",
  "amortizacao",
  "divida",
  "emprestimo",
  "financiamento",
  "juros",
  "poupar",
];

const WANTS_KEYWORDS = [
  "lazer",
  "viagem",
  "restaurante",
  "delivery",
  "entretenimento",
  "presente",
  "marketing",
  "publicidade",
  "propaganda",
  "evento",
  "brinde",
  "cafe",
  "streaming",
  "curso",
  "treinamento",
  "reforma",
  "decoracao",
  "mobilia",
  "equipamento",
  "expansao",
  "inovacao",
  "tecnologia",
  "festa",
  "confraternizacao",
];

const NEEDS_KEYWORDS = [
  "aluguel",
  "condominio",
  "energia",
  "agua",
  "internet",
  "telefone",
  "folha",
  "salario",
  "imposto",
  "tributo",
  "das",
  "iss",
  "icms",
  "fornecedor",
  "insumo",
  "materia",
  "logistica",
  "transporte",
  "contabilidade",
  "manutencao",
  "seguranca",
  "limpeza",
  "gas",
  "tarifa",
  "banco",
  "seguro",
  "saude",
  "educacao",
  "alimentacao",
  "mercado",
  "combustivel",
  "frete",
  "producao",
  "operacional",
  "custo",
  "terceirizado",
  "servico",
  "infraestrutura",
  "nuvem",
  "hospedagem",
  "dominio",
  "software",
  "assinatura",
  "sistema",
];

interface RuleConfig {
  needs_pct: number;
  wants_pct: number;
  savings_pct: number;
  income_target_cents: number;
  category_overrides: Record<string, BucketKey>;
  notes: string;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function clampPct(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
}

function classify(category: string, overrides: Record<string, BucketKey>): BucketKey {
  const override = overrides[category];
  if (override === "needs" || override === "wants" || override === "savings") return override;
  const c = normalize(category);
  if (SAVINGS_KEYWORDS.some((k) => c.includes(k))) return "savings";
  if (WANTS_KEYWORDS.some((k) => c.includes(k))) return "wants";
  if (NEEDS_KEYWORDS.some((k) => c.includes(k))) return "needs";
  return "needs";
}

function normalizeConfig(row: Record<string, unknown> | null | undefined): RuleConfig {
  const needs = clampPct(row?.["needs_pct"], 50);
  const wants = clampPct(row?.["wants_pct"], 30);
  const savings = clampPct(row?.["savings_pct"], 20);
  const sum = needs + wants + savings;
  const pcts = Math.abs(sum - 100) < 0.5 ? { needs, wants, savings } : { needs: 50, wants: 30, savings: 20 };
  const rawOverrides = (row?.["category_overrides"] ?? {}) as Record<string, unknown>;
  const category_overrides: Record<string, BucketKey> = {};
  for (const [key, value] of Object.entries(rawOverrides)) {
    if (value === "needs" || value === "wants" || value === "savings") category_overrides[key] = value;
  }
  return {
    needs_pct: pcts.needs,
    wants_pct: pcts.wants,
    savings_pct: pcts.savings,
    income_target_cents: Math.max(0, toInt(row?.["income_target_cents"], 0)),
    category_overrides,
    notes: String(row?.["notes"] ?? ""),
  };
}

interface MonthStats {
  income: number;
  expense: number;
  needs: number;
  wants: number;
  savings: number;
  leftover: number;
  byCategory: Map<string, number>;
}

function monthStats(data: PlanningData, month: string, overrides: Record<string, BucketKey>): MonthStats {
  const txs = data.transactions.filter(
    (t) => t.status !== "cancelled" && t.occurred_at.slice(0, 7) === month,
  );
  const income = txs.filter((t) => t.type === "income").reduce((s, t) => s + t.amount_cents, 0);
  const expenses = txs.filter((t) => t.type === "expense");
  const byCategory = new Map<string, number>();
  let needs = 0;
  let wants = 0;
  let savingsContrib = 0;
  for (const t of expenses) {
    const cat = t.category || "Geral";
    byCategory.set(cat, (byCategory.get(cat) ?? 0) + t.amount_cents);
    const bucket = classify(cat, overrides);
    if (bucket === "needs") needs += t.amount_cents;
    else if (bucket === "wants") wants += t.amount_cents;
    else savingsContrib += t.amount_cents;
  }
  const expense = expenses.reduce((s, t) => s + t.amount_cents, 0);
  const leftover = Math.max(0, income - expense);
  return { income, expense, needs, wants, savings: savingsContrib + leftover, leftover, byCategory };
}

function bucketScore(key: BucketKey, actualPct: number, targetPct: number, base: number): number {
  if (base <= 0) return 0;
  if (key === "savings") {
    return actualPct >= targetPct ? 100 : Math.max(0, Math.round(100 - (targetPct - actualPct) * 4));
  }
  return actualPct <= targetPct ? 100 : Math.max(0, Math.round(100 - (actualPct - targetPct) * 4));
}

function scoreLabel(score: number): string {
  if (score >= 85) return "Excelente aderência";
  if (score >= 70) return "Boa aderência";
  if (score >= 50) return "Precisa de atenção";
  return "Fora da regra";
}

function buildTips(
  config: RuleConfig,
  base: number,
  baseSource: "income" | "target" | "none",
  actualPct: Record<BucketKey, number>,
  score: number,
): string[] {
  const tips: string[] = [];
  if (baseSource === "none") {
    tips.push(
      "Registre receitas no Financeiro ou informe uma renda mensal de referência para calcular as metas 50/30/20.",
    );
  }
  if (base > 0) {
    if (actualPct.needs > config.needs_pct) {
      tips.push(
        `Os custos essenciais estão em ${actualPct.needs}% da renda (meta ${config.needs_pct}%). Revise aluguel, fornecedores e assinaturas recorrentes e renegocie prazos ou valores.`,
      );
    }
    if (actualPct.wants > config.wants_pct) {
      tips.push(
        `Os gastos com desejos e crescimento estão em ${actualPct.wants}% (meta ${config.wants_pct}%). Defina um teto mensal por categoria e adie compras não essenciais.`,
      );
    }
    if (actualPct.savings < config.savings_pct) {
      tips.push(
        `A reserva está em ${actualPct.savings}% (meta ${config.savings_pct}%). Programe uma transferência para a reserva logo após os recebimentos, antes de assumir novos gastos.`,
      );
    }
  }
  tips.push(
    "Use a régua de cobrança e o PIX com baixa automática para reduzir a inadimplência e liberar caixa sem custo extra.",
  );
  tips.push(
    "Antes de contratar um novo custo fixo, simule o impacto em Planejamento → Cenários e compare com o resultado projetado.",
  );
  tips.push(
    "Revise as categorias classificadas como 'Desejos e crescimento' e reclassifique o que for essencial para a operação.",
  );
  tips.push(
    "Crie uma meta de reserva de emergência equivalente a 3 a 6 meses dos seus custos essenciais (use o botão 'Criar meta de reserva').",
  );
  tips.push(
    "Negocie desconto para pagamento à vista com fornecedores e só antecipe recebíveis quando o custo for menor que o juro da dívida.",
  );
  if (score >= 85) {
    tips.unshift("Excelente aderência à regra: mantenha o padrão e direcione o excedente para investimentos ou expansão planejada.");
  }
  return tips.slice(0, 6);
}

function buildPayload(data: PlanningData, config: RuleConfig, month: string) {
  const stats = monthStats(data, month, config.category_overrides);
  const base = stats.income > 0 ? stats.income : config.income_target_cents;
  const baseSource: "income" | "target" | "none" =
    stats.income > 0 ? "income" : config.income_target_cents > 0 ? "target" : "none";
  const targetPct: Record<BucketKey, number> = {
    needs: config.needs_pct,
    wants: config.wants_pct,
    savings: config.savings_pct,
  };
  const actualCents: Record<BucketKey, number> = {
    needs: stats.needs,
    wants: stats.wants,
    savings: stats.savings,
  };
  const actualPct: Record<BucketKey, number> = {
    needs: base > 0 ? Math.round((actualCents.needs / base) * 1000) / 10 : 0,
    wants: base > 0 ? Math.round((actualCents.wants / base) * 1000) / 10 : 0,
    savings: base > 0 ? Math.round((actualCents.savings / base) * 1000) / 10 : 0,
  };

  const buckets = BUCKETS.map((key) => {
    const target = Math.round((base * targetPct[key]) / 100);
    const actual = actualCents[key];
    let status: "ok" | "warn" | "over" | "below" | "no_base" = "no_base";
    if (base > 0) {
      if (key === "savings") {
        status = actual >= target ? "ok" : actual >= target * 0.7 ? "warn" : "below";
      } else {
        status = actual <= target ? "ok" : actual <= target * 1.1 ? "warn" : "over";
      }
    }
    return {
      key,
      label: BUCKET_META[key].label,
      description: BUCKET_META[key].description,
      target_pct: targetPct[key],
      target_cents: target,
      actual_cents: actual,
      actual_pct: actualPct[key],
      diff_cents: key === "savings" ? actual - target : target - actual,
      status,
    };
  });

  const scores = BUCKETS.map((key) => bucketScore(key, actualPct[key], targetPct[key], base));
  const score = base > 0 ? Math.round(scores.reduce((s, v) => s + v, 0) / scores.length) : 0;

  const totalExpense = stats.expense;
  const categories = Array.from(stats.byCategory.entries())
    .map(([category, total_cents]) => ({
      category,
      total_cents,
      bucket: classify(category, config.category_overrides),
      share_pct: totalExpense > 0 ? Math.round((total_cents / totalExpense) * 1000) / 10 : 0,
      overridden: Boolean(config.category_overrides[category]),
    }))
    .sort((a, b) => b.total_cents - a.total_cents);

  const historyMonths = monthKeysBetween(addMonthsIso(`${month}-01`, -5), `${month}-01`);
  const history = historyMonths.map((mk) => {
    const s = monthStats(data, mk, config.category_overrides);
    const hBase = s.income > 0 ? s.income : 0;
    const pct = (v: number) => (hBase > 0 ? Math.round((v / hBase) * 1000) / 10 : 0);
    return {
      month: mk,
      label: monthLabel(mk),
      income_cents: s.income,
      needs_cents: s.needs,
      wants_cents: s.wants,
      savings_cents: s.savings,
      needs_pct: pct(s.needs),
      wants_pct: pct(s.wants),
      savings_pct: pct(s.savings),
    };
  });

  return {
    config,
    month,
    month_label: monthLabel(month),
    base_cents: base,
    base_source: baseSource,
    income_cents: stats.income,
    expense_cents: stats.expense,
    leftover_cents: stats.leftover,
    buckets,
    categories,
    history,
    tips: buildTips(config, base, baseSource, actualPct, score),
    score,
    score_label: scoreLabel(score),
    rule_reference:
      "Regra 50/30/20 — popularizada por Elizabeth Warren e Amelia Warren Tyagi no livro 'All Your Worth' (2005): 50% para necessidades essenciais, 30% para desejos e 20% para poupança e pagamento de dívidas. Aqui adaptada para a gestão financeira da empresa.",
    disclaimer:
      "Análise gerencial baseada nos lançamentos do workspace no período. Não substitui orientação contábil, tributária ou de investimentos.",
  };
}

export async function handleBudgetRule(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, body } = ctx;
  assertCan(ctx.access, "finance", req.method === "GET" ? "view" : "edit");

  const monthParam = String(url.searchParams.get("month") ?? "");
  const month = /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : monthKey(todayIso());

  if (req.method === "GET") {
    const data = await loadPlanningData(ctx);
    const { data: row } = await admin
      .from("cf_budget_rule_settings")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    const config = normalizeConfig(row as Record<string, unknown> | null);
    return jsonResponse(req, { data: buildPayload(data, config, month), error: null });
  }

  if (req.method === "POST" || req.method === "PATCH") {
    const { data: row } = await admin
      .from("cf_budget_rule_settings")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    const current = normalizeConfig(row as Record<string, unknown> | null);

    const needs = body["needs_pct"] !== undefined ? clampPct(body["needs_pct"], current.needs_pct) : current.needs_pct;
    const wants = body["wants_pct"] !== undefined ? clampPct(body["wants_pct"], current.wants_pct) : current.wants_pct;
    const savings =
      body["savings_pct"] !== undefined ? clampPct(body["savings_pct"], current.savings_pct) : current.savings_pct;
    const sum = needs + wants + savings;
    if (Math.abs(sum - 100) > 0.5) {
      throw new ResponseError("A soma dos percentuais da regra 50/30/20 deve ser igual a 100%.", 400);
    }

    let overrides = current.category_overrides;
    if (body["category_overrides"] && typeof body["category_overrides"] === "object") {
      const raw = body["category_overrides"] as Record<string, unknown>;
      const next: Record<string, BucketKey> = {};
      for (const [key, value] of Object.entries(raw)) {
        if (value === "needs" || value === "wants" || value === "savings") {
          next[String(key).slice(0, 80)] = value;
        }
      }
      overrides = next;
    }

    const incomeTarget =
      body["income_target_cents"] !== undefined
        ? Math.max(0, toInt(body["income_target_cents"], current.income_target_cents))
        : current.income_target_cents;
    const notes = typeof body["notes"] === "string" ? body["notes"].slice(0, 400) : current.notes;

    const { error } = await admin.from("cf_budget_rule_settings").upsert(
      {
        workspace_id: auth.workspaceId,
        needs_pct: needs,
        wants_pct: wants,
        savings_pct: savings,
        income_target_cents: incomeTarget,
        category_overrides: overrides,
        notes,
        updated_by: auth.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id" },
    );
    if (error) throw new ResponseError("Erro ao salvar a configuração da regra 50/30/20.", 500);

    const data = await loadPlanningData(ctx);
    const config: RuleConfig = {
      needs_pct: needs,
      wants_pct: wants,
      savings_pct: savings,
      income_target_cents: incomeTarget,
      category_overrides: overrides,
      notes,
    };
    return jsonResponse(req, { data: buildPayload(data, config, month), error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação da regra 50/30/20 não encontrada." }, 404);
}
