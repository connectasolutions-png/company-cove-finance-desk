import React, { useCallback, useEffect, useState } from "react";
import { Clock, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelPatterns } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}h`;
}

export const PatternsPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<IntelPatterns | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.intelligence.patterns());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar padrões financeiros.", "bad");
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

  const best = data.best_hours;
  const unusual = data.unusual_receipts;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          Padrões calculados com dados históricos da empresa. São recomendações: nenhuma cobrança,
          desconto ou mensagem é alterada automaticamente.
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

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Envios analisados" value={String(best.sample_size)} />
        <StatCard
          label="Melhor horário"
          value={best.best_hour !== null ? hourLabel(best.best_hour) : "—"}
        />
        <StatCard label="Conversão em 7 dias" value={`${best.best_conversion_pct}%`} />
        <StatCard label="Meses analisados" value={String(unusual.months_analyzed)} />
      </div>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-base font-bold flex items-center gap-2">
          <Clock className="w-4 h-4" />
          Sugestão de melhor horário de cobrança
        </h2>
        {!best.sufficient_data ? (
          <EmptyState
            icon={<Clock className="w-8 h-8" />}
            title="Amostra insuficiente"
            hint={best.note}
          />
        ) : (
          <>
            <p className="text-sm">{best.note}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr style={{ color: "var(--ink-3)" }}>
                    <th className="text-left py-1.5">Horário (Brasília)</th>
                    <th className="text-right py-1.5">Envios</th>
                    <th className="text-right py-1.5">Pagos em até 7 dias</th>
                    <th className="text-right py-1.5">Conversão</th>
                  </tr>
                </thead>
                <tbody>
                  {best.hours.slice(0, 8).map((h) => (
                    <tr key={h.hour} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="py-1.5 font-mono-num">{hourLabel(h.hour)}</td>
                      <td className="py-1.5 text-right font-mono-num">{h.sent}</td>
                      <td className="py-1.5 text-right font-mono-num">{h.paid_within_7d}</td>
                      <td className="py-1.5 text-right font-mono-num font-semibold">{h.conversion_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-base font-bold flex items-center gap-2">
          <TrendingUp className="w-4 h-4" />
          Variações incomuns de recebimentos
        </h2>
        {!unusual.sufficient_data ? (
          <EmptyState
            icon={<TrendingUp className="w-8 h-8" />}
            title="Dados insuficientes"
            hint="É necessário histórico de pelo menos 3 meses com recebimentos confirmados para identificar variações."
          />
        ) : unusual.items.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            Nenhuma variação fora do padrão nos últimos meses analisados.
          </p>
        ) : (
          <ul className="space-y-2">
            {unusual.items.map((item) => (
              <li
                key={item.month}
                className="rounded-xl border p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
              >
                <span className="font-semibold font-mono-num">{item.month}</span>
                <span className="font-mono-num">{formatCurrencyBRL(item.received_cents)}</span>
                <span style={{ color: "var(--ink-3)" }}>
                  média {formatCurrencyBRL(item.average_cents)}
                </span>
                <span
                  className="inline-flex items-center gap-1 font-semibold"
                  style={{ color: item.direction === "above" ? "var(--good)" : "var(--bad)" }}
                >
                  {item.direction === "above" ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" />
                  )}
                  {item.deviation_pct > 0 ? "+" : ""}
                  {item.deviation_pct}%
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
        {data.disclaimer}
      </p>
    </div>
  );
};
