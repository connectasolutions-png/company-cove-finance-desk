import React, { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Moon, Sun } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { SOLUTIONS } from "@/lib/seo-solutions";
import { BLOG_CATEGORIES } from "@/lib/seo-blog";
import { trackEvent } from "@/lib/analytics";
import { usePublicBrand } from "@/hooks/usePublicBrand";
import { AnalyticsConsent } from "@/components/public/AnalyticsConsent";
import { PwaInstallButton } from "@/components/PwaInstallButton";

interface PublicShellProps {
  children: React.ReactNode;
  /** Rota atual, usada para destacar o item ativo do menu. */
  currentPath?: string;
}

const NAV: Array<{ to: string; hash?: string; label: string }> = [
  { to: "/", label: "Início" },
  { to: "/vendas", label: "Página de vendas" },
  { to: "/site", label: "Site institucional" },
  { to: "/solucoes", label: "Soluções" },
  { to: "/blog", label: "Blog" },
  { to: "/contato", label: "Contato" },
  { to: "/app", label: "Aplicativo" },
  { to: "/", hash: "planos", label: "Planos" },
];

export const PublicShell: React.FC<PublicShellProps> = ({ children, currentPath = "" }) => {
  const { theme, toggleTheme } = useApp();
  const brand = usePublicBrand();
  const brandName = brand?.commercial_name || "Connect Finance";
  const brandInitials = brandName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "CF";

  useEffect(() => {
    trackEvent("page_view");
  }, [currentPath]);

  return (
    <div
      className="cf-public min-h-screen px-5 py-6 md:px-10 md:py-8"
      style={{ backgroundColor: "var(--bg)", color: "var(--ink)" }}
    >
      <header className="w-full max-w-6xl mx-auto flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5" aria-label={`${brandName} — página inicial`}>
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
        </Link>

        <nav aria-label="Navegação institucional" className="hidden lg:flex items-center gap-6 text-sm font-semibold">
          {NAV.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              {...(item.hash ? { hash: item.hash } : {})}
              className="hover:underline"
              style={{ color: currentPath === item.to && !item.hash ? "var(--accent)" : "var(--ink-2)" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <PwaInstallButton />
          <Link to="/" className="cf-btn-secondary px-3 py-2 text-sm hidden sm:inline-flex">
            Acessar
          </Link>
          <button
            type="button"
            onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })}
            aria-label={theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"}
            className="w-9 h-9 rounded-lg border flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ borderColor: "var(--line-2)", color: "var(--ink-2)" }}
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="w-full max-w-6xl mx-auto">{children}</main>

      <footer className="w-full max-w-6xl mx-auto cf-public-footer mt-16">
        <div className="grid gap-8 md:grid-cols-4">
          <div>
            <strong className="font-display text-lg">{brandName}</strong>
            <p className="text-xs mt-2" style={{ color: "var(--ink-3)" }}>
              {brand?.institutional_text ||
                "Gestão financeira, cobranças PIX, automação e relacionamento em um só lugar."}
            </p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: "var(--ink-3)" }}>
              Soluções
            </p>
            <ul className="space-y-2 text-sm">
              {SOLUTIONS.map((s) => (
                <li key={s.slug}>
                  <Link to="/solucoes/$slug" params={{ slug: s.slug }} className="hover:underline">
                    {s.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: "var(--ink-3)" }}>
              Blog
            </p>
            <ul className="space-y-2 text-sm">
              {BLOG_CATEGORIES.map((c) => (
                <li key={c.slug}>
                  <Link to="/blog/categoria/$slug" params={{ slug: c.slug }} className="hover:underline">
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: "var(--ink-3)" }}>
              Plataforma
            </p>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/" className="hover:underline inline-flex items-center gap-1">
                  Conhecer a plataforma <ArrowRight className="size-3.5" />
                </Link>
              </li>
              <li>
                <Link to="/" hash="planos" className="hover:underline">
                  Comparar planos
                </Link>
              </li>
              <li>
                <a href="/guia.html" target="_blank" rel="noopener noreferrer" className="hover:underline">
                  Guia de uso
                </a>
              </li>
              <li>
                <Link to="/privacidade" className="hover:underline">
                  Política de Privacidade
                </Link>
              </li>
              <li>
                <Link to="/termos" className="hover:underline">
                  Termos de Uso
                </Link>
              </li>
              <li>
                <Link to="/contato" className="hover:underline">
                  Contato
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <p className="text-xs mt-8 pt-6 border-t" style={{ color: "var(--ink-3)", borderColor: "var(--line)" }}>
          © {new Date().getFullYear()} {brandName}. Preços e limites dos planos podem ser consultados na página inicial.
        </p>
      </footer>
      <AnalyticsConsent />
    </div>
  );
};
