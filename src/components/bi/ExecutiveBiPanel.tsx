import React, { useCallback, useEffect, useState } from "react";
import { Brain, Download, RefreshCw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { financeEcosystemApi, type AiInsight, type BiPayload } from "@/services/financeEcosystem";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";
import { downloadXlsx, downloadPdf } from "@/utils/exportFiles";

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
}

function monthLabel(key: string): string {
  const [y, m] = key.split("-");
  const names = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${names[Math.max(0, Math.min(11, Number(m) - 1))]}/${String(y).slice(2)}`;
}

export const ExecutiveBiPanel: React.FC = () => {
  const { notify } = useApp();
  const [from, setFrom] = useState(isoDaysAgo(180));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<BiPayload | null>(null);
  const [insights, setInsights] = useState<AiInsight[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [bi, ins] = await Promise.all([financeEcosystemApi.bi.get(from, to), financeEcosystemApi.bi.insights()]);
      setData(bi);
      setInsights(ins);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar dashboard executivo.", "bad");
    } finally {
      setLoading(false);
    }
  }, [from, to, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function analyze() {
    setBusy(true);
    try {
      await financeEcosystemApi.bi.analyze(from, to);
      notify("Análise executiva gerada pela IA.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao gerar análise com IA.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const cashflowRows = (data?.cashflow.rows ?? []).map((r) => ({
    Mês: monthLabel(r.month),
    "Entradas confirmadas": (r.confirmed_in_cents / 100).toFixed(2),
    "Saídas confirmadas": (r.confirmed_out_cents / 100).toFixed(2),
    "Entradas projetadas": (r.projected_in_cents / 100).toFixed(2),
    "Saídas projetadas": (r.projected_out_cents / 100).toFixed(2),
    "Resultado confirmado": (r.confirmed_net_cents / 100).toFixed(2),
    "Resultado projetado": (r.projected_net_cents / 100).toFixed(2),
    Acumulado: (r.cumulative_cents / 100).toFixed(2),
    Projeção: r.is_projection ? "Sim" : "Não",
  }));

  return (
    <section className="space-y-4">
      <div className="cf-card p-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="cf-eyebrow">Fase 57 · Inteligência financeira e BI</p>
          <h2 className="font-display text-xl font-bold tracking-tight mt-0.5">Dashboard executivo</h2>
          <p className="text-xs mt-1 max-w-2xl" style={{ color: "var(--ink-2)" }}>
            Faturamento, recebido, pendente, vencido, despesas, resultado, fluxo de caixa projetado, MRR/ARR e
            indicadores calculados sobre os dados reais da empresa. Valores confirmados e projeções são exibidos separadamente.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[11px] space-y-1 block">
            <span style={{ color: "var(--ink-3)" }}>De</span>
            <input type="date" className="cf-input px-2 py-1.5 text-xs" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="text-[11px] space-y-1 block">
            <span style={{ color: "var(--ink-3)" }}>Até</span>
            <input type="date" className="cf-input px-2 py-1.5 text-xs" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <button type="button" disabled={busy} onClick={() => void analyze()} className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60">
            <Brain className="w-3.5 h-3.5" /> Analisar com IA
          </button>
          <button type="button" disabled={busy} onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60">
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="cf-card p-6 h-64 animate-pulse" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Faturamento total" value={formatCurrencyBRL(data.executive.revenue.billed_cents)} />
            <StatCard label="Receita recebida" value={formatCurrencyBRL(data.executive.revenue.received_cents)} tone="good" />
            <StatCard label="Receita pendente" value={formatCurrencyBRL(data.executive.revenue.pending_cents)} tone="warn" />
            <StatCard label="Receita vencida" value={formatCurrencyBRL(data.executive.revenue.overdue_cents)} tone={data.executive.revenue.overdue_cents > 0 ? "bad" : "default"} />
            <StatCard label="Despesas" value={formatCurrencyBRL(data.executive.expenses.total_cents)} />
            <StatCard label="Resultado operacional" value={formatCurrencyBRL(data.executive.result.operational_cents)} tone={data.executive.result.operational_cents >= 0 ? "good" : "bad"} />
            <StatCard label="Contas a receber" value={formatCurrencyBRL(data.executive.receivables_cents)} />
            <StatCard label="Contas a pagar" value={formatCurrencyBRL(data.executive.payables_cents)} />
            <StatCard label="MRR" value={formatCurrencyBRL(data.executive.recurring.mrr_cents)} hint={`${data.executive.recurring.active_contracts} contrato(s) ativo(s)`} />
            <StatCard label="ARR" value={formatCurrencyBRL(data.executive.recurring.arr_cents)} />
            <StatCard label="Ticket médio" value={formatCurrencyBRL(data.executive.indicators.ticket_cents)} />
            <StatCard label="Inadimplência" value={`${data.executive.indicators.delinquency_rate_pct}%`} hint={`${data.executive.indicators.overdue_charges} cobrança(s) vencida(s)`} tone={data.executive.indicators.delinquency_rate_pct > 10 ? "warn" : "default"} />
          </div>

          <div className="cf-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">Fluxo de caixa — histórico e projetado</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => downloadXlsx("fluxo-de-caixa", "Fluxo", cashflowRows)} className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"><Download className="w-3 h-3" /> XLSX</button>
                <button type="button" onClick={() => downloadPdf("fluxo-de-caixa.pdf", "Fluxo de caixa", `${from} a ${to}`, cashflowRows)} className="cf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"><Download className="w-3 h-3" /> PDF</button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    <th className="py-2">Mês</th>
                    <th className="py-2 text-right">Entradas confirmadas</th>
                    <th className="py-2 text-right">Saídas confirmadas</th>
                    <th className="py-2 text-right">Entradas projetadas</th>
                    <th className="py-2 text-right">Saídas projetadas</th>
                    <th className="py-2 text-right">Acumulado</th>
                    <th className="py-2">Tipo</th>
                  </tr>
                </thead>
                <tbody>
                  {data.cashflow.rows.map((r) => (
                    <tr key={r.month} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2">{monthLabel(r.month)}</td>
                      <td className="py-2 text-right font-mono-num" style={{ color: "var(--good)" }}>{formatCurrencyBRL(r.confirmed_in_cents)}</td>
                      <td className="py-2 text-right font-mono-num" style={{ color: "var(--bad)" }}>{formatCurrencyBRL(r.confirmed_out_cents)}</td>
                      <td className="py-2 text-right font-mono-num" style={{ color: "var(--ink-2)" }}>{formatCurrencyBRL(r.projected_in_cents)}</td>
                      <td className="py-2 text-right font-mono-num" style={{ color: "var(--ink-2)" }}>{formatCurrencyBRL(r.projected_out_cents)}</td>
                      <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(r.cumulative_cents)}</td>
                      <td className="py-2">{r.is_projection ? "Projeção" : "Realizado"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="text-[11px] list-disc pl-4 space-y-0.5" style={{ color: "var(--ink-3)" }}>
              {data.cashflow.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="cf-card p-5 space-y-2">
              <p className="text-sm font-semibold">Indicadores de negócio</p>
              <ul className="space-y-2 text-xs">
                {data.indicators.indicators.map((ind) => (
                  <li key={ind.key} className="flex flex-wrap justify-between gap-2 border-b pb-1.5 last:border-b-0" style={{ borderColor: "var(--line)" }}>
                    <span>
                      <strong>{ind.label}</strong>
                      <span className="block text-[11px]" style={{ color: "var(--ink-3)" }}>{ind.formula}</span>
                    </span>
                    <span className="font-mono-num font-semibold">
                      {ind.value_cents !== undefined ? formatCurrencyBRL(ind.value_cents) : ind.value_pct === null || ind.value_pct === undefined ? "—" : `${ind.value_pct}%`}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>{data.indicators.disclaimer}</p>
            </div>

            <div className="cf-card p-5 space-y-2">
              <p className="text-sm font-semibold">Despesas por categoria</p>
              {data.expenses_by_category.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>Sem despesas registradas no período.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {data.expenses_by_category.map((c) => (
                    <li key={c.category} className="flex justify-between gap-2">
                      <span>{c.category}</span>
                      <span className="font-mono-num">{formatCurrencyBRL(c.amount_cents)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="cf-card p-5 space-y-2">
            <p className="text-sm font-semibold">Análises geradas pela IA</p>
            {insights.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Nenhuma análise gerada ainda. Clique em "Analisar com IA" para gerar um resumo executivo com base nos números do período.
              </p>
            ) : (
              <ul className="space-y-2">
                {insights.slice(0, 5).map((ins) => (
                  <li key={ins.id} className="p-3 rounded-lg border text-xs whitespace-pre-wrap" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
                    <p className="text-[11px] mb-1" style={{ color: "var(--ink-3)" }}>
                      {ins.period_start} a {ins.period_end} · {ins.provider}/{ins.model} · {new Date(ins.created_at).toLocaleString("pt-BR")}
                    </p>
                    {ins.summary}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
};
