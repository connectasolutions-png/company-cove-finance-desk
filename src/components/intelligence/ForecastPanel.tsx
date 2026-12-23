import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, TrendingUp } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelForecast } from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const SCENARIO_KEYS = ["conservative", "probable", "optimistic"] as const;

export const ForecastPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<IntelForecast | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.intelligence.forecast());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar previsão.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Calculando previsão de caixa...</div>;
  }
  if (!data) {
    return <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Não foi possível carregar a previsão.</div>;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Saldo realizado atual" value={formatCurrencyBRL(data.current_balance_cents)} tone={data.current_balance_cents >= 0 ? "good" : "bad"} />
        <StatCard label="Taxa histórica de atraso" value={`${data.historical_late_rate_pct}%`} hint={`Atraso médio: ${data.historical_avg_delay_days} dia(s)`} tone="info" />
        <StatCard label="Nível de confiança" value={data.confidence === "high" ? "Alto" : data.confidence === "medium" ? "Médio" : "Baixo"} hint={data.confidence_reason} tone={data.confidence === "low" ? "warn" : "default"} />
        <StatCard label="Atualizado em" value={new Date(data.generated_at).toLocaleString("pt-BR")} hint="Estimativa — não representa dinheiro garantido" />
      </div>

      {data.horizons.map((h) => (
        <section key={h.days} className="cf-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <TrendingUp className="w-4 h-4" style={{ color: "var(--accent)" }} />
              Próximos {h.days} dias
            </h2>
            <span className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {h.from} a {h.to}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {SCENARIO_KEYS.map((k) => {
              const s = h.scenarios[k];
              return (
                <div key={k} className="rounded-lg p-3 space-y-1" style={{ backgroundColor: "var(--card-3)" }}>
                  <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>{s.label}</p>
                  <p className="font-display text-lg font-bold font-mono-num" style={{ color: s.projected_balance_cents >= 0 ? "var(--good)" : "var(--bad)" }}>
                    {formatCurrencyBRL(s.projected_balance_cents)}
                  </p>
                  <p className="text-[11px]" style={{ color: "var(--ink-2)" }}>
                    Entradas {formatCurrencyBRL(s.inflow_cents)} · Saídas {formatCurrencyBRL(s.outflow_cents)}
                  </p>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-4 text-[11px]" style={{ color: "var(--ink-2)" }}>
            <span>Compromissos (contas a pagar): <strong>{formatCurrencyBRL(h.commitments_cents)}</strong></span>
            <span>Recebimentos com risco de atraso: <strong>{formatCurrencyBRL(h.at_risk_cents)}</strong></span>
          </div>
          <ul className="text-[11px] space-y-1 list-disc pl-4" style={{ color: "var(--ink-3)" }}>
            {h.assumptions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </section>
      ))}

      <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>{data.disclaimer}</p>
      <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
        <RefreshCw className="w-3.5 h-3.5" />
        Recalcular previsão
      </button>
    </div>
  );
};
