import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "@/lib/router-compat";
import gsap from "gsap";
import {
  ArrowLeftRight,
  BookOpen,
  Building2,
  Bot,
  CalendarDays,
  ChevronLeft,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  Kanban,
  X,
  MessageSquareText,
  FileText,
  LifeBuoy,
  Scale,
  HandCoins,
  Receipt,
  BarChart3,
  UsersRound,
  Webhook,
  Sparkles,
  Target,
  Megaphone,
  HeartHandshake,
  Gift,
  Activity,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { useGlobalAdminAccess } from "./GlobalAdminAccess";
import { usePartnerAccess } from "./PartnerAccess";
import { useMemberAccess } from "@/hooks/useMemberAccess";
import { CommandPalette } from "./CommandPalette";
import { PlanCheckoutGate } from "./PlanCheckoutGate";
import { NotificationCenter } from "./engagement/NotificationCenter";
import {
  animateClipPathPill,
  isReducedMotion,
  MOTION_DURATION,
  MOTION_EASE,
  q,
} from "../utils/motionConfig";

interface NavItem {
  to: string;
  id: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", id: "dashboard", label: "Visão Geral", shortLabel: "Início", icon: LayoutDashboard },
  {
    to: "/cobrancas",
    id: "cobrancas",
    label: "Cobranças & PIX",
    shortLabel: "Cobranças",
    icon: CreditCard,
  },
  { to: "/clientes", id: "clientes", label: "Clientes", shortLabel: "Clientes", icon: Users },
  {
    to: "/relacionamento",
    id: "relacionamento",
    label: "CRM e Relacionamento",
    shortLabel: "CRM",
    icon: HeartHandshake,
  },
  {
    to: "/contratos",
    id: "contratos",
    label: "Contratos",
    shortLabel: "Contratos",
    icon: FileText,
  },
  {
    to: "/mensagens",
    id: "mensagens",
    label: "Mensagens e Régua",
    shortLabel: "Régua",
    icon: MessageSquareText,
  },
  {
    to: "/financeiro",
    id: "financeiro",
    label: "Financeiro",
    shortLabel: "Caixa",
    icon: ArrowLeftRight,
  },
  {
    to: "/conciliacao",
    id: "conciliacao",
    label: "Conciliação",
    shortLabel: "Conciliação",
    icon: Scale,
  },
  {
    to: "/acordos",
    id: "acordos",
    label: "Recuperação de Inadimplência",
    shortLabel: "Acordos",
    icon: HandCoins,
  },
  {
    to: "/solicitacoes-portal",
    id: "solicitacoes-portal",
    label: "Solicitações do Portal",
    shortLabel: "Portal",
    icon: LifeBuoy,
  },
  {
    to: "/recuperacao",
    id: "recuperacao",
    label: "Automação Inteligente",
    shortLabel: "Automação",
    icon: Megaphone,
  },
  {
    to: "/despesas",
    id: "despesas",
    label: "Contas a Pagar",
    shortLabel: "Despesas",
    icon: Receipt,
  },
  {
    to: "/relatorios",
    id: "relatorios",
    label: "Relatórios & DRE",
    shortLabel: "Relatórios",
    icon: BarChart3,
  },
  {
    to: "/inteligencia",
    id: "inteligencia",
    label: "Inteligência Artificial",
    shortLabel: "IA",
    icon: Sparkles,
  },
  {
    to: "/planejamento",
    id: "planejamento",
    label: "Planejamento Financeiro",
    shortLabel: "Planej.",
    icon: Target,
  },
  {
    to: "/equipe",
    id: "equipe",
    label: "Equipe e Permissões",
    shortLabel: "Equipe",
    icon: UsersRound,
  },
  {
    to: "/desenvolvedor",
    id: "desenvolvedor",
    label: "API e Webhooks",
    shortLabel: "API",
    icon: Webhook,
  },
  { to: "/crm", id: "crm", label: "CRM & Leads", shortLabel: "CRM", icon: Kanban },
  { to: "/agenda", id: "agenda", label: "Agenda", shortLabel: "Agenda", icon: CalendarDays },
  { to: "/automacao", id: "automacao", label: "WhatsApp & IA", shortLabel: "IA", icon: Bot },
  {
    to: "/integracoes",
    id: "integracoes",
    label: "Integrações",
    shortLabel: "Config.",
    icon: Settings,
  },
  {
    to: "/assinatura",
    id: "assinatura",
    label: "Minha Assinatura",
    shortLabel: "Plano",
    icon: CreditCard,
  },
  {
    to: "/comercial",
    id: "comercial",
    label: "Central Comercial",
    shortLabel: "Comercial",
    icon: Gift,
  },
  {
    to: "/sugestoes",
    id: "sugestoes",
    label: "Sugestões e Atendimento",
    shortLabel: "Suporte",
    icon: LifeBuoy,
  },
  {
    to: "/auditoria",
    id: "auditoria",
    label: "Observabilidade e Privacidade",
    shortLabel: "Auditoria",
    icon: ShieldCheck,
  },
  {
    to: "/atividades",
    id: "atividades",
    label: "Histórico de Atividades",
    shortLabel: "Atividades",
    icon: Activity,
  },
];

const MOBILE_PRIMARY_IDS = ["dashboard", "cobrancas", "financeiro", "crm"];

const PAGE_TITLES: Record<string, string> = {
  "/": "Visão Geral",
  "/cobrancas": "Cobranças & PIX Automático",
  "/clientes": "Gestão de Clientes",
  "/contratos": "Contratos e Serviços",
  "/mensagens": "Mensagens e Régua de Cobrança",
  "/sugestoes": "Sugestões e Atendimento",
  "/auditoria": "Observabilidade e Privacidade",
  "/atividades": "Histórico de Atividades",
  "/parceiro": "Painel do Parceiro",
  "/financeiro": "Financeiro · Entradas e Saídas",
  "/conciliacao": "Conciliação Financeira",
  "/acordos": "Recuperação de Inadimplência",
  "/solicitacoes-portal": "Solicitações do Portal do Cliente",
  "/recuperacao": "Automação Inteligente e Recuperação Financeira",
  "/despesas": "Contas a Pagar",
  "/relatorios": "Relatórios, Fluxo de Caixa e DRE Gerencial",
  "/inteligencia": "Inteligência Artificial Consultiva",
  "/equipe": "Equipe e Permissões",
  "/desenvolvedor": "API e Webhooks",
  "/comercial": "Central Comercial",
  "/convite": "Convite de Equipe",
  "/crm": "CRM & Gestão de Leads",
  "/agenda": "Agenda & Retornos",
  "/automacao": "Automação WhatsApp & Agente IA",
  "/integracoes": "Integrações & Configurações",
  "/assinatura": "Minha Assinatura",
  "/administracao": "Administração",
  "/administracao/integracoes/evolution": "Administração · Evolution API",
};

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

  const globalAccess = useGlobalAdminAccess();
  const { can, canFeature } = useMemberAccess();
  const NAV_MODULE: Record<string, "dashboard" | "clients" | "contracts" | "charges" | "finance" | "reports" | "team" | "developer" | "ai"> = {
    dashboard: "dashboard",
    cobrancas: "charges",
    clientes: "clients",
    relacionamento: "clients",
    contratos: "contracts",
    mensagens: "charges",
    financeiro: "finance",
    conciliacao: "finance",
    acordos: "charges",
    "solicitacoes-portal": "charges",
    recuperacao: "charges",
    despesas: "finance",
    relatorios: "reports",
    inteligencia: "ai",
    planejamento: "finance",
    equipe: "team",
    desenvolvedor: "developer",
    crm: "clients",
    agenda: "clients",
    automacao: "charges",
    integracoes: "developer",
    auditoria: "reports",
    atividades: "reports",
  };
  // Etapa 33 — cada item do menu também depende do recurso habilitado no plano/liberação do administrador.
  const NAV_FEATURE: Record<string, string> = {
    dashboard: "fin_dashboard",
    cobrancas: "fin_charges",
    clientes: "fin_clients",
    relacionamento: "fin_clients",
    contratos: "col_contracts",
    mensagens: "int_whatsapp",
    financeiro: "fin_receipts",
    conciliacao: "fin_reconciliation",
    acordos: "col_negotiations",
    "solicitacoes-portal": "portal_support",
    recuperacao: "col_recovery",
    despesas: "fin_payables",
    relatorios: "fin_reports_advanced",
    inteligencia: "int_ai",
    planejamento: "fin_cashflow",
    equipe: "adm_users",
    desenvolvedor: "int_public_api",
    crm: "fin_clients",
    agenda: "fin_clients",
    automacao: "int_whatsapp",
    integracoes: "int_external",
    auditoria: "adm_audit",
    atividades: "adm_audit",
  };
  const visibleNav = NAV_ITEMS.filter((item) => {
    const mod = NAV_MODULE[item.id];
    if (mod && !can(mod, "view")) return false;
    const feature = NAV_FEATURE[item.id];
    if (feature && !canFeature(feature)) return false;
    return true;
  });
  const partnerAccess = usePartnerAccess();
  const navItems = [
    ...visibleNav,
    ...(partnerAccess.data
      ? [
          {
            to: "/parceiro",
            id: "parceiro",
            label: "Painel do Parceiro",
            shortLabel: "Parceiro",
            icon: Building2,
          },
        ]
      : []),
    ...(globalAccess.data?.global_admin
      ? [
          {
            to: "/administracao",
            id: "administracao",
            label: "Administração",
            shortLabel: "Admin.",
            icon: ShieldCheck,
          },
        ]
      : []),
  ];
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const mainRef = useRef<HTMLElement | null>(null);
  const navTrackRef = useRef<HTMLDivElement | null>(null);
  const navPillRef = useRef<HTMLSpanElement | null>(null);
  const navPillInitRef = useRef(false);
  const mobileBarRef = useRef<HTMLElement | null>(null);
  const mobilePillRef = useRef<HTMLSpanElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);

  const activeItem =
    navItems.find((item) =>
      item.to === "/" ? location.pathname === "/" : location.pathname.startsWith(item.to),
    ) ?? NAV_ITEMS[0];

  // Atalhos de teclado: `[` para sidebar e `Cmd/Ctrl + K` para Command Palette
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
  useLayoutEffect(() => {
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

  // Atualiza pílula ativa da sidebar desktop via translateY (GPU-composited, sincronizada com largura CSS)
  useLayoutEffect(() => {
    const track = navTrackRef.current;
    const pill = navPillRef.current;
    if (!track || !pill) return;

    const activeEl = track.querySelector<HTMLElement>(`[data-nav-id="${activeItem.id}"]`);
    if (!activeEl) return;

    const y = activeEl.offsetTop;
    const height = activeEl.offsetHeight;

    if (!navPillInitRef.current || isReducedMotion()) {
      gsap.set(pill, { y, height, opacity: 1 });
      navPillInitRef.current = true;
      return;
    }

    gsap.to(pill, {
      y,
      height,
      opacity: 1,
      duration: q(0.28),
      ease: MOTION_EASE.archOut,
      overwrite: "auto",
    });
  }, [activeItem.id]);

  // Atualiza indicador líquido da mobile navbar
  useLayoutEffect(() => {
    const bar = mobileBarRef.current;
    const pill = mobilePillRef.current;
    if (!bar || !pill) return;

    const isPrimary = MOBILE_PRIMARY_IDS.includes(activeItem.id);
    const targetId = isPrimary ? activeItem.id : "__more";
    const target = bar.querySelector<HTMLElement>(`[data-tab-id="${targetId}"]`);
    if (target) {
      animateClipPathPill(bar, pill, target, 12);
    }
  }, [activeItem.id]);

  // Anima abertura da gaveta mobile "Mais"
  useLayoutEffect(() => {
    if (!mobileMoreOpen || !mobileSheetRef.current || isReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        mobileSheetRef.current,
        { y: 40, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: q(MOTION_DURATION.drawerOpen),
          ease: MOTION_EASE.archOut,
          clearProps: "transform,opacity",
        },
      );
    });
    return () => ctx.revert();
  }, [mobileMoreOpen]);

  const currentTitle = PAGE_TITLES[location.pathname] ?? "Connect Finance 2.0";
  const initials = (user?.display_name || "CF")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const mobilePrimaryItems = navItems.filter((i) => MOBILE_PRIMARY_IDS.includes(i.id));

  return (
    <div
      className="min-h-screen flex w-full"
      style={{ backgroundColor: "var(--bg)", color: "var(--ink)" }}
    >
      {/* =====================================================================
          DESKTOP SIDEBAR — Estados Expandido (248px) e Colapsado (72px)
         ===================================================================== */}
      <aside
        aria-label="Navegação principal"
        data-collapsed={sidebarCollapsed ? "true" : "false"}
        className={`hidden md:flex flex-col fixed inset-y-0 left-0 z-30 border-r transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none select-none ${
          sidebarCollapsed ? "w-[72px]" : "w-[248px]"
        }`}
        style={{
          backgroundColor: "var(--noir)",
          borderColor: "var(--noir-line)",
          color: "var(--noir-ink)",
        }}
      >
        {/* Botão persistente de recolher/expandir na borda (sem deslocar itens do menu) */}
        <button
          type="button"
          onClick={() => setSidebarCollapsed((prev) => !prev)}
          aria-label={sidebarCollapsed ? "Expandir menu lateral" : "Recolher menu lateral"}
          title={sidebarCollapsed ? "Expandir menu ([)" : "Recolher menu ([)"}
          className="absolute top-5 -right-3 z-40 w-6 h-6 rounded-full border flex items-center justify-center shadow-sm transition-colors hover:brightness-125"
          style={{
            backgroundColor: "var(--noir-2)",
            borderColor: "var(--noir-line)",
            color: "var(--noir-ink)",
          }}
        >
          <ChevronLeft
            className={`w-3.5 h-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              sidebarCollapsed ? "rotate-180" : "rotate-0"
            }`}
          />
        </button>

        {/* Brand Header (ícone fixo em x=18px nos dois estados) */}
        <div
          className="h-16 flex items-center pl-[18px] pr-3 border-b shrink-0 overflow-hidden"
          style={{ borderColor: "var(--noir-line)" }}
        >
          <button
            type="button"
            onClick={() => navigate("/")}
            className="flex items-center gap-2.5 min-w-0 text-left focus-visible:outline-none"
            title="Connect Finance 2.0"
          >
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-display font-extrabold text-sm tracking-tight"
              style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
            >
              CF
            </span>
            <span
              aria-hidden={sidebarCollapsed}
              className={`font-display font-bold text-base tracking-tight whitespace-nowrap transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                sidebarCollapsed
                  ? "opacity-0 -translate-x-1.5 pointer-events-none"
                  : "opacity-100 translate-x-0"
              }`}
            >
              Connect Finance 2.0
            </span>
          </button>
        </div>

        {/* Navigation Links com pílula ativa GPU-composited (ícones fixos em x=27px) */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden py-3 px-3">
          <div ref={navTrackRef} className="relative flex flex-col gap-1">
            <span
              ref={navPillRef}
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 right-0 rounded-[11px] opacity-0 will-change-transform"
              style={{ backgroundColor: "var(--accent)", height: 40 }}
            />
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeItem.id === item.id;
              return (
                <NavLink
                  key={item.id}
                  to={item.to}
                  data-nav-id={item.id}
                  title={sidebarCollapsed ? item.label : undefined}
                  aria-label={item.label}
                  className={`relative z-10 flex items-center gap-3 pl-[15px] pr-3 rounded-[11px] h-10 overflow-hidden transition-colors duration-200 ${
                    isActive ? "" : "hover:bg-white/[0.07] hover:text-white"
                  }`}
                  style={{
                    color: isActive ? "#ffffff" : "rgba(244,244,240,0.74)",
                  }}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  <span
                    aria-hidden={sidebarCollapsed}
                    className={`text-[13.5px] font-medium whitespace-nowrap transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                      sidebarCollapsed
                        ? "opacity-0 -translate-x-1.5 pointer-events-none"
                        : "opacity-100 translate-x-0"
                    }`}
                  >
                    {item.label}
                  </span>
                </NavLink>
              );
            })}
          </div>
        </nav>

        {/* Guia de Uso + Rodapé do Usuário */}
        <div
          className="px-3 py-2.5 border-t space-y-1.5 shrink-0"
          style={{ borderColor: "var(--noir-line)" }}
        >
          <a
            href="/guia.html"
            target="_blank"
            rel="noopener noreferrer"
            title={sidebarCollapsed ? "Guia de Uso Interativo" : undefined}
            aria-label="Guia de Uso Interativo"
            className="flex items-center gap-3 pl-[15px] pr-3 rounded-[11px] h-10 overflow-hidden transition-colors duration-200 hover:bg-white/[0.07] hover:text-white"
            style={{ color: "rgba(244,244,240,0.75)" }}
          >
            <BookOpen className="w-[18px] h-[18px] shrink-0" />
            <span
              aria-hidden={sidebarCollapsed}
              className={`text-[13px] font-medium whitespace-nowrap transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                sidebarCollapsed
                  ? "opacity-0 -translate-x-1.5 pointer-events-none"
                  : "opacity-100 translate-x-0"
              }`}
            >
              Guia de Uso
            </span>
          </a>

          <div
            className="flex items-center gap-2.5 rounded-xl p-2 overflow-hidden"
            style={{ backgroundColor: "var(--noir-2)" }}
          >
            <span
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold font-display"
              style={{ backgroundColor: "rgba(255,255,255,0.12)", color: "#ffffff" }}
            >
              {initials}
            </span>
            <div
              aria-hidden={sidebarCollapsed}
              className={`min-w-0 flex-1 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                sidebarCollapsed
                  ? "opacity-0 -translate-x-1.5 pointer-events-none"
                  : "opacity-100 translate-x-0"
              }`}
            >
              <p className="text-xs font-semibold truncate text-white">
                {workspace?.name || "Meu Workspace"}
              </p>
              <p className="text-[11px] truncate" style={{ color: "rgba(244,244,240,0.58)" }}>
                {user?.display_name || user?.email}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* =====================================================================
          CONTEÚDO PRINCIPAL — Ajuste automático à largura da Sidebar
         ===================================================================== */}
      <div
        className={`flex-1 min-w-0 flex flex-col transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          sidebarCollapsed ? "md:pl-[72px]" : "md:pl-[248px]"
        }`}
      >
        {/* Top Header Bar (Editorial 3 zonas + Command Palette ⌘K) */}
        <header
          className="sticky top-0 z-20 h-16 px-4 md:px-7 border-b flex items-center justify-between gap-4 backdrop-blur-md"
          style={{
            backgroundColor: "color-mix(in srgb, var(--bg) 86%, transparent)",
            borderColor: "var(--line)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="md:hidden w-8 h-8 rounded-lg flex items-center justify-center font-display font-extrabold text-xs shrink-0"
              style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
            >
              CF
            </span>
            <div className="min-w-0">
              <p className="cf-eyebrow truncate hidden sm:block">
                {workspace?.name || "Connect Finance 2.0"}{" "}
                {isDemo ? "· Demonstração" : "· Operação"}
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
              onClick={signOut}
              aria-label="Sair da conta"
              title="Sair"
              className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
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

        {/* Área Principal com padding seguro para mobile navbar */}
        <main
          ref={mainRef}
          className="flex-1 w-full max-w-[1520px] mx-auto px-4 md:px-7 py-5 md:py-6 pb-24 md:pb-10"
        >
          {children}
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <PlanCheckoutGate />

      {/* =====================================================================
          MOBILE BOTTOM NAVBAR (< 768px) + GAVETA "MAIS"
         ===================================================================== */}
      <nav
        ref={mobileBarRef}
        aria-label="Navegação rápida mobile"
        className="md:hidden fixed bottom-2.5 inset-x-3 z-40 h-14 rounded-2xl border grid grid-cols-5 items-center px-1.5 backdrop-blur-md"
        style={{
          backgroundColor: "var(--noir)",
          borderColor: "var(--noir-line)",
          boxShadow: "var(--shadow-md)",
        }}
      >
        <span
          ref={mobilePillRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0"
          style={{ backgroundColor: "var(--accent)" }}
        />
        {mobilePrimaryItems.map((item) => {
          const Icon = item.icon;
          const active = activeItem.id === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-tab-id={item.id}
              onClick={() => {
                setMobileMoreOpen(false);
                navigate(item.to);
              }}
              className="relative z-10 h-11 flex flex-col items-center justify-center gap-0.5 rounded-xl"
              style={{ color: active ? "#ffffff" : "rgba(244,244,240,0.7)" }}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-semibold whitespace-nowrap">{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          data-tab-id="__more"
          onClick={() => setMobileMoreOpen((o) => !o)}
          aria-expanded={mobileMoreOpen}
          className="relative z-10 h-11 flex flex-col items-center justify-center gap-0.5 rounded-xl"
          style={{
            color:
              mobileMoreOpen || !MOBILE_PRIMARY_IDS.includes(activeItem.id)
                ? "#ffffff"
                : "rgba(244,244,240,0.7)",
          }}
        >
          {mobileMoreOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          <span className="text-[10px] font-semibold">Mais</span>
        </button>
      </nav>

      {/* Mobile Bottom Sheet Drawer */}
      {mobileMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-30 bg-black/50 backdrop-blur-[2px] flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            ref={mobileSheetRef}
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-2xl border-t p-5 pb-24 max-h-[80vh] overflow-y-auto space-y-4"
            style={{
              backgroundColor: "var(--card)",
              borderColor: "var(--line-2)",
            }}
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="font-display font-bold text-base" style={{ color: "var(--ink)" }}>
                  {workspace?.name || "Connect Finance 2.0"}
                </p>
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  Todos os módulos do sistema
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Fechar menu"
                className="w-9 h-9 rounded-lg flex items-center justify-center"
                style={{ color: "var(--ink-2)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeItem.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      navigate(item.to);
                    }}
                    className="flex items-center gap-2.5 p-3 rounded-xl border text-left transition-colors"
                    style={{
                      backgroundColor: active ? "var(--accent-soft)" : "var(--card-2)",
                      borderColor: active ? "var(--accent)" : "var(--line)",
                      color: active ? "var(--accent)" : "var(--ink)",
                    }}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-semibold truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div
              className="flex items-center justify-between gap-2 pt-2 border-t"
              style={{ borderColor: "var(--line)" }}
            >
              <a
                href="/guia.html"
                target="_blank"
                rel="noopener noreferrer"
                className="cf-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Guia de Uso
              </a>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  signOut();
                }}
                className="cf-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sair
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TOASTS
         ===================================================================== */}
      <div
        aria-live="polite"
        className="fixed bottom-24 md:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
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
