import React from "react";
import { ArrowRight } from "lucide-react";
import { PARTNER_ITEMS, SUPPORT_EMAIL } from "./landingData";

export const LandingPartners: React.FC = () => {
  return (
    <section id="parceiros" className="cf-landing-section" aria-labelledby="parceiros-title">
      <div className="cf-landing-container">
        <div className="cf-landing-dark-panel p-7 sm:p-12">
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 min-w-0">
              <p className="cf-public-kicker" style={{ color: "var(--lime)" }}>
                <span aria-hidden="true" style={{ background: "var(--lime)" }} /> WHITE LABEL E PARCEIROS
              </p>
              <h2 id="parceiros-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
                Leve sua própria marca para o mercado financeiro.
              </h2>
              <p className="mt-4 text-sm leading-relaxed" style={{ color: "var(--noir-ink)", opacity: 0.82 }}>
                Revenda a plataforma com identidade visual própria, gerencie sua carteira de empresas
                vinculadas e acompanhe comissões e solicitações de repasse.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=Quero%20ser%20parceiro%20Connect%20Finance`}
                  className="cf-btn-primary px-5 py-3 text-sm inline-flex items-center gap-2"
                >
                  Quero ser parceiro <ArrowRight className="size-4" />
                </a>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=D%C3%BAvidas%20sobre%20o%20programa%20de%20parceiros`}
                  className="cf-landing-dark-btn px-5 py-3 text-sm"
                >
                  Falar com a equipe
                </a>
              </div>
              <p className="text-[11px] mt-4" style={{ color: "var(--noir-ink)", opacity: 0.6 }}>
                O cadastro de parceiro é feito por contato com a equipe. Domínio próprio depende da
                configuração de DNS e da emissão de SSL. Repasses são solicitados e analisados, sem
                transferência automática.
              </p>
            </div>

            <div className="lg:col-span-7 grid sm:grid-cols-2 gap-3">
              {PARTNER_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <article key={item.title} className="cf-landing-dark-card p-4 flex gap-3">
                    <span className="cf-landing-dark-icon">
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm">{item.title}</h3>
                      <p className="text-xs mt-1" style={{ color: "var(--noir-ink)", opacity: 0.72 }}>
                        {item.text}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
