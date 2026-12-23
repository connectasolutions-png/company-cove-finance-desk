import React from "react";
import { BENEFITS, FEATURES } from "./landingData";

export const LandingBenefits: React.FC = () => {
  return (
    <section id="beneficios" className="cf-landing-section" aria-labelledby="beneficios-title">
      <div className="cf-landing-container">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> BENEFÍCIOS
        </p>
        <div className="grid md:grid-cols-2 gap-5 items-end mb-10">
          <h2 id="beneficios-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            Mais controle, menos trabalho repetitivo.
          </h2>
          <p style={{ color: "var(--ink-2)" }}>
            Tudo o que acontece antes, durante e depois do recebimento em um só ambiente, com o
            histórico do cliente sempre à mão.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {BENEFITS.map((b) => {
            const Icon = b.icon;
            return (
              <article key={b.title} className="cf-card cf-card-interactive p-5 flex gap-4">
                <div className="cf-public-icon">
                  <Icon className="size-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-base mb-1.5">{b.title}</h3>
                  <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                    {b.text}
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

export const LandingFeatures: React.FC = () => {
  return (
    <section id="funcionalidades" className="cf-landing-section cf-landing-section-alt" aria-labelledby="funcionalidades-title">
      <div className="cf-landing-container">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> FUNCIONALIDADES
        </p>
        <div className="grid md:grid-cols-2 gap-5 items-end mb-10">
          <h2 id="funcionalidades-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            Módulos que cobrem o ciclo financeiro completo.
          </h2>
          <p style={{ color: "var(--ink-2)" }}>
            Recursos já implementados na plataforma. Integrações e recursos de IA dependem da
            configuração e das credenciais de cada empresa.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <article key={f.title} className="cf-card p-5 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <div className="cf-public-icon">
                    <Icon className="size-5" />
                  </div>
                  <h3 className="font-bold text-base">{f.title}</h3>
                </div>
                <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                  {f.text}
                </p>
                {f.note && (
                  <p className="text-[11px] mt-auto" style={{ color: "var(--ink-3)" }}>
                    {f.note}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
