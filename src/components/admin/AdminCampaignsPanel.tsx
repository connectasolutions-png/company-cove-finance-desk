import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Gift, Megaphone, RefreshCw, Wallet } from "lucide-react";
import { campaignsApi } from "@/services/campaigns";
import { formatCurrencyBRL } from "@/utils/validators";
import { CampaignsTab } from "./campaigns/CampaignsTab";
import { ReferralProgramTab } from "./campaigns/ReferralProgramTab";
import { CampaignReportsTab } from "./campaigns/CampaignReportsTab";
import { RewardsTab } from "./campaigns/RewardsTab";

const TABS = [
  { key: "campaigns", label: "Campanhas promocionais", icon: Megaphone },
  { key: "referral", label: "Programa de indicação", icon: Gift },
  { key: "rewards", label: "Recompensas aplicadas", icon: Wallet },
  { key: "reports", label: "Relatórios e resultados", icon: BarChart3 },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <section className="cf-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-bold mt-1 font-mono-num">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground mt-1">{hint}</p> : null}
    </section>
  );
}

/**
 * Etapa 49 — Central Administrativa: Campanhas, Descontos e Indicações.
 * Acesso restrito ao Administrador Geral (validado no servidor em cf-admin.server.ts).
 */
export function AdminCampaignsPanel() {
  const [tab, setTab] = useState<TabKey>("campaigns");
  const q = useQuery({
    queryKey: ["admin", "campaigns"],
    queryFn: () => campaignsApi.overview(),
    retry: false,
  });

  if (q.isLoading) {
    return <p className="text-sm text-muted-foreground">Carregando central de campanhas e indicações...</p>;
  }
  if (q.isError || !q.data) {
    return (
      <div className="cf-card p-5 space-y-2">
        <p className="text-sm font-semibold">Não foi possível carregar a central de campanhas.</p>
        <p className="text-xs text-muted-foreground">
          {q.error instanceof Error ? q.error.message : "Acesso restrito ao Administrador Geral."}
        </p>
        <button type="button" onClick={() => void q.refetch()} className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Tentar novamente
        </button>
      </div>
    );
  }

  const d = q.data;
  const m = d.metrics;

  return (
    <div className="space-y-4">
      <div className="cf-card p-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="cf-eyebrow">Administração Geral</p>
          <h1 className="font-display text-2xl font-bold tracking-tight mt-1">
            Campanhas, Descontos e Indicações
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Controle campanhas promocionais globais, descontos individuais por plano, programa de indicação com recompensas e avisos promocionais. Os preços oficiais dos planos nunca são alterados.
          </p>
        </div>
        <button type="button" onClick={() => void q.refetch()} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Atualizar
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <Metric label="Campanhas ativas" value={String(m.campaigns_active)} hint={`${m.campaigns_scheduled} programada(s)`} />
        <Metric label="Campanhas encerradas" value={String(m.campaigns_ended)} hint={`${m.campaigns_paused} pausada(s) · ${m.campaigns_draft} rascunho`} />
        <Metric label="Indicações realizadas" value={String(m.referrals_total)} hint={`${m.referrals_awaiting_payment} aguardando pagamento`} />
        <Metric label="Indicações aprovadas" value={String(m.referrals_approved)} hint={`${m.referrals_converted} convertidas em clientes`} />
        <Metric label="Conversão de indicações" value={`${m.conversion_pct}%`} hint={`${m.referrals_rejected} recusada(s) · ${m.referrals_fraud} fraude`} />
        <Metric label="Descontos concedidos" value={formatCurrencyBRL(m.discounts_granted_cents)} hint={`Recompensas: ${formatCurrencyBRL(m.rewards_accumulated_cents)}`} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Metric label="Total de economia concedida" value={formatCurrencyBRL(m.total_savings_cents)} hint="Descontos + recompensas acumuladas" />
        <Metric label="Receita gerada por campanhas e indicações" value={formatCurrencyBRL(m.revenue_from_promos_cents)} hint="Somente pagamentos confirmados" />
      </div>

      <div className="cf-card p-2 flex flex-wrap gap-1.5">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`${tab === t.key ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-1.5 text-xs inline-flex items-center gap-1.5`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === "campaigns" ? <CampaignsTab data={d} /> : null}
      {tab === "referral" ? <ReferralProgramTab data={d} /> : null}
      {tab === "rewards" ? <RewardsTab /> : null}
      {tab === "reports" ? <CampaignReportsTab data={d} /> : null}
    </div>
  );
}
