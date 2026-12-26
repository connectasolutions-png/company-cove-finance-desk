import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Brain, RefreshCw, Send, TrendingDown, TrendingUp } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type PredictivePayload } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const SUGGESTIONS = [
  "Qual será meu saldo estimado no próximo mês?",
  "Quais clientes apresentam maior risco de atraso?",
  "Quais despesas aumentaram?",
  "Quanto tenho para receber?",
  "Qual foi meu desempenho financeiro?",
  "Quais são os principais riscos financeiros?",
  "Como está a evolução do fluxo de caixa?",
];

function pct(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
}

export function PredictivePanel() {
  const { notify } = useApp();
  const [data, setData] = useState<PredictivePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<{ answer: string; criteria: string; ai_answer: string | null; insufficient_data: boolean } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.predictive.get());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar inteligência preditiva.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function ask(text: string) {
    const q = text.trim();
    if (q.length < 5) {
      notify("Descreva a pergunta sobre seus dados financeiros.", "warn");
      return;
    }
    setAsking(true);
    try {
      const res = await advancedApi.predictive.ask(q);
      setAnswer({ answer: res.answer, criteria: res.criteria, ai_answer: res.ai_answer, insufficient_data: res.insufficient_data });
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao responder pergunta.", "bad");
    } finally {
      setAsking(false);
    }
  }

  if (loading && !data) return <div className="cf-card p-6 h-64 animate-pulse" />;
  if (!data) return <EmptyState title="Não foi possível carregar a inteligência preditiva." />;

  const h30 = data.forecast.horizons.find((h) => h.days === 30) ?? data.forecast.horizons[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          Projeções calculadas sobre dados persistidos da empresa. Confiança: <strong>{data.forecast.confidence}</strong> — {data.forecast.confidence_reason}
        </p>
        <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
        </button>
      </div>

      {!data.sufficient_data ? (
        <p className="cf-card p-4 text-xs" style={{ color: "var(--warn)" }}>
          Dados insuficientes para projeções confiáveis. Cadastre cobranças, contas a pagar e lançamentos para melhorar a precisão.
        </p>
      ) : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Saldo realizado" value={formatCurrencyBRL(data.current_balance_cents)} />
        <StatCard
          label="Saldo projetado 30d (provável)"
          value={formatCurrencyBRL((h30?.scenarios.probable.projected_balance_cents ?? 0))}
          tone={(h30?.scenarios.probable.projected_balance_cents ?? 0) < 0 ? "bad" : "good"}
        />
        <StatCard label="Inadimplência" value={`${data.delinquency.delinquency_rate_pct}%`} hint={`${data.delinquency.overdue_count} cobranças vencidas`} tone={data.delinquency.delinquency_rate_pct > 15 ? "bad" : "default"} />
        <StatCard
          label="Receitas vs mês anterior"
          value={pct(data.comparison.income.change_pct)}
          tone={(data.comparison.income.change_pct ?? 0) < 0 ? "bad" : "good"}
          hint={data.comparison.revenue_decline ? "Redução identificada" : "Sem redução relevante"}
        />
      </div>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-base font-bold">Projeção de fluxo de caixa</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ color: "var(--ink-3)" }}>
                <th className="text-left py-1.5">Horizonte</th>
                <th className="text-right py-1.5">Conservador</th>
                <th className="text-right py-1.5">Provável</th>
                <th className="text-right py-1.5">Otimista</th>
                <th className="text-right py-1.5">Em risco</th>
              </tr>
            </thead>
            <tbody>
              {data.short_horizons.map((h) => (
                <tr key={`short-${h.days}`} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-1.5">{h.days} dias (até {h.to})</td>
                  <td className="text-right font-mono-num" colSpan={3}>
                    {formatCurrencyBRL(h.projected_balance_cents)}
                  </td>
                  <td className="text-right font-mono-num">{formatCurrencyBRL(h.outflow_cents)}</td>
                </tr>
              ))}
              {data.forecast.horizons.map((h) => (
                <tr key={h.days} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-1.5">{h.days} dias (até {h.to})</td>
                  <td className="text-right font-mono-num">{formatCurrencyBRL(h.scenarios.conservative.projected_balance_cents)}</td>
                  <td className="text-right font-mono-num">{formatCurrencyBRL(h.scenarios.probable.projected_balance_cents)}</td>
                  <td className="text-right font-mono-num">{formatCurrencyBRL(h.scenarios.optimistic.projected_balance_cents)}</td>
                  <td className="text-right font-mono-num">{formatCurrencyBRL(h.at_risk_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>{data.forecast.disclaimer}</p>
      </section>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className="cf-card p-5 space-y-2">
          <h2 className="font-display text-base font-bold">Sazonalidade (12 meses)</h2>
          <div className="space-y-1 text-xs">
            {data.seasonality.map((m) => (
              <div key={m.month} className="flex items-center justify-between gap-2">
                <span className="w-14" style={{ color: "var(--ink-3)" }}>{m.label}</span>
                <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: "var(--card-3)" }}>
                  <div
                    className="h-full"
                    style={{
                      width: `${Math.min(100, Math.abs(m.net_cents) / Math.max(1, ...data.seasonality.map((s) => Math.abs(s.net_cents))) * 100)}%`,
                      backgroundColor: m.net_cents >= 0 ? "var(--good)" : "var(--bad)",
                    }}
                  />
                </div>
                <span className="w-24 text-right font-mono-num">{formatCurrencyBRL(m.net_cents)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="cf-card p-5 space-y-2">
          <h2 className="font-display text-base font-bold">Despesas recorrentes</h2>
          {data.recurring_expenses.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhuma despesa recorrente cadastrada.</p>
          ) : (
            <ul className="space-y-1 text-xs">
              {data.recurring_expenses.slice(0, 8).map((r) => (
                <li key={`${r.description}-${r.category}`} className="flex justify-between gap-2">
                  <span className="truncate">{r.description} <span style={{ color: "var(--ink-3)" }}>({r.recurrence})</span></span>
                  <span className="font-mono-num">{formatCurrencyBRL(r.amount_cents)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className="cf-card p-5 space-y-2">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> Alertas de risco financeiro
          </h2>
          {data.alerts.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhum risco relevante identificado no período.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {data.alerts.map((a) => (
                <li key={a.title} className="p-2.5 rounded-lg border" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
                  <p className="font-semibold" style={{ color: a.severity === "critical" ? "var(--bad)" : a.severity === "warn" ? "var(--warn)" : "var(--info)" }}>{a.title}</p>
                  <p style={{ color: "var(--ink-2)" }}>{a.detail}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="cf-card p-5 space-y-2">
          <h2 className="font-display text-base font-bold">Clientes com maior risco</h2>
          {data.top_risks.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhum cliente em risco elevado.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {data.top_risks.map((r) => (
                <li key={r.client_id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{r.client_name}</span>
                  <span className="flex items-center gap-2">
                    <span style={{ color: r.level === "high" ? "var(--bad)" : "var(--warn)" }}>{r.level_label}</span>
                    <span className="font-mono-num">{formatCurrencyBRL(r.overdue_cents)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-base font-bold flex items-center gap-2">
          <Brain className="w-4 h-4" /> Pergunte sobre seus dados financeiros
        </h2>
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => { setQuestion(s); void ask(s); }} className="cf-btn-secondary px-2.5 py-1 text-[11px]">
              {s}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(question);
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ex.: Qual será meu saldo estimado no próximo mês?"
            className="cf-input flex-1 min-w-[220px] px-3 py-2 text-xs"
            maxLength={400}
          />
          <button type="submit" disabled={asking} className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60">
            <Send className="w-3.5 h-3.5" /> {asking ? "Analisando…" : "Perguntar"}
          </button>
        </form>
        {answer ? (
          <div className="p-3 rounded-xl border text-xs space-y-2" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
            {answer.insufficient_data ? (
              <p style={{ color: "var(--warn)" }}>Dados insuficientes para responder com precisão. A resposta abaixo considera apenas o que está registrado.</p>
            ) : null}
            <p className="leading-relaxed whitespace-pre-line">{answer.answer}</p>
            {answer.ai_answer ? (
              <div className="pt-2 border-t" style={{ borderColor: "var(--line)" }}>
                <p className="font-semibold flex items-center gap-1.5"><Brain className="w-3.5 h-3.5" /> Análise da IA</p>
                <p className="leading-relaxed whitespace-pre-line">{answer.ai_answer}</p>
              </div>
            ) : null}
            <p style={{ color: "var(--ink-3)" }}>Critérios: {answer.criteria}</p>
          </div>
        ) : null}
        <p className="text-[11px] flex items-center gap-1.5" style={{ color: "var(--ink-3)" }}>
          {data.comparison.revenue_decline ? <TrendingDown className="w-3.5 h-3.5" /> : <TrendingUp className="w-3.5 h-3.5" />}
          {data.disclaimer}
        </p>
      </section>
    </div>
  );
}
