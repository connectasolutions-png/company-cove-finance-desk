import React, { useCallback, useEffect, useState } from "react";
import { Activity, Info, RefreshCw, TrendingUp } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelIndicators } from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const CONFIDENCE_LABEL: Record<string, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
};

const CONFIDENCE_COLOR: Record<string, string> = {
  low: "var(--warn)",
  medium: "var(--info)",
  high: "var(--good)",
};

function cardValue(card: IntelIndicators["cards"][number]): string {
  if (typeof card.value_cents === "number") return formatCurrencyBRL(card.value_cents);
  if (typeof card.value_pct === "number") return `${card.value_pct}%`;
  return card.value_text ?? "—";
}

export const IndicatorsPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<IntelIndicators | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.intelligence.indicators());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar indicadores inteligentes.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data) {
    return <div className="cf-card p-6 h-64 animate-pulse" />;
  }

  const maxRevenue = Math.max(1, ...data.revenue_evolution.map((r) => r.received_cents));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          Indicadores calculados por regras determinísticas sobre dados reais da empresa. Período analisado:{" "}
          {data.period.from} a {data.period.to}. Nível de confiança geral:{" "}
          <strong style={{ color: CONFIDENCE_COLOR[data.confidence] }}>{CONFIDENCE_LABEL[data.confidence]}</strong> —{" "}
          {data.confidence_reason}
        </p>
        <button
          type="button"
          onClick={() => void load()}
          className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Recalcular
        </button>
      </div>

      {data.notes.length > 0 ? (
        <div
          className="cf-card p-3 flex items-start gap-2 text-[11px]"
          style={{ color: "var(--ink-2)" }}
        >
          <Info className="w-4 h-4 shrink-0" style={{ color: "var(--warn)" }} />
          <ul className="space-y-0.5 list-disc pl-4">
            {data.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {data.cards.map((card) => (
          <article
            key={card.key}
            className="cf-card p-4 space-y-2 text-xs"
            style={{ opacity: card.insufficient_data ? 0.75 : 1 }}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold text-[12px]" style={{ color: "var(--ink-2)" }}>
                {card.label}
              </p>
              <span
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                style={{ color: CONFIDENCE_COLOR[card.confidence], backgroundColor: "var(--card-3)" }}
              >
                Confiança {CONFIDENCE_LABEL[card.confidence]}
              </span>
            </div>
            <p className="font-display text-xl font-extrabold font-mono-num">{cardValue(card)}</p>
            <p style={{ color: "var(--ink-2)" }}>{card.explanation}</p>
            <p className="text-[10px]" style={{ color: "var(--ink-3)" }}>
              Período: {card.period.from} a {card.period.to}
            </p>
            <details className="text-[10px]" style={{ color: "var(--ink-3)" }}>
              <summary className="cursor-pointer font-semibold">Dados utilizados</summary>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {card.data_used.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </details>
            {card.insufficient_data ? (
              <p className="text-[10px]" style={{ color: "var(--warn)" }}>
                Dados insuficientes para uma estimativa confiável.
              </p>
            ) : null}
          </article>
        ))}
      </div>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-base font-bold flex items-center gap-2">
          <TrendingUp className="w-4 h-4" style={{ color: "var(--accent)" }} />
          Evolução da receita (6 meses)
        </h2>
        <div className="flex items-end gap-3 h-40">
          {data.revenue_evolution.map((r) => (
            <div key={r.month} className="flex-1 flex flex-col items-center gap-1">
              <div className="flex items-end h-28 w-full justify-center">
                <div
                  title={`${r.label}: ${formatCurrencyBRL(r.received_cents)}`}
                  className="w-5 rounded-t"
                  style={{
                    height: `${Math.max(2, (r.received_cents / maxRevenue) * 100)}%`,
                    backgroundColor: "var(--accent)",
                  }}
                />
              </div>
              <span className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                {r.label}
              </span>
              <span
                className="text-[10px] font-mono-num"
                style={{
                  color:
                    r.variation_pct === null
                      ? "var(--ink-3)"
                      : r.variation_pct >= 0
                        ? "var(--good)"
                        : "var(--bad)",
                }}
              >
                {r.variation_pct === null ? "—" : `${r.variation_pct > 0 ? "+" : ""}${r.variation_pct}%`}
              </span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <section className="cf-card p-5 space-y-2">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Activity className="w-4 h-4" style={{ color: "var(--accent)" }} />
            Previsão de recebimentos e fluxo de caixa
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                  <th className="py-2">Horizonte</th>
                  <th className="py-2 text-right">Recebimentos previstos</th>
                  <th className="py-2 text-right">Em risco</th>
                  <th className="py-2 text-right">Caixa conservador</th>
                  <th className="py-2 text-right">Caixa provável</th>
                  <th className="py-2 text-right">Caixa otimista</th>
                </tr>
              </thead>
              <tbody>
                {data.receivables_forecast.map((r) => {
                  const cash = data.cash_projection.find((c) => c.horizon_days === r.horizon_days);
                  return (
                    <tr key={r.horizon_days} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 font-semibold">{r.horizon_days} dias</td>
                      <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(r.expected_cents)}</td>
                      <td className="py-2 text-right font-mono-num" style={{ color: "var(--warn)" }}>
                        {formatCurrencyBRL(r.at_risk_cents)}
                      </td>
                      <td className="py-2 text-right font-mono-num" style={{ color: (cash?.conservative_cents ?? 0) < 0 ? "var(--bad)" : "var(--ink)" }}>
                        {formatCurrencyBRL(cash?.conservative_cents ?? 0)}
                      </td>
                      <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(cash?.probable_cents ?? 0)}</td>
                      <td className="py-2 text-right font-mono-num" style={{ color: "var(--good)" }}>
                        {formatCurrencyBRL(cash?.optimistic_cents ?? 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            {data.delinquency_forecast.basis} Inadimplência prevista: {data.delinquency_forecast.expected_rate_pct}% (
            {formatCurrencyBRL(data.delinquency_forecast.expected_overdue_cents)} em risco).
          </p>
        </section>

        <section className="cf-card p-5 space-y-2">
          <h2 className="font-display text-base font-bold">Desempenho das cobranças e recuperação</h2>
          <div className="grid grid-cols-2 gap-3">
            <StatCard label="Cobranças quitadas" value={`${data.charge_performance.paid_rate_pct}%`} tone="good" />
            <StatCard label="Cobranças vencidas" value={`${data.charge_performance.overdue_rate_pct}%`} tone="warn" />
            <StatCard label="Cobranças em aberto" value={`${data.charge_performance.open_rate_pct}%`} tone="info" />
            <StatCard
              label="Recuperação"
              value={`${data.recovery.rate_pct}%`}
              hint={`${formatCurrencyBRL(data.recovery.recovered_cents)} de ${formatCurrencyBRL(data.recovery.due_cents)}`}
              tone="good"
            />
          </div>
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            Base: {data.charge_performance.total} cobrança(s); {data.recovery.sample} já vencida(s) analisada(s).
          </p>
        </section>
      </div>

      <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
        {data.disclaimer}
      </p>
    </div>
  );
};
