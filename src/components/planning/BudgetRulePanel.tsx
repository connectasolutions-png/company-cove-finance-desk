import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Lightbulb, PiggyBank, RefreshCw, Save, Sparkles, Target } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  advancedApi,
  type BudgetRuleBucketKey,
  type PlanningBudgetRulePayload,
} from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL, parseCurrencyToCents } from "@/utils/validators";

const BUCKET_COLORS: Record<BudgetRuleBucketKey, string> = {
  needs: "var(--info)",
  wants: "var(--warn)",
  savings: "var(--good)",
};

const BUCKET_OPTIONS: Array<{ key: BudgetRuleBucketKey; label: string }> = [
  { key: "needs", label: "Necessidades" },
  { key: "wants", label: "Desejos" },
  { key: "savings", label: "Reserva" },
];

function statusLabel(status: string): string {
  if (status === "ok") return "Dentro da meta";
  if (status === "warn") return "Atenção";
  if (status === "over") return "Acima da meta";
  if (status === "below") return "Abaixo da meta";
  return "Sem base de cálculo";
}

function statusColor(status: string): string {
  if (status === "ok") return "var(--good)";
  if (status === "warn") return "var(--warn)";
  if (status === "over" || status === "below") return "var(--bad)";
  return "var(--ink-3)";
}

/**
 * Etapa 80 — Regra 50/30/20 (necessidades / desejos / reserva) com ajuda para economizar.
 * Calcula a aderência sobre os lançamentos reais do mês e permite ajustar percentuais,
 * renda de referência e reclassificar categorias.
 */
export const BudgetRulePanel: React.FC = () => {
  const { notify } = useApp();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [data, setData] = useState<PlanningBudgetRulePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [needs, setNeeds] = useState("50");
  const [wants, setWants] = useState("30");
  const [savings, setSavings] = useState("20");
  const [incomeTarget, setIncomeTarget] = useState("");
  const [overrides, setOverrides] = useState<Record<string, BudgetRuleBucketKey>>({});
  const [copied, setCopied] = useState(false);

  const applyPayload = useCallback((payload: PlanningBudgetRulePayload) => {
    setData(payload);
    setNeeds(String(payload.config.needs_pct));
    setWants(String(payload.config.wants_pct));
    setSavings(String(payload.config.savings_pct));
    setIncomeTarget(
      payload.config.income_target_cents > 0
        ? (payload.config.income_target_cents / 100).toFixed(2).replace(".", ",")
        : "",
    );
    setOverrides(payload.config.category_overrides ?? {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      applyPayload(await advancedApi.planning.budgetRule(month));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar a regra 50/30/20.", "bad");
    } finally {
      setLoading(false);
    }
  }, [applyPayload, month, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const sumPct = useMemo(
    () => (Number(needs) || 0) + (Number(wants) || 0) + (Number(savings) || 0),
    [needs, wants, savings],
  );
  const sumValid = Math.abs(sumPct - 100) < 0.5;

  async function save() {
    if (!sumValid) {
      notify(`A soma dos percentuais deve ser 100% (atual: ${sumPct}%).`, "warn");
      return;
    }
    setSaving(true);
    try {
      const payload = await advancedApi.planning.saveBudgetRule(
        {
          needs_pct: Number(needs) || 0,
          wants_pct: Number(wants) || 0,
          savings_pct: Number(savings) || 0,
          income_target_cents: parseCurrencyToCents(incomeTarget),
          category_overrides: overrides,
        },
        month,
      );
      applyPayload(payload);
      notify("Regra 50/30/20 atualizada.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar a regra.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function createReserveGoal() {
    if (!data) return;
    const target = data.buckets.find((b) => b.key === "savings")?.target_cents ?? 0;
    if (target <= 0) {
      notify("Informe uma renda de referência ou registre receitas no mês para calcular a meta.", "warn");
      return;
    }
    const start = `${month}-01`;
    const endDate = new Date(`${start}T12:00:00Z`);
    endDate.setUTCMonth(endDate.getUTCMonth() + 1);
    try {
      await advancedApi.planning.createGoal({
        kind: "reserve",
        title: `Reserva 50/30/20 — ${data.month_label}`,
        target_cents: target,
        period_start: start,
        period_end: endDate.toISOString().slice(0, 10),
      });
      notify("Meta de reserva criada na aba Metas.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar meta de reserva.", "bad");
    }
  }

  function setOverride(category: string, bucket: BudgetRuleBucketKey) {
    setOverrides((prev) => ({ ...prev, [category]: bucket }));
  }

  function openHelpAgent() {
    if (typeof window === "undefined") return;
    const worst = data?.buckets
      .filter((b) => b.status === "over" || b.status === "below")
      .sort((a, b) => Math.abs(b.diff_cents) - Math.abs(a.diff_cents))[0];
    const question = worst
      ? `Na regra 50/30/20 de ${data?.month_label ?? "este mês"}, a faixa "${worst.label}" está em ${worst.actual_pct}% (meta ${worst.target_pct}%). Como posso economizar e ajustar essa faixa?`
      : `Como usar a regra 50/30/20 para economizar em ${data?.month_label ?? "este mês"}?`;
    window.dispatchEvent(new CustomEvent("cf:open-help-agent", { detail: { question } }));
  }

  async function copySummary() {
    if (!data || typeof navigator === "undefined" || !navigator.clipboard) return;
    const lines = [
      `Regra 50/30/20 — ${data.month_label}`,
      `Base de cálculo: ${formatCurrencyBRL(data.base_cents)}`,
      `Despesas do mês: ${formatCurrencyBRL(data.expense_cents)}`,
      `Sobra do mês: ${formatCurrencyBRL(data.leftover_cents)}`,
      `Aderência: ${data.score}% (${data.score_label})`,
      ...data.buckets.map(
        (b) => `${b.label}: ${formatCurrencyBRL(b.actual_cents)} (${b.actual_pct}%) — meta ${b.target_pct}% / ${formatCurrencyBRL(b.target_cents)}`,
      ),
      "",
      "Dicas para economizar:",
      ...data.tips.map((t, i) => `${i + 1}. ${t}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notify("Não foi possível copiar o resumo neste navegador.", "warn");
    }
  }

  return (
    <div className="space-y-4 text-xs">
      <section className="cf-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <PiggyBank className="w-4 h-4" style={{ color: "var(--accent)" }} /> Regra 50/30/20
            </h2>
            <p className="mt-1 max-w-3xl" style={{ color: "var(--ink-2)" }}>
              50% para necessidades essenciais, 30% para desejos e crescimento e 20% para reserva,
              investimentos e dívidas. O painel compara a regra com os lançamentos reais do mês e
              sugere ações para economizar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value || new Date().toISOString().slice(0, 7))}
              className="cf-input px-2 py-1.5"
              aria-label="Mês de referência"
            />
            <button
              type="button"
              onClick={() => void load()}
              className="cf-btn-secondary px-2.5 py-1.5 inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Atualizar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <label className="space-y-1">
            <span>Necessidades (%)</span>
            <input value={needs} onChange={(e) => setNeeds(e.target.value)} className="cf-input px-2 py-1.5 w-full" inputMode="decimal" />
          </label>
          <label className="space-y-1">
            <span>Desejos (%)</span>
            <input value={wants} onChange={(e) => setWants(e.target.value)} className="cf-input px-2 py-1.5 w-full" inputMode="decimal" />
          </label>
          <label className="space-y-1">
            <span>Reserva (%)</span>
            <input value={savings} onChange={(e) => setSavings(e.target.value)} className="cf-input px-2 py-1.5 w-full" inputMode="decimal" />
          </label>
          <label className="space-y-1">
            <span>Renda de referência (R$, opcional)</span>
            <input
              value={incomeTarget}
              onChange={(e) => setIncomeTarget(e.target.value)}
              placeholder="Usa as receitas do mês"
              className="cf-input px-2 py-1.5 w-full"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span style={{ color: sumValid ? "var(--good)" : "var(--bad)" }}>
            Soma: {sumPct}% {sumValid ? "✓" : "— ajuste para 100%"}
          </span>
          <button
            type="button"
            onClick={() => {
              setNeeds("50");
              setWants("30");
              setSavings("20");
            }}
            className="cf-btn-secondary px-2.5 py-1.5"
          >
            Restaurar 50/30/20
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !sumValid}
            className="cf-btn-primary px-3 py-1.5 inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? "Salvando..." : "Salvar regra"}
          </button>
          <button
            type="button"
            onClick={() => void createReserveGoal()}
            className="cf-btn-secondary px-3 py-1.5 inline-flex items-center gap-1"
          >
            <Target className="w-3.5 h-3.5" /> Criar meta de reserva
          </button>
        </div>
      </section>

      {loading || !data ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>
          Calculando a regra 50/30/20...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              label="Base de cálculo"
              value={formatCurrencyBRL(data.base_cents)}
              hint={
                data.base_source === "income"
                  ? "Receitas registradas no mês"
                  : data.base_source === "target"
                    ? "Renda de referência informada"
                    : "Sem receita ou renda informada"
              }
              tone="info"
            />
            <StatCard label="Despesas do mês" value={formatCurrencyBRL(data.expense_cents)} tone="warn" />
            <StatCard label="Sobra do mês" value={formatCurrencyBRL(data.leftover_cents)} tone={data.leftover_cents > 0 ? "good" : "bad"} />
            <StatCard
              label="Aderência à regra"
              value={`${data.score}%`}
              hint={data.score_label}
              tone={data.score >= 85 ? "good" : data.score >= 70 ? "info" : data.score >= 50 ? "warn" : "bad"}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {data.buckets.map((b) => {
              const color = BUCKET_COLORS[b.key];
              const width = Math.min(100, b.actual_pct);
              const targetMark = Math.min(100, b.target_pct);
              return (
                <article key={b.key} className="cf-card p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{b.label}</p>
                      <p style={{ color: "var(--ink-3)" }}>Meta {b.target_pct}% · {formatCurrencyBRL(b.target_cents)}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ backgroundColor: "var(--card-2)", color: statusColor(b.status) }}>
                      {statusLabel(b.status)}
                    </span>
                  </div>
                  <div className="relative h-2.5 rounded-full overflow-hidden" style={{ background: "var(--line)" }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${width}%`, background: color }} />
                    <span
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 w-0.5"
                      style={{ left: `${targetMark}%`, background: "var(--ink)" }}
                    />
                  </div>
                  <div className="flex justify-between font-mono-num" style={{ color: "var(--ink-2)" }}>
                    <span>{formatCurrencyBRL(b.actual_cents)}</span>
                    <span>{b.actual_pct}%</span>
                  </div>
                  <p style={{ color: "var(--ink-3)" }}>{b.description}</p>
                  {data.base_cents > 0 ? (
                    <p style={{ color: statusColor(b.status) }}>
                      {b.key === "savings"
                        ? b.diff_cents >= 0
                          ? `Acima da meta em ${formatCurrencyBRL(b.diff_cents)}`
                          : `Faltam ${formatCurrencyBRL(Math.abs(b.diff_cents))} para a meta`
                        : b.diff_cents >= 0
                          ? `Dentro da meta — folga de ${formatCurrencyBRL(b.diff_cents)}`
                          : `Excedeu a meta em ${formatCurrencyBRL(Math.abs(b.diff_cents))}`}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>

          <section className="cf-card p-4 space-y-3">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Lightbulb className="w-4 h-4" style={{ color: "var(--warn)" }} /> Ajuda para economizar
            </h2>
            <ul className="space-y-1.5" style={{ color: "var(--ink-2)" }}>
              {data.tips.map((tip, i) => (
                <li key={i} className="flex gap-2">
                  <span aria-hidden="true" style={{ color: "var(--accent)" }}>•</span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openHelpAgent}
                className="cf-btn-secondary px-3 py-1.5 inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" /> Perguntar ao agente de ajuda
              </button>
              <button
                type="button"
                onClick={() => void copySummary()}
                className="cf-btn-secondary px-3 py-1.5 inline-flex items-center gap-1.5"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Resumo copiado" : "Copiar resumo"}
              </button>
              <a
                href="/guia.html#regra-50-30-20"
                target="_blank"
                rel="noopener noreferrer"
                className="cf-btn-secondary px-3 py-1.5 inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Ver no Guia de Uso
              </a>
            </div>
          </section>

          <section className="cf-card p-4 space-y-3">
            <div>
              <h2 className="font-display text-base font-bold">Categorias do mês e classificação</h2>
              <p style={{ color: "var(--ink-3)" }}>
                Ajuste a classificação de cada categoria entre Necessidades, Desejos e Reserva. A
                mudança vale para o cálculo da regra e fica salva para a empresa.
              </p>
            </div>
            {data.categories.length === 0 ? (
              <p style={{ color: "var(--ink-3)" }}>Nenhuma despesa registrada em {data.month_label}.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2 pr-3">Categoria</th>
                      <th className="py-2 pr-3 text-right">Valor</th>
                      <th className="py-2 pr-3 text-right">Participação</th>
                      <th className="py-2">Classificação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.categories.map((c) => (
                      <tr key={c.category} className="border-b" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 pr-3">{c.category}</td>
                        <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(c.total_cents)}</td>
                        <td className="py-2 pr-3 text-right font-mono-num">{c.share_pct}%</td>
                        <td className="py-2">
                          <select
                            value={overrides[c.category] ?? c.bucket}
                            onChange={(e) => setOverride(c.category, e.target.value as BudgetRuleBucketKey)}
                            className="cf-input px-2 py-1"
                            aria-label={`Classificação de ${c.category}`}
                          >
                            {BUCKET_OPTIONS.map((o) => (
                              <option key={o.key} value={o.key}>{o.label}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="cf-card p-4 space-y-3">
            <h2 className="font-display text-base font-bold">Evolução nos últimos 6 meses</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    <th className="py-2 pr-3">Mês</th>
                    <th className="py-2 pr-3 text-right">Receitas</th>
                    <th className="py-2 pr-3 text-right">Necessidades</th>
                    <th className="py-2 pr-3 text-right">Desejos</th>
                    <th className="py-2 text-right">Reserva</th>
                  </tr>
                </thead>
                <tbody>
                  {data.history.map((h) => (
                    <tr key={h.month} className="border-b" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 pr-3">{h.label}</td>
                      <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(h.income_cents)}</td>
                      <td className="py-2 pr-3 text-right font-mono-num">
                        {formatCurrencyBRL(h.needs_cents)} <span style={{ color: "var(--ink-3)" }}>({h.needs_pct}%)</span>
                      </td>
                      <td className="py-2 pr-3 text-right font-mono-num">
                        {formatCurrencyBRL(h.wants_cents)} <span style={{ color: "var(--ink-3)" }}>({h.wants_pct}%)</span>
                      </td>
                      <td className="py-2 text-right font-mono-num">
                        {formatCurrencyBRL(h.savings_cents)} <span style={{ color: "var(--ink-3)" }}>({h.savings_pct}%)</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <p style={{ color: "var(--ink-3)" }}>{data.rule_reference}</p>
          <p style={{ color: "var(--ink-3)" }}>{data.disclaimer}</p>
        </>
      )}
    </div>
  );
};
