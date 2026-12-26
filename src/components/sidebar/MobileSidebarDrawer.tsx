import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "@/lib/router-compat";
import { BookOpen, ChevronDown, Globe, LogOut, Megaphone, Search, Settings, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { isItemActive, normalizeText, type NavGroup } from "./navConfig";
import { useOpenGroups, useSidebarNav } from "./useSidebarNav";

interface MobileSidebarDrawerProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Etapa 46.5 — menu lateral mobile (drawer).
 * Fecha ao selecionar rota, ao tocar fora e com Esc; rolagem independente e área segura.
 */
export const MobileSidebarDrawer: React.FC<MobileSidebarDrawerProps> = ({ open, onClose }) => {
  const { user, workspace, signOut } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { groups } = useSidebarNav();
  const { openGroups, toggleGroup } = useOpenGroups(groups, location.pathname, location.search);
  const [query, setQuery] = useState("");
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => closeRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const q = normalizeText(query);
  const initials = (user?.display_name || "CF")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  const filteredGroups: NavGroup[] = q
    ? groups
        .map((g) => ({
          ...g,
          items: g.items.filter((item) =>
            normalizeText(`${item.label} ${g.label}`).includes(q),
          ),
        }))
        .filter((g) => g.items.length > 0)
    : groups;

  return (
    <div
      className="md:hidden fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Menu de navegação"
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        className="absolute inset-y-0 left-0 w-[86vw] max-w-[320px] flex flex-col border-r shadow-2xl"
        style={{
          backgroundColor: "var(--noir)",
          borderColor: "var(--noir-line)",
          color: "var(--noir-ink)",
          paddingTop: "env(safe-area-inset-top)",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        {/* Cabeçalho */}
        <div
          className="h-16 px-4 flex items-center justify-between gap-3 border-b shrink-0"
          style={{ borderColor: "var(--noir-line)" }}
        >
          <button
            type="button"
            onClick={() => go("/")}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-display font-extrabold text-sm"
              style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
            >
              CF
            </span>
            <span className="min-w-0">
              <span className="block font-display font-bold text-[15px] leading-tight text-white truncate">
                Connect Finance
              </span>
              <span
                className="block text-[11px] leading-tight truncate"
                style={{ color: "rgba(244,244,240,0.55)" }}
              >
                {workspace?.name || "Meu Workspace"}
              </span>
            </span>
          </button>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            style={{ color: "rgba(244,244,240,0.8)" }}
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        {/* Busca */}
        <div className="px-4 pt-3 pb-1 shrink-0">
          <div
            className="flex items-center gap-2 h-10 px-3 rounded-[10px]"
            style={{ backgroundColor: "var(--noir-2)", boxShadow: "inset 0 0 0 1px var(--noir-line)" }}
          >
            <Search className="w-4 h-4 shrink-0" style={{ color: "rgba(244,244,240,0.55)" }} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar funcionalidade..."
              aria-label="Buscar funcionalidade no menu"
              className="w-full bg-transparent text-sm font-medium focus:outline-none placeholder:text-white/40"
              style={{ color: "#ffffff" }}
            />
          </div>
        </div>

        {/* Navegação com rolagem independente */}
        <nav className="flex-1 overflow-y-auto overscroll-contain px-3 py-2">
          {filteredGroups.length === 0 ? (
            <p className="px-2 py-6 text-xs" style={{ color: "rgba(244,244,240,0.55)" }}>
              Nenhuma funcionalidade encontrada.
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              {filteredGroups.map((group, idx) => {
                const GroupIcon = group.icon;
                const isOpen = q ? true : openGroups.includes(group.id);
                const hasActive = group.items.some((item) =>
                  isItemActive(item, location.pathname, location.search),
                );
                return (
                  <div key={group.id}>
                    {idx > 0 ? (
                      <div
                        aria-hidden="true"
                        className="mx-2 my-1.5 h-px"
                        style={{ backgroundColor: "var(--noir-line)" }}
                      />
                    ) : null}
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center gap-2.5 px-2.5 h-9 rounded-lg text-left transition-colors hover:bg-white/[0.06]"
                      style={{ color: hasActive ? "#ffffff" : "rgba(244,244,240,0.62)" }}
                    >
                      <GroupIcon className="w-4 h-4 shrink-0" />
                      <span className="flex-1 text-[11px] font-bold uppercase tracking-[0.09em] truncate">
                        {group.label}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                          isOpen ? "rotate-0" : "-rotate-90"
                        }`}
                      />
                    </button>
                    {isOpen ? (
                      <ul className="mt-0.5 flex flex-col gap-0.5">
                        {group.items.map((item) => {
                          const Icon = item.icon;
                          const active = isItemActive(item, location.pathname, location.search);
                          return (
                            <li key={item.id}>
                              <Link
                                to={item.to}
                                onClick={onClose}
                                aria-current={active ? "page" : undefined}
                                className={`flex items-center gap-3 pl-4 pr-3 h-11 rounded-[10px] transition-colors ${
                                  active ? "cf-nav-active" : "hover:bg-white/[0.07]"
                                }`}
                                style={{
                                  backgroundColor: active ? "var(--accent)" : "transparent",
                                  color: active ? "#ffffff" : "rgba(244,244,240,0.82)",
                                }}
                              >
                                <Icon className="w-[18px] h-[18px] shrink-0" />
                                <span className="text-[13.5px] font-medium truncate">
                                  {item.label}
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </nav>

        {/* Rodapé */}
        <div
          className="px-4 py-3 border-t shrink-0 space-y-2"
          style={{ borderColor: "var(--noir-line)" }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold font-display"
              style={{ backgroundColor: "rgba(255,255,255,0.12)", color: "#ffffff" }}
            >
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold truncate text-white">
                {user?.display_name || "Usuário"}
              </p>
              <p className="text-[11px] truncate" style={{ color: "rgba(244,244,240,0.58)" }}>
                {user?.email}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <a
              href="/vendas"
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center justify-center gap-1 h-14 rounded-xl text-[10.5px] font-semibold transition-colors hover:bg-white/[0.07]"
              style={{ backgroundColor: "var(--noir-2)", color: "rgba(244,244,240,0.82)" }}
            >
              <Megaphone className="w-4 h-4" />
              Página de vendas
            </a>
            <a
              href="/site"
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center justify-center gap-1 h-14 rounded-xl text-[10.5px] font-semibold transition-colors hover:bg-white/[0.07]"
              style={{ backgroundColor: "var(--noir-2)", color: "rgba(244,244,240,0.82)" }}
            >
              <Globe className="w-4 h-4" />
              Site institucional
            </a>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <a
              href="/guia.html"
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center justify-center gap-1 h-14 rounded-xl text-[10.5px] font-semibold transition-colors hover:bg-white/[0.07]"
              style={{ backgroundColor: "var(--noir-2)", color: "rgba(244,244,240,0.82)" }}
            >
              <BookOpen className="w-4 h-4" />
              Guia
            </a>
            <button
              type="button"
              onClick={() => go("/assinatura")}
              className="flex flex-col items-center justify-center gap-1 h-14 rounded-xl text-[10.5px] font-semibold transition-colors hover:bg-white/[0.07]"
              style={{ backgroundColor: "var(--noir-2)", color: "rgba(244,244,240,0.82)" }}
            >
              <Settings className="w-4 h-4" />
              Conta
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                void signOut();
              }}
              className="flex flex-col items-center justify-center gap-1 h-14 rounded-xl text-[10.5px] font-semibold transition-colors hover:bg-white/[0.07]"
              style={{ backgroundColor: "var(--noir-2)", color: "rgba(244,244,240,0.82)" }}
            >
              <LogOut className="w-4 h-4" />
              Sair
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
