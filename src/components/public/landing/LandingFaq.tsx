import React from "react";
import { ArrowRight } from "lucide-react";
import { FAQ_ITEMS } from "./landingData";

export const LandingFaq: React.FC = () => {
  return (
    <section id="perguntas" className="cf-landing-section" aria-labelledby="faq-title">
      <div className="cf-landing-container max-w-3xl">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> PERGUNTAS FREQUENTES
        </p>
        <h2 id="faq-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight mb-8">
          Tire suas dúvidas antes de começar.
        </h2>
        <div>
          {FAQ_ITEMS.map((item) => (
            <details key={item.question} className="cf-public-faq">
              <summary className="font-semibold cursor-pointer py-5">{item.question}</summary>
              <p className="pb-5 text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
};

interface LandingFinalCtaProps {
  onSignup: () => void;
}

export const LandingFinalCta: React.FC<LandingFinalCtaProps> = ({ onSignup }) => {
  return (
    <section id="comecar" className="cf-landing-section" aria-labelledby="cta-title">
      <div className="cf-landing-container">
        <div className="cf-landing-dark-panel p-8 sm:p-12 text-center">
          <h2 id="cta-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight max-w-2xl mx-auto">
            Tenha mais controle financeiro e transforme sua gestão.
          </h2>
          <p className="mt-4 max-w-xl mx-auto text-sm sm:text-base" style={{ color: "var(--noir-ink)", opacity: 0.82 }}>
            Centralize sua operação financeira, automatize cobranças e acompanhe os resultados do seu
            negócio com o Connect Finance.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={onSignup}
              className="cf-btn-primary px-6 py-3.5 inline-flex items-center gap-2 font-semibold"
            >
              Começar gratuitamente <ArrowRight className="size-4" />
            </button>
            <a href="#planos" className="cf-landing-dark-btn px-5 py-3.5 text-sm">
              Conhecer os planos
            </a>
          </div>
          <p className="text-[11px] mt-4" style={{ color: "var(--noir-ink)", opacity: 0.6 }}>
            Teste gratuito de 7 dias, sem cartão. Planos pagos a partir de R$ 29,90/mês.
          </p>
        </div>
      </div>
    </section>
  );
};
