import React, { useCallback, useEffect, useState } from "react";
import { FileSpreadsheet, FileText, RefreshCw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelReport } from "@/services/advanced";
import { downloadPdf, downloadXlsx } from "@/utils/exportFiles";

const KINDS = [
  { key: "monthly_summary", label: "Resumo financeiro mensal" },
  { key: "delinquency", label: "Análise de inadimplência" },
  { key: "revenue_expenses", label: "Evolução de receitas e despesas" },
  { key: "clients", label: "Análise de clientes" },
  { key: "cash_forecast", label: "Previsão de caixa" },
  { key: "period_comparison", label: "Comparação de períodos" },
];

export const ReportsPanel: React.FC = () => {
  const { notify } = useApp();
  const [kind, setKind] = useState("monthly_summary");
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState<IntelReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [natural, setNatural] = useState("");

  function pickFromNaturalLanguage() {
    const q = natural
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "");
    const detected = /(inadimpl|vencid|atras)/.test(q)
      ? "delinquency"
      : /(previs|caixa|30|60|90)/.test(q)
        ? "cash_forecast"
        : /(cliente)/.test(q)
          ? "clients"
          : /(compar|periodo anterior|versus|vs)/.test(q)
            ? "period_comparison"
            : /(despesa|receita|evolu)/.test(q)
              ? "revenue_expenses"
              : "monthly_summary";
    setKind(detected);
    notify(`Relatório selecionado: ${KINDS.find((k) => k.key === detected)?.label ?? detected}`, "info");
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setReport(await advancedApi.intelligence.report(kind, from, to));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao gerar relatório.", "bad");
    } finally {
      setLoading(false);
    }
  }, [kind, from, to, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  function exportXlsx() {
    if (!report) return;
    downloadXlsx(`relatorio-${report.kind}`, report.title, report.rows);
  }

  function exportPdf() {
    if (!report) return;
    const subtitle = `Período: ${report.period.from} a ${report.period.to} — ${report.summary}`;
    downloadPdf(`relatorio-${report.kind}`, report.title, subtitle, report.rows);
  }

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-end gap-2 text-xs">
        <label className="space-y-1 flex-1 min-w-[240px]">
          <span style={{ color: "var(--ink-2)" }}>Pedir relatório em linguagem natural</span>
          <input
            value={natural}
            onChange={(e) => setNatural(e.target.value)}
            placeholder="Ex.: Quero a análise de inadimplência dos últimos 30 dias"
            className="cf-input px-2 py-1.5 block w-full"
          />
        </label>
        <button type="button" onClick={pickFromNaturalLanguage} className="cf-btn-primary px-3 py-2">
          Interpretar pedido
        </button>
      </div>

      <div className="cf-card p-4 flex flex-wrap items-end gap-3 text-xs">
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
        <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 inline-flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Gerar
        </button>
        <button type="button" onClick={exportPdf} disabled={!report} className="cf-btn-secondary px-3 py-2 inline-flex items-center gap-1.5 disabled:opacity-50">
          <FileText className="w-3.5 h-3.5" /> PDF
        </button>
        <button type="button" onClick={exportXlsx} disabled={!report} className="cf-btn-secondary px-3 py-2 inline-flex items-center gap-1.5 disabled:opacity-50">
          <FileSpreadsheet className="w-3.5 h-3.5" /> XLSX
        </button>
      </div>

      {loading ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Gerando relatório...</div>
      ) : !report ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Selecione um relatório e clique em Gerar.</div>
      ) : (
        <section className="cf-card p-5 space-y-3">
          <h2 className="font-display text-base font-bold">{report.title}</h2>
          <p className="text-xs" style={{ color: "var(--ink-2)" }}>{report.summary}</p>
          {report.sections.map((s) => (
            <div key={s.heading} className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              <p className="font-semibold" style={{ color: "var(--ink-2)" }}>{s.heading}</p>
              <ul className="list-disc pl-4 space-y-0.5">
                {s.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          ))}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                  {report.columns.map((c) => (
                    <th key={c} className="py-2 pr-3">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r, i) => (
                  <tr key={i} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                    {report.columns.map((c) => (
                      <td key={c} className="py-2 pr-3">{String(r[c] ?? "")}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
