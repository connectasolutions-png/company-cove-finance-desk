import React, { useState } from "react";
import { BarChart3, CreditCard, Plug, Repeat, Split } from "lucide-react";
import { PspProvidersTab } from "./PspProvidersTab";
import { PspDashboardTab } from "./PspDashboardTab";
import { PspSplitTab } from "./PspSplitTab";
import { PspPixAutoTab } from "./PspPixAutoTab";
import { PspEmitTab } from "./PspEmitTab";

type TabKey = "providers" | "dashboard" | "emit" | "pixauto" | "split";

const TABS: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
  { key: "providers", label: "Provedores", icon: <Plug className="w-3.5 h-3.5" /> },
  { key: "dashboard", label: "Dashboard multi-PSP", icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { key: "emit", label: "Emitir cobrança", icon: <CreditCard className="w-3.5 h-3.5" /> },
  { key: "pixauto", label: "PIX Automático", icon: <Repeat className="w-3.5 h-3.5" /> },
  { key: "split", label: "Split", icon: <Split className="w-3.5 h-3.5" /> },
];

export const PspCenterPanel: React.FC = () => {
  const [tab, setTab] = useState<TabKey>("providers");

  return (
    <section className="space-y-4">
      <div className="cf-card p-4">
        <p className="cf-eyebrow">Fase 54</p>
        <h2 className="font-display text-xl font-bold tracking-tight mt-0.5">Multi-PSP, Boleto, Cartão e Split</h2>
        <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
          Camada unificada de provedores de pagamento: Mercado Pago, Asaas, Efí Bank e PagBank, com
          roteamento, fallback seguro, PIX Automático e split de recebimentos.
        </p>
        <div className="flex flex-wrap gap-1.5 mt-3">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              style={{
                backgroundColor: tab === t.key ? "var(--accent)" : "var(--card-3)",
                color: tab === t.key ? "var(--accent-ink)" : "var(--ink-2)",
              }}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "providers" ? <PspProvidersTab /> : null}
      {tab === "dashboard" ? <PspDashboardTab /> : null}
      {tab === "emit" ? <PspEmitTab /> : null}
      {tab === "pixauto" ? <PspPixAutoTab /> : null}
      {tab === "split" ? <PspSplitTab /> : null}
    </section>
  );
};
