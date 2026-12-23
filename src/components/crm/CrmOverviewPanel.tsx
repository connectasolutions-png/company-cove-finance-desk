import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Sparkles, TrendingDown, Users } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type CrmOverview } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const RISK_LABEL: Record<string, string> = { low: "Baixo", medium: "Médio", high: "Alto" };
const RISK_COLOR: Record<string, string> = {
  low: "var(--good)",
  medium: "var(--warn)",
  high: "var(--bad)",
};
const PRIORITY_COLOR: Record<string, string> = {
  alta: "var(--bad)",
  media: "var(--warn)",
  baixa: "var(--info)",
};

export const CrmOverviewPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<CrmOverview | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.crm.overview());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar indicadores de relacionamento.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <div className="cf-card p-6 h-48 animate-pulse" />;
  if (!data) return <EmptyState icon={<Users className="h-6 w-6" />} title="Sem dados de relacionamento" />;

  const r = data.retention;
  const maxStage = Math.max(1, ...r.by_stage.map((s) => s.count));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Clientes ativos" value={String(r.active_clients)} hint={`${r.total_clients} cadastrados`} tone="good" />
        <StatCard label="Clientes inativos" value={String(r.inactive_clients)} hint={`Taxa de churn ${r.churn_rate_pct}%`} tone="bad" />
        <StatCard label="Em risco de saída" value={String(r.at_risk_clients)} hint="Score de relacionamento baixo" tone="warn" />
        <StatCard
          label="Renovações (60 dias)"
          value={String(r.renewals_next_60d)}
          hint={`${formatCurrencyBRL(r.renewals_value_cents)} em contratos`}
          tone="info"
        />
        <StatCard label="Tempo médio de relacionamento" value={`${r.avg_relationship_months} meses`} />
        <StatCard label="Receita recorrente (MRR)" value={formatCurrencyBRL(r.mrr_cents)} />
        <StatCard label="Contratos cancelados" value={String(r.cancelled_contracts)} tone="bad" />
        <StatCard label="Taxa de retenção" value={`${r.retention_rate_pct}%`} tone="good" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="cf-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">Distribuição por etapa da jornada</p>
            <button type="button" onClick={() => void load()} className="cf-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1">
              <RefreshCw className="h-3.5 w-3.5" /> Atualizar
            </button>
          </div>
          <div className="space-y-2">
            {r.by_stage.map((s) => (
              <div key={s.stage} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span>{s.label}</span>
                  <span className="font-mono-num font-semibold">{s.count}</span>
                </div>
                <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: "var(--card-3)" }}>
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${Math.round((s.count / maxStage) * 100)}%`, backgroundColor: "var(--accent)" }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="cf-card p-4 space-y-3">
          <p className="text-sm font-semibold flex items-center gap-1.5">
            <TrendingDown className="h-4 w-4" /> Motivos de cancelamento
          </p>
          {r.cancellation_reasons.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Nenhum cancelamento registrado com motivo até o momento.
            </p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {r.cancellation_reasons.map((item) => (
                <li key={item.reason} className="flex justify-between gap-2 rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                  <span className="truncate">{item.reason}</span>
                  <span className="font-mono-num font-semibold">{item.count}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="cf-card p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold flex items-center gap-1.5">
            <Sparkles className="h-4 w-4" /> Recomendações de relacionamento (explicáveis)
          </p>
          <p className="text-xs mt-1" style={{ color: "var(--ink-3)" }}>
            {data.disclaimer}
          </p>
        </div>
        {data.recommendations.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Nenhum cliente exige atenção neste momento.
          </p>
        ) : (
          <div className="space-y-2">
            {data.recommendations.slice(0, 12).map((rec) => (
              <article key={rec.client_id} className="rounded-lg p-3 space-y-1.5" style={{ backgroundColor: "var(--card-3)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{rec.client_name}</p>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded-full font-semibold" style={{ color: PRIORITY_COLOR[rec.priority], backgroundColor: "var(--card)" }}>
                      Prioridade {rec.priority}
                    </span>
                    <span className="px-2 py-0.5 rounded-full font-semibold" style={{ color: RISK_COLOR[rec.risk], backgroundColor: "var(--card)" }}>
                      Risco {RISK_LABEL[rec.risk]} · score {rec.health_score}
                    </span>
                  </div>
                </div>
                <p className="text-xs font-medium">{rec.action}</p>
                <p className="text-xs" style={{ color: "var(--ink-2)" }}>
                  {rec.reason}
                </p>
                <ul className="text-[11px] list-disc pl-4" style={{ color: "var(--ink-3)" }}>
                  {rec.factors.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
