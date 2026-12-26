import { useCallback, useEffect, useMemo, useState } from "react";
import { useMemberAccess } from "@/hooks/useMemberAccess";
import { useGlobalAdminAccess } from "@/components/GlobalAdminAccess";
import { usePartnerAccess } from "@/components/PartnerAccess";
import { canAccessAdminSection, type AdminTier } from "@/lib/adminTiers";
import {
  ADMIN_NAV_GROUPS,
  navGroupsForProfile,
  findActiveGroupId,
  type NavGroup,
  type NavProfile,
} from "./navConfig";

const STORAGE_KEY = "cf_sidebar_open_groups";

function readStoredGroups(): string[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((v): v is string => typeof v === "string");
  } catch {
    return null;
  }
}

/**
 * Etapa 46.5 — aplica as mesmas regras de autorização já existentes:
 * perfil do usuário (módulo) + recurso do plano/liberação (feature) + acesso de parceiro/administrador global.
 * Etapa 77 — o nível administrativo (full = White Label ativo; basic = configuração da plataforma)
 * filtra os itens da Administração. Nenhuma permissão é ampliada pela reorganização visual.
 */
export function useSidebarNav() {
  const { can, canFeature } = useMemberAccess();
  const globalAccess = useGlobalAdminAccess();
  const partnerAccess = usePartnerAccess();
  const isGlobalAdmin = Boolean(globalAccess.data?.global_admin);
  const isPartner = Boolean(partnerAccess.data);
  const tier: AdminTier = globalAccess.data?.admin_tier ?? "none";

  const groups: NavGroup[] = useMemo(() => {
    const profile: NavProfile = isGlobalAdmin ? "admin" : isPartner ? "partner" : "client";
    const result: NavGroup[] = [];
    for (const group of navGroupsForProfile(profile)) {
      if (group.adminOnly && !isGlobalAdmin) continue;
      if (group.partnerOnly && (!isPartner || !canFeature("pt_panel"))) continue;
      const items =
        group.adminOnly
          ? group.items.filter((item) =>
              item.adminSection ? canAccessAdminSection(tier, item.adminSection) : true,
            )
          : group.partnerOnly
            ? group.items.filter((item) => {
                if (item.feature && !canFeature(item.feature)) return false;
                return true;
              })
            : group.items.filter((item) => {
                if (item.module && !can(item.module, "view")) return false;
                if (item.feature && !canFeature(item.feature)) return false;
                return true;
              });
      if (items.length === 0) continue;
      result.push({ ...group, items });
    }
    // Etapa 77 — contas com acesso básico (sem White Label) veem apenas a configuração básica da plataforma.
    if (!isGlobalAdmin && !isPartner && tier === "basic") {
      const basicGroups = ADMIN_NAV_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((item) =>
          item.adminSection ? canAccessAdminSection("basic", item.adminSection) : false,
        ),
      })).filter((g) => g.items.length > 0);
      result.push(...basicGroups);
    }
    return result;
  }, [can, canFeature, isGlobalAdmin, isPartner, tier]);

  return { groups, isGlobalAdmin, isPartner, adminTier: tier };
}

/** Grupos expandidos: abre automaticamente o grupo da página atual e preserva a escolha do usuário. */
export function useOpenGroups(groups: NavGroup[], pathname: string, search: string) {
  const [openGroups, setOpenGroups] = useState<string[]>(() => readStoredGroups() ?? []);
  const activeGroupId = findActiveGroupId(groups, pathname, search);

  useEffect(() => {
    if (!activeGroupId) return;
    setOpenGroups((prev) => (prev.includes(activeGroupId) ? prev : [...prev, activeGroupId]));
  }, [activeGroupId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(openGroups));
    } catch {
      // preferência apenas visual — ignora falha de storage
    }
  }, [openGroups]);

  const toggleGroup = useCallback((id: string) => {
    setOpenGroups((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]));
  }, []);

  const openGroup = useCallback((id: string) => {
    setOpenGroups((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  return { openGroups, toggleGroup, openGroup, activeGroupId };
}
