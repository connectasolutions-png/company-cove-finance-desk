import React, { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, RefreshCw, ShieldAlert, Sparkles } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelligenceHubPayload } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const CONFIDENCE_LABEL: Record<string, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
};

export const IntelligenceHubPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<IntelligenceHubPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.intelligenceHub.get());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar a visão integrada.", "bad");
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

  if (data.empty) {
    return (
      <EmptyState
        icon={<Sparkles className="w-6 h-6" />}
        title="Sem dados financeiros suficientes"
        hint="Cadastre cobranças, lançamentos ou contratos para que a visão integrada da inteligência financeira seja calculada."
      />
    );
  }

  const k = data.kpis;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs" style={{ color: "var(--ink-2)" }}>
          Visão unificada dos módulos de inteligência financeira · período {data.period.from} a {data.period.to} · dados carregados em{" "}
          {new Date(data.data_loaded_at).toLocaleString("pt-BR")}
        </div>
        <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" />
          Atualizar
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Saldo realizado" value={formatCurrencyBRL(k.balance_cents)} tone={k.balance_cents >= 0 ? "good" : "bad"} hint="Entradas menos saídas confirmadas" />
        <StatCard label="Recebido no período" value={formatCurrencyBRL(k.received_cents)} tone="good" />
        <StatCard label="Despesas no período" value={formatCurrencyBRL(k.expenses_cents)} tone="warn" />
        <StatCard label="Resultado gerencial" value={formatCurrencyBRL(k.result_cents)} tone={k.result_cents >= 0 ? "good" : "bad"} />
        <StatCard label="A receber previsto" value={formatCurrencyBRL(k.forecast_revenue_cents)} tone="info" />
        <StatCard label="Inadimplência" value={`${k.delinquency_rate_pct}%`} tone={k.delinquency_rate_pct > 10 ? "bad" : "default"} hint={`${formatCurrencyBRL(k.overdue_cents)} vencidos`} />
        <StatCard label="Recuperado de atrasos" value={formatCurrencyBRL(k.recovered_cents)} tone="good" />
        <StatCard label="MRR estimado" value={formatCurrencyBRL(k.mrr_cents)} hint={k.margin_pct === null ? "Margem indisponível" : `Margem gerencial ${k.margin_pct}%`} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="cf-card p-5 space-y-2">
          <p className="text-sm font-semibold">Previsão de caixa integrada</p>
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            Confiança {CONFIDENCE_LABEL[data.forecast.confidence] ?? data.forecast.confidence} — {data.forecast.confidence_reason}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                  <th className="py-1.5 pr-3">Horizonte</th>
                  <th className="py-1.5 pr-3 text-right">Conservador</th>
                  <th className="py-1.5 pr-3 text-right">Provável</th>
                  <th className="py-1.5 pr-3 text-right">Otimista</th>
                  <th className="py-1.5 text-right">Em risco</th>
                </tr>
              </thead>
              <tbody>
                {data.forecast.horizons.map((h) => (
                  <tr key={h.days} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                    <td className="py-1.5 pr-3 font-semibold">{h.days} dias</td>
                    <td className="py-1.5 pr-3 text-right font-mono-num">{formatCurrencyBRL(h.conservative_cents)}</td>
                    <td className="py-1.5 pr-3 text-right font-mono-num">{formatCurrencyBRL(h.probable_cents)}</td>
                    <td className="py-1.5 pr-3 text-right font-mono-num">{formatCurrencyBRL(h.optimistic_cents)}</td>
                    <td className="py-1.5 text-right font-mono-num">{formatCurrencyBRL(h.at_risk_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            {data.forecast.disclaimer}
          </p>
        </div>

        <div className="cf-card p-5 space-y-2">
          <p className="text-sm font-semibold">Cobrança, orçamento e metas</p>
          <div className="text-xs space-y-1" style={{ color: "var(--ink-2)" }}>
            <p>
              Cobranças vencidas: <strong>{data.collection.overdue_count}</strong> · valor {formatCurrencyBRLLocal(data.collection.overdue_cents)} · taxa de recuperação{" "}
              {data.collection.recovery_rate_pct === null ? "—" : `${data.collection.recovery_rate_pct}%`}
            </p>
            <p>
              Orçamento vigente:{" "}
              {data.budget ? (
                <>
                  <strong>{data.budget.name}</strong> · realizado {formatCurrencyBRLLocal(data.budget.actual_cents)} de {formatCurrencyBRLLocal(data.budget.planned_cents)}
                  {data.budget.usage_pct === null ? "" : ` (${data.budget.usage_pct}%)`}
                  {data.budget.over_budget_count > 0 ? ` · ${data.budget.over_budget_count} linha(s) acima do orçado` : ""}
                </>
              ) : (
                "nenhum orçamento cadastrado"
              )}
            </p>
          </div>
          {data.goals.length === 0 ? (
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              Nenhuma meta ativa. Crie metas na aba "Metas e indicadores".
            </p>
          ) : (
            <div className="space-y-1.5">
              {data.goals.slice(0, 5).map((g) => (
                <div key={g.id} className="text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{g.title}</span>
                    <span style={{ color: g.achieved ? "var(--good)" : g.at_risk ? "var(--warn)" : "var(--ink-2)" }}>
                      {g.progress_pct}%{g.achieved ? " · atingida" : g.at_risk ? " · em risco" : ""}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden mt-0.5" style={{ backgroundColor: "var(--line)" }}>
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.min(100, g.progress_pct)}%`, backgroundColor: g.achieved ? "var(--good)" : g.at_risk ? "var(--warn)" : "var(--accent)" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="cf-card p-5 space-y-2">
        <p className="text-sm font-semibold">Consistência do fluxo de dados entre os módulos</p>
        <div className="grid sm:grid-cols-2 gap-1.5">
          {data.consistency.map((c) => (
            <div key={c.key} className="flex items-start gap-2 text-[11px] rounded-lg p-2" style={{ backgroundColor: "var(--card-2)" }}>
              {c.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: "var(--good)" }} />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: "var(--warn)" }} />
              )}
              <div>
                <p className="font-semibold">{c.label}</p>
                <p style={{ color: "var(--ink-3)" }}>{c.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="cf-card p-5 space-y-2">
        <p className="text-sm font-semibold">Atalhos entre módulos relacionados</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {data.shortcuts.map((s) => (
            <a
              key={s.key}
              href={s.to}
              className="rounded-lg p-3 flex items-start justify-between gap-2 transition-colors hover:opacity-90"
              style={{ backgroundColor: "var(--card-2)" }}
            >
              <div>
                <p className="text-xs font-semibold">{s.label}</p>
                <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                  {s.hint}
                </p>
              </div>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--ink-3)" }} />
            </a>
          ))}
        </div>
      </div>
    </div>
  );
};

function formatCurrencyBRLLocal(cents: number): string {
  return formatCurrencyBRL(cents);
}
