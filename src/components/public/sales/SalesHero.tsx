import React from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  CreditCard,
  FileSignature,
  LayoutDashboard,
  MessageCircle,
  PlayCircle,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingDown,
  Wallet,
} from "lucide-react";

interface SalesHeroProps {
  brandName: string;
  brandInitials: string;
  logoUrl?: string;
  onStart: () => void;
  onDemo: () => void;
}

const HERO_POINTS = [
  "7 dias de teste gratuito, sem cartão",
  "Cobrança PIX com baixa automática",
  "Régua de cobrança no WhatsApp",
  "Portal do cliente por link próprio",
  "Agente de ajuda com IA dentro do sistema",
];

const HERO_STATS = [
  { icon: CreditCard, value: "PIX", label: "baixa automática ao confirmar o pagamento" },
  { icon: BellRing, value: "Régua", label: "lembretes e campanhas agendadas" },
  { icon: FileSignature, value: "Contratos", label: "cobranças recorrentes geradas sozinhas" },
  { icon: Sparkles, value: "IA", label: "análises e recomendações da sua operação" },
];

const HERO_MODULES = [
  { icon: LayoutDashboard, label: "Dashboard financeiro" },
  { icon: Wallet, label: "Cobranças e pagamentos" },
  { icon: MessageCircle, label: "Automação WhatsApp" },
  { icon: Smartphone, label: "Portal do cliente" },
  { icon: TrendingDown, label: "Inadimplência sob controle" },
  { icon: ShieldCheck, label: "Segurança e auditoria" },
];

export const SalesHero: React.FC<SalesHeroProps> = ({
  brandName,
  brandInitials,
  logoUrl,
  onStart,
  onDemo,
}) => {
  return (
    <section className="cf-sales-hero" aria-labelledby="sales-hero-title">
      <div className="cf-landing-container grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        <div className="lg:col-span-7 min-w-0">
          <p className="cf-public-kicker">
            <span aria-hidden="true" /> SISTEMA DE GESTÃO FINANCEIRA E COBRANÇAS
          </p>
          <h1 id="sales-hero-title" className="cf-public-title font-display">
            Pare de perder dinheiro com <span>cobrança atrasada</span> e planilhas espalhadas.
          </h1>
          <p className="mt-6 text-lg leading-relaxed max-w-2xl" style={{ color: "var(--ink-2)" }}>
            O {brandName} reúne clientes, cobranças PIX, régua de cobrança no WhatsApp, contratos
            recorrentes, portal do cliente, relatórios e <strong>inteligência artificial</strong> em
            um único sistema. Você cobra mais rápido, recebe antes e enxerga o caixa inteiro em uma
            tela.
          </p>

          <ul className="mt-6 grid sm:grid-cols-2 gap-2.5">
            {HERO_POINTS.map((point) => (
              <li key={point} className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="size-4 mt-0.5 shrink-0" style={{ color: "var(--good)" }} />
                <span style={{ color: "var(--ink-2)" }}>{point}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onStart}
              className="cf-btn-primary px-6 py-3.5 inline-flex items-center gap-2 font-semibold"
            >
              Quero começar agora <ArrowRight className="size-4" />
            </button>
            <Link to="/site" className="cf-btn-secondary px-5 py-3.5 inline-flex items-center gap-2">
              Ver o sistema completo
            </Link>
            <button
              type="button"
              onClick={onDemo}
              className="inline-flex items-center gap-1.5 px-2 py-3.5 text-sm font-semibold hover:underline"
              style={{ color: "var(--ink-2)" }}
            >
              <PlayCircle className="size-4" /> Explorar demonstração
            </button>
          </div>

          <p className="mt-5 text-xs" style={{ color: "var(--ink-3)" }}>
            Planos a partir de R$ 29,90/mês ou pagamento único de R$ 99,90 no Vitalício. Cancele ou
            troque de plano quando quiser.
          </p>
        </div>

        <div className="lg:col-span-5 min-w-0">
          <div className="cf-landing-dark-panel p-6 sm:p-7">
            <div className="flex items-center gap-2.5">
              {logoUrl ? (
                <img src={logoUrl} alt={`Logotipo ${brandName}`} className="w-9 h-9 rounded-xl object-contain" />
              ) : (
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center font-display font-extrabold text-sm"
                  style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
                >
                  {brandInitials}
                </span>
              )}
              <div className="min-w-0">
                <p className="font-display font-bold text-base leading-tight">{brandName}</p>
                <p className="text-[11px]" style={{ color: "var(--noir-ink)", opacity: 0.65 }}>
                  Do vencimento ao recebimento, em um só lugar
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              {HERO_STATS.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.value} className="cf-landing-dark-card p-3.5 min-w-0">
                    <span className="cf-landing-dark-icon">
                      <Icon className="size-4" />
                    </span>
                    <strong className="block font-display text-lg mt-2.5 leading-none">{stat.value}</strong>
                    <p className="text-[11px] mt-1.5 leading-snug" style={{ color: "var(--noir-ink)", opacity: 0.72 }}>
                      {stat.label}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 space-y-1.5">
              {HERO_MODULES.map((mod) => {
                const Icon = mod.icon;
                return (
                  <div
                    key={mod.label}
                    className="flex items-center gap-2.5 text-xs py-1.5"
                    style={{ color: "var(--noir-ink)", opacity: 0.88 }}
                  >
                    <Icon className="size-3.5 shrink-0" style={{ color: "var(--lime)" }} />
                    <span>{mod.label}</span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onStart}
              className="cf-btn-primary w-full mt-5 px-4 py-3 text-sm inline-flex items-center justify-center gap-2 font-semibold"
            >
              Começar meu teste gratuito <ArrowRight className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
