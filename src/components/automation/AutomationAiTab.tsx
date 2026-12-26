import React, { useState } from "react";
import { ArrowRight, BookOpen, CheckCircle2, Copy, Plus, Trash2, Workflow as WorkflowIcon } from "lucide-react";
import { api } from "@/services/api";
import type { AiAgentConfig, KnowledgeArticle, WorkflowConfig } from "@/types";

interface Props {
  aiConfig: AiAgentConfig;
  setAiConfig: React.Dispatch<React.SetStateAction<AiAgentConfig | null>>;
  workflow: WorkflowConfig;
  savingAi: boolean;
  savingWorkflow: boolean;
  knowledge: KnowledgeArticle[];
  setKnowledge: React.Dispatch<React.SetStateAction<KnowledgeArticle[]>>;
  notify: (message: string, tone?: "good" | "bad" | "warn" | "info") => void;
  onSaveAi: (openaiKeyInput: string) => Promise<void>;
  onSaveWorkflow: (nextWf: WorkflowConfig) => Promise<void>;
}

const AutomationAiTab: React.FC<Props> = ({
  aiConfig,
  setAiConfig,
  workflow,
  savingAi,
  savingWorkflow,
  knowledge,
  setKnowledge,
  notify,
  onSaveAi,
  onSaveWorkflow,
}) => {
  const [openaiKeyInput, setOpenaiKeyInput] = useState("");
  const [kbTitle, setKbTitle] = useState("");
  const [kbCategory, setKbCategory] = useState<KnowledgeArticle["category"]>("pix");
  const [kbContent, setKbContent] = useState("");
  const [addingKb, setAddingKb] = useState(false);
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

  return (
    <div data-auto-anim className="space-y-5">
      {/* 5-Node Visual Pipeline */}
      <section className="cf-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <WorkflowIcon className="w-4 h-4" style={{ color: "var(--accent)" }} />
              <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
                Fluxo WhatsApp IA — Pipeline de 5 Nós
              </h2>
            </div>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
              Recebe mensagens da Evolution API, injeta contexto financeiro/KB, consulta a OpenAI,
              captura leads e responde no WhatsApp.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (
                  !window.confirm(
                    "Configurar o webhook Evolution desta empresa no servidor? A recepção requer o aplicativo publicado.",
                  )
                )
                  return;
                void api
                  .configureEvolutionWebhook()
                  .then(() =>
                    notify("Webhook configurado no servidor. A recepção requer publicação.", "good"),
                  )
                  .catch((err) =>
                    notify(
                      err instanceof Error ? err.message : "Não foi possível configurar o webhook.",
                      "bad",
                    ),
                  );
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
                onChange={(e) => void onSaveWorkflow({ ...workflow, is_active: e.target.checked })}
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
                    <span className="font-mono-num text-[11px] font-bold" style={{ color: "var(--accent)" }}>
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
                        void onSaveWorkflow({ ...workflow, nodes: nextNodes });
                      }}
                      className="accent-[var(--accent)]"
                    />
                  </div>
                  <h3 className="font-display text-sm font-bold mt-1.5" style={{ color: "var(--ink)" }}>
                    {node.title}
                  </h3>
                  <p className="text-[11px] mt-1 leading-relaxed" style={{ color: "var(--ink-3)" }}>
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
            <h3 className="font-display text-base font-bold" style={{ color: "var(--ink)" }}>
              Conexão OpenAI & Personalidade do Agente
            </h3>
            <button
              type="button"
              disabled={savingAi}
              onClick={() => void onSaveAi(openaiKeyInput)}
              className="cf-btn-primary px-4 py-2 text-xs"
            >
              {savingAi ? "Salvando..." : "Salvar IA"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
                Chave API OpenAI {aiConfig.has_openai_key ? `(${aiConfig.openai_key_masked})` : ""}
              </label>
              <input
                type="password"
                value={openaiKeyInput}
                onChange={(e) => setOpenaiKeyInput(e.target.value)}
                placeholder={aiConfig.has_openai_key ? "Deixe em branco para manter" : "sk-proj-..."}
                className="cf-input w-full px-3 py-2 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
                Modelo OpenAI
              </label>
              <select
                value={aiConfig.model}
                onChange={(e) =>
                  setAiConfig((prev) =>
                    prev ? { ...prev, model: e.target.value as AiAgentConfig["model"] } : prev,
                  )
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
              <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
                Nome da Assistente
              </label>
              <input
                type="text"
                value={aiConfig.agent_name}
                onChange={(e) =>
                  setAiConfig((prev) => (prev ? { ...prev, agent_name: e.target.value } : prev))
                }
                className="cf-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
                Temperatura ({aiConfig.temperature.toFixed(2)})
              </label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={aiConfig.temperature}
                onChange={(e) =>
                  setAiConfig((prev) =>
                    prev ? { ...prev, temperature: Number(e.target.value) } : prev,
                  )
                }
                className="w-full accent-[var(--accent)] mt-2"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
              Prompt do Sistema (Instruções de cobrança e vendas)
            </label>
            <textarea
              rows={4}
              value={aiConfig.system_prompt}
              onChange={(e) =>
                setAiConfig((prev) => (prev ? { ...prev, system_prompt: e.target.value } : prev))
              }
              className="cf-input w-full px-3 py-2 text-xs resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <label className="cf-card-subtle p-2.5 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={aiConfig.enabled}
                onChange={(e) =>
                  setAiConfig((prev) => (prev ? { ...prev, enabled: e.target.checked } : prev))
                }
                className="accent-[var(--accent)]"
              />
              Agente ativo
            </label>
            <label className="cf-card-subtle p-2.5 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={aiConfig.auto_send_pix_copy}
                onChange={(e) =>
                  setAiConfig((prev) =>
                    prev ? { ...prev, auto_send_pix_copy: e.target.checked } : prev,
                  )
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
                  setAiConfig((prev) =>
                    prev ? { ...prev, auto_create_leads: e.target.checked } : prev,
                  )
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
            <h3 className="font-display text-base font-bold" style={{ color: "var(--ink)" }}>
              Simulador ao Vivo do Agente IA
            </h3>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
              Testa o fluxo real com cobranças abertas, base de conhecimento e detecção de lead
              comercial.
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
                  <span className="text-[10px] mt-1 font-mono-num" style={{ color: "var(--ink-3)" }}>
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

        <form onSubmit={handleAddKnowledge} className="grid grid-cols-1 md:grid-cols-12 gap-3">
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
                <p className="text-xs mt-1 leading-relaxed" style={{ color: "var(--ink-3)" }}>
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
                    setKnowledge((prev) => prev.map((k) => (k.id === updated.id ? updated : k)));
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
  );
};

export default AutomationAiTab;
