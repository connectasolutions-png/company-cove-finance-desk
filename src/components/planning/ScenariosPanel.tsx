import React, { useCallback, useEffect, useState } from "react";
import { Play, Save, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type PlanningScenarioResult } from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL, parseCurrencyToCents } from "@/utils/validators";

interface FormState {
  revenue_change_pct: string;
  expense_change_pct: string;
  new_hires: string;
  hire_cost: string;
  new_contracts: string;
  new_contract_value: string;
  delinquency_change_pct: string;
  horizon_months: string;
}

const INITIAL: FormState = {
  revenue_change_pct: "0",
  expense_change_pct: "0",
  new_hires: "0",
  hire_cost: "",
  new_contracts: "0",
  new_contract_value: "",
  delinquency_change_pct: "0",
  horizon_months: "6",
};

export const ScenariosPanel: React.FC = () => {
  const { notify } = useApp();
  const [form, setForm] = useState<FormState>(INITIAL);
  const [result, setResult] = useState<PlanningScenarioResult | null>(null);
  const [saved, setSaved] = useState<Array<Record<string, unknown>>>([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  const loadSaved = useCallback(async () => {
    try {
      setSaved(await advancedApi.planning.scenarios());
    } catch {
      /* lista opcional */
    }
  }, []);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  function params() {
    return {
      revenue_change_pct: Number(form.revenue_change_pct) || 0,
      expense_change_pct: Number(form.expense_change_pct) || 0,
      new_hires: Number(form.new_hires) || 0,
      hire_cost_cents: parseCurrencyToCents(form.hire_cost),
      new_contracts: Number(form.new_contracts) || 0,
      new_contract_value_cents: parseCurrencyToCents(form.new_contract_value),
      delinquency_change_pct: Number(form.delinquency_change_pct) || 0,
    };
  }

  async function simulate() {
    setLoading(true);
    try {
      setResult(await advancedApi.planning.simulateScenario(params(), Number(form.horizon_months) || 6));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao simular cenário.", "bad");
    } finally {
      setLoading(false);
    }
  }

  async function save() {
    if (name.trim().length < 2) return notify("Informe um nome para o cenário.", "warn");
    try {
      await advancedApi.planning.saveScenario(name.trim(), params(), Number(form.horizon_months) || 6);
      setName("");
      notify("Cenário salvo.", "good");
      await loadSaved();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar cenário.", "bad");
    }
  }

  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  return (
    <div className="space-y-4 text-xs">
      <section className="cf-card p-4 space-y-3">
        <h2 className="font-display text-base font-bold">Simulador de cenários</h2>
        <p style={{ color: "var(--ink-3)" }}>
          Simulação isolada: nenhum lançamento, cobrança ou conta a pagar real é alterado.
        </p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <label className="space-y-1"><span>Variação de receitas (%)</span><input value={form.revenue_change_pct} onChange={set("revenue_change_pct")} className="cf-input px-2 py-1.5 w-full" /></label>
          <label className="space-y-1"><span>Variação de despesas (%)</span><input value={form.expense_change_pct} onChange={set("expense_change_pct")} className="cf-input px-2 py-1.5 w-full" /></label>
          <label className="space-y-1"><span>Novas contratações</span><input value={form.new_hires} onChange={set("new_hires")} className="cf-input px-2 py-1.5 w-full" /></label>
          <label className="space-y-1"><span>Custo por contratação (R$)</span><input value={form.hire_cost} onChange={set("hire_cost")} className="cf-input px-2 py-1.5 w-full" /></label>
          <label className="space-y-1"><span>Novos contratos</span><input value={form.new_contracts} onChange={set("new_contracts")} className="cf-input px-2 py-1.5 w-full" /></label>
          <label className="space-y-1"><span>Valor mensal por contrato (R$)</span><input value={form.new_contract_value} onChange={set("new_contract_value")} className="cf-input px-2 py-1.5 w-full" /></label>
          <label className="space-y-1"><span>Variação da inadimplência (%)</span><input value={form.delinquency_change_pct} onChange={set("delinquency_change_pct")} className="cf-input px-2 py-1.5 w-full" /></label>
          <label className="space-y-1"><span>Horizonte (meses)</span>
            <select value={form.horizon_months} onChange={set("horizon_months")} className="cf-input px-2 py-1.5 w-full">
              <option value="3">3 meses</option><option value="6">6 meses</option><option value="12">12 meses</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2 items-end">
          <button type="button" onClick={() => void simulate()} disabled={loading} className="cf-btn-primary px-3 py-2 inline-flex items-center gap-1.5 disabled:opacity-50">
            <Play className="w-3.5 h-3.5" /> {loading ? "Simulando..." : "Simular"}
          </button>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do cenário" className="cf-input px-2 py-1.5" />
          <button type="button" onClick={() => void save()} className="cf-btn-secondary px-3 py-2 inline-flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5" /> Salvar cenário
          </button>
        </div>
      </section>

      {result ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Saldo realizado atual" value={formatCurrencyBRL(result.baseline.current_balance_cents)} tone={result.baseline.current_balance_cents >= 0 ? "good" : "bad"} />
            <StatCard label="Saldo projetado" value={formatCurrencyBRL(result.totals.projected_balance_cents)} tone={result.totals.projected_balance_cents >= 0 ? "info" : "warn"} />
            <StatCard label="Resultado simulado" value={formatCurrencyBRL(result.totals.simulated_net_cents)} tone={result.totals.simulated_net_cents >= 0 ? "good" : "bad"} />
            <StatCard label="Diferença vs. base" value={formatCurrencyBRL(result.totals.delta_vs_baseline_cents)} tone={result.totals.delta_vs_baseline_cents >= 0 ? "good" : "bad"} />
          </div>
          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Projeção mês a mês</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    <th className="py-2 pr-3">Mês</th><th className="py-2 pr-3 text-right">Receita</th><th className="py-2 pr-3 text-right">Despesa</th><th className="py-2 pr-3 text-right">Resultado</th><th className="py-2 text-right">Acumulado</th>
                  </tr>
                </thead>
                <tbody>
                  {result.months.map((m) => (
                    <tr key={m.month} className="border-b" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 pr-3">{m.label}</td>
                      <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(m.simulated_income_cents)}</td>
                      <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(m.simulated_expense_cents)}</td>
                      <td className="py-2 pr-3 text-right font-mono-num" style={{ color: m.simulated_net_cents >= 0 ? "var(--good)" : "var(--bad)" }}>{formatCurrencyBRL(m.simulated_net_cents)}</td>
                      <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(m.cumulative_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-1" style={{ color: "var(--ink-2)" }}>
              {result.assumptions.map((a, i) => <li key={i}>• {a}</li>)}
            </ul>
            <p style={{ color: "var(--ink-3)" }}>{result.disclaimer}</p>
          </section>
        </>
      ) : null}

      {saved.length > 0 ? (
        <section className="cf-card p-4 space-y-2">
          <h2 className="font-display text-base font-bold">Cenários salvos</h2>
          <ul className="space-y-1">
            {saved.map((s) => (
              <li key={String(s.id)} className="flex items-center justify-between gap-2">
                <span>{String(s.name)} · {String(s.horizon_months)} meses · {new Date(String(s.created_at)).toLocaleDateString("pt-BR")}</span>
                <button type="button" onClick={() => void advancedApi.planning.deleteScenario(String(s.id)).then(loadSaved)} aria-label="Excluir cenário">
                  <Trash2 className="w-3.5 h-3.5" style={{ color: "var(--ink-3)" }} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
};
