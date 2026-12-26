import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@/lib/router-compat";
import gsap from "gsap";
import {
  ArrowLeftRight,
  Bot,
  CalendarDays,
  CreditCard,
  Globe,
  Kanban,
  Megaphone,
  LayoutDashboard,
  Moon,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Sun,
  Users,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { isReducedMotion, MOTION_EASE, q } from "../utils/motionConfig";

interface CommandItem {
  id: string;
  label: string;
  section: "Navegação" | "Ações Rápidas";
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const { theme, toggleTheme, setSidebarCollapsed } = useApp();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const items: CommandItem[] = useMemo(
    () => [
      {
        id: "new-charge",
        label: "Nova Cobrança PIX",
        section: "Ações Rápidas",
        hint: "Abrir cobranças",
        icon: Plus,
        onSelect: () => navigate("/cobrancas"),
      },
      {
        id: "toggle-theme",
        label: theme === "dark" ? "Mudar para Tema Claro" : "Mudar para Tema Escuro",
        section: "Ações Rápidas",
        hint: "Aparência",
        icon: theme === "dark" ? Sun : Moon,
        onSelect: () => toggleTheme(),
      },
      {
        id: "toggle-sidebar",
        label: "Recolher / Expandir Menu Lateral",
        section: "Ações Rápidas",
        hint: "Tecla [",
        icon: PanelLeft,
        onSelect: () => setSidebarCollapsed((p) => !p),
      },
      {
        id: "nav-dashboard",
        label: "Visão Geral",
        section: "Navegação",
        icon: LayoutDashboard,
        onSelect: () => navigate("/"),
      },
      {
        id: "nav-cobrancas",
        label: "Cobranças & PIX Automático",
        section: "Navegação",
        icon: CreditCard,
        onSelect: () => navigate("/cobrancas"),
      },
      {
        id: "nav-clientes",
        label: "Gestão de Clientes",
        section: "Navegação",
        icon: Users,
        onSelect: () => navigate("/clientes"),
      },
      {
        id: "nav-financeiro",
        label: "Financeiro · Entradas e Saídas",
        section: "Navegação",
        icon: ArrowLeftRight,
        onSelect: () => navigate("/financeiro"),
      },
      {
        id: "nav-crm",
        label: "CRM & Gestão de Leads",
        section: "Navegação",
        icon: Kanban,
        onSelect: () => navigate("/crm"),
      },
      {
        id: "nav-agenda",
        label: "Agenda & Retornos",
        section: "Navegação",
        icon: CalendarDays,
        onSelect: () => navigate("/agenda"),
      },
      {
        id: "nav-automacao",
        label: "WhatsApp & Agente IA",
        section: "Navegação",
        icon: Bot,
        onSelect: () => navigate("/automacao"),
      },
      {
        id: "nav-integracoes",
        label: "Integrações & Configurações",
        section: "Navegação",
        icon: Settings,
        onSelect: () => navigate("/integracoes"),
      },
      {
        id: "nav-vendas",
        label: "Página de vendas (pública)",
        section: "Navegação",
        hint: "Abrir em nova aba",
        icon: Megaphone,
        onSelect: () => {
          if (typeof window !== "undefined") window.open("/vendas", "_blank", "noopener,noreferrer");
          onClose();
        },
      },
      {
        id: "nav-site",
        label: "Site institucional (público)",
        section: "Navegação",
        hint: "Abrir em nova aba",
        icon: Globe,
        onSelect: () => {
          if (typeof window !== "undefined") window.open("/site", "_blank", "noopener,noreferrer");
          onClose();
        },
      },
    ],
    [navigate, theme, toggleTheme, setSidebarCollapsed, onClose],
  );

  const filtered = useMemo(() => {
    const qText = query.trim().toLowerCase();
    if (!qText) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(qText) ||
        i.section.toLowerCase().includes(qText) ||
        (i.hint ?? "").toLowerCase().includes(qText),
    );
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !panelRef.current || isReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        panelRef.current,
        { y: -16, scale: 0.97, opacity: 0 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: q(0.36),
          ease: MOTION_EASE.springModal,
          clearProps: "transform,opacity",
        },
      );
    });
    return () => ctx.revert();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (e.key === "Enter" && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, selectedIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/50 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de comandos"
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-[20px] overflow-hidden"
        style={{
          backgroundColor: "var(--panel)",
          boxShadow:
            "inset 0 1px 0 var(--top-light), inset 0 0 0 1px var(--line-2), var(--shadow-lg)",
        }}
      >
        <div
          className="flex items-center gap-3 px-4 py-3.5 border-b"
          style={{ borderColor: "var(--line)" }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: "var(--ink-3)" }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ir para tela ou executar ação..."
            className="w-full bg-transparent text-sm font-medium focus:outline-none"
            style={{ color: "var(--ink)" }}
          />
          <kbd className="cf-kbd">ESC</kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs" style={{ color: "var(--ink-3)" }}>
              Nenhum comando encontrado para "{query}".
            </p>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors"
                  style={{
                    backgroundColor: active ? "var(--card-2)" : "transparent",
                    color: active ? "var(--ink)" : "var(--ink-2)",
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: active ? "var(--accent-soft)" : "var(--card-3)",
                        color: active ? "var(--accent)" : "var(--ink-3)",
                      }}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{item.label}</p>
                      <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                        {item.section}
                      </p>
                    </div>
                  </div>
                  {item.hint && <span className="cf-kbd shrink-0">{item.hint}</span>}
                </button>
              );
            })
          )}
        </div>

        <div
          className="px-4 py-2.5 border-t flex items-center justify-between text-[11px]"
          style={{
            borderColor: "var(--line)",
            color: "var(--ink-3)",
            backgroundColor: "var(--card-2)",
          }}
        >
          <span>Use ↑ ↓ para navegar e Enter para abrir</span>
          <span className="font-mono-num">Connect Finance 2.0 · ⌘K</span>
        </div>
      </div>
    </div>
  );
};
