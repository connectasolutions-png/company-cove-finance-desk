import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { api } from "@/services/api";
import { useApp } from "@/context/AppContext";
import { LazyBoundary } from "@/components/LazyPanel";
import type {
  AiAgentConfig,
  Client,
  EvolutionConfig,
  KnowledgeArticle,
  MessageLog,
  WorkflowConfig,
} from "@/types";
import { isReducedMotion, MOTION_DURATION, MOTION_EASE, MOTION_STAGGER, q } from "@/utils/motionConfig";
import { AUTOMATION_TABS, type MainTab } from "@/components/automation/automationTabs";

const AutomationSingleTab = lazy(() => import("@/components/automation/AutomationSingleTab"));
const AutomationBulkTab = lazy(() => import("@/components/automation/AutomationBulkTab"));
const AutomationAntiBanTab = lazy(() => import("@/components/automation/AutomationAntiBanTab"));
const AutomationTemplatesTab = lazy(() => import("@/components/automation/AutomationTemplatesTab"));
const AutomationAiTab = lazy(() => import("@/components/automation/AutomationAiTab"));
const AutomationHistoryTab = lazy(() => import("@/components/automation/AutomationHistoryTab"));

const AutomationPage: React.FC = () => {
  const { notify } = useApp();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [tab, setTab] = useState<MainTab>("disparos");
  const [loading, setLoading] = useState(true);

  const [evoConfig, setEvoConfig] = useState<EvolutionConfig | null>(null);
  const [aiConfig, setAiConfig] = useState<AiAgentConfig | null>(null);
  const [workflow, setWorkflow] = useState<WorkflowConfig | null>(null);
  const [knowledge, setKnowledge] = useState<KnowledgeArticle[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [messages, setMessages] = useState<MessageLog[]>([]);
  const [msgPage, setMsgPage] = useState(1);
  const [msgLimit, setMsgLimit] = useState(10);
  const [msgTotal, setMsgTotal] = useState(0);
  const [msgTotalPages, setMsgTotalPages] = useState(1);
  const [msgLoading, setMsgLoading] = useState(false);

  const [savingEvo, setSavingEvo] = useState(false);
  const [savingAi, setSavingAi] = useState(false);
  const [savingWorkflow, setSavingWorkflow] = useState(false);

  const loadMessagesPage = useCallback(async () => {
    setMsgLoading(true);
    try {
      const res = await api.listMessagesPage({ page: msgPage, limit: msgLimit });
      setMessages(res.items);
      setMsgTotal(res.total);
      setMsgTotalPages(res.totalPages);
    } catch {
      // silent
    } finally {
      setMsgLoading(false);
    }
  }, [msgPage, msgLimit]);

  useEffect(() => {
    void loadMessagesPage();
  }, [loadMessagesPage]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [evo, ai, wf, kb, cls] = await Promise.all([
        api.getEvolutionConfig(),
        api.getAiConfig(),
        api.getWorkflow(),
        api.listKnowledge(),
        api.listClients(),
      ]);
      setEvoConfig(evo);
      setAiConfig(ai);
      setWorkflow(wf);
      setKnowledge(kb);
      setClients(cls);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar automações.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useLayoutEffect(() => {
    if (loading || !rootRef.current || isReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-auto-anim]", {
        opacity: 0,
        y: 12,
        duration: q(MOTION_DURATION.routeEnter),
        stagger: q(MOTION_STAGGER.card),
        ease: MOTION_EASE.uiOut,
        clearProps: "transform,opacity",
      });
    }, rootRef);
    return () => ctx.revert();
  }, [loading]);

  const refreshAfterSend = useCallback(async () => {
    const [msgs, evo] = await Promise.all([api.listMessages(), api.getEvolutionConfig()]);
    setMessages(msgs);
    setEvoConfig(evo);
  }, []);

  const handleSaveEvo = async () => {
    if (!evoConfig) return;
    setSavingEvo(true);
    try {
      await api.saveEvolutionConfig(evoConfig);
      const refreshed = await api.getEvolutionConfig();
      setEvoConfig(refreshed);
      notify("Configurações de Anti-Ban e templates salvas.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar Evolution.", "bad");
    } finally {
      setSavingEvo(false);
    }
  };

  const handleSaveAi = async (openaiKeyInput: string) => {
    if (!aiConfig) return;
    setSavingAi(true);
    try {
      await api.saveAiConfig({
        ...aiConfig,
        ...(openaiKeyInput.trim() ? { openai_api_key: openaiKeyInput.trim() } : {}),
      });
      const refreshed = await api.getAiConfig();
      setAiConfig(refreshed);
      notify("Configuração do Agente IA OpenAI salva com segurança.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar Agente IA.", "bad");
    } finally {
      setSavingAi(false);
    }
  };

  const handleSaveWorkflow = async (nextWf: WorkflowConfig) => {
    setWorkflow(nextWf);
    setSavingWorkflow(true);
    try {
      await api.saveWorkflow(nextWf);
      notify("Fluxo WhatsApp IA (5 Nós) atualizado.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar fluxo.", "bad");
    } finally {
      setSavingWorkflow(false);
    }
  };

  const hourPct = evoConfig
    ? Math.min(
        100,
        Math.round((evoConfig.usage.sent_last_hour / Math.max(1, evoConfig.hourly_limit)) * 100),
      )
    : 0;
  const dayPct = evoConfig
    ? Math.min(
        100,
        Math.round((evoConfig.usage.sent_today / Math.max(1, evoConfig.daily_limit)) * 100),
      )
    : 0;

  return (
    <div ref={rootRef} className="space-y-6">
      {/* Top Quota Bar */}
      <div data-auto-anim className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm" style={{ color: "var(--ink-3)" }}>
          Central de disparos cadenciados, proteção Anti-Ban de 7 camadas e agente OpenAI de 5 nós.
        </p>

        {evoConfig && (
          <div className="cf-card px-4 py-3 flex items-center gap-4 text-xs shrink-0">
            <div>
              <p style={{ color: "var(--ink-3)" }}>Cota Hora</p>
              <p
                className="font-mono-num font-bold mt-0.5"
                style={{ color: hourPct > 85 ? "var(--bad)" : "var(--ink)" }}
              >
                {evoConfig.usage.sent_last_hour} / {evoConfig.hourly_limit}
              </p>
            </div>
            <div className="w-px h-7" style={{ backgroundColor: "var(--line)" }} />
            <div>
              <p style={{ color: "var(--ink-3)" }}>Cota Dia</p>
              <p
                className="font-mono-num font-bold mt-0.5"
                style={{ color: dayPct > 85 ? "var(--bad)" : "var(--ink)" }}
              >
                {evoConfig.usage.sent_today} / {evoConfig.daily_limit}
              </p>
            </div>
            <div className="w-px h-7" style={{ backgroundColor: "var(--line)" }} />
            <div>
              <p style={{ color: "var(--ink-3)" }}>Instância</p>
              <p
                className="font-mono-num font-bold mt-0.5 truncate max-w-[130px]"
                style={{ color: "var(--good)" }}
              >
                {evoConfig.selected_instance || "Não selecionada"}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Tabs */}
      <nav data-auto-anim className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {AUTOMATION_TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 shrink-0 transition-colors"
              style={{
                backgroundColor: active ? "var(--noir)" : "var(--card)",
                color: active ? "var(--noir-ink)" : "var(--ink-2)",
                border: `1px solid ${active ? "var(--noir)" : "var(--line)"}`,
              }}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </nav>

      {loading || !evoConfig || !aiConfig || !workflow ? (
        <div className="cf-card h-64 animate-pulse" />
      ) : (
        <LazyBoundary label="Carregando aba de automação...">
          {tab === "disparos" && (
            <AutomationSingleTab
              clients={clients}
              evoConfig={evoConfig}
              notify={notify}
              onSent={refreshAfterSend}
            />
          )}
          {tab === "massa" && (
            <AutomationBulkTab
              clients={clients}
              evoConfig={evoConfig}
              notify={notify}
              onFinished={refreshAfterSend}
            />
          )}
          {tab === "antiban" && (
            <AutomationAntiBanTab
              evoConfig={evoConfig}
              setEvoConfig={setEvoConfig}
              savingEvo={savingEvo}
              onSave={handleSaveEvo}
            />
          )}
          {tab === "templates" && (
            <AutomationTemplatesTab
              evoConfig={evoConfig}
              setEvoConfig={setEvoConfig}
              savingEvo={savingEvo}
              onSave={handleSaveEvo}
            />
          )}
          {tab === "ia" && (
            <AutomationAiTab
              aiConfig={aiConfig}
              setAiConfig={setAiConfig}
              workflow={workflow}
              savingAi={savingAi}
              savingWorkflow={savingWorkflow}
              knowledge={knowledge}
              setKnowledge={setKnowledge}
              notify={notify}
              onSaveAi={handleSaveAi}
              onSaveWorkflow={handleSaveWorkflow}
            />
          )}
          {tab === "historico" && (
            <AutomationHistoryTab
              messages={messages}
              msgPage={msgPage}
              msgLimit={msgLimit}
              msgTotal={msgTotal}
              msgTotalPages={msgTotalPages}
              msgLoading={msgLoading}
              onPageChange={setMsgPage}
              onLimitChange={(nextLimit) => {
                setMsgLimit(nextLimit);
                setMsgPage(1);
              }}
              onRefresh={loadMessagesPage}
              notify={notify}
            />
          )}
        </LazyBoundary>
      )}
    </div>
  );
};

export const Route = createFileRoute("/automacao")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Automação | Connect Finance 2.0" },
      {
        name: "description",
        content: "Automação e gestão financeira da sua empresa no Connect Finance 2.0.",
      },
      { property: "og:title", content: "Automação | Connect Finance 2.0" },
      { property: "og:description", content: "Automação e gestão financeira da sua empresa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <FeatureGate featureKey="int_whatsapp">
      <AutomationPage />
    </FeatureGate>
  ),
});
