import React, { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Mail, Menu, Moon, Sun, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { usePublicBrand } from "@/hooks/usePublicBrand";
import { usePublicPromo } from "@/hooks/usePublicPromo";
import { trackEvent } from "@/lib/analytics";
import { isReducedMotion } from "@/utils/motionConfig";
import { captureReferralCodeFromUrl, registerReferralVisitor } from "@/services/promo";
import { PublicPlanPurchaseModal, type PendingPurchase } from "@/components/PublicPlanPurchaseModal";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { AnalyticsConsent } from "@/components/public/AnalyticsConsent";
import { LandingPlans } from "@/components/public/landing/LandingPlans";
import { LandingFaq } from "@/components/public/landing/LandingFaq";
import { LandingAi } from "@/components/public/landing/LandingAi";
import { LandingBudgetRule } from "@/components/public/landing/LandingBudgetRule";
import { LandingAuthCard, type AuthMode } from "@/components/public/landing/LandingAuthCard";
import { PromoBanner } from "@/components/public/landing/PromoBanner";
import { SUPPORT_EMAIL } from "@/components/public/landing/landingData";
import { SalesHero } from "./SalesHero";
import { SalesDifferentials, SalesProblem, SalesSolution, SalesSteps } from "./SalesSections";

const NAV_LINKS = [
  { href: "#problema", label: "O problema" },
  { href: "#solucao", label: "A solução" },
  { href: "#como-funciona", label: "Como funciona" },
  { href: "#ia", label: "IA no sistema" },
  { href: "#regra-50-30-20", label: "Regra 50/30/20" },
  { href: "#planos", label: "Planos" },
  { href: "#perguntas", label: "Dúvidas" },
];

/**
 * Página de vendas do Connect Finance — primeira camada pública do produto.
 * Apresenta dor, solução, prova de valor, planos e acesso antes do site institucional (/site).
 */
export const SalesPage: React.FC = () => {
  const { enterDemoMode, theme, toggleTheme } = useApp();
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
  const [authMode, setAuthMode] = useState<AuthMode>("signup");
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    trackEvent("page_view");
    const code = captureReferralCodeFromUrl();
    if (code) void registerReferralVisitor(code);
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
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
      <header className={`cf-landing-header ${scrolled ? "is-scrolled" : ""}`} aria-label="Cabeçalho da página de vendas">
        <div className="cf-landing-container flex items-center justify-between gap-4">
          <a href="#inicio" className="flex items-center gap-2.5 shrink-0" aria-label={`${brandName} — início`}>
            {brand?.logo_url ? (
              <img src={brand.logo_url} alt={`Logotipo ${brandName}`} className="w-9 h-9 rounded-xl object-contain" />
            ) : (
              <span
                className="w-9 h-9 rounded-xl flex items-center justify-center font-display font-extrabold text-sm"
                style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
              >
                {brandInitials}
              </span>
            )}
            <span className="font-display font-bold text-lg tracking-tight">{brandName}</span>
          </a>

          <nav aria-label="Navegação da página de vendas" className="hidden lg:flex items-center gap-6 text-sm font-semibold">
            {NAV_LINKS.map((item) => (
              <a key={item.href} href={item.href} className="cf-landing-navlink">
                {item.label}
              </a>
            ))}
            <Link to="/site" className="cf-landing-navlink">
              Site institucional
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <PwaInstallButton />
            <button
              type="button"
              onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })}
              aria-label={theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"}
              className="w-9 h-9 rounded-lg border flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ borderColor: "var(--line-2)", color: "var(--ink-2)" }}
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => scrollToAccess("login")}
              className="cf-btn-secondary px-4 py-2 text-sm hidden sm:inline-flex"
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => scrollToAccess("signup")}
              className="cf-btn-primary px-4 py-2 text-sm hidden sm:inline-flex items-center gap-1.5"
            >
              Começar agora <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
              aria-expanded={menuOpen}
              className="lg:hidden w-9 h-9 rounded-lg border flex items-center justify-center"
              style={{ borderColor: "var(--line-2)", color: "var(--ink)" }}
            >
              {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="lg:hidden cf-landing-mobile-menu">
            <nav aria-label="Navegação mobile" className="cf-landing-container flex flex-col gap-1 py-3">
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="cf-landing-mobile-link"
                >
                  {item.label}
                </a>
              ))}
              <Link to="/site" onClick={() => setMenuOpen(false)} className="cf-landing-mobile-link">
                Site institucional
              </Link>
              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    scrollToAccess("login");
                  }}
                  className="cf-btn-secondary flex-1 px-4 py-2.5 text-sm"
                >
                  Entrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    scrollToAccess("signup");
                  }}
                  className="cf-btn-primary flex-1 px-4 py-2.5 text-sm"
                >
                  Começar agora
                </button>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main id="inicio">
        <SalesHero
          brandName={brandName}
          brandInitials={brandInitials}
          logoUrl={brand?.logo_url}
          onStart={() => scrollToAccess("signup")}
          onDemo={enterDemoMode}
        />
        <PromoBanner banners={promo.banners} planPromos={promo.plan_promos} placement="home" />
        <SalesProblem />
        <SalesSolution />
        <SalesSteps />
        <LandingAi onSignup={() => scrollToAccess("signup")} />
        <LandingBudgetRule onSignup={() => scrollToAccess("signup")} />
        <SalesDifferentials />

        <div id="planos-venda">
          <LandingPlans onPurchase={(slug) => setPurchasePlan(slug)} />
        </div>

        <LandingFaq />

        <section id="acesso" className="cf-landing-section cf-landing-section-alt" aria-labelledby="acesso-title">
          <div className="cf-landing-container grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 min-w-0">
              <p className="cf-public-kicker">
                <span aria-hidden="true" /> ACESSO À PLATAFORMA
              </p>
              <h2 id="acesso-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
                Comece agora: crie sua conta ou entre no seu ambiente.
              </h2>
              <p className="mt-4" style={{ color: "var(--ink-2)" }}>
                O cadastro cria um ambiente isolado para a sua empresa. Depois de entrar, você
                configura integrações, clientes, cobranças e o Portal do Cliente.
              </p>
              <ul className="mt-5 space-y-2 text-sm" style={{ color: "var(--ink-2)" }}>
                <li>• Teste gratuito de 7 dias no plano Gratuito, sem cartão.</li>
                <li>• Planos pagos por PIX, com ativação após a confirmação do pagamento.</li>
                <li>• Recuperação de senha por e-mail e autenticação em dois fatores.</li>
              </ul>
              <p className="mt-5 text-xs" style={{ color: "var(--ink-3)" }}>
                Quer conhecer a empresa, as soluções e a política de privacidade antes de assinar?{" "}
                <Link to="/site" className="font-semibold hover:underline" style={{ color: "var(--accent)" }}>
                  Acesse o site institucional
                </Link>
                .
              </p>
            </div>
            <div className="lg:col-span-6 min-w-0">
              <LandingAuthCard mode={authMode} onModeChange={setAuthMode} infoMessage={infoMessage} />
            </div>
          </div>
        </section>

        <section className="cf-landing-section" aria-labelledby="cta-venda-title">
          <div className="cf-landing-container">
            <div className="cf-landing-dark-panel p-8 sm:p-12 text-center">
              <h2 id="cta-venda-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight max-w-2xl mx-auto">
                Cada dia de atraso é dinheiro que você já ganhou e ainda não recebeu.
              </h2>
              <p className="mt-4 max-w-xl mx-auto text-sm sm:text-base" style={{ color: "var(--noir-ink)", opacity: 0.82 }}>
                Coloque sua cobrança no automático hoje. Teste grátis por 7 dias ou garanta o plano
                Vitalício com pagamento único.
              </p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => scrollToAccess("signup")}
                  className="cf-btn-primary px-6 py-3.5 inline-flex items-center gap-2 font-semibold"
                >
                  Começar gratuitamente <ArrowRight className="size-4" />
                </button>
                <a href="#planos" className="cf-landing-dark-btn px-5 py-3.5 text-sm">
                  Ver planos e preços
                </a>
              </div>
              <p className="text-[11px] mt-4" style={{ color: "var(--noir-ink)", opacity: 0.6 }}>
                Teste gratuito de 7 dias, sem cartão. Planos pagos a partir de R$ 29,90/mês.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer id="contato" className="cf-landing-footer">
        <div className="cf-landing-container">
          <div className="grid gap-8 md:grid-cols-3">
            <div>
              <div className="flex items-center gap-2.5">
                {brand?.logo_url ? (
                  <img src={brand.logo_url} alt={`Logotipo ${brandName}`} className="w-8 h-8 rounded-lg object-contain" />
                ) : (
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center font-display font-extrabold text-xs"
                    style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
                  >
                    {brandInitials}
                  </span>
                )}
                <strong className="font-display text-lg">{brandName}</strong>
              </div>
              <p className="text-xs mt-3 leading-relaxed" style={{ color: "var(--ink-3)" }}>
                {brand?.institutional_text ||
                  "Sistema de gestão financeira, cobranças PIX, automação no WhatsApp, portal do cliente e parceiros."}
              </p>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="mt-4 inline-flex items-center gap-2 text-xs font-semibold hover:underline"
                style={{ color: "var(--accent)" }}
              >
                <Mail className="size-3.5" /> {SUPPORT_EMAIL}
              </a>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: "var(--ink-3)" }}>
                Página de vendas
              </p>
              <ul className="space-y-2 text-sm">
                {NAV_LINKS.map((item) => (
                  <li key={item.href}>
                    <a href={item.href} className="hover:underline">
                      {item.label}
                    </a>
                  </li>
                ))}
                <li>
                  <button type="button" onClick={() => scrollToAccess("login")} className="hover:underline">
                    Entrar
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: "var(--ink-3)" }}>
                Institucional
              </p>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link to="/site" className="hover:underline">Site institucional</Link>
                </li>
                <li>
                  <Link to="/solucoes" className="hover:underline">Soluções</Link>
                </li>
                <li>
                  <Link to="/blog" className="hover:underline">Blog</Link>
                </li>
                <li>
                  <Link to="/app" className="hover:underline">Aplicativo (PWA)</Link>
                </li>
                <li>
                  <Link to="/privacidade" className="hover:underline">Política de Privacidade</Link>
                </li>
                <li>
                  <Link to="/termos" className="hover:underline">Termos de Uso</Link>
                </li>
                <li>
                  <Link to="/contato" className="hover:underline">Contato e suporte</Link>
                </li>
              </ul>
            </div>
          </div>

          <div
            className="mt-8 pt-6 border-t flex flex-col sm:flex-row items-center justify-between gap-2 text-xs"
            style={{ color: "var(--ink-3)", borderColor: "var(--line)" }}
          >
            <p>
              © {new Date().getFullYear()} {brandName}. Todos os direitos reservados. Preços e limites
              dos planos podem ser consultados na seção Planos desta página.
            </p>
            <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
              <span>
                Desenvolvido por{" "}
                <strong className="font-semibold" style={{ color: "var(--ink-2)" }}>
                  Thiago Souza Dev
                </strong>
              </span>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="inline-flex items-center gap-1.5 font-semibold hover:underline"
                style={{ color: "var(--accent)" }}
              >
                <Mail className="size-3.5" /> {SUPPORT_EMAIL}
              </a>
            </p>
          </div>
        </div>
      </footer>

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
