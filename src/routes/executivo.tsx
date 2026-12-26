import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import { PageHeader } from "@/components/advanced/PageHeader";
import { ExecutiveBiPanel } from "@/components/bi/ExecutiveBiPanel";
import { ExecutiveCommandPanel } from "@/components/executive/ExecutiveCommandPanel";

function ExecutivePage() {
  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Gestão executiva"
        title="Centro de comando financeiro e dashboard executivo"
        description="Visão consolidada de faturamento, recebimentos, despesas, fluxo de caixa projetado, indicadores de negócio e análises com IA sobre os dados reais da empresa."
      />
      <FeatureGate featureKey="fin_dashboard">
        <ExecutiveCommandPanel />
        <ExecutiveBiPanel />
      </FeatureGate>
    </div>
  );
}

export const Route = createFileRoute("/executivo")({
  component: ExecutivePage,
});
