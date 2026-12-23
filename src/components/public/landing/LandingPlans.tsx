import React from "react";
import { CheckCircle2 } from "lucide-react";
import { OFFICIAL_PLANS, formatPlanLimit } from "@/lib/plans";
import { trackEvent } from "@/lib/analytics";

interface LandingPlansProps {
  onPurchase: (slug: string) => void;
}

const HIGHLIGHT_SLUG = "pro";

export const LandingPlans: React.FC<LandingPlansProps> = ({ onPurchase }) => {
  return (
    <section id="planos" className="cf-landing-section cf-landing-section-alt" aria-labelledby="planos-title">
      <div className="cf-landing-container">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> PLANOS E PREÇOS
        </p>
        <div className="grid md:grid-cols-2 gap-5 items-end mb-10">
          <h2 id="planos-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            Uma solução para cada momento da sua operação.
          </h2>
          <p style={{ color: "var(--ink-2)" }}>
            Preços e limites oficiais da plataforma. Escolha um plano para abrir o checkout público
            com pagamento PIX. A conta da sua empresa é criada logo após a confirmação.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {OFFICIAL_PLANS.map((plan) => {
            const highlight = plan.slug === HIGHLIGHT_SLUG;
            return (
              <article
                key={plan.slug}
                aria-label={`Plano ${plan.name}`}
                className={`cf-card p-5 min-w-0 flex flex-col ${highlight ? "cf-landing-plan-highlight" : ""}`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="font-display text-lg font-semibold">{plan.name}</h3>
                  {highlight && (
                    <span
                      className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
                    >
                      Destaque
                    </span>
                  )}
                </div>
                <p className="text-2xl font-bold whitespace-nowrap font-mono-num">{plan.priceLabel}</p>
                <p className="text-sm mt-1" style={{ color: "var(--ink-2)" }}>
                  {plan.periodLabel}
                </p>
                <p className="text-xs mt-2" style={{ color: "var(--ink-3)" }}>
                  {plan.description}
                </p>
                <ul className="mt-3 space-y-1.5 text-xs flex-1" style={{ color: "var(--ink-2)" }}>
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-1.5">
                      <CheckCircle2 className="size-3.5 mt-0.5 shrink-0" style={{ color: "var(--good)" }} />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => {
                    trackEvent("checkout_started", { plan: plan.slug, source: "landing" });
                    onPurchase(plan.slug);
                  }}
                  className={`${highlight ? "cf-btn-primary" : "cf-btn-secondary"} px-4 py-2.5 mt-4 text-sm`}
                >
                  {plan.ctaLabel}
                </button>
              </article>
            );
          })}
        </div>

        <p className="text-xs mt-5" style={{ color: "var(--ink-3)" }}>
          Limites de clientes:{" "}
          {OFFICIAL_PLANS.map((p) =>
            p.clientLimit === null ? `${p.name} — ilimitado` : `${p.name} — até ${formatPlanLimit(p.clientLimit)}`,
          ).join(" · ")}
          . O plano Vitalício é pagamento único, sem mensalidade e sem renovação.
        </p>
      </div>
    </section>
  );
};
