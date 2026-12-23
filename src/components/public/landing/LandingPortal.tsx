import React from "react";
import { CheckCircle2, Smartphone } from "lucide-react";
import { PORTAL_ITEMS } from "./landingData";

export const LandingPortal: React.FC = () => {
  return (
    <section id="portal" className="cf-landing-section" aria-labelledby="portal-title">
      <div className="cf-landing-container grid lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 min-w-0">
          <p className="cf-public-kicker">
            <span aria-hidden="true" /> PORTAL DO CLIENTE
          </p>
          <h2 id="portal-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            Ofereça aos seus clientes uma experiência de atendimento e pagamento mais simples, segura
            e transparente.
          </h2>
          <p className="mt-4" style={{ color: "var(--ink-2)" }}>
            Seu cliente acessa por um link próprio, sem criar senha, e resolve o que precisa sem
            sobrecarregar o seu atendimento.
          </p>
          <ul className="mt-6 grid sm:grid-cols-2 gap-2.5">
            {PORTAL_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.label} className="flex items-start gap-2 text-sm">
                  <CheckCircle2 className="size-4 mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
                  <span style={{ color: "var(--ink-2)" }}>{item.label}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="lg:col-span-6 min-w-0 flex justify-center">
          <div className="cf-landing-phone" role="img" aria-label="Ilustração de uma interface de Portal do Cliente em celular, com dados fictícios">
            <div className="cf-landing-phone-notch" />
            <div className="p-4 pt-7 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold">Portal do Cliente</span>
                <Smartphone className="size-3.5" style={{ color: "var(--accent)" }} />
              </div>
              <div className="cf-landing-mock-panel">
                <p className="text-[10px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>
                  Próxima fatura
                </p>
                <p className="font-mono-num font-bold text-lg mt-0.5">R$ 1.290,00</p>
                <p className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                  Vencimento 10/06 · Demonstração
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="cf-landing-mock-kpi text-center">
                  <span className="text-[10px]" style={{ color: "var(--ink-3)" }}>Faturas</span>
                  <strong className="block text-sm font-mono-num">3</strong>
                </div>
                <div className="cf-landing-mock-kpi text-center">
                  <span className="text-[10px]" style={{ color: "var(--ink-3)" }}>Pagas</span>
                  <strong className="block text-sm font-mono-num" style={{ color: "var(--good)" }}>2</strong>
                </div>
              </div>
              <div className="cf-landing-mock-panel space-y-1.5">
                <p className="text-[10px] font-semibold">Solicitações</p>
                <div className="flex items-center justify-between text-[10px]" style={{ color: "var(--ink-2)" }}>
                  <span>Alteração de vencimento</span>
                  <span className="px-1.5 py-0.5 rounded-full" style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}>
                    Em análise
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px]" style={{ color: "var(--ink-2)" }}>
                  <span>Desconto e parcelamento</span>
                  <span className="px-1.5 py-0.5 rounded-full" style={{ backgroundColor: "var(--good-soft)", color: "var(--good)" }}>
                    Aprovada
                  </span>
                </div>
              </div>
              <div className="cf-btn-primary w-full py-2 text-center text-[11px]">Pagar com PIX</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
