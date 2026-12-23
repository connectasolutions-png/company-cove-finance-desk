import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { useState } from "react";
import { PageHeader } from "@/components/advanced/PageHeader";
import { SegmentsPanel } from "@/components/automation/SegmentsPanel";
import { StrategiesPanel } from "@/components/automation/StrategiesPanel";
import { AiRecoveryPanel } from "@/components/automation/AiRecoveryPanel";
import { CampaignsPanel } from "@/components/automation/CampaignsPanel";
import { RecoveryPanel } from "@/components/automation/RecoveryPanel";
import { MonitorPanel } from "@/components/automation/MonitorPanel";

const TABS = [
  { key: "segments", label: "Segmentação" },
  { key: "strategies", label: "Estratégias" },
  { key: "ai", label: "IA na recuperação" },
  { key: "campaigns", label: "Campanhas" },
  { key: "recovery", label: "Recuperação de pagamentos" },
  { key: "monitor", label: "Monitoramento" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function RecoveryPage() {
  const [tab, setTab] = useState<TabKey>("segments");

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Automação inteligente"
        title="Recuperação Financeira Inteligente"
        description="Segmentação de clientes, estratégias por segmento, recomendações explicáveis de IA, campanhas com aprovação, recuperação idempotente de pagamentos e monitoramento da régua existente."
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

      {tab === "segments" ? <SegmentsPanel /> : null}
      {tab === "strategies" ? <StrategiesPanel /> : null}
      {tab === "ai" ? <AiRecoveryPanel /> : null}
      {tab === "campaigns" ? <CampaignsPanel /> : null}
      {tab === "recovery" ? <RecoveryPanel /> : null}
      {tab === "monitor" ? <MonitorPanel /> : null}
    </div>
  );
}

export const Route = createFileRoute("/recuperacao")({
  head: () => ({
    meta: [
      { title: "Recuperação Financeira Inteligente · Connect Finance 2.0" },
      {
        name: "description",
        content:
          "Segmentação de clientes, estratégias de cobrança, campanhas com aprovação e monitoramento da automação.",
      },
    ],
  }),
  component: () => (
    <FeatureGate featureKey="col_recovery">
      <RecoveryPage />
    </FeatureGate>
  ),
});
