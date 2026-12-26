import React, { useEffect, useRef, useState } from "react";
import { Bot, ExternalLink, MessageCircle, Send, Sparkles, X } from "lucide-react";
import { Link } from "@/lib/router-compat";
import { advancedApi, type HelpAgentAnswer } from "@/services/advanced";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  steps?: string[];
  links?: Array<{ label: string; to: string }>;
  source?: "knowledge_base" | "ai";
}

const QUICK_QUESTIONS = [
  "Como criar minha primeira cobrança PIX?",
  "Como conectar o WhatsApp?",
  "Como usar a regra 50/30/20 para economizar?",
  "Quais são os planos e limites?",
];

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Etapa 79 — Agente de ajuda com IA.
 * Botão flutuante que abre um chat de orientação sobre o uso do sistema.
 * Funciona em todos os planos (base de conhecimento) e usa IA generativa quando o
 * provedor da empresa está ativo e dentro dos limites.
 */
export const HelpAgentWidget: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>(QUICK_QUESTIONS);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open, asking]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Permite abrir o agente de ajuda a partir de qualquer botão do sistema.
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("cf:open-help-agent", onOpen);
    return () => window.removeEventListener("cf:open-help-agent", onOpen);
  }, []);

  async function ask(text: string) {
    const q = text.trim();
    if (q.length < 3 || asking) return;
    const history = messages
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { id: newId(), role: "user", content: q }]);
    setQuestion("");
    setAsking(true);
    try {
      const res: HelpAgentAnswer = await advancedApi.helpAgent.ask(q, history);
      setMessages((prev) => [
        ...prev,
        {
          id: newId(),
          role: "assistant",
          content: res.answer,
          steps: res.steps,
          links: res.links,
          source: res.source,
        },
      ]);
      if (res.suggestions.length > 0) setSuggestions(res.suggestions.slice(0, 4));
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: newId(),
          role: "assistant",
          content:
            err instanceof Error
              ? `Não consegui consultar o agente agora (${err.message}). Abra o Guia de Uso pelo botão "Guia" aqui no topo do chat ou pelo botão de ajuda (?) no topo da tela.`
              : "Não consegui consultar o agente agora. Abra o Guia de Uso pelo botão \"Guia\" aqui no topo do chat ou pelo botão de ajuda (?) no topo da tela.",
          links: [{ label: "Guia do usuário", to: "/guia.html" }],
          source: "knowledge_base",
        },
      ]);
    } finally {
      setAsking(false);
    }
  }

  return (
    <>
      {open ? (
        <div
          role="dialog"
          aria-label="Agente de ajuda Connect Finance"
          className="fixed bottom-5 right-4 z-40 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border flex flex-col overflow-hidden"
          style={{
            backgroundColor: "var(--card)",
            borderColor: "var(--line)",
            color: "var(--ink)",
            boxShadow: "var(--shadow-md)",
            maxHeight: "min(560px, calc(100vh - 6rem))",
          }}
        >
          <div
            className="flex items-center justify-between gap-2 px-4 py-3 border-b shrink-0"
            style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2, var(--card))" }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
              >
                <Bot className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold leading-tight truncate">Agente de ajuda</p>
                <p className="text-[11px] truncate" style={{ color: "var(--ink-3)" }}>
                  Orientação sobre o Connect Finance
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <a
                href="/guia.html"
                target="_blank"
                rel="noopener noreferrer"
                title="Abrir o Guia de Uso completo"
                aria-label="Abrir o Guia de Uso completo"
                className="h-8 px-2 rounded-full inline-flex items-center gap-1 text-[11px] font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                style={{ color: "var(--accent)" }}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Guia</span>
              </a>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar agente de ajuda"
                className="w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                style={{ color: "var(--ink-2)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {messages.length === 0 ? (
              <div className="space-y-2">
                <p className="text-xs" style={{ color: "var(--ink-2)" }}>
                  Olá! Sou o agente de ajuda do Connect Finance. Pergunte como usar qualquer recurso do
                  sistema — cobranças PIX, WhatsApp, automação, IA, planos, portal do cliente e mais.
                  Minhas respostas seguem o Guia de Uso oficial do sistema.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_QUESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void ask(s)}
                      className="text-[11px] px-2.5 py-1 rounded-full border transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                      style={{ borderColor: "var(--line)", color: "var(--ink-2)" }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <a
                  href="/guia.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold"
                  style={{ color: "var(--accent)" }}
                >
                  Abrir o Guia de Uso completo
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ) : null}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className="max-w-[88%] rounded-2xl px-3 py-2 text-xs leading-relaxed space-y-1.5"
                  style={
                    m.role === "user"
                      ? { backgroundColor: "var(--accent)", color: "#ffffff" }
                      : { backgroundColor: "var(--card-3, var(--card))", color: "var(--ink)" }
                  }
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  {m.steps && m.steps.length > 0 ? (
                    <ol className="list-decimal pl-4 space-y-0.5" style={{ color: "var(--ink-2)" }}>
                      {m.steps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  ) : null}
                  {m.links && m.links.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {m.links.map((l) =>
                        l.to.endsWith(".html") ? (
                          <a
                            key={l.to}
                            href={l.to}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-full border"
                            style={{ borderColor: "var(--line-2)", color: "var(--accent)" }}
                          >
                            {l.label}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <Link
                            key={l.to}
                            to={l.to}
                            onClick={() => setOpen(false)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-full border"
                            style={{ borderColor: "var(--line-2)", color: "var(--accent)" }}
                          >
                            {l.label}
                          </Link>
                        ),
                      )}
                    </div>
                  ) : null}
                  {m.role === "assistant" && m.source === "ai" ? (
                    <p className="text-[10px] inline-flex items-center gap-1" style={{ color: "var(--ink-3)" }}>
                      <Sparkles className="w-3 h-3" /> Resposta gerada por IA
                    </p>
                  ) : null}
                </div>
              </div>
            ))}

            {asking ? (
              <div className="flex justify-start">
                <div
                  className="rounded-2xl px-3 py-2 text-xs"
                  style={{ backgroundColor: "var(--card-3, var(--card))", color: "var(--ink-3)" }}
                >
                  Consultando a ajuda...
                </div>
              </div>
            ) : null}
          </div>

          {messages.length > 0 && suggestions.length > 0 ? (
            <div className="px-4 pb-2 flex flex-wrap gap-1.5 shrink-0">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={asking}
                  onClick={() => void ask(s)}
                  className="text-[10px] px-2 py-1 rounded-full border transition-colors hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50"
                  style={{ borderColor: "var(--line)", color: "var(--ink-2)" }}
                >
                  {s}
                </button>
              ))}
            </div>
          ) : null}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(question);
            }}
            className="flex items-center gap-2 px-3 py-3 border-t shrink-0"
            style={{ borderColor: "var(--line)" }}
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Digite sua dúvida..."
              aria-label="Sua dúvida para o agente de ajuda"
              className="cf-input flex-1 min-w-0 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={asking || question.trim().length < 3}
              aria-label="Enviar pergunta"
              className="cf-btn-primary w-9 h-9 rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? "Fechar agente de ajuda" : "Abrir agente de ajuda com IA"}
        aria-expanded={open}
        title="Agente de ajuda"
        className="fixed bottom-5 right-4 z-40 h-12 pl-4 pr-5 rounded-full inline-flex items-center gap-2 text-xs font-semibold transition-transform hover:scale-[1.03] active:scale-95"
        style={{
          backgroundColor: "var(--accent)",
          color: "#ffffff",
          boxShadow: "var(--shadow-md)",
          display: open ? "none" : undefined,
        }}
      >
        <MessageCircle className="w-4 h-4" />
        <span className="hidden sm:inline">Ajuda com IA</span>
      </button>
    </>
  );
};
