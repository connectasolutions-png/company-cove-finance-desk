import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { useCallback, useEffect, useState } from "react";
import { Lightbulb, RefreshCw, Send, Sparkles } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type AiPayload } from "@/services/advanced";
import { EmptyState, PageHeader, StatCard } from "@/components/advanced/PageHeader";
import { AnalyticsPanel } from "@/components/intelligence/AnalyticsPanel";
import { AssistantPanel } from "@/components/intelligence/AssistantPanel";
import { ForecastPanel } from "@/components/intelligence/ForecastPanel";
import { RiskPanel } from "@/components/intelligence/RiskPanel";
import { AlertsPanel } from "@/components/intelligence/AlertsPanel";
import { ReportsPanel } from "@/components/intelligence/ReportsPanel";
import { ProviderPanel } from "@/components/intelligence/ProviderPanel";
import { PatternsPanel } from "@/components/intelligence/PatternsPanel";
import { IndicatorsPanel } from "@/components/intelligence/IndicatorsPanel";
import { BehaviorPanel } from "@/components/intelligence/BehaviorPanel";
import { PredictivePanel } from "@/components/intelligence/PredictivePanel";
import { IntelligenceHubPanel } from "@/components/intelligence/IntelligenceHubPanel";

const INTEL_TABS = [
  { key: "hub", label: "Visão integrada" },
  { key: "predictive", label: "Inteligência preditiva" },
  { key: "indicators", label: "Indicadores inteligentes" },
  { key: "behavior", label: "Comportamento" },
  { key: "analytics", label: "Dashboard analítico" },
  { key: "assistant", label: "Assistente financeiro" },
  { key: "forecast", label: "Previsão de caixa" },
  { key: "risk", label: "Risco de inadimplência" },
  { key: "patterns", label: "Padrões e horários" },
  { key: "alerts", label: "Alertas" },
  { key: "reports", label: "Relatórios inteligentes" },
  { key: "provider", label: "Provedor de IA" },
  { key: "insights", label: "Análises consultivas" },
] as const;

const SEVERITY_COLOR: Record<string, string> = {
  info: "var(--info)",
  warn: "var(--warn)",
  critical: "var(--bad)",
  good: "var(--good)",
};

function AiPage() {
  const { notify } = useApp();
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 89);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<AiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [tab, setTab] = useState<(typeof INTEL_TABS)[number]["key"]>("hub");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await advancedApi.ai.get(from, to);
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar análises.", "bad");
    } finally {
      setLoading(false);
    }
  }, [from, to, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (prompt.trim().length < 5) {
      notify("Descreva o que deseja analisar.", "warn");
      return;
    }
    setAsking(true);
    try {
      const res = await advancedApi.ai.narrative({ prompt: prompt.trim(), from, to });
      setAnswer(res.answer);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao gerar análise.", "bad");
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Inteligência financeira e análises avançadas"
        title="Análises e recomendações"
        description="Indicadores, previsões e padrões calculados por regras determinísticas sobre dados reais da sua empresa, com período, dados utilizados e nível de confiança. A IA generativa é opcional e só é usada quando ativada em Provedor de IA. Nada aqui executa pagamentos, altera cobranças ou envia mensagens automaticamente."
        actions={
          <button
            type="button"
            onClick={() => void load()}
            className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Atualizar análises
          </button>
        }
      />

      <div className="cf-card p-2 flex flex-wrap gap-1.5">
        {INTEL_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className="px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors"
            style={{
              backgroundColor: tab === t.key ? "var(--accent)" : "transparent",
              color: tab === t.key ? "#fff" : "var(--ink-2)",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "hub" ? <IntelligenceHubPanel /> : null}
      {tab === "predictive" ? <PredictivePanel /> : null}
      {tab === "indicators" ? <IndicatorsPanel /> : null}
      {tab === "behavior" ? <BehaviorPanel /> : null}
      {tab === "analytics" ? <AnalyticsPanel /> : null}
      {tab === "assistant" ? <AssistantPanel /> : null}
      {tab === "forecast" ? <ForecastPanel /> : null}
      {tab === "risk" ? <RiskPanel /> : null}
      {tab === "patterns" ? <PatternsPanel /> : null}
      {tab === "alerts" ? <AlertsPanel /> : null}
      {tab === "reports" ? <ReportsPanel /> : null}
      {tab === "provider" ? <ProviderPanel /> : null}

      {tab === "insights" ? (
      <>
      <div className="cf-card p-4 flex flex-wrap items-end gap-3 text-xs">
        <label className="block space-y-1">
          <span style={{ color: "var(--ink-2)" }}>De</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="cf-input px-3 py-2" />
        </label>
        <label className="block space-y-1">
          <span style={{ color: "var(--ink-2)" }}>Até</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="cf-input px-3 py-2" />
        </label>
      </div>

      {loading || !data ? (
        <div className="cf-card p-6 h-64 animate-pulse" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <StatCard label="Cobranças analisadas" value={String(data.counts["charges"] ?? 0)} />
            <StatCard label="Mensagens" value={String(data.counts["messages"] ?? 0)} />
            <StatCard label="Agendamentos da régua" value={String(data.counts["scheduled"] ?? 0)} />
            <StatCard label="Lançamentos" value={String(data.counts["transactions"] ?? 0)} />
            <StatCard label="Clientes" value={String(data.counts["clients"] ?? 0)} />
          </div>

          <section className="cf-card p-5 space-y-2">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              Relatório em linguagem natural
            </h2>
            <p className="text-sm leading-relaxed">{data.narrative}</p>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              Critérios: {data.criteria}
            </p>
          </section>

          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Análises e sugestões</h2>
            {data.insights.length === 0 ? (
              <EmptyState
                icon={<Lightbulb className="w-8 h-8" />}
                title="Dados insuficientes para análises"
                hint="Cadastre cobranças, mensagens e lançamentos para que os padrões possam ser identificados."
              />
            ) : (
              <div className="space-y-3">
                {data.insights.map((insight) => (
                  <article
                    key={insight.kind}
                    className="p-4 rounded-xl border space-y-2 text-xs"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="font-semibold text-sm">{insight.title}</p>
                      <span
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                        style={{
                          color: SEVERITY_COLOR[insight.severity] ?? "var(--ink-2)",
                          backgroundColor: "var(--card-3)",
                        }}
                      >
                        {insight.severity === "critical"
                          ? "Crítico"
                          : insight.severity === "warn"
                            ? "Atenção"
                            : insight.severity === "good"
                              ? "Positivo"
                              : "Informativo"}
                      </span>
                    </div>
                    <p style={{ color: "var(--ink-2)" }}>{insight.summary}</p>
                    {insight.evidence.length > 0 ? (
                      <details className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                        <summary className="cursor-pointer font-semibold">Ver dados utilizados</summary>
                        <pre className="mt-2 overflow-x-auto p-2 rounded-lg" style={{ backgroundColor: "var(--card-3)" }}>
                          {JSON.stringify(insight.evidence, null, 2)}
                        </pre>
                      </details>
                    ) : null}
                    <p>
                      <strong>Recomendação:</strong> {insight.recommendation}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="cf-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Pergunte sobre o seu financeiro</h2>
            <form onSubmit={ask} className="space-y-2">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={3}
                maxLength={600}
                placeholder="Ex.: Como está a inadimplência neste trimestre e o que posso fazer para melhorar?"
                className="cf-input w-full px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={asking}
                className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {asking ? "Analisando…" : "Gerar análise"}
              </button>
            </form>
            {answer ? (
              <div className="p-3 rounded-xl border text-xs space-y-1" style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}>
                <p className="font-semibold">Resposta consultiva</p>
                <p className="leading-relaxed">{answer}</p>
                <p style={{ color: "var(--ink-3)" }}>
                  Nenhuma ação financeira é executada automaticamente. As decisões são sempre suas.
                </p>
              </div>
            ) : null}
          </section>
        </>
      )}
      </>
      ) : null}
    </div>
  );
}

export const Route = createFileRoute("/inteligencia")({
  component: () => (
    <FeatureGate featureKey="int_ai">
      <AiPage />
    </FeatureGate>
  ),
});
