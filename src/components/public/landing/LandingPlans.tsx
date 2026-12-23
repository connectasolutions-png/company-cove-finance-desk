import React from "react";
import { ArrowRight, MessageCircle } from "lucide-react";
import { OFFICIAL_PLANS } from "@/lib/plans";
import { trackEvent } from "@/lib/analytics";
import { usePlanFeatureMatrix } from "@/hooks/usePlanFeatureMatrix";
import { SUPPORT_EMAIL } from "./landingData";
import { PlanCard } from "./PlanCard";
import { PlanComparisonTable } from "./PlanComparisonTable";

interface LandingPlansProps {
  onPurchase: (slug: string) => void;
}

const HIGHLIGHT_SLUG = "pro";

export const LandingPlans: React.FC<LandingPlansProps> = ({ onPurchase }) => {
  const { matrix, catalog } = usePlanFeatureMatrix();

  const handlePurchase = (slug: string) => {
    trackEvent("checkout_started", { plan: slug, source: "landing" });
    onPurchase(slug);
  };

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
            Compare os cinco planos oficiais do Connect Finance: preços, limites e recursos incluídos.
            Escolha um plano para abrir o checkout público com pagamento PIX. A conta da sua empresa é
            criada logo após a confirmação.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 items-stretch">
          {OFFICIAL_PLANS.map((plan) => (
            <PlanCard
              key={plan.slug}
              plan={plan}
              matrix={matrix}
              highlight={plan.slug === HIGHLIGHT_SLUG}
              onPurchase={handlePurchase}
            />
          ))}
        </div>

        <PlanComparisonTable matrix={matrix} catalog={catalog} />

        <div className="cf-plan-cta mt-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5 sm:p-6">
          <div className="min-w-0">
            <p className="font-display font-semibold text-base sm:text-lg">
              Precisa de recursos personalizados? Entre em contato com nossa equipe comercial.
            </p>
            <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
              Condições especiais, liberações individuais de recursos e volume sob medida para a sua operação.
            </p>
          </div>
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=Recursos%20personalizados%20-%20Connect%20Finance`}
            className="cf-btn-primary px-5 py-3 text-sm inline-flex items-center justify-center gap-2 shrink-0"
          >
            <MessageCircle className="size-4" /> Falar com a equipe comercial
            <ArrowRight className="size-4" />
          </a>
        </div>

        <p className="text-xs mt-5" style={{ color: "var(--ink-3)" }}>
          O plano Vitalício é pagamento único, sem mensalidade e sem renovação. Recursos especiais de
          White Label, parceiros e revenda são liberados pelo administrador da plataforma conforme a
          matriz de funcionalidades vigente.
        </p>
      </div>
    </section>
  );
};
