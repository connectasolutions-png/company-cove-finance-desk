import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  CreditCard,
  FileSignature,
  FileText,
  MessageCircle,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  TrendingDown,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";

const PAINS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: AlertTriangle,
    title: "Cobrança que vence e ninguém percebe",
    text: "Sem lembrete automático, o cliente esquece, o prazo passa e o dinheiro fica parado no seu contas a receber.",
  },
  {
    icon: FileText,
    title: "Planilhas e mensagens espalhadas",
    text: "Cada cliente em um lugar, cada cobrança em um arquivo diferente. Fechar o mês vira horas de conferência manual.",
  },
  {
    icon: Clock,
    title: "Tempo perdido respondendo o básico",
    text: "Segunda via, vencimento, comprovante e parcelamento consomem o dia inteiro do seu atendimento.",
  },
];

const SOLUTIONS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: BellRing,
    title: "Régua de cobrança automática",
    text: "Lembretes antes do vencimento, no dia e depois de vencido, com consentimento, opt-out e limites de envio respeitados.",
  },
  {
    icon: CreditCard,
    title: "PIX com baixa automática",
    text: "Cada cobrança gera um PIX. Quando o pagamento é confirmado pelo webhook, a cobrança é baixada e o cliente é atualizado.",
  },
  {
    icon: Smartphone,
    title: "Portal do cliente",
    text: "Seu cliente consulta faturas, paga, pede desconto, parcelamento ou muda o vencimento por um link próprio, sem criar senha.",
  },
  {
    icon: FileSignature,
    title: "Contratos e recorrência",
    text: "Contratos com histórico e geração automática das cobranças conforme a periodicidade combinada.",
  },
  {
    icon: TrendingDown,
    title: "Inadimplência sob controle",
    text: "Veja vencidos, clientes em atraso e a evolução da inadimplência ao longo do tempo, com acordos e negociações.",
  },
  {
    icon: Wallet,
    title: "Financeiro completo",
    text: "Fluxo de caixa, contas a pagar, DRE gerencial, conciliação e relatórios exportáveis em PDF e planilha.",
  },
];

const STEPS: Array<{ icon: LucideIcon; step: string; title: string; text: string }> = [
  {
    icon: UserPlus,
    step: "01",
    title: "Crie sua conta em minutos",
    text: "Cadastre sua empresa, importe ou cadastre seus clientes e configure suas formas de recebimento.",
  },
  {
    icon: Receipt,
    step: "02",
    title: "Emita cobranças e ative a régua",
    text: "Gere cobranças PIX avulsas ou recorrentes e deixe a automação lembrar seus clientes por você.",
  },
  {
    icon: RefreshCw,
    step: "03",
    title: "Receba e acompanhe o resultado",
    text: "Pagamentos confirmados baixam sozinhos. O dashboard mostra recebido, em aberto, vencido e previsão de caixa.",
  },
];

const DIFFERENTIALS = [
  "Dados isolados por empresa, com políticas de acesso no banco",
  "Checkout público com PIX e ativação do plano após confirmação do pagamento",
  "Portal do Cliente por link próprio, com limite de tentativas e revogação",
  "Régua de cobrança com consentimento, opt-out e limites de envio",
  "Planos oficiais com limites claros de clientes, cobranças, mensagens e usuários",
  "Aplicativo instalável (PWA) com notificações e fila offline",
  "API v1/v2 e webhooks para conectar ERPs e sistemas próprios",
  "White label com marca própria e domínio sujeito a DNS e SSL",
];

export const SalesProblem: React.FC = () => {
  return (
    <section id="problema" className="cf-landing-section cf-landing-section-alt" aria-labelledby="sales-problem-title">
      <div className="cf-landing-container">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> O PROBLEMA
        </p>
        <div className="grid md:grid-cols-2 gap-5 items-end mb-10">
          <h2 id="sales-problem-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            O que trava o caixa da maioria das empresas.
          </h2>
          <p style={{ color: "var(--ink-2)" }}>
            Não é falta de cliente. É falta de processo entre o vencimento e o recebimento. Cada dia
            de atraso é dinheiro que você já ganhou e ainda não recebeu.
          </p>
        </div>
        <div className="grid sm:grid-cols-3 gap-4">
          {PAINS.map((pain) => {
            const Icon = pain.icon;
            return (
              <article key={pain.title} className="cf-card p-5 flex flex-col gap-3">
                <div
                  className="cf-public-icon"
                  style={{ backgroundColor: "var(--bad-soft)", color: "var(--bad)" }}
                >
                  <Icon className="size-5" />
                </div>
                <h3 className="font-bold text-base">{pain.title}</h3>
                <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                  {pain.text}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export const SalesSolution: React.FC = () => {
  return (
    <section id="solucao" className="cf-landing-section" aria-labelledby="sales-solution-title">
      <div className="cf-landing-container">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> A SOLUÇÃO
        </p>
        <div className="grid md:grid-cols-2 gap-5 items-end mb-10">
          <h2 id="sales-solution-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            Um sistema que cobra, organiza e mostra o resultado.
          </h2>
          <p style={{ color: "var(--ink-2)" }}>
            Todos os módulos abaixo já estão implementados na plataforma. Integrações e recursos de
            IA dependem da configuração e das credenciais de cada empresa.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {SOLUTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title} className="cf-card cf-card-interactive p-5 flex gap-4">
                <div className="cf-public-icon">
                  <Icon className="size-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-base mb-1.5">{item.title}</h3>
                  <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                    {item.text}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export const SalesSteps: React.FC = () => {
  return (
    <section id="como-funciona" className="cf-landing-section cf-landing-section-alt" aria-labelledby="sales-steps-title">
      <div className="cf-landing-container">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> COMO FUNCIONA
        </p>
        <h2 id="sales-steps-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight mb-10 max-w-2xl">
          Do cadastro ao primeiro recebimento em três passos.
        </h2>
        <div className="grid md:grid-cols-3 gap-4">
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <article key={step.step} className="cf-card p-6 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="cf-public-number font-mono-num">{step.step}</span>
                  <div className="cf-public-icon">
                    <Icon className="size-5" />
                  </div>
                </div>
                <h3 className="font-display text-lg font-bold">{step.title}</h3>
                <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                  {step.text}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export const SalesDifferentials: React.FC = () => {
  return (
    <section id="diferenciais" className="cf-landing-section" aria-labelledby="sales-diff-title">
      <div className="cf-landing-container">
        <div className="cf-landing-dark-panel p-7 sm:p-10 grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 min-w-0">
            <p className="cf-public-kicker" style={{ color: "var(--lime)" }}>
              <span aria-hidden="true" style={{ background: "var(--lime)" }} /> POR QUE ESCOLHER
            </p>
            <h2 id="sales-diff-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
              Feito para quem cobra de verdade.
            </h2>
            <p className="mt-4 text-sm leading-relaxed" style={{ color: "var(--noir-ink)", opacity: 0.8 }}>
              Sem promessa vazia: listamos apenas o que está implementado e verificável no próprio
              produto, com segurança, auditoria e controle de acesso por empresa.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#planos-venda" className="cf-btn-primary px-5 py-3 text-sm inline-flex items-center gap-2">
                Ver planos e preços <ArrowRight className="size-4" />
              </a>
              <a href="#perguntas-venda" className="cf-landing-dark-btn px-5 py-3 text-sm">
                Tirar dúvidas
              </a>
            </div>
          </div>
          <ul className="lg:col-span-7 grid sm:grid-cols-2 gap-2.5">
            {DIFFERENTIALS.map((item) => (
              <li
                key={item}
                className="cf-landing-dark-card p-3.5 flex items-start gap-2.5 text-xs leading-relaxed"
                style={{ color: "var(--noir-ink)" }}
              >
                <CheckCircle2 className="size-4 mt-0.5 shrink-0" style={{ color: "var(--lime)" }} />
                <span style={{ opacity: 0.9 }}>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 mt-6">
          {[
            { icon: ShieldCheck, title: "Segurança por empresa", text: "Cada workspace acessa apenas os próprios dados, com políticas de acesso no banco." },
            { icon: MessageCircle, title: "Cobrança no WhatsApp", text: "Régua e campanhas pela sua instância Evolution API, com consentimento e opt-out." },
            { icon: FileSignature, title: "Contratos recorrentes", text: "Cobranças geradas automaticamente conforme a periodicidade do contrato." },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title} className="cf-card p-5 flex gap-4">
                <div className="cf-public-icon">
                  <Icon className="size-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-base mb-1">{item.title}</h3>
                  <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                    {item.text}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
