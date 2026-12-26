import React from "react";
import { ArrowRight, CheckCircle2, Clock, PlayCircle, Sparkles, TrendingUp, Wallet } from "lucide-react";
import { MiniLineChart, DonutChart } from "@/components/DashboardCharts";
import { formatCurrencyBRL } from "@/utils/validators";
import { DEMO_CHARGES, DEMO_SERIES, DEMO_STATUS } from "./landingData";

interface LandingHeroProps {
  onSignup: () => void;
  onDemo: () => void;
}

const STATUS_COLOR: Record<string, string> = {
  Pago: "var(--good)",
  Pendente: "var(--warn)",
  Vencido: "var(--bad)",
};

export const LandingHero: React.FC<LandingHeroProps> = ({ onSignup, onDemo }) => {
  return (
    <section id="visao-geral" className="cf-landing-hero" aria-labelledby="hero-title">
      <div className="cf-landing-container grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        <div className="lg:col-span-6 min-w-0">
          <p className="cf-public-kicker">
            <span aria-hidden="true" /> PLATAFORMA DE GESTÃO FINANCEIRA
          </p>
          <h1 id="hero-title" className="cf-public-title font-display">
            Sua gestão financeira mais <span>inteligente</span>, automatizada e conectada.
          </h1>
          <p className="mt-6 text-lg leading-relaxed max-w-xl" style={{ color: "var(--ink-2)" }}>
            Gerencie clientes, cobranças, pagamentos e recebimentos em uma única plataforma.
            Automatize processos, acompanhe resultados e conte com <strong>inteligência artificial</strong>{" "}
            para orientar sua equipe e analisar sua operação.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onSignup}
              className="cf-btn-primary px-6 py-3.5 inline-flex items-center gap-2 font-semibold"
            >
              Começar agora <ArrowRight className="size-4" />
            </button>
            <a href="#funcionalidades" className="cf-btn-secondary px-5 py-3.5 inline-flex items-center gap-2">
              Conhecer funcionalidades
            </a>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs" style={{ color: "var(--ink-3)" }}>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5" style={{ color: "var(--good)" }} /> 7 dias de teste gratuito
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5" style={{ color: "var(--good)" }} /> Sem cartão para testar
            </span>
            <a href="#ia" className="inline-flex items-center gap-1.5 hover:underline">
              <Sparkles className="size-3.5" style={{ color: "var(--accent)" }} /> IA e agente de ajuda inclusos
            </a>
            <button type="button" onClick={onDemo} className="inline-flex items-center gap-1.5 hover:underline">
              <PlayCircle className="size-3.5" /> Explorar demonstração
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 min-w-0">
          <figure className="mb-4">
            <img
              src="https://054b8bb7.sslip.io/uploads/og_brand_3a65be215f.png"
              alt="Connect Finance — sistema de cobrança PIX, gestão financeira e automação"
              width={1200}
              height={630}
              loading="eager"
              decoding="async"
              className="w-full h-auto rounded-2xl border"
              style={{ borderColor: "var(--line-2)", boxShadow: "var(--shadow-md)" }}
            />
          </figure>
          <div className="cf-landing-mockup" role="img" aria-label="Ilustração do dashboard financeiro do Connect Finance com dados fictícios de demonstração">
            <div className="cf-public-screen-bar">
              <span />
              <span />
              <span />
              <strong>Connect Finance · Demonstração ilustrativa</strong>
            </div>
            <div className="p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { label: "Recebido", value: 29800, icon: TrendingUp, tone: "var(--good)" },
                  { label: "Em aberto", value: 8420, icon: Clock, tone: "var(--warn)" },
                  { label: "Vencido", value: 1450, icon: Wallet, tone: "var(--bad)" },
                ].map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <div key={kpi.label} className="cf-landing-mock-kpi">
                      <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>
                        <Icon className="size-3" style={{ color: kpi.tone }} /> {kpi.label}
                      </span>
                      <strong className="font-mono-num text-sm sm:text-base block mt-1">
                        {formatCurrencyBRL(kpi.value)}
                      </strong>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <div className="sm:col-span-3 cf-landing-mock-panel">
                  <p className="text-xs font-semibold mb-1">Recebimentos por mês</p>
                  <MiniLineChart data={DEMO_SERIES} height={120} format={formatCurrencyBRL} />
                </div>
                <div className="sm:col-span-2 cf-landing-mock-panel">
                  <p className="text-xs font-semibold mb-2">Cobranças</p>
                  <DonutChart data={DEMO_STATUS} size={92} centerValue="62" centerLabel="total" />
                </div>
              </div>

              <div className="cf-landing-mock-panel">
                <p className="text-xs font-semibold mb-2">Cobranças recentes</p>
                <div className="space-y-1.5">
                  {DEMO_CHARGES.map((c) => (
                    <div key={c.client} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate" style={{ color: "var(--ink-2)" }}>
                        {c.client} · {c.title}
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-num font-semibold">{formatCurrencyBRL(c.amount)}</span>
                        <span
                          className="px-1.5 py-0.5 rounded-full font-semibold"
                          style={{ color: STATUS_COLOR[c.status], backgroundColor: "var(--card-3)" }}
                        >
                          {c.status}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <p className="text-[11px] mt-2 text-center" style={{ color: "var(--ink-3)" }}>
            Ilustração com dados fictícios de demonstração. Nenhuma informação real de cliente é exibida.
          </p>
        </div>
      </div>
    </section>
  );
};
