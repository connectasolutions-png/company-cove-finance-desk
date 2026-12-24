import { createFileRoute } from "@tanstack/react-router";
import React, { useState } from "react";
import { PageHeader } from "@/components/advanced/PageHeader";
import { ReferralPanel } from "@/components/commercial/ReferralPanel";
import { ReferralProgramPanel } from "@/components/commercial/ReferralProgramPanel";
import { BrandingPanel } from "@/components/commercial/BrandingPanel";
import { SubscriptionHistoryPanel } from "@/components/commercial/SubscriptionHistoryPanel";

const TABS = [
  { key: "referral", label: "Indique e Ganhe" },
  { key: "referral-legacy", label: "Programa de indicação" },
  { key: "branding", label: "White label e domínio" },
  { key: "subscription", label: "Assinatura e compras" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function CommercialPage() {
  const [tab, setTab] = useState<TabKey>("referral");

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Crescimento e identidade"
        title="Central Comercial"
        description="Programa de indicação com link exclusivo, identidade white label do Portal do Cliente e histórico completo da sua assinatura — sem alterar os planos e preços oficiais."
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

      {tab === "referral" ? <ReferralProgramPanel /> : null}
      {tab === "referral-legacy" ? <ReferralPanel /> : null}
      {tab === "branding" ? <BrandingPanel /> : null}
      {tab === "subscription" ? <SubscriptionHistoryPanel /> : null}
    </div>
  );
}

export const Route = createFileRoute("/comercial")({
  head: () => ({
    meta: [
      { title: "Central Comercial | Connect Finance 2.0" },
      { name: "description", content: "Programa de indicação, white label e histórico da assinatura." },
      { property: "og:title", content: "Central Comercial | Connect Finance 2.0" },
      { property: "og:description", content: "Indicações, identidade visual e assinatura." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CommercialPage,
});
