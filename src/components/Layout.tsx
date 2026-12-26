import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "@/lib/router-compat";
import gsap from "gsap";
import { LogOut, Mail, Menu, Moon, Plus, Search, Sun, X } from "lucide-react";
import { useApp } from "../context/AppContext";
import { CommandPalette } from "./CommandPalette";
import { PlanCheckoutGate } from "./PlanCheckoutGate";
import { NotificationCenter } from "./engagement/NotificationCenter";
import { PwaInstallButton } from "./PwaInstallButton";
import { OfflineQueueIndicator } from "./OfflineQueueIndicator";
import { HelpButton } from "./HelpButton";
import { HelpAgentWidget } from "./HelpAgentWidget";
import { SidebarNav } from "./sidebar/SidebarNav";
import { MobileSidebarDrawer } from "./sidebar/MobileSidebarDrawer";
import { PAGE_TITLES } from "./sidebar/navConfig";
import { isReducedMotion, MOTION_EASE, q } from "../utils/motionConfig";

/**
 * Etapa 46.5 — Layout com navegação lateral reorganizada em grupos recolhíveis.
 * Desktop: sidebar expandida (264px) ou compacta (72px), preferência persistida em `cf_sidebar_collapsed`.
 * Mobile: drawer lateral aberto pelo botão de menu, com rolagem independente e fechamento ao navegar.
 */
export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    workspace,
    isDemo,
    theme,
    sidebarCollapsed,
    toasts,
    toggleTheme,
    setSidebarCollapsed,
    signOut,
    dismissToast,
  } = useApp();

  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);

  // Fecha o drawer mobile sempre que a rota muda.
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  // Atalhos de teclado: `[` recolhe/expande a sidebar e Cmd/Ctrl+K abre a paleta de comandos.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "[") {
        setSidebarCollapsed((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSidebarCollapsed]);

  // Transição editorial de entrada de rota no <main>
  useEffect(() => {
    if (!mainRef.current || isReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        mainRef.current,
        { y: 10, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: q(0.32),
          ease: MOTION_EASE.archOut,
          clearProps: "transform,opacity",
        },
      );
    });
    return () => ctx.revert();
  }, [location.pathname]);

  const currentTitle = PAGE_TITLES[location.pathname] ?? "Connect Finance 2.0";

  return (
    <div
      className="min-h-screen flex w-full"
      style={{ backgroundColor: "var(--bg)", color: "var(--ink)" }}
    >
      <SidebarNav
        collapsed={sidebarCollapsed}
        onToggleCollapsed={() => setSidebarCollapsed((prev) => !prev)}
      />

      <MobileSidebarDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />

      {/* Conteúdo principal — ajusta o padding à largura da sidebar */}
      <div
        className={`flex-1 min-w-0 flex flex-col transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          sidebarCollapsed ? "md:pl-[72px]" : "md:pl-[264px]"
        }`}
      >
        {/* Cabeçalho superior */}
        <header
          className="sticky top-0 z-20 h-16 px-4 md:px-7 border-b flex items-center justify-between gap-3 backdrop-blur-md"
          style={{
            backgroundColor: "color-mix(in srgb, var(--bg) 86%, transparent)",
            borderColor: "var(--line)",
            paddingTop: "env(safe-area-inset-top)",
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Abrir menu de navegação"
              aria-expanded={drawerOpen}
              className="md:hidden w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              style={{
                backgroundColor: "var(--card)",
                boxShadow: "inset 0 0 0 1px var(--line-2)",
                color: "var(--ink-2)",
              }}
            >
              <Menu className="w-4 h-4" />
            </button>
            <span
              className="md:hidden w-8 h-8 rounded-lg flex items-center justify-center font-display font-extrabold text-xs shrink-0"
              style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
            >
              CF
            </span>
            <div className="min-w-0">
              <p className="cf-eyebrow truncate hidden sm:block">
                {workspace?.name || "Connect Finance 2.0"} {isDemo ? "· Demonstração" : "· Operação"}
              </p>
              <h1
                className="font-display text-base md:text-[19px] font-bold tracking-tight truncate leading-tight"
                style={{ color: "var(--ink)" }}
              >
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Abrir busca rápida"
              className="hidden lg:inline-flex items-center gap-2.5 px-3.5 h-9 rounded-full text-xs font-medium transition-colors"
              style={{
                backgroundColor: "var(--card)",
                color: "var(--ink-3)",
                boxShadow: "inset 0 0 0 1px var(--line-2)",
              }}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Buscar ou navegar...</span>
              <kbd className="cf-kbd">⌘K</kbd>
            </button>

            <HelpButton />

            <PwaInstallButton />

            <NotificationCenter />

            <button
              type="button"
              onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })}
              aria-label={theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"}
              className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{
                backgroundColor: "var(--card)",
                boxShadow: "inset 0 0 0 1px var(--line-2)",
                color: "var(--ink-2)",
              }}
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigate("/cobrancas")}
              className="hidden sm:inline-flex cf-btn-primary px-4 py-2 text-xs items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Cobrança
            </button>

            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Sair da conta"
              title="Sair"
              className="hidden md:flex w-9 h-9 rounded-full items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{
                backgroundColor: "var(--card)",
                boxShadow: "inset 0 0 0 1px var(--line-2)",
                color: "var(--ink-2)",
              }}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Área principal */}
        <main
          ref={mainRef}
          className="flex-1 w-full max-w-[1520px] mx-auto px-4 md:px-7 py-5 md:py-6 pb-10"
        >
          {children}
        </main>

        {/* Rodapé do sistema */}
        <footer
          className="w-full max-w-[1520px] mx-auto px-4 md:px-7 py-4 border-t flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]"
          style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}
        >
          <span>
            Desenvolvido por{" "}
            <strong className="font-semibold" style={{ color: "var(--ink-2)" }}>
              Thiago Souza Dev
            </strong>
          </span>
          <a
            href="mailto:suporteconnectasolutions@gmail.com"
            className="inline-flex items-center gap-1.5 font-medium hover:underline"
            style={{ color: "var(--accent)" }}
          >
            <Mail className="w-3.5 h-3.5" />
            suporteconnectasolutions@gmail.com
          </a>
        </footer>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <PlanCheckoutGate />
      <OfflineQueueIndicator />
      <HelpAgentWidget />

      {/* Toasts */}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      >
        {toasts.map((toast) => {
          const borderVar =
            toast.tone === "good"
              ? "var(--good)"
              : toast.tone === "bad"
                ? "var(--bad)"
                : toast.tone === "warn"
                  ? "var(--warn)"
                  : "var(--info)";
          return (
            <div
              key={toast.id}
              className="pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium"
              style={{
                backgroundColor: "var(--card)",
                borderColor: borderVar,
                color: "var(--ink)",
                boxShadow: "var(--shadow-md)",
              }}
            >
              <span>{toast.title}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Fechar aviso"
                className="shrink-0 opacity-60 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
