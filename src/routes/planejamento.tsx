import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { useState } from "react";
import { PageHeader } from "@/components/advanced/PageHeader";
import { BudgetsPanel } from "@/components/planning/BudgetsPanel";
import { CostCentersPanel } from "@/components/planning/CostCentersPanel";
import { CategoriesPanel } from "@/components/planning/CategoriesPanel";
import { GoalsPanel } from "@/components/planning/GoalsPanel";
import { GoalsIntelPanel } from "@/components/goals/GoalsIntelPanel";
import { ProfitabilityPanel } from "@/components/planning/ProfitabilityPanel";
import { ScenariosPanel } from "@/components/planning/ScenariosPanel";
import { PlanningReportsPanel } from "@/components/planning/PlanningReportsPanel";

const TABS = [
  { key: "budgets", label: "Orçamento" },
  { key: "cost-centers", label: "Centros de custo" },
  { key: "categories", label: "Categorias e regras" },
  { key: "goals", label: "Metas" },
  { key: "goals-intel", label: "Metas e indicadores" },
  { key: "profitability", label: "Rentabilidade" },
  { key: "scenarios", label: "Cenários" },
  { key: "reports", label: "Relatórios" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function PlanningPage() {
  const [tab, setTab] = useState<TabKey>("budgets");

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Planejamento financeiro"
        title="Planejamento e Gestão Financeira"
        description="Orçamento empresarial, centros de custo, metas, rentabilidade gerencial e simulação de cenários sobre os lançamentos já existentes."
      />

      <div className="cf-card p-2 flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={tab === t.key ? "cf-btn-primary px-3 py-1.5 text-xs" : "cf-btn-secondary px-3 py-1.5 text-xs"}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "budgets" ? <BudgetsPanel /> : null}
      {tab === "cost-centers" ? <CostCentersPanel /> : null}
      {tab === "categories" ? <CategoriesPanel /> : null}
      {tab === "goals" ? <GoalsPanel /> : null}
      {tab === "goals-intel" ? <GoalsIntelPanel /> : null}
      {tab === "profitability" ? <ProfitabilityPanel /> : null}
      {tab === "scenarios" ? <ScenariosPanel /> : null}
      {tab === "reports" ? <PlanningReportsPanel /> : null}
    </div>
  );
}

export const Route = createFileRoute("/planejamento")({
  component: () => (
    <FeatureGate featureKey="fin_cashflow">
      <PlanningPage />
    </FeatureGate>
  ),
});
