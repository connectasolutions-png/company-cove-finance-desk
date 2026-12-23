import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type PlanningCostCenterPayload } from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

export const CostCentersPanel: React.FC = () => {
  const { notify } = useApp();
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 89);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<PlanningCostCenterPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.planning.costCenterResults(from, to));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar centros de custo.", "bad");
    } finally {
      setLoading(false);
    }
  }, [from, to, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalExpense = (data?.centers ?? []).reduce((s, c) => s + c.expense_cents, 0) + (data?.unassigned.expense_cents ?? 0);
  const totalIncome = (data?.centers ?? []).reduce((s, c) => s + c.income_cents, 0) + (data?.unassigned.income_cents ?? 0);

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
        <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 inline-flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Atualizar
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Receitas no período" value={formatCurrencyBRL(totalIncome)} tone="good" />
        <StatCard label="Despesas no período" value={formatCurrencyBRL(totalExpense)} tone="bad" />
        <StatCard label="Resultado gerencial" value={formatCurrencyBRL(totalIncome - totalExpense)} tone={totalIncome - totalExpense >= 0 ? "good" : "bad"} />
        <StatCard label="Maior despesa por setor" value={data?.top_expense_center ?? "—"} tone="warn" />
      </div>

      {loading ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Calculando resultado por centro de custo...</div>
      ) : (
        <section className="cf-card p-5 space-y-3">
          <h2 className="font-display text-base font-bold">Resultado por centro de custo</h2>
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            Lançamentos com rateio são distribuídos proporcionalmente entre os centros; cada lançamento é contado uma única vez.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Centro de custo</th>
                  <th className="py-2 pr-3 text-right">Receitas</th>
                  <th className="py-2 pr-3 text-right">Despesas</th>
                  <th className="py-2 pr-3 text-right">Resultado</th>
                  <th className="py-2 text-right">Lançamentos</th>
                </tr>
              </thead>
              <tbody>
                {(data?.centers ?? []).map((c) => (
                  <tr key={c.cost_center_id} className="border-b" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 pr-3">{c.name}{c.is_active ? "" : " (inativo)"}</td>
                    <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(c.income_cents)}</td>
                    <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(c.expense_cents)}</td>
                    <td className="py-2 pr-3 text-right font-mono-num" style={{ color: c.result_cents >= 0 ? "var(--good)" : "var(--bad)" }}>
                      {formatCurrencyBRL(c.result_cents)}
                    </td>
                    <td className="py-2 text-right font-mono-num">{c.tx_count}</td>
                  </tr>
                ))}
                {data ? (
                  <tr>
                    <td className="py-2 pr-3" style={{ color: "var(--ink-3)" }}>{data.unassigned.name}</td>
                    <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(data.unassigned.income_cents)}</td>
                    <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(data.unassigned.expense_cents)}</td>
                    <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(data.unassigned.result_cents)}</td>
                    <td className="py-2 text-right font-mono-num">{data.unassigned.tx_count}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {(data?.centers ?? []).length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Nenhum centro de custo cadastrado. Cadastre centros em Contas a Pagar ou vincule lançamentos para visualizar o resultado por setor.
            </p>
          ) : null}
        </section>
      )}
    </div>
  );
};
