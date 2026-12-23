import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type PlanningProfitability, type PlanningProfitRow } from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const TABS = [
  { key: "by_client", label: "Por cliente" },
  { key: "by_contract", label: "Por contrato" },
  { key: "by_service", label: "Por serviço" },
] as const;

export const ProfitabilityPanel: React.FC = () => {
  const { notify } = useApp();
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 89);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<PlanningProfitability | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("by_client");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.planning.profitability(from, to));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar rentabilidade.", "bad");
    } finally {
      setLoading(false);
    }
  }, [from, to, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows: PlanningProfitRow[] = data ? data[tab] : [];

  return (
    <div className="space-y-4 text-xs">
      <div className="cf-card p-4 flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span style={{ color: "var(--ink-2)" }}>De</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="cf-input px-2 py-1.5 block" />
        </label>
        <label className="space-y-1">
          <span style={{ color: "var(--ink-2)" }}>Até</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="cf-input px-2 py-1.5 block" />
        </label>
        <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 inline-flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Atualizar
        </button>
      </div>

      {data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Receita realizada" value={formatCurrencyBRL(data.totals.revenue_cents)} tone="good" />
          <StatCard label="Custos" value={formatCurrencyBRL(data.totals.cost_cents)} tone="bad" />
          <StatCard label="Margem gerencial" value={data.totals.margin_pct === null ? "—" : `${data.totals.margin_pct}%`} hint={formatCurrencyBRL(data.totals.margin_cents)} tone={data.totals.margin_cents >= 0 ? "good" : "bad"} />
          <StatCard label="MRR" value={formatCurrencyBRL(data.recurring.mrr_cents)} hint={`${data.recurring.active_contracts} contrato(s) ativo(s)`} tone="info" />
        </div>
      ) : null}

      <section className="cf-card p-5 space-y-3">
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={tab === t.key ? "cf-btn-primary px-3 py-1.5" : "cf-btn-secondary px-3 py-1.5"}
            >
              {t.label}
            </button>
          ))}
        </div>
        {loading ? (
          <p style={{ color: "var(--ink-3)" }}>Calculando rentabilidade...</p>
        ) : rows.length === 0 ? (
          <p style={{ color: "var(--ink-3)" }}>Sem dados no período selecionado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Nome</th>
                  <th className="py-2 pr-3 text-right">Receita</th>
                  <th className="py-2 pr-3 text-right">Custos rateados</th>
                  <th className="py-2 pr-3 text-right">Margem</th>
                  <th className="py-2 pr-3 text-right">Margem %</th>
                  <th className="py-2 text-right">Em aberto</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-b" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{r.name}</td>
                    <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(r.revenue_cents)}</td>
                    <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(r.cost_cents)}</td>
                    <td className="py-2 pr-3 text-right font-mono-num" style={{ color: r.margin_cents >= 0 ? "var(--good)" : "var(--bad)" }}>
                      {formatCurrencyBRL(r.margin_cents)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono-num">{r.margin_pct === null ? "—" : `${r.margin_pct}%`}</td>
                    <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(r.open_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data ? (
          <p style={{ color: "var(--ink-3)" }}>{data.disclaimer}</p>
        ) : null}
      </section>
    </div>
  );
};
