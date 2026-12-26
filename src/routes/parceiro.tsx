import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "@/lib/router-compat";
import { PageHeader } from "@/components/advanced/PageHeader";
import { PartnerPortfolioPanel } from "@/components/partner/PartnerPortfolioPanel";
import { PartnerBrandingPanel } from "@/components/partner/PartnerBrandingPanel";
import { PartnerOffersPanel } from "@/components/partner/PartnerOffersPanel";
import { PartnerWalletPanel } from "@/components/partner/PartnerWalletPanel";
import { PartnerHierarchyPanel } from "@/components/partner/PartnerHierarchyPanel";
import { WhiteLabelManagerPanel } from "@/components/white-label/WhiteLabelManagerPanel";
import { PartnerEvolutionPanel } from "@/components/partner/PartnerEvolutionPanel";
import { partnerApi } from "@/services/partner";

const TABS = [
  { key: "portfolio", label: "Carteira de empresas" },
  { key: "wallet", label: "Comissões e repasses" },
  { key: "hierarchy", label: "Sub-revenda e hierarquia" },
  { key: "branding", label: "White label e domínios" },
  { key: "modules", label: "Módulos e licença" },
  { key: "offers", label: "Planos de revenda" },
  { key: "evolution", label: "WhatsApp e Evolution API" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function PartnerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const initialTab: TabKey = TABS.some((t) => t.key === tabParam)
    ? (tabParam as TabKey)
    : "portfolio";
  const [tab, setTab] = useState<TabKey>(initialTab);

  // Etapa 46.5 — permite abrir uma aba específica pela navegação lateral (/parceiro?tab=wallet).
  useEffect(() => {
    if (tabParam && TABS.some((t) => t.key === tabParam) && tabParam !== tab) {
      setTab(tabParam as TabKey);
    }
  }, [tabParam, tab]);

  const selectTab = (next: TabKey) => {
    setTab(next);
    setSearchParams({ tab: next }, { replace: true });
  };

  const q = useQuery({
    queryKey: ["partner", "overview"],
    queryFn: () => partnerApi.overview(),
    retry: false,
  });

  if (q.isPending) {
    return <p role="status" className="cf-card p-6 text-sm">Carregando painel do parceiro...</p>;
  }
  if (q.isError || !q.data) {
    return (
      <section className="cf-card p-6 space-y-2">
        <h1 className="text-xl font-bold">Acesso restrito a parceiros</h1>
        <p className="text-sm" style={{ color: "var(--ink-2)" }}>
          {q.error instanceof Error
            ? q.error.message
            : "Esta área é exclusiva de parceiros e revendedores autorizados pelo administrador da plataforma."}
        </p>
      </section>
    );
  }

  const data = q.data;
  const brand = data.partner.commercial_name || "Parceiro";

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Programa de revenda"
        title={`Painel do parceiro · ${brand}`}
        description="Gerencie sua carteira de empresas clientes, sua identidade white label, domínios próprios e suas condições comerciais. Você visualiza apenas as empresas vinculadas ao seu escopo."
      />

      <div className="cf-card p-2 flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => selectTab(t.key)}
            className={tab === t.key ? "cf-btn-primary px-3 py-1.5 text-xs" : "cf-btn-secondary px-3 py-1.5 text-xs"}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "portfolio" ? (
        <PartnerPortfolioPanel data={data} onChanged={async () => { await q.refetch(); }} />
      ) : null}
      {tab === "wallet" ? <PartnerWalletPanel data={data} onChanged={async () => { await q.refetch(); }} /> : null}
      {tab === "hierarchy" ? <PartnerHierarchyPanel data={data} onChanged={async () => { await q.refetch(); }} /> : null}
      {tab === "branding" ? <PartnerBrandingPanel data={data} onChanged={async () => { await q.refetch(); }} /> : null}
      {tab === "modules" ? (
        <WhiteLabelManagerPanel partnerId={String((data.partner as unknown as Record<string, unknown>)?.id ?? "")} />
      ) : null}
      {tab === "offers" ? <PartnerOffersPanel data={data} onChanged={async () => { await q.refetch(); }} /> : null}
      {tab === "evolution" ? <PartnerEvolutionPanel canManage={data.role === "owner" || data.role === "manager"} /> : null}
    </div>
  );
}

export const Route = createFileRoute("/parceiro")({
  head: () => ({
    meta: [
      { title: "Painel do Parceiro | Connect Finance 2.0" },
      { name: "description", content: "Carteira de empresas, white label e condições comerciais do parceiro." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Painel do Parceiro | Connect Finance 2.0" },
      { property: "og:description", content: "Gestão de revenda e white label." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <FeatureGate featureKey="pt_panel">
      <PartnerPage />
    </FeatureGate>
  ),
});
