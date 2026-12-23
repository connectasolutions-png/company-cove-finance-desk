import React from "react";
import { INTEGRATIONS } from "./landingData";

export const LandingIntegrations: React.FC = () => {
  return (
    <section id="integracoes" className="cf-landing-section cf-landing-section-alt" aria-labelledby="integracoes-title">
      <div className="cf-landing-container">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> AUTOMAÇÃO E INTEGRAÇÕES
        </p>
        <div className="grid md:grid-cols-2 gap-5 items-end mb-10">
          <h2 id="integracoes-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            Conecte o Connect Finance aos serviços que você já usa.
          </h2>
          <p style={{ color: "var(--ink-2)" }}>
            A disponibilidade de cada integração depende da configuração e das credenciais
            correspondentes na sua empresa. Nenhuma integração é ativada automaticamente.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          {INTEGRATIONS.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title} className="cf-card p-5 flex gap-4">
                <div className="cf-public-icon">
                  <Icon className="size-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-base mb-1.5">{item.title}</h3>
                  <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                    {item.text}
                  </p>
                  <p className="text-xs mt-2 font-semibold" style={{ color: "var(--accent)" }}>
                    {item.benefit}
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
