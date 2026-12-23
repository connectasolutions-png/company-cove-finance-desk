import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import {
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  Copy,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Sparkles,
  Square,
  Trash2,
  Users,
  Workflow as WorkflowIcon,
} from "lucide-react";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import { Pagination } from "../components/Pagination";
import type {
  AiAgentConfig,
  Client,
  EvolutionConfig,
  KnowledgeArticle,
  MessageLog,
  WorkflowConfig,
} from "../types";
import {
  computeRandomDelayMs,
  estimateCampaignDurationSec,
  formatDurationSec,
  resolveSpintax,
} from "../utils/antiban";
import { formatDateTimeBR, formatPhoneBR, sanitizePhoneNumber } from "../utils/validators";
import {
  isReducedMotion,
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_STAGGER,
  q,
} from "../utils/motionConfig";

type MainTab = "disparos" | "massa" | "antiban" | "templates" | "ia" | "historico";

interface BulkRecipient {
  id: string;
  name: string;
  phoneRaw: string;
  sanitized: string | null;
  valid: boolean;
  error?: string;
  clientId?: string;
  status: "pending" | "sending" | "sent" | "failed" | "skipped";
  detail?: string;
}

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

  // Individual dispatch
  const [singlePhone, setSinglePhone] = useState("");
  const [singleName, setSingleName] = useState("");
  const [singleMsg, setSingleMsg] = useState(
    "{Olá|Oi} {{nome}}, tudo bem? Passando para confirmar o recebimento da sua cobrança PIX.",
  );
  const [singleSending, setSingleSending] = useState(false);

  // Bulk dispatch
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [pastedNumbers, setPastedNumbers] = useState("");
  const [bulkMessage, setBulkMessage] = useState(
    "{Olá|Oi|Bom dia} {{nome}}! Lembrando que sua fatura vence em breve. Responda esta mensagem se precisar da 2ª via do PIX.",
  );
  const [spintaxSeed, setSpintaxSeed] = useState(0);
  const [bulkRecipients, setBulkRecipients] = useState<BulkRecipient[]>([]);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkPaused, setBulkPaused] = useState(false);
  const [bulkCountdownLabel, setBulkCountdownLabel] = useState("");
  const bulkControlRef = useRef({ paused: false, cancelled: false });
  const unmountedRef = useRef(false);

  // Saving flags
  const [savingEvo, setSavingEvo] = useState(false);
  const [savingAi, setSavingAi] = useState(false);
  const [savingWorkflow, setSavingWorkflow] = useState(false);

  // OpenAI key input (never pre-populated)
  const [openaiKeyInput, setOpenaiKeyInput] = useState("");

  // Knowledge base form
  const [kbTitle, setKbTitle] = useState("");
  const [kbCategory, setKbCategory] = useState<KnowledgeArticle["category"]>("pix");
  const [kbContent, setKbContent] = useState("");
  const [addingKb, setAddingKb] = useState(false);

  // AI Live Simulator
  const [simInput, setSimInput] = useState("");
  const [simBusy, setSimBusy] = useState(false);
  const [simHistory, setSimHistory] = useState<
    Array<{
      role: "user" | "assistant";
      content: string;
      extractedLead?: Record<string, unknown> | null;
      meta?: string;
    }>
  >([
    {
      role: "assistant",
      content:
        "Olá! Sou a assistente de cobranças e atendimento. Envie uma pergunta como 'quero a 2ª via do PIX' ou 'gostaria de agendar uma proposta' para testar o fluxo de 5 nós.",
    },
  ]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      bulkControlRef.current.cancelled = true;
    };
  }, []);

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

  const singlePhoneCheck = useMemo(() => {
    if (!singlePhone.trim()) return null;
    return sanitizePhoneNumber(singlePhone);
  }, [singlePhone]);

  // Monta lista validada para envio em massa
  const previewRecipients = useMemo((): BulkRecipient[] => {
    const out: BulkRecipient[] = [];
    const seen = new Set<string>();

    for (const cid of selectedClientIds) {
      const c = clients.find((item) => item.id === cid);
      if (!c) continue;
      const check = sanitizePhoneNumber(c.phone_sanitized || c.phone_raw);
      if (check.sanitized && seen.has(check.sanitized)) continue;
      if (check.sanitized) seen.add(check.sanitized);
      out.push({
        id: `c-${c.id}`,
        name: c.name,
        phoneRaw: c.phone_raw || c.phone_sanitized,
        sanitized: check.sanitized,
        valid: check.valid,
        error: check.error,
        clientId: c.id,
        status: "pending",
      });
    }

    const lines = pastedNumbers
      .split(/\r?\n|,|;/)
      .map((l) => l.trim())
      .filter(Boolean);

    lines.forEach((raw, idx) => {
      const [partA, partB] = raw.includes("|") ? raw.split("|").map((s) => s.trim()) : [raw, ""];
      const phonePart = partB ? partB : partA;
      const namePart = partB ? partA : `Contato ${idx + 1}`;
      const check = sanitizePhoneNumber(phonePart);
      if (check.sanitized && seen.has(check.sanitized)) return;
      if (check.sanitized) seen.add(check.sanitized);
      out.push({
        id: `p-${idx}-${phonePart}`,
        name: namePart,
        phoneRaw: phonePart,
        sanitized: check.sanitized,
        valid: check.valid,
        error: check.error,
        status: "pending",
      });
    });

    return out;
  }, [selectedClientIds, clients, pastedNumbers]);

  const validBulkCount = useMemo(
    () => previewRecipients.filter((r) => r.valid).length,
    [previewRecipients],
  );

  const estimatedBulkSec = useMemo(() => {
    if (!evoConfig) return 0;
    return estimateCampaignDurationSec(validBulkCount, evoConfig);
  }, [validBulkCount, evoConfig]);

  const spintaxPreview = useMemo(() => {
    void spintaxSeed;
    return resolveSpintax(bulkMessage.replace(/\{\{nome\}\}/g, "Mariana"));
  }, [bulkMessage, spintaxSeed]);

  const handleSendSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singlePhoneCheck?.valid) {
      notify(singlePhoneCheck?.error || "Informe um WhatsApp brasileiro válido.", "warn");
      return;
    }
    if (!singleMsg.trim()) {
      notify("Digite a mensagem a enviar.", "warn");
      return;
    }
    if (!window.confirm("Enviar esta mensagem real pelo WhatsApp para o número informado? Confira o destinatário e o conteúdo antes de confirmar.")) return;
    setSingleSending(true);
    try {
      const rendered = evoConfig?.spintax_enabled ? resolveSpintax(singleMsg) : singleMsg;
      await api.sendWhatsAppMessage({
        phone: singlePhone,
        message: rendered,
        recipient_name: singleName.trim() || "Cliente",
        event_type: "manual",
      });
      notify("Mensagem enviada via Evolution API!", "good");
      const [msgs, evo] = await Promise.all([api.listMessages(), api.getEvolutionConfig()]);
      setMessages(msgs);
      setEvoConfig(evo);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao enviar mensagem.", "bad");
    } finally {
      setSingleSending(false);
    }
  };

  const waitWithControl = async (ms: number, labelPrefix: string): Promise<boolean> => {
    const start = Date.now();
    while (Date.now() - start < ms) {
      if (bulkControlRef.current.cancelled || unmountedRef.current) return false;
      if (bulkControlRef.current.paused) {
        setBulkCountdownLabel("Pausado pelo operador");
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }
      const remSec = Math.max(1, Math.ceil((ms - (Date.now() - start)) / 1000));
      setBulkCountdownLabel(`${labelPrefix} (${remSec}s)`);
      await new Promise((r) => setTimeout(r, 250));
    }
    return !bulkControlRef.current.cancelled && !unmountedRef.current;
  };

  const handleStartBulk = async () => {
    if (!evoConfig) return;
    const validList = previewRecipients.filter((r) => r.valid);
    if (validList.length === 0) {
      notify("Selecione ao menos um cliente ou número válido para iniciar o disparo.", "warn");
      return;
    }
    if (!bulkMessage.trim()) {
      notify("Escreva o texto da campanha.", "warn");
      return;
    }

    bulkControlRef.current = { paused: false, cancelled: false };
    setBulkPaused(false);
    setBulkRunning(true);
    setBulkRecipients(previewRecipients);

    let sentInBatch = 0;
    let dispatchedCount = 0;

    for (let i = 0; i < previewRecipients.length; i++) {
      if (bulkControlRef.current.cancelled || unmountedRef.current) break;

      while (
        bulkControlRef.current.paused &&
        !bulkControlRef.current.cancelled &&
        !unmountedRef.current
      ) {
        setBulkCountdownLabel("Campanha pausada");
        await new Promise((r) => setTimeout(r, 300));
      }
      if (bulkControlRef.current.cancelled || unmountedRef.current) break;

      const rec = previewRecipients[i];
      if (!rec.valid || !rec.sanitized) {
        setBulkRecipients((prev) =>
          prev.map((item) =>
            item.id === rec.id
              ? { ...item, status: "skipped", detail: rec.error || "Número inválido" }
              : item,
          ),
        );
        continue;
      }

      setBulkRecipients((prev) =>
        prev.map((item) => (item.id === rec.id ? { ...item, status: "sending" } : item)),
      );
      setBulkCountdownLabel(`Enviando para ${rec.name}...`);

      try {
        const finalMsg = evoConfig.spintax_enabled ? resolveSpintax(bulkMessage) : bulkMessage;
        await api.sendWhatsAppMessage({
          phone: rec.sanitized,
          message: finalMsg,
          recipient_name: rec.name,
          client_id: rec.clientId,
          event_type: "bulk",
        });
        dispatchedCount += 1;
        sentInBatch += 1;
        setBulkRecipients((prev) =>
          prev.map((item) =>
            item.id === rec.id ? { ...item, status: "sent", detail: "Enviado" } : item,
          ),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Falha no envio";
        setBulkRecipients((prev) =>
          prev.map((item) =>
            item.id === rec.id ? { ...item, status: "failed", detail: msg } : item,
          ),
        );
      }

      const hasMore = previewRecipients.slice(i + 1).some((r) => r.valid);
      if (hasMore && evoConfig.antiban_enabled) {
        if (evoConfig.batch_size > 0 && sentInBatch >= evoConfig.batch_size) {
          sentInBatch = 0;
          const ok = await waitWithControl(
            evoConfig.batch_pause_sec * 1000,
            "Pausa entre lotes Anti-Ban",
          );
          if (!ok) break;
        } else {
          // Cap preview wait in demo or keep configured delay
          const delayMs = computeRandomDelayMs(
            Math.min(evoConfig.delay_min_sec, 4),
            Math.min(evoConfig.delay_max_sec, 6),
          );
          const ok = await waitWithControl(delayMs, "Cadência Anti-Ban");
          if (!ok) break;
        }
      }
    }

    if (!unmountedRef.current) {
      setBulkRunning(false);
      setBulkCountdownLabel("");
      notify(
        bulkControlRef.current.cancelled
          ? `Campanha interrompida após ${dispatchedCount} envio(s).`
          : `Campanha finalizada: ${dispatchedCount} mensagem(ns) enviada(s).`,
        "good",
      );
      const [msgs, evo] = await Promise.all([api.listMessages(), api.getEvolutionConfig()]);
      setMessages(msgs);
      setEvoConfig(evo);
    }
  };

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

  const handleSaveAi = async () => {
    if (!aiConfig) return;
    setSavingAi(true);
    try {
      await api.saveAiConfig({
        ...aiConfig,
        ...(openaiKeyInput.trim() ? { openai_api_key: openaiKeyInput.trim() } : {}),
      });
      setOpenaiKeyInput("");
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

  const handleAddKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kbTitle.trim() || !kbContent.trim()) {
      notify("Preencha título e conteúdo da regra.", "warn");
      return;
    }
    setAddingKb(true);
    try {
      const created = await api.createKnowledge({
        title: kbTitle.trim(),
        category: kbCategory,
        content: kbContent.trim(),
      });
      setKnowledge((prev) => [created, ...prev]);
      setKbTitle("");
      setKbContent("");
      notify("Artigo adicionado à Base de Conhecimento.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao adicionar artigo.", "bad");
    } finally {
      setAddingKb(false);
    }
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simInput.trim() || simBusy) return;
    const userMsg = simInput.trim();
    setSimInput("");
    const nextHist = [...simHistory, { role: "user" as const, content: userMsg }];
    setSimHistory(nextHist);
    setSimBusy(true);
    try {
      const res = await api.simulateAiAgent(
        userMsg,
        nextHist.map((m) => ({ role: m.role, content: m.content })),
      );
      setSimHistory((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.reply,
          extractedLead: res.extracted_lead,
          meta: `${res.charges_loaded} cobrança(s) · ${res.knowledge_items_loaded} regra(s) KB`,
        },
      ]);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro no simulador IA.", "bad");
    } finally {
      setSimBusy(false);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => notify(`${label} copiado!`, "good"))
      .catch(() => notify("Não foi possível copiar automaticamente.", "warn"));
  };

  const TABS: Array<{
    id: MainTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "disparos", label: "Disparo Individual", icon: Send },
    { id: "massa", label: "Envio em Massa", icon: Users },
    { id: "antiban", label: "Anti-Ban & Delay", icon: Shield },
    { id: "templates", label: "Régua & Templates", icon: Sparkles },
    { id: "ia", label: "Fluxo IA (5 Nós) & OpenAI", icon: Bot },
    { id: "historico", label: "Histórico", icon: RefreshCw },
  ];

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
      <div
        data-auto-anim
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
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
        {TABS.map((t) => {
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
        <>
          {/* TAB 1: Individual */}
          {tab === "disparos" && (
            <section data-auto-anim className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <form onSubmit={handleSendSingle} className="lg:col-span-7 cf-card p-5 space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
                    Disparo Individual via Evolution API
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
                    Validação automática de DDD brasileiro (+55), variação Spintax e proteção de
                    cota no servidor.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      className="block text-xs font-semibold mb-1.5"
                      style={{ color: "var(--ink-2)" }}
                    >
                      WhatsApp do destinatário *
                    </label>
                    <input
                      type="tel"
                      value={singlePhone}
                      onChange={(e) => setSinglePhone(e.target.value)}
                      placeholder="(11) 98765-4321"
                      className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
                    />
                    {singlePhoneCheck && (
                      <p
                        className="text-[11px] mt-1 font-medium"
                        style={{ color: singlePhoneCheck.valid ? "var(--good)" : "var(--bad)" }}
                      >
                        {singlePhoneCheck.valid
                          ? `Formatado: ${formatPhoneBR(singlePhoneCheck.sanitized)}`
                          : singlePhoneCheck.error}
                      </p>
                    )}
                  </div>
                  <div>
                    <label
                      className="block text-xs font-semibold mb-1.5"
                      style={{ color: "var(--ink-2)" }}
                    >
                      Nome (para {"{{nome}}"})
                    </label>
                    <input
                      type="text"
                      value={singleName}
                      onChange={(e) => setSingleName(e.target.value)}
                      placeholder="Ex.: Mariana"
                      className="cf-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Mensagem (suporta Spintax {"{Olá|Oi}"})
                  </label>
                  <textarea
                    rows={4}
                    value={singleMsg}
                    onChange={(e) => setSingleMsg(e.target.value)}
                    className="cf-input w-full px-3.5 py-2.5 text-sm resize-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const first = clients[0];
                      if (first) {
                        setSinglePhone(first.phone_sanitized);
                        setSingleName(first.name);
                      }
                    }}
                    className="cf-btn-secondary px-3 py-2 text-xs"
                  >
                    Preencher com cliente
                  </button>
                  <button
                    type="submit"
                    disabled={singleSending}
                    className="cf-btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    {singleSending ? "Enviando..." : "Enviar WhatsApp"}
                  </button>
                </div>
              </form>

              <aside className="lg:col-span-5 cf-card p-5 space-y-4">
                <h3 className="font-display text-base font-bold" style={{ color: "var(--ink)" }}>
                  Proteção Anti-Ban Ativa
                </h3>
                <div className="space-y-2.5 text-xs">
                  <div
                    className="flex justify-between py-2 border-b"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <span style={{ color: "var(--ink-3)" }}>Cadência aleatória</span>
                    <span className="font-mono-num font-semibold" style={{ color: "var(--ink)" }}>
                      {evoConfig.delay_min_sec}s – {evoConfig.delay_max_sec}s
                    </span>
                  </div>
                  <div
                    className="flex justify-between py-2 border-b"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <span style={{ color: "var(--ink-3)" }}>Pausa por lote</span>
                    <span className="font-mono-num font-semibold" style={{ color: "var(--ink)" }}>
                      {evoConfig.batch_pause_sec}s a cada {evoConfig.batch_size} envios
                    </span>
                  </div>
                  <div
                    className="flex justify-between py-2 border-b"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <span style={{ color: "var(--ink-3)" }}>Horário de descanso (BRT)</span>
                    <span className="font-mono-num font-semibold" style={{ color: "var(--ink)" }}>
                      {evoConfig.quiet_hours_enabled
                        ? `${evoConfig.quiet_start_hour}h às ${evoConfig.quiet_end_hour}h`
                        : "Desativado"}
                    </span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span style={{ color: "var(--ink-3)" }}>Deduplicação de campanha</span>
                    <span className="font-mono-num font-semibold" style={{ color: "var(--ink)" }}>
                      {evoConfig.dedup_window_hours}h
                    </span>
                  </div>
                </div>
              </aside>
            </section>
          )}

          {/* TAB 2: Bulk Campaign */}
          {tab === "massa" && (
            <section data-auto-anim className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 cf-card p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
                      Disparo Cadenciado em Massa
                    </h2>
                    <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
                      Validação prévia de números BR, variação Spintax automática e pausa/retomada
                      em tempo real.
                    </p>
                  </div>
                  <span
                    className="font-mono-num text-xs font-bold shrink-0"
                    style={{ color: "var(--accent)" }}
                  >
                    {validBulkCount} válido(s) · ~{formatDurationSec(estimatedBulkSec)}
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                      Selecionar clientes ({selectedClientIds.length})
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedClientIds(
                          selectedClientIds.length === clients.length
                            ? []
                            : clients.map((c) => c.id),
                        )
                      }
                      className="text-xs font-semibold"
                      style={{ color: "var(--accent)" }}
                    >
                      {selectedClientIds.length === clients.length
                        ? "Desmarcar todos"
                        : "Selecionar todos"}
                    </button>
                  </div>
                  <div
                    className="max-h-36 overflow-y-auto rounded-xl border p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                  >
                    {clients.map((c) => {
                      const checked = selectedClientIds.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={bulkRunning}
                            onChange={() =>
                              setSelectedClientIds((prev) =>
                                checked ? prev.filter((id) => id !== c.id) : [...prev, c.id],
                              )
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span className="truncate font-medium" style={{ color: "var(--ink)" }}>
                            {c.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Ou colar números avulsos (um por linha — opcional Nome | Telefone)
                  </label>
                  <textarea
                    rows={3}
                    disabled={bulkRunning}
                    value={pastedNumbers}
                    onChange={(e) => setPastedNumbers(e.target.value)}
                    placeholder={"João Silva | (11) 99988-7766\n21988776655"}
                    className="cf-input w-full px-3.5 py-2 text-xs font-mono-num resize-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                      Mensagem da campanha (Spintax + {"{{nome}}"})
                    </label>
                    <button
                      type="button"
                      onClick={() => setSpintaxSeed((s) => s + 1)}
                      className="text-xs font-semibold"
                      style={{ color: "var(--accent)" }}
                    >
                      Sortear variação
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    disabled={bulkRunning}
                    value={bulkMessage}
                    onChange={(e) => setBulkMessage(e.target.value)}
                    className="cf-input w-full px-3.5 py-2.5 text-sm resize-none"
                  />
                  <div
                    className="cf-card-subtle p-3 mt-2 text-xs"
                    style={{ color: "var(--ink-2)" }}
                  >
                    <span className="font-semibold" style={{ color: "var(--ink-3)" }}>
                      Prévia Spintax:{" "}
                    </span>
                    {spintaxPreview}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {!bulkRunning ? (
                    <button
                      type="button"
                      disabled={validBulkCount === 0}
                      onClick={() => void handleStartBulk()}
                      className="cf-btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
                    >
                      <Play className="w-4 h-4" />
                      Iniciar Disparo ({validBulkCount})
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          bulkControlRef.current.paused = !bulkControlRef.current.paused;
                          setBulkPaused(bulkControlRef.current.paused);
                        }}
                        className="cf-btn-secondary px-4 py-2.5 text-sm inline-flex items-center gap-2"
                      >
                        {bulkPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                        {bulkPaused ? "Retomar" : "Pausar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          bulkControlRef.current.cancelled = true;
                        }}
                        className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-2"
                        style={{ backgroundColor: "var(--bad)" }}
                      >
                        <Square className="w-4 h-4" />
                        Cancelar
                      </button>
                    </>
                  )}
                  {bulkCountdownLabel && (
                    <span className="text-xs font-semibold ml-1" style={{ color: "var(--accent)" }}>
                      {bulkCountdownLabel}
                    </span>
                  )}
                </div>
              </div>

              <aside className="lg:col-span-5 cf-card p-5 space-y-3">
                <h3 className="font-display text-base font-bold" style={{ color: "var(--ink)" }}>
                  Fila de Validação & Progresso
                </h3>
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {(bulkRunning || bulkRecipients.length > 0 ? bulkRecipients : previewRecipients)
                    .length === 0 ? (
                    <p className="text-xs py-6 text-center" style={{ color: "var(--ink-3)" }}>
                      Selecione clientes ou cole telefones para pré-validar a fila.
                    </p>
                  ) : (
                    (bulkRunning || bulkRecipients.length > 0
                      ? bulkRecipients
                      : previewRecipients
                    ).map((r) => (
                      <div
                        key={r.id}
                        className="p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs"
                        style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate" style={{ color: "var(--ink)" }}>
                            {r.name}
                          </p>
                          <p
                            className="font-mono-num text-[11px] truncate"
                            style={{ color: "var(--ink-3)" }}
                          >
                            {r.sanitized ? formatPhoneBR(r.sanitized) : r.phoneRaw}
                          </p>
                        </div>
                        <span
                          className="font-semibold shrink-0"
                          style={{
                            color:
                              r.status === "sent"
                                ? "var(--good)"
                                : r.status === "failed" || !r.valid
                                  ? "var(--bad)"
                                  : r.status === "sending"
                                    ? "var(--accent)"
                                    : "var(--ink-3)",
                          }}
                        >
                          {!r.valid
                            ? "Inválido"
                            : r.status === "sent"
                              ? "Enviado"
                              : r.status === "sending"
                                ? "Enviando..."
                                : r.status === "failed"
                                  ? "Falhou"
                                  : "Pronto"}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </aside>
            </section>
          )}

          {/* TAB 3: Anti-Ban 13 Settings */}
          {tab === "antiban" && (
            <section data-auto-anim className="cf-card p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
                    Proteção Anti-Ban & Cadência (7 Camadas)
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
                    Todas as 13 regras são aplicadas no servidor (Edge Functions) e persistidas por
                    workspace.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingEvo}
                  onClick={() => void handleSaveEvo()}
                  className="cf-btn-primary px-5 py-2.5 text-sm"
                >
                  {savingEvo ? "Salvando..." : "Salvar Anti-Ban"}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="cf-card-subtle p-3.5 flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
                    Ativar Proteção Anti-Ban
                  </span>
                  <input
                    type="checkbox"
                    checked={evoConfig.antiban_enabled}
                    onChange={(e) =>
                      setEvoConfig({ ...evoConfig, antiban_enabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                </label>
                <label className="cf-card-subtle p-3.5 flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
                    Simular Digitação (Typing Delay)
                  </span>
                  <input
                    type="checkbox"
                    checked={evoConfig.simulate_typing}
                    onChange={(e) =>
                      setEvoConfig({ ...evoConfig, simulate_typing: e.target.checked })
                    }
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                </label>
                <label className="cf-card-subtle p-3.5 flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
                    Variação Spintax Automática
                  </span>
                  <input
                    type="checkbox"
                    checked={evoConfig.spintax_enabled}
                    onChange={(e) =>
                      setEvoConfig({ ...evoConfig, spintax_enabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                </label>

                <div>
                  <label
                    className="block text-xs font-semibold mb-1"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Delay mínimo entre envios (seg)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={60}
                    value={evoConfig.delay_min_sec}
                    onChange={(e) =>
                      setEvoConfig({ ...evoConfig, delay_min_sec: Number(e.target.value) })
                    }
                    className="cf-input w-full px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Delay máximo entre envios (seg)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={120}
                    value={evoConfig.delay_max_sec}
                    onChange={(e) =>
                      setEvoConfig({ ...evoConfig, delay_max_sec: Number(e.target.value) })
                    }
                    className="cf-input w-full px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Tamanho do lote (mensagens)
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={50}
                    value={evoConfig.batch_size}
                    onChange={(e) =>
                      setEvoConfig({ ...evoConfig, batch_size: Number(e.target.value) })
                    }
                    className="cf-input w-full px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Pausa entre lotes (seg)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={300}
                    value={evoConfig.batch_pause_sec}
                    onChange={(e) =>
                      setEvoConfig({ ...evoConfig, batch_pause_sec: Number(e.target.value) })
                    }
                    className="cf-input w-full px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Limite por hora
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={200}
                    value={evoConfig.hourly_limit}
                    onChange={(e) =>
                      setEvoConfig({ ...evoConfig, hourly_limit: Number(e.target.value) })
                    }
                    className="cf-input w-full px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Limite diário
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={1000}
                    value={evoConfig.daily_limit}
                    onChange={(e) =>
                      setEvoConfig({ ...evoConfig, daily_limit: Number(e.target.value) })
                    }
                    className="cf-input w-full px-3 py-2 text-sm font-mono-num"
                  />
                </div>

                <label className="cf-card-subtle p-3.5 flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
                    Horário de descanso (BRT)
                  </span>
                  <input
                    type="checkbox"
                    checked={evoConfig.quiet_hours_enabled}
                    onChange={(e) =>
                      setEvoConfig({ ...evoConfig, quiet_hours_enabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      className="block text-xs font-semibold mb-1"
                      style={{ color: "var(--ink-2)" }}
                    >
                      Início (h)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={evoConfig.quiet_start_hour}
                      onChange={(e) =>
                        setEvoConfig({ ...evoConfig, quiet_start_hour: Number(e.target.value) })
                      }
                      className="cf-input w-full px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label
                      className="block text-xs font-semibold mb-1"
                      style={{ color: "var(--ink-2)" }}
                    >
                      Fim (h)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={evoConfig.quiet_end_hour}
                      onChange={(e) =>
                        setEvoConfig({ ...evoConfig, quiet_end_hour: Number(e.target.value) })
                      }
                      className="cf-input w-full px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold mb-1"
                    style={{ color: "var(--ink-2)" }}
                  >
                    Janela deduplicação (horas)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={168}
                    value={evoConfig.dedup_window_hours}
                    onChange={(e) =>
                      setEvoConfig({ ...evoConfig, dedup_window_hours: Number(e.target.value) })
                    }
                    className="cf-input w-full px-3 py-2 text-sm font-mono-num"
                  />
                </div>
              </div>
            </section>
          )}

          {/* TAB 4: Auto Event Templates */}
          {tab === "templates" && (
            <section data-auto-anim className="cf-card p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
                    Templates de Cobrança Automática por Evento
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
                    Variáveis disponíveis: {"{{nome}}"}, {"{{titulo}}"}, {"{{codigo}}"},{" "}
                    {"{{valor}}"}, {"{{vencimento}}"}, {"{{pix_copia_cola}}"}.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingEvo}
                  onClick={() => void handleSaveEvo()}
                  className="cf-btn-primary px-5 py-2.5 text-sm"
                >
                  {savingEvo ? "Salvando..." : "Salvar Templates"}
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {(
                  [
                    {
                      toggleKey: "auto_on_charge_created",
                      tplKey: "tpl_charge_pix",
                      title: "1. Nova Cobrança PIX (envia QR Code + Chave)",
                    },
                    {
                      toggleKey: "auto_on_due_reminder",
                      tplKey: "tpl_due_reminder",
                      title: "2. Lembrete de Vencimento",
                    },
                    {
                      toggleKey: "auto_on_overdue",
                      tplKey: "tpl_overdue_notice",
                      title: "3. Aviso de Cobrança Vencida",
                    },
                    {
                      toggleKey: "auto_on_payment_confirmed",
                      tplKey: "tpl_payment_confirmed",
                      title: "4. Confirmação de Pagamento PIX (Webhook)",
                    },
                    {
                      toggleKey: "auto_on_appointment_reminder",
                      tplKey: "tpl_appointment_reminder",
                      title: "5. Lembrete de Agenda / Retorno",
                    },
                  ] as const
                ).map((item) => (
                  <div key={item.tplKey} className="cf-card-subtle p-4 space-y-2.5">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs font-bold" style={{ color: "var(--ink)" }}>
                        {item.title}
                      </span>
                      <input
                        type="checkbox"
                        checked={evoConfig[item.toggleKey]}
                        onChange={(e) =>
                          setEvoConfig({ ...evoConfig, [item.toggleKey]: e.target.checked })
                        }
                        className="w-4 h-4 accent-[var(--accent)]"
                      />
                    </label>
                    <textarea
                      rows={3}
                      value={evoConfig[item.tplKey]}
                      onChange={(e) =>
                        setEvoConfig({ ...evoConfig, [item.tplKey]: e.target.value })
                      }
                      className="cf-input w-full px-3 py-2 text-xs resize-none"
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* TAB 5: 5-Node Workflow + OpenAI + KB + Simulator */}
          {tab === "ia" && (
            <div data-auto-anim className="space-y-5">
              {/* 5-Node Visual Pipeline */}
              <section className="cf-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <WorkflowIcon className="w-4 h-4" style={{ color: "var(--accent)" }} />
                      <h2
                        className="font-display text-lg font-bold"
                        style={{ color: "var(--ink)" }}
                      >
                        Fluxo WhatsApp IA — Pipeline de 5 Nós
                      </h2>
                    </div>
                    <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
                      Recebe mensagens da Evolution API, injeta contexto financeiro/KB, consulta a
                      OpenAI, captura leads e responde no WhatsApp.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm("Configurar o webhook Evolution desta empresa no servidor? A recepção requer o aplicativo publicado.")) return;
                        void api.configureEvolutionWebhook().then(() => notify("Webhook configurado no servidor. A recepção requer publicação.","good")).catch(err => notify(err instanceof Error ? err.message : "Não foi possível configurar o webhook.","bad"));
                      }}
                      className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Configurar webhook no servidor
                    </button>
                    <label className="cf-card-subtle px-3 py-2 flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={workflow.is_active}
                        disabled={savingWorkflow}
                        onChange={(e) =>
                          void handleSaveWorkflow({ ...workflow, is_active: e.target.checked })
                        }
                        className="accent-[var(--accent)]"
                      />
                      Fluxo Ativo
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                  {workflow.nodes.map((node, idx) => (
                    <div key={node.id} className="relative flex flex-col">
                      <div
                        className="cf-card-subtle p-3.5 flex-1 flex flex-col justify-between gap-3 border transition-opacity"
                        style={{
                          opacity: node.enabled && workflow.is_active ? 1 : 0.55,
                          borderColor: node.enabled ? "var(--line-2)" : "var(--line)",
                        }}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="font-mono-num text-[11px] font-bold"
                              style={{ color: "var(--accent)" }}
                            >
                              NÓ 0{idx + 1}
                            </span>
                            <input
                              type="checkbox"
                              aria-label={`Ativar nó ${node.title}`}
                              checked={node.enabled}
                              disabled={savingWorkflow}
                              onChange={(e) => {
                                const nextNodes = workflow.nodes.map((n) =>
                                  n.id === node.id ? { ...n, enabled: e.target.checked } : n,
                                );
                                void handleSaveWorkflow({ ...workflow, nodes: nextNodes });
                              }}
                              className="accent-[var(--accent)]"
                            />
                          </div>
                          <h3
                            className="font-display text-sm font-bold mt-1.5"
                            style={{ color: "var(--ink)" }}
                          >
                            {node.title}
                          </h3>
                          <p
                            className="text-[11px] mt-1 leading-relaxed"
                            style={{ color: "var(--ink-3)" }}
                          >
                            {node.subtitle}
                          </p>
                        </div>
                        <p className="font-mono-num text-[10px]" style={{ color: "var(--ink-4)" }}>
                          {node.id}
                        </p>
                      </div>
                      {idx < workflow.nodes.length - 1 && (
                        <ArrowRight
                          className="hidden md:block w-4 h-4 absolute -right-3.5 top-1/2 -translate-y-1/2 z-10"
                          style={{ color: "var(--ink-4)" }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </section>

              {/* OpenAI Agent Config + Live Simulator */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <section className="lg:col-span-6 cf-card p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className="font-display text-base font-bold"
                      style={{ color: "var(--ink)" }}
                    >
                      Conexão OpenAI & Personalidade do Agente
                    </h3>
                    <button
                      type="button"
                      disabled={savingAi}
                      onClick={() => void handleSaveAi()}
                      className="cf-btn-primary px-4 py-2 text-xs"
                    >
                      {savingAi ? "Salvando..." : "Salvar IA"}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        className="block text-xs font-semibold mb-1"
                        style={{ color: "var(--ink-2)" }}
                      >
                        Chave API OpenAI{" "}
                        {aiConfig.has_openai_key ? `(${aiConfig.openai_key_masked})` : ""}
                      </label>
                      <input
                        type="password"
                        value={openaiKeyInput}
                        onChange={(e) => setOpenaiKeyInput(e.target.value)}
                        placeholder={
                          aiConfig.has_openai_key ? "Deixe em branco para manter" : "sk-proj-..."
                        }
                        className="cf-input w-full px-3 py-2 text-xs font-mono-num"
                      />
                    </div>
                    <div>
                      <label
                        className="block text-xs font-semibold mb-1"
                        style={{ color: "var(--ink-2)" }}
                      >
                        Modelo OpenAI
                      </label>
                      <select
                        value={aiConfig.model}
                        onChange={(e) =>
                          setAiConfig({
                            ...aiConfig,
                            model: e.target.value as AiAgentConfig["model"],
                          })
                        }
                        className="cf-input w-full px-3 py-2 text-xs"
                      >
                        <option value="gpt-4o-mini">gpt-4o-mini (rápido e econômico)</option>
                        <option value="gpt-4o">gpt-4o (equilibrado)</option>
                        <option value="gpt-4.1-mini">gpt-4.1-mini</option>
                        <option value="gpt-4.1">gpt-4.1</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        className="block text-xs font-semibold mb-1"
                        style={{ color: "var(--ink-2)" }}
                      >
                        Nome da Assistente
                      </label>
                      <input
                        type="text"
                        value={aiConfig.agent_name}
                        onChange={(e) => setAiConfig({ ...aiConfig, agent_name: e.target.value })}
                        className="cf-input w-full px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label
                        className="block text-xs font-semibold mb-1"
                        style={{ color: "var(--ink-2)" }}
                      >
                        Temperatura ({aiConfig.temperature.toFixed(2)})
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={aiConfig.temperature}
                        onChange={(e) =>
                          setAiConfig({ ...aiConfig, temperature: Number(e.target.value) })
                        }
                        className="w-full accent-[var(--accent)] mt-2"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      className="block text-xs font-semibold mb-1"
                      style={{ color: "var(--ink-2)" }}
                    >
                      Prompt do Sistema (Instruções de cobrança e vendas)
                    </label>
                    <textarea
                      rows={4}
                      value={aiConfig.system_prompt}
                      onChange={(e) => setAiConfig({ ...aiConfig, system_prompt: e.target.value })}
                      className="cf-input w-full px-3 py-2 text-xs resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <label className="cf-card-subtle p-2.5 flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={aiConfig.enabled}
                        onChange={(e) => setAiConfig({ ...aiConfig, enabled: e.target.checked })}
                        className="accent-[var(--accent)]"
                      />
                      Agente ativo
                    </label>
                    <label className="cf-card-subtle p-2.5 flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={aiConfig.auto_send_pix_copy}
                        onChange={(e) =>
                          setAiConfig({ ...aiConfig, auto_send_pix_copy: e.target.checked })
                        }
                        className="accent-[var(--accent)]"
                      />
                      Enviar 2ª via PIX
                    </label>
                    <label className="cf-card-subtle p-2.5 flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={aiConfig.auto_create_leads}
                        onChange={(e) =>
                          setAiConfig({ ...aiConfig, auto_create_leads: e.target.checked })
                        }
                        className="accent-[var(--accent)]"
                      />
                      Criar leads CRM
                    </label>
                  </div>
                </section>

                {/* Live Simulator */}
                <section className="lg:col-span-6 cf-card p-5 flex flex-col justify-between gap-3">
                  <div>
                    <h3
                      className="font-display text-base font-bold"
                      style={{ color: "var(--ink)" }}
                    >
                      Simulador ao Vivo do Agente IA
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
                      Testa o fluxo real com cobranças abertas, base de conhecimento e detecção de
                      lead comercial.
                    </p>
                  </div>

                  <div
                    className="rounded-xl border p-3.5 space-y-2.5 h-64 overflow-y-auto"
                    style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
                  >
                    {simHistory.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                      >
                        <div
                          className="max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs whitespace-pre-wrap leading-relaxed"
                          style={{
                            backgroundColor: m.role === "user" ? "var(--noir)" : "var(--card)",
                            color: m.role === "user" ? "var(--noir-ink)" : "var(--ink)",
                            border: m.role === "user" ? "none" : "1px solid var(--line)",
                          }}
                        >
                          {m.content}
                        </div>
                        {m.meta && (
                          <span
                            className="text-[10px] mt-1 font-mono-num"
                            style={{ color: "var(--ink-3)" }}
                          >
                            Contexto injetado: {m.meta}
                          </span>
                        )}
                        {m.extractedLead && (
                          <span
                            className="inline-flex items-center gap-1 text-[11px] font-semibold mt-1"
                            style={{ color: "var(--good)" }}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Lead detectado automaticamente para o CRM
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleSimulate} className="flex gap-2">
                    <input
                      type="text"
                      value={simInput}
                      onChange={(e) => setSimInput(e.target.value)}
                      placeholder="Ex.: Quero a 2ª via do meu PIX ou agendar proposta..."
                      className="cf-input flex-1 px-3.5 py-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={simBusy}
                      className="cf-btn-primary px-4 py-2.5 text-xs shrink-0"
                    >
                      {simBusy ? "Testando..." : "Simular"}
                    </button>
                  </form>
                </section>
              </div>

              {/* Knowledge Base CRUD */}
              <section className="cf-card p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4" style={{ color: "var(--accent)" }} />
                  <h3 className="font-display text-base font-bold" style={{ color: "var(--ink)" }}>
                    Base de Conhecimento do Agente ({knowledge.length})
                  </h3>
                </div>

                <form
                  onSubmit={handleAddKnowledge}
                  className="grid grid-cols-1 md:grid-cols-12 gap-3"
                >
                  <input
                    type="text"
                    value={kbTitle}
                    onChange={(e) => setKbTitle(e.target.value)}
                    placeholder="Título da regra (ex.: Política de juros e desconto)"
                    className="cf-input md:col-span-4 px-3 py-2 text-xs"
                  />
                  <select
                    value={kbCategory}
                    onChange={(e) => setKbCategory(e.target.value as KnowledgeArticle["category"])}
                    className="cf-input md:col-span-2 px-3 py-2 text-xs"
                  >
                    <option value="pix">PIX</option>
                    <option value="cobranca">Cobrança</option>
                    <option value="servicos">Serviços</option>
                    <option value="agenda">Agenda</option>
                    <option value="faq">FAQ</option>
                  </select>
                  <input
                    type="text"
                    value={kbContent}
                    onChange={(e) => setKbContent(e.target.value)}
                    placeholder="Instrução clara que o agente deve seguir ao responder..."
                    className="cf-input md:col-span-4 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={addingKb}
                    className="cf-btn-primary md:col-span-2 px-3 py-2 text-xs inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar
                  </button>
                </form>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {knowledge.map((art) => (
                    <div
                      key={art.id}
                      className="cf-card-subtle p-3.5 flex items-start justify-between gap-3"
                      style={{ opacity: art.is_active ? 1 : 0.55 }}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold" style={{ color: "var(--ink)" }}>
                          {art.title}
                          <span
                            className="ml-2 uppercase font-mono-num text-[10px]"
                            style={{ color: "var(--accent)" }}
                          >
                            {art.category}
                          </span>
                        </p>
                        <p
                          className="text-xs mt-1 leading-relaxed"
                          style={{ color: "var(--ink-3)" }}
                        >
                          {art.content}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="checkbox"
                          checked={art.is_active}
                          aria-label={`Ativar ${art.title}`}
                          onChange={async (e) => {
                            const updated = await api.toggleKnowledge(art.id, e.target.checked);
                            setKnowledge((prev) =>
                              prev.map((k) => (k.id === updated.id ? updated : k)),
                            );
                          }}
                          className="accent-[var(--accent)]"
                        />
                        <button
                          type="button"
                          aria-label="Excluir artigo"
                          onClick={async () => {
                            await api.deleteKnowledge(art.id);
                            setKnowledge((prev) => prev.filter((k) => k.id !== art.id));
                            notify("Artigo removido.", "info");
                          }}
                          className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
                          style={{ color: "var(--bad)" }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 6: Message History */}
          {tab === "historico" && (
            <section data-auto-anim className="cf-card overflow-hidden">
              <div
                className="p-4 border-b flex items-center justify-between"
                style={{ borderColor: "var(--line)" }}
              >
                <h2 className="font-display text-base font-bold" style={{ color: "var(--ink)" }}>
                  Histórico de Disparos e Webhook ({msgTotal})
                </h2>
                <button
                  type="button"
                  disabled={msgLoading}
                  onClick={async () => {
                    await loadMessagesPage();
                    notify("Histórico atualizado.", "info");
                  }}
                  className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${msgLoading ? "animate-spin" : ""}`} />
                  Atualizar
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[700px]">
                  <thead>
                    <tr
                      className="border-b text-xs"
                      style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}
                    >
                      <th className="py-3 px-4 font-semibold">Data</th>
                      <th className="py-3 px-4 font-semibold">WhatsApp</th>
                      <th className="py-3 px-4 font-semibold">Evento · Direção</th>
                      <th className="py-3 px-4 font-semibold">Mensagem</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-xs" style={{ borderColor: "var(--line)" }}>
                    {messages.map((m) => (
                      <tr key={m.id}>
                        <td
                          className="py-3 px-4 font-mono-num whitespace-nowrap"
                          style={{ color: "var(--ink-3)" }}
                        >
                          {formatDateTimeBR(m.created_at)}
                        </td>
                        <td
                          className="py-3 px-4 font-mono-num whitespace-nowrap"
                          style={{ color: "var(--ink)" }}
                        >
                          {formatPhoneBR(m.phone_sanitized)}
                        </td>
                        <td
                          className="py-3 px-4 whitespace-nowrap"
                          style={{ color: "var(--ink-2)" }}
                        >
                          {m.event_type} · {m.direction === "inbound" ? "Entrada" : "Saída"}
                          {m.media_sent ? " · QR PNG" : ""}
                        </td>
                        <td
                          className="py-3 px-4 max-w-md truncate"
                          style={{ color: "var(--ink-2)" }}
                          title={m.message}
                        >
                          {m.message}
                        </td>
                        <td className="py-3 px-4 font-semibold whitespace-nowrap">
                          <span
                            style={{
                              color:
                                m.status === "sent" || m.status === "received"
                                  ? "var(--good)"
                                  : m.status === "failed"
                                    ? "var(--bad)"
                                    : "var(--warn)",
                            }}
                          >
                            {m.status === "sent"
                              ? "Enviado"
                              : m.status === "received"
                                ? "Recebido"
                                : m.status === "failed"
                                  ? "Falha"
                                  : "Anti-Ban"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={msgPage}
                limit={msgLimit}
                total={msgTotal}
                totalPages={msgTotalPages}
                loading={msgLoading}
                onPageChange={setMsgPage}
                onLimitChange={(nextLimit) => {
                  setMsgLimit(nextLimit);
                  setMsgPage(1);
                }}
              />
            </section>
          )}
        </>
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
