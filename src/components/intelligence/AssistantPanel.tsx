import React, { useState } from "react";
import { Bot, Send, Sparkles } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelAnswer } from "@/services/advanced";
import { formatCurrencyBRL } from "@/utils/validators";

const SUGGESTIONS = [
  "Quanto recebi neste mês?",
  "Qual o valor em aberto?",
  "Quais clientes estão mais atrasados?",
  "Qual minha previsão de recebimento?",
  "Como está meu fluxo de caixa?",
  "Qual foi minha taxa de recuperação?",
  "Qual foi meu faturamento nos últimos seis meses?",
  "Quais clientes apresentam maior risco de inadimplência?",
  "Quais despesas mais cresceram?",
  "Qual é minha receita recorrente?",
  "Quais contratos estão próximos do vencimento?",
];

const KIND_LABEL: Record<string, string> = {
  realized: "Valor realizado",
  forecast: "Valor previsto",
  estimated: "Valor estimado",
  mixed: "Misto",
};

export const AssistantPanel: React.FC = () => {
  const { notify } = useApp();
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<IntelAnswer | null>(null);

  async function ask(text: string) {
    const q = text.trim();
    if (q.length < 3) {
      notify("Descreva sua pergunta.", "warn");
      return;
    }
    setAsking(true);
    try {
      const res = await advancedApi.intelligence.ask(q);
      setAnswer(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao consultar o assistente.", "bad");
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="cf-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4" style={{ color: "var(--accent)" }} />
          <h2 className="font-display text-base font-bold">Assistente financeiro</h2>
        </div>
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          Pergunte em linguagem natural. As respostas usam apenas dados reais da sua empresa e informam
          os critérios e o período utilizados. O assistente não executa pagamentos, cobranças ou
          alterações — apenas consulta e explica.
        </p>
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
            placeholder="Ex.: Quanto ainda tenho para receber?"
            className="cf-input flex-1 min-w-[220px] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={asking}
            className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            {asking ? "Consultando..." : "Perguntar"}
          </button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setQuestion(s);
                void ask(s);
              }}
              className="text-[11px] px-2 py-1 rounded-full border transition-colors"
              style={{ borderColor: "var(--line)", color: "var(--ink-2)" }}
            >
              {s}
            </button>
          ))}
        </div>
      </section>

      {answer ? (
        <section className="cf-card p-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="w-4 h-4" style={{ color: "var(--accent)" }} />
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
              style={{ backgroundColor: "var(--card-3)", color: "var(--ink-2)" }}
            >
              {KIND_LABEL[answer.kind] ?? answer.kind}
            </span>
            <span className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              Período: {answer.period.from} a {answer.period.to}
            </span>
          </div>
          <p className="text-sm font-semibold">{answer.answer}</p>
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            Critério: {answer.criteria}
          </p>
          {answer.generative ? (
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {answer.generative.used
                ? `Resposta complementada por IA generativa (${answer.generative.provider}/${answer.generative.model}). Enviados apenas números agregados, sem dados pessoais.`
                : `Resposta calculada por regras determinísticas. ${answer.generative.reason}`}
            </p>
          ) : null}
          {answer.insufficient_data ? (
            <p className="text-xs" style={{ color: "var(--warn)" }}>
              Não há dados suficientes para uma resposta completa neste momento.
            </p>
          ) : null}

          {answer.chart ? (
            <div className="space-y-1">
              <p className="text-xs font-semibold">{answer.chart.label}</p>
              <div className="flex items-end gap-2 h-32">
                {answer.chart.points.map((p) => {
                  const max = Math.max(1, ...answer.chart!.points.map((x) => x.value));
                  return (
                    <div key={p.label} className="flex-1 flex flex-col items-center gap-1">
                      <div
                        title={formatCurrencyBRL(p.value)}
                        className="w-full max-w-[36px] rounded-t"
                        style={{
                          height: `${Math.max(2, (p.value / max) * 100)}%`,
                          backgroundColor: "var(--accent)",
                        }}
                      />
                      <span className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                        {p.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {answer.tables.map((t) => (
            <div key={t.title} className="space-y-1">
              <p className="text-xs font-semibold">{t.title}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                      {t.columns.map((c) => (
                        <th key={c} className="py-1.5 pr-3">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {t.rows.map((row, i) => (
                      <tr key={i} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                        {row.map((cell, j) => (
                          <td key={j} className="py-1.5 pr-3">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
};
