import React from "react";
import { ArrowRight, Gift, Share2, TrendingUp, Users } from "lucide-react";
import type { PublicPromoPayload } from "@/services/promo";

interface LandingReferralSectionProps {
  promo: PublicPromoPayload;
  onSignup: () => void;
}

/**
 * Etapa 49 — seção institucional do programa de indicação.
 * Só aparece quando o programa está habilitado no servidor; nunca expõe dados de clientes.
 */
export const LandingReferralSection: React.FC<LandingReferralSectionProps> = ({ promo, onSignup }) => {
  const referral = promo.referral;
  if (!referral.enabled) return null;
  const notice = promo.notices.find((n) => n.referral_program && n.pages.includes("home"));
  const title = notice?.title || "Indique o Connect Finance e ganhe descontos!";
  const body =
    notice?.body ||
    "Convide outras empresas para conhecer o Connect Finance e conquiste benefícios exclusivos.";
  const accent = notice?.accent_color && /^#[0-9a-fA-F]{6}$/.test(notice.accent_color) ? notice.accent_color : "#0ea5e9";

  const steps = [
    {
      icon: Share2,
      title: "Compartilhe seu link",
      text: "Cada empresa cliente tem um código e um link exclusivo de indicação dentro do painel.",
    },
    {
      icon: Users,
      title: "A empresa indicada contrata",
      text: `O novo cliente recebe ${referral.discount_label || "uma condição especial"} ao assinar um plano elegível.`,
    },
    {
      icon: TrendingUp,
      title: "Você ganha desconto",
      text: "Quando o pagamento é confirmado pelo provedor (Mercado Pago, Pagar.me ou Stripe), sua recompensa é liberada automaticamente.",
    },
  ];

  return (
    <section
      id="indique-e-ganhe"
      className="cf-landing-section"
      aria-labelledby="indique-title"
      style={{ background: `linear-gradient(180deg, ${accent}10 0%, transparent 100%)` }}
    >
      <div className="cf-landing-container">
        <div className="grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 min-w-0">
            <p className="cf-public-kicker">
              <span aria-hidden="true" /> PROGRAMA DE INDICAÇÃO
            </p>
            <h2 id="indique-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
              {title}
            </h2>
            <p className="mt-4" style={{ color: "var(--ink-2)" }}>
              {body}
            </p>
            <p className="mt-2 text-sm" style={{ color: "var(--ink-2)" }}>
              Quanto mais empresas você indicar, maiores poderão ser seus descontos!
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={onSignup} className="cf-btn-primary px-5 py-3 text-sm inline-flex items-center gap-2">
                <Gift className="size-4" /> Quero indicar e ganhar
                <ArrowRight className="size-4" />
              </button>
              <a href="#planos" className="cf-btn-secondary px-5 py-3 text-sm inline-flex items-center gap-2">
                Ver planos e condições
              </a>
            </div>
            {referral.valid_until ? (
              <p className="mt-3 text-xs" style={{ color: "var(--ink-3)" }}>
                Condição de indicação válida até {new Date(referral.valid_until).toLocaleDateString("pt-BR")}.
              </p>
            ) : null}
          </div>
          <div className="lg:col-span-6 grid gap-3">
            {steps.map((step, idx) => {
              const Icon = step.icon;
              return (
                <article key={step.title} className="cf-card p-4 flex items-start gap-3">
                  <span
                    className="size-9 rounded-full inline-flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${accent}1f`, color: accent }}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-display font-semibold text-sm">
                      {idx + 1}. {step.title}
                    </p>
                    <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
                      {step.text}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
