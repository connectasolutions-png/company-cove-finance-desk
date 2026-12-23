import React, { useCallback, useState } from "react";
import { FileSpreadsheet, FileText, RefreshCw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelReport } from "@/services/advanced";
import { downloadPdf, downloadXlsx } from "@/utils/exportFiles";

const KINDS = [
  { key: "budget_vs_actual", label: "Orçado versus realizado" },
  { key: "cost_center_result", label: "Resultado por centro de custo" },
  { key: "profitability", label: "Rentabilidade" },
  { key: "goals", label: "Metas" },
  { key: "expenses_by_category", label: "Despesas por categoria" },
  { key: "financial_projection", label: "Projeção financeira" },
];

export const PlanningReportsPanel: React.FC = () => {
  const { notify } = useApp();
  const [kind, setKind] = useState("budget_vs_actual");
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 89);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState<IntelReport | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setReport(await advancedApi.planning.report(kind, from, to));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao gerar relatório.", "bad");
    } finally {
      setLoading(false);
    }
  }, [kind, from, to, notify]);

  function exportXlsx() {
    if (!report || report.rows.length === 0) return notify("Gere o relatório antes de exportar.", "warn");
    downloadXlsx(`planejamento-${report.kind}.xlsx`, report.title.slice(0, 28), report.rows);
  }

  function exportPdf() {
    if (!report || report.rows.length === 0) return notify("Gere o relatório antes de exportar.", "warn");
    downloadPdf(
      `planejamento-${report.kind}.pdf`,
      report.title,
      `${report.period.from} a ${report.period.to} — ${report.summary}`,
      report.rows,
    );
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="cf-card p-4 flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span style={{ color: "var(--ink-2)" }}>Relatório</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="cf-input px-2 py-1.5 block">
            {KINDS.map((k) => (
              <option key={k.key} value={k.key}>{k.label}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span style={{ color: "var(--ink-2)" }}>De</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="cf-input px-2 py-1.5 block" />
        </label>
        <label className="space-y-1">
          <span style={{ color: "var(--ink-2)" }}>Até</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="cf-input px-2 py-1.5 block" />
        </label>
        <button type="button" onClick={() => void load()} disabled={loading} className="cf-btn-primary px-3 py-2 inline-flex items-center gap-1.5 disabled:opacity-50">
          <RefreshCw className="w-3.5 h-3.5" /> {loading ? "Gerando..." : "Gerar relatório"}
        </button>
        <button type="button" onClick={exportPdf} className="cf-btn-secondary px-3 py-2 inline-flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5" /> PDF
        </button>
        <button type="button" onClick={exportXlsx} className="cf-btn-secondary px-3 py-2 inline-flex items-center gap-1.5">
          <FileSpreadsheet className="w-3.5 h-3.5" /> XLSX
        </button>
      </div>

      {report ? (
        <section className="cf-card p-5 space-y-3">
          <div>
            <h2 className="font-display text-base font-bold">{report.title}</h2>
            <p style={{ color: "var(--ink-2)" }}>{report.summary}</p>
            <p style={{ color: "var(--ink-3)" }}>
              Período: {report.period.from} a {report.period.to} · Gerado em {new Date(report.generated_at).toLocaleString("pt-BR")}
            </p>
          </div>
          {report.sections.map((s, i) => (
            <div key={i} className="space-y-1">
              <p className="font-semibold">{s.heading}</p>
              <ul className="space-y-1" style={{ color: "var(--ink-2)" }}>
                {s.lines.map((l, j) => <li key={j}>• {l}</li>)}
              </ul>
            </div>
          ))}
          {report.rows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    {report.columns.map((c) => <th key={c} className="py-2 pr-3">{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((r, i) => (
                    <tr key={i} className="border-b" style={{ borderColor: "var(--line)" }}>
                      {report.columns.map((c) => <td key={c} className="py-2 pr-3">{String(r[c] ?? "—")}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p style={{ color: "var(--ink-3)" }}>Sem linhas para o período selecionado.</p>
          )}
        </section>
      ) : (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>
          Escolha um relatório e clique em “Gerar relatório”.
        </div>
      )}
    </div>
  );
};
