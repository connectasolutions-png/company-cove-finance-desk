import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import { PageHeader } from "@/components/advanced/PageHeader";
import { PortalRequestsAdminPanel } from "@/components/portal/PortalRequestsAdminPanel";

function PortalRequestsPage() {
  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Portal do cliente"
        title="Solicitações do portal"
        description="Analise pedidos de desconto, parcelamento, alteração de vencimento e acordos enviados pelos clientes. Aprovar exige permissão de aprovação em Cobranças; a decisão fica registrada em histórico imutável."
      />
      <PortalRequestsAdminPanel />
    </div>
  );
}

export const Route = createFileRoute("/solicitacoes-portal")({
  head: () => ({
    meta: [
      { title: "Solicitações do portal | Connect Finance" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => (
    <FeatureGate featureKey="portal_support">
      <PortalRequestsPage />
    </FeatureGate>
  ),
});
