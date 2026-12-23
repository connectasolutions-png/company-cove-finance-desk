import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelAnalytics } from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const STATUS_OPTIONS = [
  { key: "", label: "Todas" },
  { key: "pending", label: "Pendentes" },
  { key: "paid", label: "Pagas" },
  { key: "overdue", label: "Vencidas" },
  { key: "cancelled", label: "Canceladas" },
];

export const AnalyticsPanel: React.FC = () => {
  const { notify } = useApp();
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 89);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState("");
  const [data, setData] = useState<IntelAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.intelligence.analytics({ from, to, status: status || undefined }));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar indicadores.", "bad");
    } finally {
      setLoading(false);
    }
  }, [from, to, status, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const maxBar = data
    ? Math.max(1, ...data.revenue_evolution.map((r) => Math.max(r.received_cents, r.expenses_cents)))
    : 1;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-end gap-3 text-xs">
        <label className="space-y-1">
          <span style={{ color: "var(--ink-2)" }}>De</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="cf-input px-2 py-1.5 block" />
        </label>
        <label className="space-y-1">
          <span style={{ color: "var(--ink-2)" }}>Até</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="cf-input px-2 py-1.5 block" />
        </label>
        <label className="space-y-1">
          <span style={{ color: "var(--ink-2)" }}>Situação</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="cf-input px-2 py-1.5 block">
            {STATUS_OPTIONS.map((o) => (
              <option key={o.key} value={o.key}>{o.label}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 inline-flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Atualizar
        </button>
      </div>

      {loading ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Carregando indicadores...</div>
      ) : !data || data.empty ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>
          Ainda não há dados financeiros suficientes para gerar indicadores neste período.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Receita recebida" value={formatCurrencyBRL(data.kpis.revenue_received_cents)} tone="good" hint={data.comparison.delta_pct === null ? "Sem base anterior" : `${data.comparison.delta_pct}% vs período anterior`} />
            <StatCard label="Receita prevista (em aberto)" value={formatCurrencyBRL(data.kpis.revenue_forecast_cents)} tone="info" />
            <StatCard label="Despesas" value={formatCurrencyBRL(data.kpis.expenses_cents)} tone="bad" />
            <StatCard label="Resultado operacional" value={formatCurrencyBRL(data.kpis.operating_result_cents)} tone={data.kpis.operating_result_cents >= 0 ? "good" : "bad"} />
            <StatCard label="Taxa de inadimplência" value={`${data.kpis.delinquency_rate_pct}%`} tone={data.kpis.delinquency_rate_pct > 15 ? "warn" : "default"} />
            <StatCard label="MRR (receita recorrente)" value={formatCurrencyBRL(data.kpis.mrr_cents)} tone="info" />
            <StatCard label="Ticket médio" value={formatCurrencyBRL(data.kpis.average_ticket_cents)} />
            <StatCard label="Taxa de recuperação" value={`${data.kpis.recovery_rate_pct}%`} tone="good" />
            <StatCard label="Contratos ativos" value={String(data.kpis.active_contracts)} hint={`Cancelados: ${data.kpis.cancelled_contracts}`} />
            <StatCard label="Tendência de crescimento" value={`${data.kpis.growth_trend_pct}%`} tone={data.kpis.growth_trend_pct >= 0 ? "good" : "bad"} hint="Últimos 3 meses vs 3 anteriores" />
          </div>

          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Evolução do faturamento e despesas</h2>
            <div className="flex items-end gap-3 h-40">
              {data.revenue_evolution.map((r) => (
                <div key={r.month} className="flex-1 flex flex-col items-center gap-1">
                  <div className="flex items-end gap-1 h-28 w-full justify-center">
                    <div title={`Recebido ${formatCurrencyBRL(r.received_cents)}`} className="w-3.5 rounded-t" style={{ height: `${Math.max(2, (r.received_cents / maxBar) * 100)}%`, backgroundColor: "var(--good)" }} />
                    <div title={`Despesas ${formatCurrencyBRL(r.expenses_cents)}`} className="w-3.5 rounded-t" style={{ height: `${Math.max(2, (r.expenses_cents / maxBar) * 100)}%`, backgroundColor: "var(--bad)" }} />
                  </div>
                  <span className="text-[10px]" style={{ color: "var(--ink-3)" }}>{r.label}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="cf-card p-5 space-y-2">
            <h2 className="font-display text-base font-bold">Clientes com maior volume financeiro</h2>
            {data.top_clients.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>Sem cobranças no período.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      <th className="py-2">Cliente</th>
                      <th className="py-2 text-right">Cobrado</th>
                      <th className="py-2 text-right">Recebido</th>
                      <th className="py-2 text-right">Em aberto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.top_clients.map((c) => (
                      <tr key={c.client_id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 font-semibold">{c.name}</td>
                        <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(c.billed_cents)}</td>
                        <td className="py-2 text-right font-mono-num" style={{ color: "var(--good)" }}>{formatCurrencyBRL(c.paid_cents)}</td>
                        <td className="py-2 text-right font-mono-num" style={{ color: "var(--warn)" }}>{formatCurrencyBRL(c.open_cents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
