import React, { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Menu, Moon, Sun, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import type { PublicBrand } from "@/hooks/usePublicBrand";
import { PwaInstallButton } from "@/components/PwaInstallButton";

interface LandingHeaderProps {
  brand: PublicBrand | null;
  brandName: string;
  brandInitials: string;
  onLogin: () => void;
  onSignup: () => void;
}

const SECTION_LINKS = [
  { href: "#visao-geral", label: "Visão geral" },
  { href: "#funcionalidades", label: "Funcionalidades" },
  { href: "#ia", label: "IA no sistema" },
  { href: "#regra-50-30-20", label: "Regra 50/30/20" },
  { href: "#planos", label: "Planos" },
  { href: "#parceiros", label: "Para parceiros" },
  { href: "#contato", label: "Contato" },
];

/** Etapa 42 — links institucionais indexáveis no cabeçalho público. */
const INSTITUTIONAL_LINKS = [
  { to: "/vendas", label: "Página de vendas" },
  { to: "/solucoes", label: "Soluções" },
  { to: "/blog", label: "Blog" },
] as const;

export const LandingHeader: React.FC<LandingHeaderProps> = ({
  brand,
  brandName,
  brandInitials,
  onLogin,
  onSignup,
}) => {
  const { theme, toggleTheme } = useApp();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const closeMenu = () => setMenuOpen(false);

  return (
    <header
      className={`cf-landing-header ${scrolled ? "is-scrolled" : ""}`}
      aria-label="Cabeçalho institucional"
    >
      <div className="cf-landing-container flex items-center justify-between gap-4">
        <a href="#visao-geral" className="flex items-center gap-2.5 shrink-0" aria-label={`${brandName} — início`}>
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

        <div className="flex shrink-0 items-center gap-2">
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
          <button type="button" onClick={onLogin} className="cf-btn-secondary whitespace-nowrap px-4 py-2 text-sm hidden sm:inline-flex">
            Entrar
          </button>
          <button
            type="button"
            onClick={onSignup}
            className="cf-btn-primary whitespace-nowrap px-4 py-2 text-sm hidden sm:inline-flex items-center gap-1.5"
          >
            Começar agora <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
            aria-expanded={menuOpen}
            aria-controls="landing-navigation"
            className="h-9 px-2.5 sm:px-3 rounded-lg border flex items-center justify-center gap-2 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            style={{ borderColor: "var(--line-2)", color: "var(--ink)" }}
          >
            {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            <span className="hidden sm:inline text-sm font-semibold">Menu</span>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="landing-navigation" className="cf-landing-mobile-menu max-h-[calc(100dvh-90px)] overflow-y-auto">
          <nav aria-label="Navegação principal" className="cf-landing-container grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1 py-3">
            {SECTION_LINKS.slice(0, 2).map((item) => (
              <a key={item.href} href={item.href} onClick={closeMenu} className="cf-landing-mobile-link">
                {item.label}
              </a>
            ))}
            {INSTITUTIONAL_LINKS.map((item) => (
              <Link key={item.to} to={item.to} onClick={closeMenu} className="cf-landing-mobile-link">
                {item.label}
              </Link>
            ))}
            {SECTION_LINKS.slice(2).map((item) => (
              <a key={item.href} href={item.href} onClick={closeMenu} className="cf-landing-mobile-link">
                {item.label}
              </a>
            ))}
            <div className="flex gap-2 pt-3 sm:hidden">
              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  onLogin();
                }}
                className="cf-btn-secondary flex-1 px-4 py-2.5 text-sm"
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  onSignup();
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
  );
};
