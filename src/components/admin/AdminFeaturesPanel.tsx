import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Layers, ListChecks, Building2, Users, History, RefreshCw } from "lucide-react";
import { centralApi } from "@/services/admin";
import { FeaturesPlansTab } from "./features/FeaturesPlansTab";
import { FeaturesCatalogTab } from "./features/FeaturesCatalogTab";
import { FeaturesCompaniesTab } from "./features/FeaturesCompaniesTab";
import { FeaturesUsersTab } from "./features/FeaturesUsersTab";
import { FeaturesHistoryTab } from "./features/FeaturesHistoryTab";

type TabKey = "plans" | "catalog" | "companies" | "users" | "history";

const TABS: Array<{ key: TabKey; label: string; icon: typeof Layers }> = [
  { key: "plans", label: "Planos", icon: Layers },
  { key: "catalog", label: "Funcionalidades", icon: ListChecks },
  { key: "companies", label: "Empresas", icon: Building2 },
  { key: "users", label: "Usuários e permissões", icon: Users },
  { key: "history", label: "Histórico", icon: History },
];

export function AdminFeaturesPanel() {
  const [tab, setTab] = useState<TabKey>("plans");
  const q = useQuery({
    queryKey: ["admin-features"],
    queryFn: () => centralApi.featuresOverview(),
    retry: false,
  });

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="cf-eyebrow">Central Administrativa</p>
          <h2 className="text-xl font-semibold">Gestão de planos e funcionalidades</h2>
          <p className="text-xs text-muted-foreground mt-1 max-w-2xl">
            Edite preço, periodicidade, limites e recursos de cada plano, libere ou bloqueie recursos por
            empresa e configure permissões individuais de usuários. Toda alteração exige justificativa e
            fica registrada no histórico.
          </p>
        </div>
        <button
          type="button"
          onClick={() => q.refetch()}
          className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </button>
      </header>

      <nav className="flex flex-wrap gap-1.5">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={tab === t.key ? "cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5" : "cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </nav>

      {q.isPending ? <p className="text-xs text-muted-foreground">Carregando matriz de planos e permissões...</p> : null}
      {q.error ? (
        <p className="text-xs" style={{ color: "var(--bad)" }}>
          {(q.error as Error).message}
        </p>
      ) : null}

      {q.data ? (
        <>
          {tab === "plans" ? <FeaturesPlansTab data={q.data} /> : null}
          {tab === "catalog" ? <FeaturesCatalogTab data={q.data} /> : null}
          {tab === "companies" ? <FeaturesCompaniesTab data={q.data} /> : null}
          {tab === "users" ? <FeaturesUsersTab data={q.data} /> : null}
          {tab === "history" ? <FeaturesHistoryTab data={q.data} /> : null}
        </>
      ) : null}
    </div>
  );
}
