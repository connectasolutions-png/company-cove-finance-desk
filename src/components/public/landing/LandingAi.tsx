import React from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  MessageCircle,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Workflow,
  type LucideIcon,
} from "lucide-react";

interface AiCapability {
  icon: LucideIcon;
  title: string;
  text: string;
  badge: string;
}

const AI_CAPABILITIES: AiCapability[] = [
  {
    icon: Bot,
    title: "Agente de ajuda com IA",
    text: "Um assistente dentro do sistema que responde dúvidas de uso em linguagem natural, com passo a passo e link direto para a tela certa. Funciona em todos os planos pela base de conhecimento oficial e usa IA generativa quando a empresa ativa o provedor.",
    badge: "Disponível em todos os planos",
  },
  {
    icon: BrainCircuit,
    title: "Inteligência financeira",
    text: "Análises de MRR, inadimplência, ticket médio, tendência de recebimento, padrões de pagamento e alertas de variações incomuns para você agir antes do problema virar prejuízo.",
    badge: "Central de IA",
  },
  {
    icon: Workflow,
    title: "Fluxo de IA no WhatsApp",
    text: "Pipeline visual de 5 nós para atendimento e cobrança: gatilho, contexto do cliente, decisão da IA, resposta e registro. Inclui simulador ao vivo e base de conhecimento própria da empresa.",
    badge: "Automação inteligente",
  },
  {
    icon: TrendingUp,
    title: "Recuperação inteligente de inadimplência",
    text: "A IA sugere a melhor abordagem e o melhor momento para cobrar cada cliente em atraso, priorizando quem tem maior chance de pagar e reduzindo o desgaste da régua.",
    badge: "Menos inadimplência",
  },
  {
    icon: Sparkles,
    title: "IA generativa com provedor próprio",
    text: "Conecte OpenAI, Gemini ou Anthropic com a sua chave. O uso é controlado por consentimento, limites mensais do plano e registro de cada chamada, sem compartilhar dados pessoais dos seus clientes.",
    badge: "A partir do plano Pro",
  },
  {
    icon: ShieldCheck,
    title: "IA com controle e privacidade",
    text: "Você decide quando a IA generativa está ativa. Sem provedor configurado, o sistema continua respondendo pela base determinística, sem custo e sem enviar dados para fora.",
    badge: "LGPD e auditoria",
  },
];

const AI_STEPS = [
  "Pergunte em linguagem natural no chat \"Ajuda com IA\" presente em todas as telas internas.",
  "Receba o passo a passo numerado e o link direto para a tela do sistema.",
  "Ative o provedor de IA em Integrações para respostas generativas dentro dos limites do seu plano.",
];

interface LandingAiProps {
  onSignup?: () => void;
}

/**
 * Seção pública de IA — apresenta o agente de ajuda e os recursos de inteligência
 * artificial já implementados no Connect Finance.
 */
export const LandingAi: React.FC<LandingAiProps> = ({ onSignup }) => {
  return (
    <section id="ia" className="cf-landing-section" aria-labelledby="ia-title">
      <div className="cf-landing-container">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> INTELIGÊNCIA ARTIFICIAL NO SISTEMA
        </p>
        <div className="grid md:grid-cols-2 gap-5 items-end mb-10">
          <h2 id="ia-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            O Connect Finance tem <span style={{ color: "var(--accent)" }}>IA</span> para ajudar você
            a usar o sistema e a cobrar melhor.
          </h2>
          <p style={{ color: "var(--ink-2)" }}>
            São duas camadas de inteligência: o <strong>Agente de ajuda</strong>, que orienta sua
            equipe dentro do sistema, e a <strong>Inteligência financeira</strong>, que analisa a
            operação e recomenda ações. A IA generativa é opcional e depende do provedor configurado
            pela empresa.
          </p>
        </div>

        <div className="grid lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 grid sm:grid-cols-2 gap-4">
            {AI_CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <article key={cap.title} className="cf-card cf-card-interactive p-5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="cf-public-icon">
                      <Icon className="size-5" />
                    </div>
                    <span
                      className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: "var(--accent-soft, var(--card-3))", color: "var(--accent)" }}
                    >
                      {cap.badge}
                    </span>
                  </div>
                  <h3 className="font-bold text-base">{cap.title}</h3>
                  <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                    {cap.text}
                  </p>
                </article>
              );
            })}
          </div>

          <div className="lg:col-span-5 min-w-0">
            <div className="cf-landing-dark-panel p-6 sm:p-7 h-full flex flex-col">
              <div className="flex items-center gap-2.5">
                <span className="cf-landing-dark-icon">
                  <MessageCircle className="size-4" />
                </span>
                <div>
                  <p className="font-display font-bold text-base leading-tight">Ajuda com IA</p>
                  <p className="text-[11px]" style={{ color: "var(--noir-ink)", opacity: 0.65 }}>
                    Agente de ajuda dentro do sistema
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-2.5">
                <div
                  className="cf-landing-dark-card p-3 text-xs leading-relaxed"
                  style={{ color: "var(--noir-ink)" }}
                >
                  <span style={{ opacity: 0.7 }}>Você:</span> Como criar minha primeira cobrança PIX?
                </div>
                <div
                  className="cf-landing-dark-card p-3 text-xs leading-relaxed"
                  style={{ color: "var(--noir-ink)" }}
                >
                  <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: "var(--lime)" }}>
                    <Sparkles className="size-3.5" /> Agente de ajuda
                  </span>
                  <p className="mt-1.5" style={{ opacity: 0.88 }}>
                    Abra Cobranças e clique em Nova Cobrança. Informe cliente, valor, vencimento e o
                    CPF do pagador. O QR Code PIX e o Copia e Cola são gerados na hora.
                  </p>
                  <p className="mt-2 text-[10px]" style={{ opacity: 0.6 }}>
                    Exemplo ilustrativo de resposta
                  </p>
                </div>
              </div>

              <ul className="mt-5 space-y-2">
                {AI_STEPS.map((step, idx) => (
                  <li
                    key={step}
                    className="flex items-start gap-2 text-xs leading-relaxed"
                    style={{ color: "var(--noir-ink)", opacity: 0.9 }}
                  >
                    <CheckCircle2 className="size-3.5 mt-0.5 shrink-0" style={{ color: "var(--lime)" }} />
                    <span>
                      <strong className="font-mono-num">{idx + 1}.</strong> {step}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 flex flex-wrap gap-2.5">
                {onSignup ? (
                  <button
                    type="button"
                    onClick={onSignup}
                    className="cf-btn-primary px-4 py-2.5 text-sm inline-flex items-center gap-2 font-semibold"
                  >
                    Testar a IA agora <ArrowRight className="size-4" />
                  </button>
                ) : (
                  <Link
                    to="/vendas"
                    className="cf-btn-primary px-4 py-2.5 text-sm inline-flex items-center gap-2 font-semibold"
                  >
                    Testar a IA agora <ArrowRight className="size-4" />
                  </Link>
                )}
                <a href="/guia.html" target="_blank" rel="noopener noreferrer" className="cf-landing-dark-btn px-4 py-2.5 text-sm">
                  Ver o Guia de Uso
                </a>
              </div>
              <p className="mt-3 text-[11px]" style={{ color: "var(--noir-ink)", opacity: 0.6 }}>
                <PlayCircle className="inline size-3.5 mr-1" />
                No sistema, o botão flutuante "Ajuda com IA" fica no canto inferior direito de todas
                as telas internas.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
