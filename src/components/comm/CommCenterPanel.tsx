import React, { useState } from "react";
import { BarChart3, CalendarClock, FileText, Megaphone, Plug } from "lucide-react";
import { CommProvidersTab } from "./CommProvidersTab";
import { CommTemplatesTab } from "./CommTemplatesTab";
import { CommDunningTab } from "./CommDunningTab";
import { CommCampaignsTab } from "./CommCampaignsTab";
import { CommResultsTab } from "./CommResultsTab";

type TabKey = "providers" | "templates" | "dunning" | "campaigns" | "results";

const TABS: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
  { key: "providers", label: "Provedores", icon: <Plug className="w-3.5 h-3.5" /> },
  { key: "templates", label: "Modelos", icon: <FileText className="w-3.5 h-3.5" /> },
  { key: "dunning", label: "Régua inteligente", icon: <CalendarClock className="w-3.5 h-3.5" /> },
  { key: "campaigns", label: "Campanhas", icon: <Megaphone className="w-3.5 h-3.5" /> },
  { key: "results", label: "Resultados", icon: <BarChart3 className="w-3.5 h-3.5" /> },
];

export const CommCenterPanel: React.FC = () => {
  const [tab, setTab] = useState<TabKey>("providers");

  return (
    <section className="space-y-4">
      <div className="cf-card p-4">
        <p className="cf-eyebrow">Fase 53</p>
        <h2 className="font-display text-xl font-bold tracking-tight mt-0.5">Central de Comunicação Multicanal</h2>
        <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
          WhatsApp (Evolution API e Cloud API oficial), e-mail (Resend, Amazon SES e SendGrid) e SMS
          (Twilio) com fallback automático, régua inteligente, campanhas de recuperação e painel de
          resultados.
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

      {tab === "providers" ? <CommProvidersTab /> : null}
      {tab === "templates" ? <CommTemplatesTab /> : null}
      {tab === "dunning" ? <CommDunningTab /> : null}
      {tab === "campaigns" ? <CommCampaignsTab /> : null}
      {tab === "results" ? <CommResultsTab /> : null}
    </section>
  );
};
