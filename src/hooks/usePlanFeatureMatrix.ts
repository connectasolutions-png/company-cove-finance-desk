import { useEffect, useState } from "react";
import {
  DEFAULT_PLAN_FEATURE_MATRIX,
  type PlanFeatureMatrix,
  type PlanFeatureMatrixEntry,
  type PublicCatalogEntry,
} from "@/lib/planComparison";

function isValidMatrix(value: unknown): value is PlanFeatureMatrix {
  if (!value || typeof value !== "object") return false;
  const plans = (value as { plans?: unknown }).plans;
  if (!plans || typeof plans !== "object") return false;
  const entries = Object.values(plans as Record<string, unknown>);
  if (entries.length === 0) return false;
  return entries.every((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const e = entry as Record<string, unknown>;
    return Array.isArray(e["included"]) && Array.isArray(e["admin_only"]);
  });
}

/**
 * Etapa 34 — Carrega a matriz pública de recursos por plano (Etapa 33).
 * Enquanto a matriz administrativa não estiver disponível, usa o espelho da
 * matriz inicial da migração para não anunciar recursos inexistentes.
 */
export function usePlanFeatureMatrix(): {
  matrix: PlanFeatureMatrix;
  catalog: PublicCatalogEntry[] | null;
  loading: boolean;
} {
  const [matrix, setMatrix] = useState<PlanFeatureMatrix>(DEFAULT_PLAN_FEATURE_MATRIX);
  const [catalog, setCatalog] = useState<PublicCatalogEntry[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    // Etapa 40 — limite de tempo: a matriz pública não pode atrasar a página de planos.
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    fetch("/api/public/cf-plans", { headers: { Accept: "application/json" }, signal: controller.signal })
      .then((r) => r.json())
      .then(
        (payload: {
          data?: {
            configured?: boolean;
            plans?: Record<string, PlanFeatureMatrixEntry>;
            catalog?: PublicCatalogEntry[];
          } | null;
        }) => {
          if (!alive) return;
          const data = payload?.data;
          if (data?.configured && isValidMatrix(data)) {
            setMatrix({ configured: true, plans: data.plans ?? {} });
            if (Array.isArray(data.catalog) && data.catalog.length > 0) {
              setCatalog(data.catalog);
            }
          }
        },
      )
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(timer);
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  return { matrix, catalog, loading };
}
