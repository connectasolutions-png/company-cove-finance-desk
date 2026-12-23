import { createFileRoute } from "@tanstack/react-router";
import React, { useState } from "react";
import { PageHeader } from "@/components/advanced/PageHeader";
import { CrmOverviewPanel } from "@/components/crm/CrmOverviewPanel";
import { CrmClientsPanel } from "@/components/crm/CrmClientsPanel";
import { CrmJourneyPanel } from "@/components/crm/CrmJourneyPanel";
import { CrmTimelinePanel } from "@/components/crm/CrmTimelinePanel";
import { ContractTemplatesPanel } from "@/components/contracts/ContractTemplatesPanel";
import { ContractDocumentsPanel } from "@/components/contracts/ContractDocumentsPanel";
import { ServiceDeskPanel } from "@/components/service/ServiceDeskPanel";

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

      {tab === "overview" ? <CrmOverviewPanel /> : null}
      {tab === "clients" ? <CrmClientsPanel /> : null}
      {tab === "journey" ? <CrmJourneyPanel /> : null}
      {tab === "timeline" ? <CrmTimelinePanel /> : null}
      {tab === "templates" ? <ContractTemplatesPanel /> : null}
      {tab === "documents" ? <ContractDocumentsPanel /> : null}
      {tab === "service" ? <ServiceDeskPanel /> : null}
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
