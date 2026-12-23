import React, { useCallback, useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type PrivacyPayload } from "@/services/advanced";
import { PrivacyRequestsTab } from "./privacy/PrivacyRequestsTab";
import { PrivacyDocumentsTab } from "./privacy/PrivacyDocumentsTab";
import { PrivacySettingsTab } from "./privacy/PrivacySettingsTab";

const TABS = [
  { key: "requests", label: "Solicitações do titular" },
  { key: "documents", label: "Documentos jurídicos" },
  { key: "settings", label: "Canal, prazos e retenção" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export const PrivacyPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<PrivacyPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabKey>("requests");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.privacy.list());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar solicitações.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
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

      {tab === "requests" ? <PrivacyRequestsTab data={data} loading={loading} onReload={load} /> : null}
      {tab === "documents" ? <PrivacyDocumentsTab documents={data?.documents ?? []} onReload={load} /> : null}
      {tab === "settings" ? <PrivacySettingsTab data={data} onReload={load} /> : null}
    </div>
  );
};
