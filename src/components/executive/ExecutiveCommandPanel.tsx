import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Building2, Download, RefreshCw, Settings2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type ExecutiveCommandPayload } from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const PERIODS = [
  { key: "today", label: "Hoje" },
  { key: "week", label: "Semana" },
  { key: "month", label: "Mês atual" },
  { key: "prev_month", label: "Mês anterior" },
  { key: "quarter", label: "Trimestre" },
  { key: "year", label: "Ano" },
] as const;

const INDICATOR_LABELS: Record<string, string> = {
  balance: "Saldo disponível",
  receivable: "Total a receber",
  payable: "Total a pagar",
  received: "Recebimentos realizados",
  expenses: "Despesas realizadas",
  delinquency: "Inadimplência",
  cashflow: "Fluxo de caixa",
  result: "Resultado financeiro",
  revenue_growth: "Crescimento de receitas",
  operational_costs: "Custos operacionais",
  fees: "Tarifas e taxas",
  pending_payments: "Pagamentos pendentes",
};

function csvEscape(v: string): string {
  return `"${v.replace(/"/g, '""')}"`;
}

export function ExecutiveCommandPanel() {
  const { notify } = useApp();
  const [period, setPeriod] = useState<string>("month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<ExecutiveCommandPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [visible, setVisible] = useState<string[]>([]);
  const [showConfig, setShowConfig] = useState(false);
  const [consolidated, setConsolidated] = useState<{ companies: Array<Record<string, unknown>>; totals: Record<string, number> | null } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await advancedApi.executiveCommand.get(
        period === "custom" ? { period, from, to } : { period },
      );
      setData(res);
      try {
        const pref = await advancedApi.executiveCommand.preferences();
        setVisible(pref.visible_indicators);
      } catch {
        setVisible(Object.keys(INDICATOR_LABELS));
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar centro de comando.", "bad");
    } finally {
      setLoading(false);
    }
  }, [period, from, to, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadConsolidated() {
    try {
      const res = await advancedApi.executiveCommand.consolidated(period === "custom" ? { period, from, to } : { period });
      setConsolidated({ companies: res.companies, totals: res.totals });
    } catch (err) {
      notify(err instanceof Error ? err.message : "Visão consolidada indisponível.", "warn");
    }
  }

  async function savePreferences(next: string[]) {
    setVisible(next);
    try {
      await advancedApi.executiveCommand.savePreferences({ visible_indicators: next, default_period: period });
    } catch {
      // preferência local permanece aplicada na sessão
    }
  }

  function exportCsv() {
    if (!data) return;
    const lines = ["Indicador;Valor atual;Período anterior;Variação (%)"];
    for (const [key, val] of Object.entries(data.indicators)) {
      const cur = val.value_cents !== undefined ? (val.value_cents / 100).toFixed(2) : val.value_pct !== undefined && val.value_pct !== null ? String(val.value_pct) : "";
      const prev = val.previous_cents !== undefined ? (val.previous_cents / 100).toFixed(2) : "";
      const chg = val.change_pct !== undefined && val.change_pct !== null ? String(val.change_pct) : "";
      lines.push([csvEscape(INDICATOR_LABELS[key] ?? key), csvEscape(cur), csvEscape(prev), csvEscape(chg)].join(";"));
    }
    const blob = new Blob([`﻿${lines.join("\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `centro-comando-${data.period.from}-a-${data.period.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading && !data) return <div className="cf-card p-6 h-64 animate-pulse" />;
  if (!data) return <p className="cf-card p-6 text-sm">Não foi possível carregar o centro de comando.</p>;

  const shown = visible.length > 0 ? visible : Object.keys(INDICATOR_LABELS);

  return (
    <div className="space-y-4">
      <div className="cf-card p-2 flex flex-wrap items-center gap-1.5">
        {PERIODS.map((p) => (
          <button key={p.key} type="button" onClick={() => setPeriod(p.key)} className={period === p.key ? "cf-btn-primary px-3 py-1.5 text-xs" : "cf-btn-secondary px-3 py-1.5 text-xs"}>
            {p.label}
          </button>
        ))}
        <button type="button" onClick={() => setPeriod("custom")} className={period === "custom" ? "cf-btn-primary px-3 py-1.5 text-xs" : "cf-btn-secondary px-3 py-1.5 text-xs"}>
          Personalizado
        </button>
        {period === "custom" ? (
          <>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="cf-input px-2 py-1 text-xs" />
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="cf-input px-2 py-1 text-xs" />
          </>
        ) : null}
        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={() => setShowConfig((v) => !v)} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
            <Settings2 className="w-3.5 h-3.5" /> Indicadores
          </button>
          <button type="button" onClick={exportCsv} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </div>
      </div>

      {showConfig ? (
        <section className="cf-card p-4 space-y-2">
          <p className="text-xs font-semibold">Indicadores visíveis</p>
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(INDICATOR_LABELS).map(([key, label]) => {
              const on = shown.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => void savePreferences(on ? shown.filter((k) => k !== key) : [...shown, key])}
                  className={on ? "cf-btn-primary px-2.5 py-1 text-[11px]" : "cf-btn-secondary px-2.5 py-1 text-[11px]"}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {shown.map((key) => {
          const val = data.indicators[key];
          if (!val) return null;
          const isPct = val.value_pct !== undefined;
          const value = isPct
            ? val.value_pct === null || val.value_pct === undefined
              ? "—"
              : `${val.value_pct > 0 ? "+" : ""}${val.value_pct.toFixed(1)}%`
            : formatCurrencyBRL(val.value_cents ?? 0);
          const hint = val.change_pct !== undefined && val.change_pct !== null ? `Variação: ${val.change_pct > 0 ? "+" : ""}${val.change_pct.toFixed(1)}%` : undefined;
          const tone = key === "delinquency" || key === "payable" ? "warn" : key === "balance" || key === "result" ? ((val.value_cents ?? 0) < 0 ? "bad" : "good") : "default";
          return <StatCard key={key} label={INDICATOR_LABELS[key] ?? key} value={value} hint={hint} tone={tone} />;
        })}
      </div>

      {data.alerts.length > 0 ? (
        <section className="cf-card p-5 space-y-2">
          <h2 className="font-display text-base font-bold flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> Alertas executivos</h2>
          <ul className="space-y-2 text-xs">
            {data.alerts.map((a) => (
              <li key={a.title} className="p-2.5 rounded-lg border" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
                <p className="font-semibold" style={{ color: a.severity === "critical" ? "var(--bad)" : a.severity === "warn" ? "var(--warn)" : "var(--info)" }}>{a.title}</p>
                <p style={{ color: "var(--ink-2)" }}>{a.detail}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="cf-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold flex items-center gap-2"><Building2 className="w-4 h-4" /> Visão consolidada multiempresa</h2>
          <button type="button" onClick={() => void loadConsolidated()} className="cf-btn-secondary px-3 py-1.5 text-xs">
            Carregar consolidação
          </button>
        </div>
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          Exclusiva do proprietário White Label. Cada valor mantém a empresa de origem identificada.
        </p>
        {consolidated ? (
          consolidated.companies.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhuma empresa vinculada.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr style={{ color: "var(--ink-3)" }}>
                    <th className="text-left py-1.5">Empresa</th>
                    <th className="text-right py-1.5">Recebido</th>
                    <th className="text-right py-1.5">Despesas</th>
                    <th className="text-right py-1.5">A receber</th>
                    <th className="text-right py-1.5">Inadimplência</th>
                  </tr>
                </thead>
                <tbody>
                  {consolidated.companies.map((c) => (
                    <tr key={String(c["workspace_id"])} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="py-1.5">{String(c["name"] ?? "Empresa")}</td>
                      <td className="py-1.5 text-right font-mono-num">{formatCurrencyBRL(Number(c["received_cents"] ?? 0))}</td>
                      <td className="py-1.5 text-right font-mono-num">{formatCurrencyBRL(Number(c["expenses_cents"] ?? 0))}</td>
                      <td className="py-1.5 text-right font-mono-num">{formatCurrencyBRL(Number(c["receivable_cents"] ?? 0))}</td>
                      <td className="py-1.5 text-right font-mono-num">{formatCurrencyBRL(Number(c["delinquency_cents"] ?? 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </section>
    </div>
  );
}
