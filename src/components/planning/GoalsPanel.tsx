import React, { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type PlanningGoalsPayload } from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL, parseCurrencyToCents } from "@/utils/validators";

export const GoalsPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<PlanningGoalsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState("revenue");
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("");
  const [targetPct, setTargetPct] = useState("");
  const [start, setStart] = useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
  const [end, setEnd] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.planning.goals());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar metas.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createGoal() {
    try {
      await advancedApi.planning.createGoal({
        kind,
        title: title.trim() || undefined,
        target_cents: parseCurrencyToCents(target),
        target_pct: Number(targetPct) || 0,
        period_start: start,
        period_end: end,
      });
      setTitle("");
      setTarget("");
      setTargetPct("");
      notify("Meta criada.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar meta.", "bad");
    }
  }

  const goals = data?.goals ?? [];
  const active = goals.filter((g) => g.status === "active");
  const achieved = goals.filter((g) => g.achieved).length;

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Metas ativas" value={String(active.length)} tone="info" />
        <StatCard label="Metas atingidas" value={String(achieved)} tone="good" />
        <StatCard label="Total de metas" value={String(goals.length)} />
        <StatCard label="Atualizado em" value={new Date().toLocaleDateString("pt-BR")} />
      </div>

      <section className="cf-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold">Nova meta financeira</h2>
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-2.5 py-1.5 inline-flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> Atualizar
          </button>
        </div>
        <div className="flex flex-wrap gap-2 items-end">
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="cf-input px-2 py-1.5">
            {(data?.kinds ?? []).map((k) => (
              <option key={k.key} value={k.key}>{k.label}</option>
            ))}
          </select>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título (opcional)" className="cf-input px-2 py-1.5" />
          {kind === "delinquency_reduction" ? (
            <input value={targetPct} onChange={(e) => setTargetPct(e.target.value)} placeholder="Meta (%)" className="cf-input px-2 py-1.5 w-24" />
          ) : (
            <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Valor alvo (R$)" className="cf-input px-2 py-1.5" />
          )}
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="cf-input px-2 py-1.5" />
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="cf-input px-2 py-1.5" />
          <button type="button" onClick={() => void createGoal()} className="cf-btn-primary px-3 py-1.5 inline-flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" /> Criar meta
          </button>
        </div>
      </section>

      {loading ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Carregando metas...</div>
      ) : goals.length === 0 ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Nenhuma meta cadastrada.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {goals.map((g) => (
            <div key={g.id} className="cf-card p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{g.title || g.label}</p>
                  <p style={{ color: "var(--ink-3)" }}>{g.label} · {g.period_start} a {g.period_end}</p>
                </div>
                <button type="button" onClick={() => void advancedApi.planning.deleteGoal(g.id).then(load)} aria-label="Excluir meta">
                  <Trash2 className="w-3.5 h-3.5" style={{ color: "var(--ink-3)" }} />
                </button>
              </div>
              <div className="h-2 rounded-full overflow-hidden" style={{ background: "var(--line)" }}>
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, g.progress_pct)}%`,
                    background: g.achieved ? "var(--good)" : g.progress_pct >= 70 ? "var(--info)" : "var(--warn)",
                  }}
                />
              </div>
              <div className="flex justify-between" style={{ color: "var(--ink-2)" }}>
                <span>
                  {g.unit === "pct" ? `${g.current_value}%` : formatCurrencyBRL(g.current_value)} de{" "}
                  {g.unit === "pct" ? `${g.target_value}%` : formatCurrencyBRL(g.target_value)}
                </span>
                <span>{g.progress_pct}%</span>
              </div>
              <p style={{ color: "var(--ink-3)" }}>
                {g.achieved ? "Meta atingida" : `Faltam ${g.days_left} dia(s) · diferença ${g.unit === "pct" ? `${g.remaining}%` : formatCurrencyBRL(g.remaining)}`}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
