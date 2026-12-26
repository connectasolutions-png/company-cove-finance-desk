import React from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { SECURITY_ITEMS } from "./landingData";

const DIFFERENTIALS = [
  "Dados isolados por empresa, com políticas de acesso no banco",
  "Checkout público com PIX e ativação do plano após confirmação do pagamento",
  "Portal do Cliente por link próprio, com limite de tentativas e revogação",
  "Régua de cobrança com consentimento, opt-out e limites de envio",
  "Planos oficiais com limites claros de clientes, cobranças, mensagens e usuários",
  "White label com marca própria e domínio sujeito a DNS e SSL",
];

export const LandingTrust: React.FC = () => {
  return (
    <section id="seguranca" className="cf-landing-section" aria-labelledby="seguranca-title">
      <div className="cf-landing-container">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> SEGURANÇA E CONFIANÇA
        </p>
        <div className="grid md:grid-cols-2 gap-5 items-end mb-10">
          <h2 id="seguranca-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            Recursos de segurança já implementados na plataforma.
          </h2>
          <p style={{ color: "var(--ink-2)" }}>
            Controles técnicos aplicados ao dia a dia da operação. Nenhum sistema é imune a riscos:
            descrevemos apenas o que está implementado.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {SECURITY_ITEMS.map((item) => {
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
                </div>
              </article>
            );
          })}
        </div>

        <div className="cf-card p-6 mt-6 grid md:grid-cols-2 gap-6">
          <div>
            <h3 className="font-display text-xl font-bold flex items-center gap-2">
              <ShieldCheck className="size-5" style={{ color: "var(--accent)" }} />
              Diferenciais comprováveis
            </h3>
            <p className="text-sm mt-2" style={{ color: "var(--ink-2)" }}>
              Enquanto não houver depoimentos autorizados de clientes, apresentamos apenas
              diferenciais verificáveis no próprio produto.
            </p>
          </div>
          <ul className="space-y-2">
            {DIFFERENTIALS.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="size-4 mt-0.5 shrink-0" style={{ color: "var(--good)" }} />
                <span style={{ color: "var(--ink-2)" }}>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs mt-4" style={{ color: "var(--ink-3)" }}>
          Documentos legais publicados:{" "}
          <Link to="/privacidade" className="font-semibold hover:underline" style={{ color: "var(--accent)" }}>
            Política de Privacidade
          </Link>{" "}
          e{" "}
          <Link to="/termos" className="font-semibold hover:underline" style={{ color: "var(--accent)" }}>
            Termos de Uso
          </Link>
          . Os documentos descrevem os papéis de controlador e operadora, as bases legais, as medidas de
          segurança e o canal do titular; a empresa contratante pode complementar as informações específicas
          do seu negócio no módulo de Privacidade.
        </p>
      </div>
    </section>
  );
};
