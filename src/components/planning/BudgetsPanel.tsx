import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Copy, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type PlanningBudgetsPayload } from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL, parseCurrencyToCents } from "@/utils/validators";

interface DraftLine {
  kind: "income" | "expense";
  category: string;
  cost_center_id: string;
  planned: string;
  alert_pct: string;
}

const EMPTY_LINE: DraftLine = {
  kind: "expense",
  category: "",
  cost_center_id: "",
  planned: "",
  alert_pct: "90",
};

export const BudgetsPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<PlanningBudgetsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [periodType, setPeriodType] = useState<"monthly" | "annual">("monthly");
  const [periodStart, setPeriodStart] = useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
  const [lines, setLines] = useState<DraftLine[]>([{ ...EMPTY_LINE }]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    async (budgetId?: string) => {
      setLoading(true);
      try {
        const res = await advancedApi.planning.budgets(budgetId || selectedId || undefined);
        setData(res);
        if (res.selected_budget_id) setSelectedId(res.selected_budget_id);
      } catch (err) {
        notify(err instanceof Error ? err.message : "Erro ao carregar orçamentos.", "bad");
      } finally {
        setLoading(false);
      }
    },
    [notify, selectedId],
  );

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreate() {
    if (name.trim().length < 2) {
      notify("Informe o nome do orçamento.", "warn");
      return;
    }
    setSaving(true);
    try {
      const payloadLines = lines
        .filter((l) => l.category.trim().length > 0)
        .map((l) => ({
          kind: l.kind,
          category: l.category.trim(),
          cost_center_id: l.cost_center_id || null,
          planned_cents: parseCurrencyToCents(l.planned),
          alert_pct: Number(l.alert_pct) || 90,
        }));
      await advancedApi.planning.createBudget({
        name: name.trim(),
        period_type: periodType,
        period_start: periodStart,
        lines: payloadLines,
      });
      notify("Orçamento criado com sucesso.", "good");
      setCreating(false);
      setName("");
      setLines([{ ...EMPTY_LINE }]);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar orçamento.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicate(id: string) {
    try {
      await advancedApi.planning.duplicateBudget(id);
      notify("Orçamento duplicado como nova versão.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao duplicar.", "bad");
    }
  }

  async function handleClose(id: string) {
    try {
      await advancedApi.planning.closeBudget(id);
      notify("Orçamento encerrado.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao encerrar.", "bad");
    }
  }

  async function handleDelete(id: string) {
    try {
      await advancedApi.planning.deleteBudget(id);
      notify("Orçamento excluído.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao excluir.", "bad");
    }
  }

  if (loading && !data) {
    return <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Carregando orçamentos...</div>;
  }

  const cmp = data?.comparison ?? null;
  const costCenters = data?.cost_centers ?? [];

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-end gap-2 text-xs">
        <label className="space-y-1 flex-1 min-w-[200px]">
          <span style={{ color: "var(--ink-2)" }}>Orçamento</span>
          <select
            value={selectedId}
            onChange={(e) => {
              setSelectedId(e.target.value);
              void load(e.target.value);
            }}
            className="cf-input px-2 py-1.5 block w-full"
          >
            {(data?.budgets ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} · v{b.version} · {b.status === "active" ? "Ativo" : b.status === "closed" ? "Encerrado" : "Rascunho"}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setCreating((v) => !v)} className="cf-btn-primary px-3 py-2 inline-flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5" /> Novo orçamento
        </button>
        <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 inline-flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Atualizar
        </button>
      </div>

      {creating ? (
        <section className="cf-card p-4 space-y-3 text-xs">
          <h2 className="font-display text-base font-bold">Criar orçamento</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Nome</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Orçamento 2026" className="cf-input px-2 py-1.5 block w-full" />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Tipo</span>
              <select value={periodType} onChange={(e) => setPeriodType(e.target.value as "monthly" | "annual")} className="cf-input px-2 py-1.5 block w-full">
                <option value="monthly">Mensal</option>
                <option value="annual">Anual</option>
              </select>
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Início do período</span>
              <input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} className="cf-input px-2 py-1.5 block w-full" />
            </label>
          </div>
          <div className="space-y-2">
            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-2 md:grid-cols-5 gap-2 items-end">
                <select
                  value={line.kind}
                  onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, kind: e.target.value as "income" | "expense" } : l)))}
                  className="cf-input px-2 py-1.5"
                >
                  <option value="expense">Despesa</option>
                  <option value="income">Receita</option>
                </select>
                <input
                  value={line.category}
                  onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, category: e.target.value } : l)))}
                  placeholder="Categoria"
                  className="cf-input px-2 py-1.5"
                />
                <select
                  value={line.cost_center_id}
                  onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, cost_center_id: e.target.value } : l)))}
                  className="cf-input px-2 py-1.5"
                >
                  <option value="">Todos os centros</option>
                  {costCenters.map((cc) => (
                    <option key={cc.id} value={cc.id}>{cc.name}</option>
                  ))}
                </select>
                <input
                  value={line.planned}
                  onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, planned: e.target.value } : l)))}
                  placeholder="Valor previsto (R$)"
                  className="cf-input px-2 py-1.5"
                />
                <div className="flex gap-1">
                  <input
                    value={line.alert_pct}
                    onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, alert_pct: e.target.value } : l)))}
                    placeholder="Alerta %"
                    className="cf-input px-2 py-1.5 w-20"
                  />
                  <button type="button" onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))} className="cf-btn-secondary px-2 py-1.5" aria-label="Remover linha">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            <button type="button" onClick={() => setLines((prev) => [...prev, { ...EMPTY_LINE }])} className="cf-btn-secondary px-3 py-1.5 inline-flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" /> Adicionar linha
            </button>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void handleCreate()} disabled={saving} className="cf-btn-primary px-3 py-2 disabled:opacity-50">
              {saving ? "Salvando..." : "Salvar orçamento"}
            </button>
            <button type="button" onClick={() => setCreating(false)} className="cf-btn-secondary px-3 py-2">Cancelar</button>
          </div>
        </section>
      ) : null}

      {cmp ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Receita orçada" value={formatCurrencyBRL(cmp.totals.planned_income_cents)} hint={`Realizado: ${formatCurrencyBRL(cmp.totals.actual_income_cents)}`} tone="info" />
            <StatCard label="Despesa orçada" value={formatCurrencyBRL(cmp.totals.planned_expense_cents)} hint={`Realizado: ${formatCurrencyBRL(cmp.totals.actual_expense_cents)}`} tone="warn" />
            <StatCard label="Resultado orçado" value={formatCurrencyBRL(cmp.totals.planned_result_cents)} hint={`Realizado: ${formatCurrencyBRL(cmp.totals.actual_result_cents)}`} tone={cmp.totals.actual_result_cents >= 0 ? "good" : "bad"} />
            <StatCard label="Alertas de orçamento" value={`${cmp.totals.over_budget_count} estouro(s)`} hint={`${cmp.totals.warning_count} em atenção`} tone={cmp.totals.over_budget_count > 0 ? "bad" : "good"} />
          </div>

          {cmp.alerts.length > 0 ? (
            <section className="cf-card p-4 space-y-2">
              <h2 className="font-display text-sm font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" style={{ color: "var(--warn)" }} /> Alertas de estouro
              </h2>
              <ul className="text-xs space-y-1" style={{ color: "var(--ink-2)" }}>
                {cmp.alerts.map((a, i) => (
                  <li key={i}>
                    {a.kind === "income" ? "Receita" : "Despesa"} · <strong>{a.category}</strong> ({a.cost_center_name}) — {a.usage_pct}% do orçado
                    {a.over_cents > 0 ? ` · estouro de ${formatCurrencyBRL(a.over_cents)}` : ""}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="cf-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold">Orçado versus realizado</h2>
              <div className="flex gap-2">
                {data?.selected_budget_id ? (
                  <>
                    <button type="button" onClick={() => void handleDuplicate(data.selected_budget_id!)} className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1">
                      <Copy className="w-3.5 h-3.5" /> Duplicar
                    </button>
                    <button type="button" onClick={() => void handleClose(data.selected_budget_id!)} className="cf-btn-secondary px-2.5 py-1.5 text-xs">Encerrar</button>
                    <button type="button" onClick={() => void handleDelete(data.selected_budget_id!)} className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1">
                      <Trash2 className="w-3.5 h-3.5" /> Excluir
                    </button>
                  </>
                ) : null}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    <th className="py-2 pr-3">Tipo</th>
                    <th className="py-2 pr-3">Categoria</th>
                    <th className="py-2 pr-3">Centro de custo</th>
                    <th className="py-2 pr-3 text-right">Orçado</th>
                    <th className="py-2 pr-3 text-right">Realizado</th>
                    <th className="py-2 pr-3 text-right">Variação</th>
                    <th className="py-2 pr-3 text-right">Uso</th>
                    <th className="py-2">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {cmp.lines.map((l, i) => (
                    <tr key={i} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 pr-3">{l.kind === "income" ? "Receita" : "Despesa"}</td>
                      <td className="py-2 pr-3">{l.category}</td>
                      <td className="py-2 pr-3">{l.cost_center_name}</td>
                      <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(l.planned_cents)}</td>
                      <td className="py-2 pr-3 text-right font-mono-num">{formatCurrencyBRL(l.actual_cents)}</td>
                      <td className="py-2 pr-3 text-right font-mono-num" style={{ color: l.variance_cents >= 0 ? "var(--good)" : "var(--bad)" }}>
                        {formatCurrencyBRL(l.variance_cents)}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono-num">{l.usage_pct === null ? "—" : `${l.usage_pct}%`}</td>
                      <td className="py-2">
                        <span style={{ color: l.status === "over" ? "var(--bad)" : l.status === "warning" ? "var(--warn)" : "var(--good)" }}>
                          {l.status === "over" ? "Estouro" : l.status === "warning" ? "Atenção" : "OK"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>
          Nenhum orçamento cadastrado. Crie o primeiro planejamento para comparar orçado versus realizado.
        </div>
      )}
    </div>
  );
};
