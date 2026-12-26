import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { lazy, useState } from "react";
import { PageHeader } from "@/components/advanced/PageHeader";
import { LazyBoundary } from "@/components/LazyPanel";

// Etapa 76 — painéis carregados sob demanda conforme a aba ativa.
const BudgetsPanel = lazy(() =>
  import("@/components/planning/BudgetsPanel").then((m) => ({ default: m.BudgetsPanel })),
);
const CostCentersPanel = lazy(() =>
  import("@/components/planning/CostCentersPanel").then((m) => ({ default: m.CostCentersPanel })),
);
const CategoriesPanel = lazy(() =>
  import("@/components/planning/CategoriesPanel").then((m) => ({ default: m.CategoriesPanel })),
);
const GoalsPanel = lazy(() =>
  import("@/components/planning/GoalsPanel").then((m) => ({ default: m.GoalsPanel })),
);
const BudgetRulePanel = lazy(() =>
  import("@/components/planning/BudgetRulePanel").then((m) => ({ default: m.BudgetRulePanel })),
);
const GoalsIntelPanel = lazy(() =>
  import("@/components/goals/GoalsIntelPanel").then((m) => ({ default: m.GoalsIntelPanel })),
);
const ProfitabilityPanel = lazy(() =>
  import("@/components/planning/ProfitabilityPanel").then((m) => ({
    default: m.ProfitabilityPanel,
  })),
);
const ScenariosPanel = lazy(() =>
  import("@/components/planning/ScenariosPanel").then((m) => ({ default: m.ScenariosPanel })),
);
const PlanningReportsPanel = lazy(() =>
  import("@/components/planning/PlanningReportsPanel").then((m) => ({
    default: m.PlanningReportsPanel,
  })),
);

const TABS = [
  { key: "budgets", label: "Orçamento" },
  { key: "cost-centers", label: "Centros de custo" },
  { key: "categories", label: "Categorias e regras" },
  { key: "goals", label: "Metas" },
  { key: "budget-rule", label: "Regra 50/30/20" },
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

      <LazyBoundary label="Carregando painel de planejamento...">
        {tab === "budgets" ? <BudgetsPanel /> : null}
        {tab === "cost-centers" ? <CostCentersPanel /> : null}
        {tab === "categories" ? <CategoriesPanel /> : null}
        {tab === "goals" ? <GoalsPanel /> : null}
        {tab === "budget-rule" ? <BudgetRulePanel /> : null}
        {tab === "goals-intel" ? <GoalsIntelPanel /> : null}
        {tab === "profitability" ? <ProfitabilityPanel /> : null}
        {tab === "scenarios" ? <ScenariosPanel /> : null}
        {tab === "reports" ? <PlanningReportsPanel /> : null}
      </LazyBoundary>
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
