import React, { useCallback, useEffect, useState } from "react";
import { BellRing, CheckCircle2, Plus, RefreshCw, Target, TrendingDown, TrendingUp } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type GoalIntelRow, type GoalsIntelOverview } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL, formatDateBR, parseCurrencyToCents } from "@/utils/validators";

const ALERT_LABEL: Record<string, string> = {
  at_risk: "Meta em risco",
  achieved: "Meta atingida",
  performance_drop: "Queda de desempenho",
  below_expected: "Abaixo do esperado",
};

const SEVERITY_COLOR: Record<string, string> = {
  info: "var(--info)",
  warn: "var(--warn)",
  critical: "var(--bad)",
};

function fmtValue(goal: GoalIntelRow, value: number): string {
  if (goal.unit === "pct") return `${value}%`;
  return formatCurrencyBRL(Math.round(value));
}

export const GoalsIntelPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<GoalsIntelOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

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
  const [scopeType, setScopeType] = useState("company");
  const [scopeRef, setScopeRef] = useState("");
  const [responsible, setResponsible] = useState("");
  const [threshold, setThreshold] = useState("70");
  const [alertEnabled, setAlertEnabled] = useState(true);
  const [baseline, setBaseline] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.goalsIntel.overview());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar metas.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const kindDef = data?.kinds.find((k) => k.key === kind);

  function resetForm() {
    setEditingId(null);
    setKind("revenue");
    setTitle("");
    setTarget("");
    setTargetPct("");
    setScopeType("company");
    setScopeRef("");
    setResponsible("");
    setThreshold("70");
    setAlertEnabled(true);
    setBaseline("");
  }

  function editGoal(g: GoalIntelRow) {
    setEditingId(g.id);
    setKind(g.kind);
    setTitle(g.title);
    setTarget(g.unit === "cents" ? String((g.target_cents / 100).toFixed(2)).replace(".", ",") : "");
    setTargetPct(g.unit === "pct" ? String(g.target_pct) : "");
    setStart(g.period_start);
    setEnd(g.period_end);
    setScopeType(g.scope_type);
    setScopeRef(g.scope_ref);
    setResponsible(g.responsible_user_id ?? "");
    setThreshold(String(g.alert_threshold_pct));
    setAlertEnabled(g.alert_enabled);
    setBaseline(g.baseline_cents > 0 ? String((g.baseline_cents / 100).toFixed(2)).replace(".", ",") : "");
    setShowForm(true);
  }

  async function saveGoal() {
    setBusy(true);
    try {
      await advancedApi.goalsIntel.save(
        {
          kind,
          title,
          target_cents: parseCurrencyToCents(target),
          target_pct: Number(targetPct.replace(",", ".")) || 0,
          period_start: start,
          period_end: end,
          scope_type: scopeType,
          scope_ref: scopeRef,
          responsible_user_id: responsible || null,
          alert_threshold_pct: Number(threshold) || 70,
          alert_enabled: alertEnabled,
          baseline_cents: parseCurrencyToCents(baseline),
        },
        editingId ?? undefined,
      );
      notify("Meta salva.", "good");
      setShowForm(false);
      resetForm();
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar meta.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function evaluate() {
    setBusy(true);
    try {
      const res = await advancedApi.goalsIntel.evaluate();
      notify(`Avaliação concluída: ${res.evaluated} meta(s), ${res.alerts} novo(s) alerta(s).`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao avaliar metas.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function ack(id: string) {
    try {
      await advancedApi.goalsIntel.ackAlert(id);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao confirmar alerta.", "bad");
    }
  }

  const goals = data?.goals ?? [];
  const active = goals.filter((g) => g.status === "active");
  const achieved = goals.filter((g) => g.achieved);
  const atRisk = active.filter((g) => g.at_risk);
  const openAlerts = (data?.alerts ?? []).filter((a) => !a.acknowledged_at);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Metas ativas" value={String(active.length)} tone="info" />
        <StatCard label="Metas atingidas" value={String(achieved.length)} tone="good" />
        <StatCard label="Metas em risco" value={String(atRisk.length)} tone={atRisk.length > 0 ? "warn" : "default"} />
        <StatCard label="Alertas abertos" value={String(openAlerts.length)} tone={openAlerts.length > 0 ? "bad" : "default"} />
      </div>

      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs max-w-2xl" style={{ color: "var(--ink-2)" }}>
          Metas calculadas exclusivamente a partir dos dados reais de lançamentos, cobranças, contratos e contas a pagar. Nenhuma meta altera lançamentos financeiros.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void evaluate()} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60">
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
            Avaliar agora
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm((v) => !v);
            }}
            className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Nova meta
          </button>
        </div>
      </div>

      {showForm ? (
        <div className="cf-card p-5 space-y-3">
          <p className="text-sm font-semibold flex items-center gap-1.5">
            <Target className="w-4 h-4" />
            {editingId ? "Editar meta" : "Nova meta empresarial"}
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Tipo de meta</span>
              <select value={kind} onChange={(e) => setKind(e.target.value)} className="cf-input px-3 py-2 w-full">
                {(data?.kinds ?? []).map((k) => (
                  <option key={k.key} value={k.key}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Título</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="cf-input px-3 py-2 w-full" placeholder={kindDef?.label ?? "Meta"} />
            </label>
            {kindDef?.unit === "pct" ? (
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Percentual alvo (%)</span>
                <input value={targetPct} onChange={(e) => setTargetPct(e.target.value)} className="cf-input px-3 py-2 w-full" placeholder="10" />
              </label>
            ) : (
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>Valor alvo (R$)</span>
                <input value={target} onChange={(e) => setTarget(e.target.value)} className="cf-input px-3 py-2 w-full" placeholder="50.000,00" />
              </label>
            )}
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Início</span>
              <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="cf-input px-3 py-2 w-full" />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Prazo final</span>
              <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="cf-input px-3 py-2 w-full" />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Escopo</span>
              <select value={scopeType} onChange={(e) => setScopeType(e.target.value)} className="cf-input px-3 py-2 w-full">
                <option value="company">Empresa</option>
                <option value="unit">Unidade</option>
                <option value="department">Departamento</option>
                <option value="period">Período</option>
                <option value="responsible">Responsável</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Referência do escopo</span>
              <input value={scopeRef} onChange={(e) => setScopeRef(e.target.value)} className="cf-input px-3 py-2 w-full" placeholder="Ex.: Filial Centro" />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Responsável</span>
              <select value={responsible} onChange={(e) => setResponsible(e.target.value)} className="cf-input px-3 py-2 w-full">
                <option value="">Sem responsável definido</option>
                {(data?.members ?? []).map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--ink-2)" }}>Alerta quando abaixo de (%)</span>
              <input type="number" min={0} max={100} value={threshold} onChange={(e) => setThreshold(e.target.value)} className="cf-input px-3 py-2 w-full" />
            </label>
            {kind === "recurring_revenue_growth" ? (
              <label className="block space-y-1">
                <span style={{ color: "var(--ink-2)" }}>MRR de referência (R$)</span>
                <input value={baseline} onChange={(e) => setBaseline(e.target.value)} className="cf-input px-3 py-2 w-full" placeholder="Opcional" />
              </label>
            ) : null}
          </div>
          <label className="flex items-center gap-2 text-xs" style={{ color: "var(--ink-2)" }}>
            <input type="checkbox" checked={alertEnabled} onChange={(e) => setAlertEnabled(e.target.checked)} />
            Gerar alertas automáticos para esta meta
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void saveGoal()} className="cf-btn-primary px-3 py-2 text-xs disabled:opacity-60">
              Salvar meta
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="cf-btn-secondary px-3 py-2 text-xs">
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      <div className="cf-card p-5 space-y-3">
        <p className="text-sm font-semibold">Acompanhamento de metas</p>
        {loading ? (
          <div className="h-24 animate-pulse rounded-lg" style={{ backgroundColor: "var(--card-2)" }} />
        ) : goals.length === 0 ? (
          <EmptyState icon={<Target className="w-6 h-6" />} title="Nenhuma meta cadastrada" hint="Crie metas de faturamento, recebimentos, redução de despesas, inadimplência, recuperação, recorrência, rentabilidade ou fluxo de caixa." />
        ) : (
          <div className="space-y-2">
            {goals.map((g) => {
              const barColor = g.achieved ? "var(--good)" : g.at_risk ? "var(--warn)" : "var(--accent)";
              return (
                <div key={g.id} className="rounded-lg p-3 space-y-2" style={{ backgroundColor: "var(--card-2)" }}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold flex items-center gap-1.5">
                        {g.higher_is_better ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                        {g.title || g.label}
                        <span className="font-normal" style={{ color: "var(--ink-3)" }}>
                          · {g.label}
                        </span>
                      </p>
                      <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                        {formatDateBR(g.period_start)} a {formatDateBR(g.period_end)} · {g.days_left} dia(s) restante(s) · escopo {g.scope_type}
                        {g.scope_ref ? ` (${g.scope_ref})` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {g.achieved ? (
                        <span className="text-[11px] font-semibold inline-flex items-center gap-1" style={{ color: "var(--good)" }}>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Atingida
                        </span>
                      ) : g.at_risk ? (
                        <span className="text-[11px] font-semibold" style={{ color: "var(--warn)" }}>
                          Em risco
                        </span>
                      ) : null}
                      <button type="button" onClick={() => editGoal(g)} className="cf-btn-secondary px-2.5 py-1 text-[11px]">
                        Editar
                      </button>
                    </div>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: "var(--line)" }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, g.progress_pct)}%`, backgroundColor: barColor }} />
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]" style={{ color: "var(--ink-2)" }}>
                    <span>
                      Resultado atual: <strong>{fmtValue(g, g.current_value)}</strong>
                    </span>
                    <span>
                      Meta: <strong>{fmtValue(g, g.target_value)}</strong>
                    </span>
                    <span>
                      Alcançado: <strong>{g.progress_pct}%</strong> (esperado no prazo: {g.expected_pct}%)
                    </span>
                    <span>
                      Restante: <strong>{fmtValue(g, g.remaining)}</strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="cf-card p-5 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-1.5">
          <BellRing className="w-4 h-4" />
          Alertas de desempenho
        </p>
        {(data?.alerts ?? []).length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Nenhum alerta gerado. Os alertas são criados quando uma meta fica em risco, é atingida, apresenta queda de desempenho ou fica abaixo do esperado.
          </p>
        ) : (
          <div className="space-y-1.5">
            {(data?.alerts ?? []).map((a) => (
              <div key={a.id} className="rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2" style={{ backgroundColor: "var(--card-2)" }}>
                <div className="min-w-0">
                  <p className="text-xs font-semibold" style={{ color: SEVERITY_COLOR[a.severity] ?? "var(--ink)" }}>
                    {ALERT_LABEL[a.alert_type] ?? a.alert_type}
                  </p>
                  <p className="text-[11px]" style={{ color: "var(--ink-2)" }}>
                    {a.message}
                  </p>
                </div>
                {a.acknowledged_at ? (
                  <span className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                    Confirmado
                  </span>
                ) : (
                  <button type="button" onClick={() => void ack(a.id)} className="cf-btn-secondary px-2.5 py-1 text-[11px]">
                    Confirmar ciência
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
