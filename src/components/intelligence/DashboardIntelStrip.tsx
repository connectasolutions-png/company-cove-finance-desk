import React, { useEffect, useState } from "react";
import { useNavigate } from "@/lib/router-compat";
import { ArrowRight, Sparkles } from "lucide-react";
import { advancedApi, type IntelAnalytics } from "@/services/advanced";
import { formatCurrencyBRL } from "@/utils/validators";

/**
 * Faixa de indicadores avançados (Fase 6) exibida no dashboard existente.
 * Usa consultas reais ao banco; em caso de erro ou ausência de permissão,
 * simplesmente não é exibida — o dashboard continua funcionando normalmente.
 */
export const DashboardIntelStrip: React.FC<{ from: string; to: string }> = ({ from, to }) => {
  const navigate = useNavigate();
  const [data, setData] = useState<IntelAnalytics | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    advancedApi.intelligence
      .analytics({ from, to })
      .then((res) => {
        if (alive) setData(res);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [from, to]);

  if (failed) return null;
  if (!data) {
    return <div className="cf-card p-4 h-24 animate-pulse" aria-hidden="true" />;
  }
  if (data.empty) return null;

  const items: Array<{ label: string; value: string; hint: string; tone: string }> = [
    {
      label: "MRR",
      value: formatCurrencyBRL(data.kpis.mrr_cents),
      hint: `${data.kpis.active_contracts} contrato(s) ativo(s)`,
      tone: "var(--info)",
    },
    {
      label: "Inadimplência",
      value: `${data.kpis.delinquency_rate_pct}%`,
      hint: `Recuperação: ${data.kpis.recovery_rate_pct}%`,
      tone: data.kpis.delinquency_rate_pct > 15 ? "var(--warn)" : "var(--good)",
    },
    {
      label: "Ticket médio",
      value: formatCurrencyBRL(data.kpis.average_ticket_cents),
      hint: `Recebido: ${formatCurrencyBRL(data.kpis.revenue_received_cents)}`,
      tone: "var(--ink)",
    },
    {
      label: "Tendência (6 meses)",
      value: `${data.kpis.growth_trend_pct}%`,
      hint: data.comparison.delta_pct === null ? "Sem base anterior" : `${data.comparison.delta_pct}% vs período anterior`,
      tone: data.kpis.growth_trend_pct >= 0 ? "var(--good)" : "var(--bad)",
    },
  ];

  return (
    <section className="cf-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-bold flex items-center gap-2">
          <Sparkles className="w-4 h-4" style={{ color: "var(--accent)" }} />
          Inteligência financeira
        </h2>
        <button
          type="button"
          onClick={() => navigate("/inteligencia")}
          className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          Abrir central de IA
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {items.map((it) => (
          <div key={it.label} className="rounded-lg p-3" style={{ backgroundColor: "var(--card-3)" }}>
            <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
              {it.label}
            </p>
            <p className="font-display text-lg font-bold font-mono-num" style={{ color: it.tone }}>
              {it.value}
            </p>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {it.hint}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
};
