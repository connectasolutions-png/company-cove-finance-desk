import { useEffect, useState } from "react";
import { advancedApi, type ActionKey, type MemberAccess, type ModuleKey } from "@/services/advanced";

const FULL_ACCESS: MemberAccess = {
  jobRole: "proprietario",
  isOwner: true,
  legacyRole: "owner",
  permissions: {
    dashboard: ["view", "create", "edit", "delete", "approve"],
    clients: ["view", "create", "edit", "delete", "approve"],
    contracts: ["view", "create", "edit", "delete", "approve"],
    charges: ["view", "create", "edit", "delete", "approve"],
    finance: ["view", "create", "edit", "delete", "approve"],
    reports: ["view", "create", "edit", "delete", "approve"],
    team: ["view", "create", "edit", "delete", "approve"],
    developer: ["view", "create", "edit", "delete", "approve"],
    ai: ["view", "create", "edit", "delete", "approve"],
  },
};

let cached: MemberAccess | null = null;
let cachedAt = 0;
let inflight: Promise<MemberAccess | null> | null = null;
// Etapa 32 — o cache do cliente expira para refletir liberações/bloqueios feitos pelo administrador.
const MEMBER_ACCESS_TTL_MS = 60_000;

export function invalidateMemberAccess() {
  cached = null;
  cachedAt = 0;
  inflight = null;
}

/**
 * Etapa 72 — consulta síncrona do cache de recursos efetivos (plano + liberações + usuário).
 * Usada por camadas fora de componentes React (ex.: fila offline do PWA).
 * Sem cache carregado retorna true para não bloquear a operação antes da primeira leitura.
 */
export function cachedFeatureEnabled(featureKey: string): boolean {
  const map = cached?.features;
  if (!map) return true;
  return map[featureKey] === true;
}

export function useMemberAccess() {
  const [access, setAccess] = useState<MemberAccess>(cached ?? FULL_ACCESS);
  const [loading, setLoading] = useState(!cached);

  useEffect(() => {
    let alive = true;
    const fresh = cached && Date.now() - cachedAt < MEMBER_ACCESS_TTL_MS;
    if (fresh && cached) {
      setAccess(cached);
      setLoading(false);
      return;
    }
    if (!inflight) inflight = advancedApi.me();
    inflight
      .then((res) => {
        if (!alive) return;
        if (res) {
          cached = res;
          cachedAt = Date.now();
          setAccess(res);
        }
        setLoading(false);
      })
      .catch(() => {
        if (alive) setLoading(false);
      })
      .finally(() => {
        inflight = null;
      });
    return () => {
      alive = false;
    };
  }, []);

  const can = (module: ModuleKey, action: ActionKey = "view") => {
    if (access.isOwner) return true;
    return (access.permissions[module] ?? []).includes(action);
  };

  /**
   * Etapa 33 — verifica se o recurso está habilitado para a empresa/usuário.
   * Enquanto o mapa não foi carregado, retorna true para não esconder telas já permitidas.
   */
  const canFeature = (featureKey: string) => {
    const map = access.features;
    if (!map) return true;
    return map[featureKey] === true;
  };

  const featureReason = (featureKey: string) =>
    access.feature_details?.[featureKey]?.reason ?? "";

  return { access, loading, can, canFeature, featureReason };
}
