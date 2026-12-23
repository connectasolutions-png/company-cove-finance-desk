import { createFileRoute } from "@tanstack/react-router";
import React, { useState } from "react";
import { PageHeader } from "@/components/advanced/PageHeader";
import { OpsPanel } from "@/components/ops/OpsPanel";
import { PrivacyPanel } from "@/components/ops/PrivacyPanel";
import { HealthCenterPanel } from "@/components/ops/HealthCenterPanel";

const TABS = [
  { key: "health", label: "Saúde das integrações" },
  { key: "ops", label: "Observabilidade" },
  { key: "privacy", label: "LGPD e privacidade" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function AuditPage() {
  const [tab, setTab] = useState<TabKey>("health");

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Segurança e auditoria"
        title="Observabilidade e Privacidade"
        description="Indicadores operacionais da empresa (erros, integrações, webhooks, filas, agendamentos, consumo de IA e desempenho) e módulo de privacidade: solicitações do titular com protocolo e prazo, verificação de identidade, exportação de dados, retenção informativa e documentos jurídicos versionados."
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

      {tab === "health" ? <HealthCenterPanel /> : null}
      {tab === "ops" ? <OpsPanel /> : null}
      {tab === "privacy" ? <PrivacyPanel /> : null}
    </div>
  );
}

export const Route = createFileRoute("/auditoria")({
  head: () => ({
    meta: [
      { title: "Observabilidade e Privacidade | Connect Finance 2.0" },
      {
        name: "description",
        content: "Indicadores operacionais, alertas administrativos e registro de solicitações LGPD.",
      },
      { property: "og:title", content: "Observabilidade e Privacidade | Connect Finance 2.0" },
      { property: "og:description", content: "Monitoramento operacional e privacidade dos dados." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuditPage,
});
