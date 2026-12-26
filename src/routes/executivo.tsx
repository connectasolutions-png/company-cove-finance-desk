import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import { PageHeader } from "@/components/advanced/PageHeader";
import { ExecutiveBiPanel } from "@/components/bi/ExecutiveBiPanel";

function ExecutivePage() {
  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Gestão executiva"
        title="Dashboard executivo e inteligência financeira"
        description="Visão consolidada de faturamento, recebimentos, despesas, fluxo de caixa projetado, indicadores de negócio e análises com IA sobre os dados reais da empresa."
      />
      <FeatureGate featureKey="fin_dashboard">
        <ExecutiveBiPanel />
      </FeatureGate>
    </div>
  );
}

export const Route = createFileRoute("/executivo")({
  component: ExecutivePage,
});
