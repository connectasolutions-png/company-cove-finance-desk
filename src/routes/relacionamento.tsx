import { createFileRoute } from "@tanstack/react-router";
import React, { lazy, useState } from "react";
import { PageHeader } from "@/components/advanced/PageHeader";
import { LazyBoundary } from "@/components/LazyPanel";

// Etapa 76 — painéis carregados sob demanda conforme a aba ativa.
const CrmOverviewPanel = lazy(() =>
  import("@/components/crm/CrmOverviewPanel").then((m) => ({ default: m.CrmOverviewPanel })),
);
const CrmClientsPanel = lazy(() =>
  import("@/components/crm/CrmClientsPanel").then((m) => ({ default: m.CrmClientsPanel })),
);
const CrmJourneyPanel = lazy(() =>
  import("@/components/crm/CrmJourneyPanel").then((m) => ({ default: m.CrmJourneyPanel })),
);
const CrmTimelinePanel = lazy(() =>
  import("@/components/crm/CrmTimelinePanel").then((m) => ({ default: m.CrmTimelinePanel })),
);
const ContractTemplatesPanel = lazy(() =>
  import("@/components/contracts/ContractTemplatesPanel").then((m) => ({
    default: m.ContractTemplatesPanel,
  })),
);
const ContractDocumentsPanel = lazy(() =>
  import("@/components/contracts/ContractDocumentsPanel").then((m) => ({
    default: m.ContractDocumentsPanel,
  })),
);
const ServiceDeskPanel = lazy(() =>
  import("@/components/service/ServiceDeskPanel").then((m) => ({ default: m.ServiceDeskPanel })),
);

const TABS = [
  { key: "overview", label: "Relacionamento e retenção" },
  { key: "clients", label: "Clientes e etiquetas" },
  { key: "journey", label: "Jornada" },
  { key: "timeline", label: "Contatos e linha do tempo" },
  { key: "templates", label: "Modelos de contrato" },
  { key: "documents", label: "Documentos e assinatura" },
  { key: "service", label: "Atendimento" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function RelationshipPage() {
  const [tab, setTab] = useState<TabKey>("overview");

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="CRM, contratos e relacionamento"
        title="CRM Avançado e Relacionamento"
        description="Segmentação, etiquetas, responsáveis, jornada do cliente, contratos digitais com modelos e versões, evidências de assinatura e atendimento — tudo sobre o cadastro de clientes e contratos já existente."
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

      <LazyBoundary label="Carregando painel de relacionamento...">
        {tab === "overview" ? <CrmOverviewPanel /> : null}
        {tab === "clients" ? <CrmClientsPanel /> : null}
        {tab === "journey" ? <CrmJourneyPanel /> : null}
        {tab === "timeline" ? <CrmTimelinePanel /> : null}
        {tab === "templates" ? <ContractTemplatesPanel /> : null}
        {tab === "documents" ? <ContractDocumentsPanel /> : null}
        {tab === "service" ? <ServiceDeskPanel /> : null}
      </LazyBoundary>
    </div>
  );
}

export const Route = createFileRoute("/relacionamento")({
  head: () => ({
    meta: [
      { title: "CRM e Relacionamento | Connect Finance 2.0" },
      {
        name: "description",
        content: "CRM avançado, jornada do cliente, contratos digitais e atendimento no Connect Finance.",
      },
    ],
  }),
  component: RelationshipPage,
});
