import React, { useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { usePublicBrand } from "@/hooks/usePublicBrand";
import { trackEvent } from "@/lib/analytics";
import { isReducedMotion } from "@/utils/motionConfig";
import { PublicPlanPurchaseModal, type PendingPurchase } from "@/components/PublicPlanPurchaseModal";
import { LandingHeader } from "./LandingHeader";
import { LandingHero } from "./LandingHero";
import { LandingBenefits, LandingFeatures } from "./LandingBenefits";
import { LandingAi } from "./LandingAi";
import { LandingBudgetRule } from "./LandingBudgetRule";
import { LandingPortal } from "./LandingPortal";
import { LandingIntegrations } from "./LandingIntegrations";
import { LandingPartners } from "./LandingPartners";
import { LandingPlans } from "./LandingPlans";
import { LandingTrust } from "./LandingTrust";
import { LandingFaq, LandingFinalCta } from "./LandingFaq";
import { LandingFooter } from "./LandingFooter";
import { LandingAuthCard, type AuthMode } from "./LandingAuthCard";
import { AnalyticsConsent } from "@/components/public/AnalyticsConsent";
import { usePublicPromo } from "@/hooks/usePublicPromo";
import { captureReferralCodeFromUrl, registerReferralVisitor } from "@/services/promo";
import { PromoBanner } from "./PromoBanner";
import { LandingReferralSection } from "./LandingReferralSection";

export const LandingPage: React.FC = () => {
  const { enterDemoMode } = useApp();
  const brand = usePublicBrand();
  const promo = usePublicPromo();
  const brandName = brand?.commercial_name || "Connect Finance";
  const brandInitials =
    brandName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "CF";

  const [purchasePlan, setPurchasePlan] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    trackEvent("page_view");
    // Etapa 49/50 — preserva o código de indicação recebido pelo link (?ref=CODIGO)
    // e registra o visitante identificado no servidor (sem liberar recompensa).
    const code = captureReferralCodeFromUrl();
    if (code) void registerReferralVisitor(code);
  }, []);

  const scrollToAccess = (mode: AuthMode) => {
    setAuthMode(mode);
    if (mode === "signup") trackEvent("signup_started");
    if (typeof document === "undefined") return;
    document
      .getElementById("acesso")
      ?.scrollIntoView({ behavior: isReducedMotion() ? "instant" : "smooth", block: "center" });
  };

  const handleProceedToSignup = (pending: PendingPurchase | null) => {
    setPurchasePlan(null);
    setAuthMode("signup");
    if (pending?.plan_name) {
      setInfoMessage(
        pending.billing_type === "trial"
          ? `Teste gratuito do plano ${pending.plan_name} liberado. Crie sua conta com o mesmo e-mail para ativar.`
          : `Pagamento do plano ${pending.plan_name} confirmado. Crie sua conta com o mesmo e-mail para ativar o plano.`,
      );
    }
    trackEvent("signup_started");
    if (typeof document === "undefined") return;
    document
      .getElementById("acesso")
      ?.scrollIntoView({ behavior: isReducedMotion() ? "instant" : "smooth", block: "center" });
  };

  return (
    <div className="cf-public cf-landing min-h-screen" style={{ backgroundColor: "var(--bg)", color: "var(--ink)" }}>
      <LandingHeader
        brand={brand}
        brandName={brandName}
        brandInitials={brandInitials}
        onLogin={() => scrollToAccess("login")}
        onSignup={() => scrollToAccess("signup")}
      />

      <main>
        <LandingHero onSignup={() => scrollToAccess("signup")} onDemo={enterDemoMode} />
        <PromoBanner banners={promo.banners} planPromos={promo.plan_promos} placement="home" />
        <LandingBenefits />
        <LandingFeatures />
        <LandingAi onSignup={() => scrollToAccess("signup")} />
        <LandingBudgetRule onSignup={() => scrollToAccess("signup")} />
        <LandingPortal />
        <LandingIntegrations />
        <LandingPartners />
        <LandingReferralSection promo={promo} onSignup={() => scrollToAccess("signup")} />
        <LandingPlans onPurchase={(slug) => setPurchasePlan(slug)} />
        <LandingTrust />
        <LandingFaq />
        <LandingFinalCta onSignup={() => scrollToAccess("signup")} />

        <section id="acesso-section" className="cf-landing-section cf-landing-section-alt" aria-labelledby="acesso-title">
          <div className="cf-landing-container grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 min-w-0">
              <p className="cf-public-kicker">
                <span aria-hidden="true" /> ACESSO À PLATAFORMA
              </p>
              <h2 id="acesso-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
                Entre na sua conta ou crie o espaço da sua empresa.
              </h2>
              <p className="mt-4" style={{ color: "var(--ink-2)" }}>
                O cadastro cria um ambiente isolado para a sua empresa. Depois de entrar, você pode
                configurar integrações, clientes, cobranças e o Portal do Cliente.
              </p>
              <ul className="mt-5 space-y-2 text-sm" style={{ color: "var(--ink-2)" }}>
                <li>• Teste gratuito de 7 dias no plano Gratuito.</li>
                <li>• Planos pagos por PIX (Mercado Pago, Pagar.me ou Stripe, conforme configuração), com ativação após confirmação.</li>
                <li>• Autenticação em dois fatores (2FA) e recuperação de senha por e-mail.</li>
                <li>• Aplicativo instalável (PWA) com notificações push e modo offline.</li>
              </ul>
            </div>
            <div className="lg:col-span-6 min-w-0">
              <LandingAuthCard mode={authMode} onModeChange={setAuthMode} infoMessage={infoMessage} />
            </div>
          </div>
        </section>
      </main>

      <LandingFooter
        brandName={brandName}
        brandInitials={brandInitials}
        logoUrl={brand?.logo_url}
        institutionalText={brand?.institutional_text}
        onLogin={() => scrollToAccess("login")}
      />

      <PublicPlanPurchaseModal
        open={Boolean(purchasePlan)}
        planSlug={purchasePlan}
        onClose={() => setPurchasePlan(null)}
        onProceedToSignup={(pending) => handleProceedToSignup(pending)}
      />
      <AnalyticsConsent />
    </div>
  );
};
