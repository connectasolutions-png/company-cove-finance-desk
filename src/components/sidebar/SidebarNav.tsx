import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "@/lib/router-compat";
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  Globe,
  LogOut,
  Megaphone,
  Search,
  Settings,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { normalizeText, isItemActive, type NavGroup, type NavItem } from "./navConfig";
import { useOpenGroups, useSidebarNav } from "./useSidebarNav";

interface SidebarNavProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

/** Campo de busca de funcionalidades — mostra apenas itens autorizados (já filtrados em `groups`). */
function SidebarSearch({
  groups,
  onNavigate,
  autoFocus,
  onClose,
}: {
  groups: NavGroup[];
  onNavigate: (to: string) => void;
  autoFocus?: boolean;
  onClose?: () => void;
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const q = normalizeText(query);

  useEffect(() => {
    if (autoFocus) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 30);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [autoFocus]);

  const results = useMemo(() => {
    if (!q) return [];
    const out: Array<{ item: NavItem; groupLabel: string }> = [];
    for (const group of groups) {
      for (const item of group.items) {
        const haystack = normalizeText(`${item.label} ${group.label}`);
        if (haystack.includes(q)) out.push({ item, groupLabel: group.label });
      }
    }
    return out.slice(0, 12);
  }, [groups, q]);

  return (
    <div className="px-3 pt-3 pb-1">
      <div
        className="flex items-center gap-2 h-9 px-2.5 rounded-[10px]"
        style={{ backgroundColor: "var(--noir-2)", boxShadow: "inset 0 0 0 1px var(--noir-line)" }}
      >
        <Search className="w-3.5 h-3.5 shrink-0" style={{ color: "rgba(244,244,240,0.55)" }} />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            const first = results[0];
            if (e.key === "Escape") {
              setQuery("");
              onClose?.();
            } else if (e.key === "Enter" && first) {
              onNavigate(first.item.to);
              setQuery("");
            }
          }}
          placeholder="Buscar funcionalidade..."
          aria-label="Buscar funcionalidade no menu"
          className="w-full bg-transparent text-[12.5px] font-medium focus:outline-none placeholder:text-white/40"
          style={{ color: "#ffffff" }}
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Limpar busca"
            className="shrink-0 opacity-60 hover:opacity-100"
            style={{ color: "#ffffff" }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>

      {q ? (
        <div
          className="mt-2 rounded-xl overflow-hidden"
          style={{ backgroundColor: "var(--noir-2)", boxShadow: "inset 0 0 0 1px var(--noir-line)" }}
        >
          {results.length === 0 ? (
            <p className="px-3 py-3 text-[11.5px]" style={{ color: "rgba(244,244,240,0.55)" }}>
              Nenhuma funcionalidade encontrada.
            </p>
          ) : (
            <ul className="max-h-64 overflow-y-auto py-1">
              {results.map(({ item, groupLabel }) => {
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(item.to);
                        setQuery("");
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-white/[0.08]"
                      style={{ color: "#ffffff" }}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent)" }} />
                      <span className="min-w-0">
                        <span className="block text-[12.5px] font-medium truncate">{item.label}</span>
                        <span
                          className="block text-[10.5px] truncate"
                          style={{ color: "rgba(244,244,240,0.55)" }}
                        >
                          {groupLabel}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Lista de grupos recolhíveis (modo expandido). */
function GroupList({
  groups,
  pathname,
  search,
  onNavigate,
}: {
  groups: NavGroup[];
  pathname: string;
  search: string;
  onNavigate: (to: string) => void;
}) {
  const { openGroups, toggleGroup } = useOpenGroups(groups, pathname, search);

  return (
    <div className="flex flex-col gap-1">
      {groups.map((group, idx) => {
        const GroupIcon = group.icon;
        const isOpen = openGroups.includes(group.id);
        const hasActive = group.items.some((item) => isItemActive(item, pathname, search));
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
              aria-controls={`nav-group-${group.id}`}
              className="w-full flex items-center gap-2.5 px-2.5 h-8 rounded-lg text-left transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              style={{ color: hasActive ? "#ffffff" : "rgba(244,244,240,0.62)" }}
            >
              <GroupIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="flex-1 text-[10.5px] font-bold uppercase tracking-[0.09em] truncate">
                {group.label}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${
                  isOpen ? "rotate-0" : "-rotate-90"
                }`}
              />
            </button>
            {isOpen ? (
              <ul id={`nav-group-${group.id}`} className="mt-0.5 flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isItemActive(item, pathname, search);
                  return (
                    <li key={item.id}>
                      <Link
                        to={item.to}
                        onClick={() => onNavigate("")}
                        aria-current={active ? "page" : undefined}
                        className={`flex items-center gap-2.5 pl-4 pr-2.5 h-9 rounded-[10px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                          active ? "cf-nav-active" : "hover:bg-white/[0.07] hover:text-white"
                        }`}
                        style={{
                          backgroundColor: active ? "var(--accent)" : "transparent",
                          color: active ? "#ffffff" : "rgba(244,244,240,0.78)",
                        }}
                      >
                        <Icon className="w-[16px] h-[16px] shrink-0" />
                        <span className="text-[13px] font-medium truncate">{item.label}</span>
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
  );
}

/** Modo compacto: somente ícones, com tooltip nativo e separadores entre grupos. */
function CompactList({
  groups,
  pathname,
  search,
  onNavigate,
}: {
  groups: NavGroup[];
  pathname: string;
  search: string;
  onNavigate: (to: string) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      {groups.map((group, idx) => (
        <React.Fragment key={group.id}>
          {idx > 0 ? (
            <div
              aria-hidden="true"
              className="w-7 my-1 h-px"
              style={{ backgroundColor: "var(--noir-line)" }}
            />
          ) : null}
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item, pathname, search);
            return (
              <Link
                key={item.id}
                to={item.to}
                onClick={() => onNavigate("")}
                title={`${item.label} · ${group.label}`}
                aria-label={`${item.label} (${group.label})`}
                aria-current={active ? "page" : undefined}
                className={`relative w-10 h-10 rounded-[11px] flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                  active ? "cf-nav-active" : "hover:bg-white/[0.08] hover:text-white"
                }`}
                style={{
                  backgroundColor: active ? "var(--accent)" : "transparent",
                  color: active ? "#ffffff" : "rgba(244,244,240,0.72)",
                }}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
              </Link>
            );
          })}
        </React.Fragment>
      ))}
    </div>
  );
}

export const SidebarNav: React.FC<SidebarNavProps> = ({ collapsed, onToggleCollapsed }) => {
  const { user, workspace, signOut } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { groups } = useSidebarNav();
  const [searchOpen, setSearchOpen] = useState(false);

  const initials = (user?.display_name || "CF")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const go = (to: string) => {
    setSearchOpen(false);
    if (to) navigate(to);
  };

  return (
    <aside
      aria-label="Navegação principal"
      data-collapsed={collapsed ? "true" : "false"}
      className={`hidden md:flex flex-col fixed inset-y-0 left-0 z-30 border-r transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none select-none ${
        collapsed ? "w-[72px]" : "w-[264px]"
      }`}
      style={{
        backgroundColor: "var(--noir)",
        borderColor: "var(--noir-line)",
        color: "var(--noir-ink)",
      }}
    >
      {/* Controle de expandir/recolher */}
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-label={collapsed ? "Expandir menu lateral" : "Recolher menu lateral"}
        title={collapsed ? "Expandir menu ([)" : "Recolher menu ([)"}
        className="absolute top-5 -right-3 z-40 w-6 h-6 rounded-full border flex items-center justify-center shadow-sm transition-colors hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
        style={{
          backgroundColor: "var(--noir-2)",
          borderColor: "var(--noir-line)",
          color: "var(--noir-ink)",
        }}
      >
        <ChevronLeft
          className={`w-3.5 h-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            collapsed ? "rotate-180" : "rotate-0"
          }`}
        />
      </button>

      {/* Cabeçalho: marca + empresa */}
      <div
        className={`h-16 flex items-center border-b shrink-0 overflow-hidden ${
          collapsed ? "justify-center px-2" : "pl-[18px] pr-3"
        }`}
        style={{ borderColor: "var(--noir-line)" }}
      >
        <button
          type="button"
          onClick={() => go("/")}
          className="flex items-center gap-2.5 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-lg"
          title="Connect Finance 2.0"
        >
          <span
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-display font-extrabold text-sm tracking-tight"
            style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
          >
            CF
          </span>
          {!collapsed ? (
            <span className="min-w-0">
              <span className="block font-display font-bold text-[15px] leading-tight tracking-tight whitespace-nowrap text-white">
                Connect Finance
              </span>
              <span
                className="block text-[11px] leading-tight truncate"
                style={{ color: "rgba(244,244,240,0.55)" }}
              >
                {workspace?.name || "Meu Workspace"}
              </span>
            </span>
          ) : null}
        </button>
      </div>

      {/* Busca de funcionalidades */}
      {collapsed ? (
        <div className="px-3 pt-3 flex justify-center">
          <button
            type="button"
            onClick={() => {
              onToggleCollapsed();
              setSearchOpen(true);
            }}
            aria-label="Buscar funcionalidade"
            title="Buscar funcionalidade"
            className="w-10 h-10 rounded-[11px] flex items-center justify-center transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            style={{ color: "rgba(244,244,240,0.72)" }}
          >
            <Search className="w-[18px] h-[18px]" />
          </button>
        </div>
      ) : (
        <SidebarSearch
          groups={groups}
          onNavigate={go}
          autoFocus={searchOpen}
          onClose={() => setSearchOpen(false)}
        />
      )}

      {/* Navegação */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden py-2 px-3">
        {groups.length === 0 ? (
          <p className="px-2 py-4 text-[11.5px]" style={{ color: "rgba(244,244,240,0.55)" }}>
            Nenhum módulo liberado para este perfil.
          </p>
        ) : collapsed ? (
          <CompactList
            groups={groups}
            pathname={location.pathname}
            search={location.search}
            onNavigate={go}
          />
        ) : (
          <GroupList
            groups={groups}
            pathname={location.pathname}
            search={location.search}
            onNavigate={go}
          />
        )}
      </nav>

      {/* Rodapé: guia, conta e sair */}
      <div
        className={`py-2.5 border-t shrink-0 ${collapsed ? "px-2 flex flex-col items-center gap-1.5" : "px-3 space-y-1.5"}`}
        style={{ borderColor: "var(--noir-line)" }}
      >
        <a
          href="/vendas"
          target="_blank"
          rel="noopener noreferrer"
          title={collapsed ? "Página de vendas" : undefined}
          aria-label="Abrir página de vendas pública"
          className={`flex items-center gap-2.5 rounded-[10px] h-9 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
            collapsed ? "w-10 justify-center" : "px-2.5"
          }`}
          style={{ color: "rgba(244,244,240,0.72)" }}
        >
          <Megaphone className="w-[16px] h-[16px] shrink-0" />
          {!collapsed ? <span className="text-[12.5px] font-medium">Página de vendas</span> : null}
        </a>

        <a
          href="/site"
          target="_blank"
          rel="noopener noreferrer"
          title={collapsed ? "Site institucional" : undefined}
          aria-label="Abrir site institucional"
          className={`flex items-center gap-2.5 rounded-[10px] h-9 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
            collapsed ? "w-10 justify-center" : "px-2.5"
          }`}
          style={{ color: "rgba(244,244,240,0.72)" }}
        >
          <Globe className="w-[16px] h-[16px] shrink-0" />
          {!collapsed ? <span className="text-[12.5px] font-medium">Site institucional</span> : null}
        </a>

        <a
          href="/guia.html"
          target="_blank"
          rel="noopener noreferrer"
          title={collapsed ? "Guia de uso" : undefined}
          aria-label="Guia de uso interativo"
          className={`flex items-center gap-2.5 rounded-[10px] h-9 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
            collapsed ? "w-10 justify-center" : "px-2.5"
          }`}
          style={{ color: "rgba(244,244,240,0.72)" }}
        >
          <BookOpen className="w-[16px] h-[16px] shrink-0" />
          {!collapsed ? <span className="text-[12.5px] font-medium">Guia de uso</span> : null}
        </a>

        <button
          type="button"
          onClick={() => go("/assinatura")}
          title={collapsed ? "Configurações da conta" : undefined}
          aria-label="Configurações da conta"
          className={`flex items-center gap-2.5 rounded-[10px] h-9 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
            collapsed ? "w-10 justify-center" : "px-2.5"
          }`}
          style={{ color: "rgba(244,244,240,0.72)" }}
        >
          <Settings className="w-[16px] h-[16px] shrink-0" />
          {!collapsed ? (
            <span className="text-[12.5px] font-medium">Configurações da conta</span>
          ) : null}
        </button>

        <div
          className={`flex items-center gap-2.5 rounded-xl p-2 overflow-hidden ${
            collapsed ? "justify-center w-10 h-10 p-0" : ""
          }`}
          style={{ backgroundColor: "var(--noir-2)" }}
          title={collapsed ? `${user?.display_name || user?.email || "Usuário"}` : undefined}
        >
          <span
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold font-display"
            style={{ backgroundColor: "rgba(255,255,255,0.12)", color: "#ffffff" }}
          >
            {initials}
          </span>
          {!collapsed ? (
            <>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold truncate text-white">
                  {user?.display_name || "Usuário"}
                </p>
                <p className="text-[11px] truncate" style={{ color: "rgba(244,244,240,0.58)" }}>
                  {user?.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label="Sair da conta"
                title="Sair"
                className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                style={{ color: "rgba(244,244,240,0.75)" }}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : null}
        </div>
      </div>
    </aside>
  );
};
