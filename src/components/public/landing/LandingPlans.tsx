import React from "react";
import { ArrowRight, CalendarClock, CreditCard, MessageCircle, ShieldCheck, Sparkles } from "lucide-react";
import { OFFICIAL_PLANS } from "@/lib/plans";
import { trackEvent } from "@/lib/analytics";
import { usePlanFeatureMatrix } from "@/hooks/usePlanFeatureMatrix";
import { SUPPORT_EMAIL } from "./landingData";
import { PlanCard } from "./PlanCard";
import { PlanComparisonTable } from "./PlanComparisonTable";
import { usePublicPromo } from "@/hooks/usePublicPromo";
import { PromoBanner } from "./PromoBanner";

interface LandingPlansProps {
  onPurchase: (slug: string) => void;
}

const HIGHLIGHT_SLUG = "pro";

const TRANSPARENCY_ITEMS = [
  {
    icon: Sparkles,
    title: "Gratuito com trial de 7 dias",
    text: "Teste o Connect Finance por 7 dias com até 10 clientes, 50 cobranças e 100 mensagens.",
  },
  {
    icon: CalendarClock,
    title: "Básico, Pro e Business mensais",
    text: "Cobrança mensal por PIX via Mercado Pago, com ativação após a confirmação oficial do pagamento.",
  },
  {
    icon: CreditCard,
    title: "Vitalício com pagamento único",
    text: "R$ 99,90 uma única vez, sem mensalidade, sem renovação e sem cobrança recorrente.",
  },
  {
    icon: ShieldCheck,
    title: "Recursos sujeitos à autorização",
    text: "White Label, parceiros, revenda e sub-revenda são liberados pelo administrador da plataforma.",
  },
];

export const LandingPlans: React.FC<LandingPlansProps> = ({ onPurchase }) => {
  const { matrix, catalog } = usePlanFeatureMatrix();
  const promo = usePublicPromo();
  const promoByPlan = new Map(promo.plan_promos.map((p) => [p.plan_slug, p]));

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

        <PromoBanner banners={promo.banners} planPromos={promo.plan_promos} placement="plans" />

        {promo.referral.enabled ? (
          <div
            className="mb-6 rounded-xl border px-4 py-3 text-sm flex flex-wrap items-center gap-2"
            style={{ borderColor: "var(--line)", backgroundColor: "var(--accent-soft)" }}
          >
            <Sparkles className="size-4 shrink-0" style={{ color: "var(--accent)" }} />
            <span>
              Você foi indicado! Aproveite uma condição especial para começar a usar o Connect Finance
              {promo.referral.discount_label ? ` — ${promo.referral.discount_label}` : ""}.
            </span>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 items-stretch">
          {OFFICIAL_PLANS.map((plan) => (
            <PlanCard
              key={plan.slug}
              plan={plan}
              matrix={matrix}
              catalog={catalog}
              highlight={plan.slug === HIGHLIGHT_SLUG}
              onPurchase={handlePurchase}
              promo={promoByPlan.get(plan.slug) ?? null}
            />
          ))}
        </div>

        <div className="cf-plan-transparency mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {TRANSPARENCY_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="cf-plan-transparency-item p-4">
                <span className="cf-plan-transparency-icon">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <p className="font-display font-semibold text-sm mt-2.5">{item.title}</p>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: "var(--ink-2)" }}>
                  {item.text}
                </p>
              </div>
            );
          })}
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
          Os limites de clientes, usuários, cobranças e mensagens de cada plano são aplicados pela
          plataforma. O plano Vitalício é pagamento único, sem mensalidade e sem renovação. Recursos
          especiais de White Label, parceiros e revenda são liberados pelo administrador da plataforma
          conforme a matriz de funcionalidades vigente.
        </p>
      </div>
    </section>
  );
};
