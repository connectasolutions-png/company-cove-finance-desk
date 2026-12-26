import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { FeatureGate } from "@/components/FeatureGate";
import { PageHeader } from "@/components/advanced/PageHeader";
import { ExecutiveBiPanel } from "@/components/bi/ExecutiveBiPanel";
import { ExecutiveCommandPanel } from "@/components/executive/ExecutiveCommandPanel";
import { GoalsIntelPanel } from "@/components/goals/GoalsIntelPanel";
import { IntelligenceHubPanel } from "@/components/intelligence/IntelligenceHubPanel";

const TABS = [
  { key: "command", label: "Centro de comando" },
  { key: "goals", label: "Metas e indicadores" },
  { key: "hub", label: "Visão integrada" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function ExecutivePage() {
  const [tab, setTab] = useState<TabKey>("command");
  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Gestão executiva"
        title="Centro de comando financeiro e dashboard executivo"
        description="Visão consolidada de faturamento, recebimentos, despesas, fluxo de caixa projetado, metas empresariais, indicadores de negócio e análises com IA sobre os dados reais da empresa."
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
      <FeatureGate featureKey="fin_dashboard">
        {tab === "command" ? (
          <>
            <ExecutiveCommandPanel />
            <ExecutiveBiPanel />
          </>
        ) : null}
        {tab === "goals" ? <GoalsIntelPanel /> : null}
        {tab === "hub" ? <IntelligenceHubPanel /> : null}
      </FeatureGate>
    </div>
  );
}

export const Route = createFileRoute("/executivo")({
  component: ExecutivePage,
});
