import React, { useEffect, useState } from "react";
import { Archive, Save, UserRound } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type PrivacyPayload, type PrivacySettings } from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";

interface Props {
  data: PrivacyPayload | null;
  onReload: () => Promise<void>;
}

const FALLBACK: PrivacySettings = {
  dpo_name: "",
  dpo_email: "",
  contact_channel: "",
  response_days: 15,
  retention_years: 5,
  legal_hold_default: false,
};

export const PrivacySettingsTab: React.FC<Props> = ({ data, onReload }) => {
  const { notify } = useApp();
  const [form, setForm] = useState<PrivacySettings>(data?.settings ?? FALLBACK);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data?.settings) setForm(data.settings);
  }, [data?.settings]);

  async function save() {
    setBusy(true);
    try {
      await advancedApi.privacy.saveSettings({ ...form });
      notify("Configurações de privacidade salvas.", "good");
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar configurações.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const retention = data?.retention;
  const candidates = retention?.candidates ?? {};

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-1.5">
          <UserRound className="h-4 w-4" style={{ color: "var(--accent)" }} /> Canal do titular e prazos
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            value={form.dpo_name}
            onChange={(e) => setForm({ ...form, dpo_name: e.target.value })}
            placeholder="Responsável pela privacidade (nome ou cargo)"
            className="cf-input px-3 py-2 text-xs"
          />
          <input
            value={form.dpo_email}
            onChange={(e) => setForm({ ...form, dpo_email: e.target.value })}
            placeholder="E-mail do canal de privacidade"
            className="cf-input px-3 py-2 text-xs"
          />
          <input
            value={form.contact_channel}
            onChange={(e) => setForm({ ...form, contact_channel: e.target.value })}
            placeholder="Canal de atendimento (ex.: e-mail, WhatsApp ou formulário)"
            className="cf-input px-3 py-2 text-xs sm:col-span-2"
          />
          <label className="text-xs space-y-1" style={{ color: "var(--ink-2)" }}>
            <span>Prazo de resposta ao titular (dias)</span>
            <input
              type="number"
              min={1}
              max={60}
              value={form.response_days}
              onChange={(e) => setForm({ ...form, response_days: Number(e.target.value) || 15 })}
              className="cf-input px-3 py-2 text-xs w-full"
            />
          </label>
          <label className="text-xs space-y-1" style={{ color: "var(--ink-2)" }}>
            <span>Retenção padrão para conferência (anos)</span>
            <input
              type="number"
              min={1}
              max={30}
              value={form.retention_years}
              onChange={(e) => setForm({ ...form, retention_years: Number(e.target.value) || 5 })}
              className="cf-input px-3 py-2 text-xs w-full"
            />
          </label>
        </div>
        <label className="flex items-center gap-2 text-xs" style={{ color: "var(--ink-2)" }}>
          <input
            type="checkbox"
            checked={form.legal_hold_default}
            onChange={(e) => setForm({ ...form, legal_hold_default: e.target.checked })}
          />
          Marcar novas solicitações como sujeitas a guarda legal obrigatória por padrão.
        </label>
        <button type="button" disabled={busy} onClick={() => void save()} className="cf-btn-primary px-3 py-1.5 text-xs">
          <Save className="h-3.5 w-3.5" /> Salvar configurações
        </button>
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          Os prazos aqui definidos são parâmetros operacionais da empresa e não substituem a análise
          jurídica sobre os prazos legais aplicáveis a cada tipo de solicitação.
        </p>
      </div>

      <div className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-1.5">
          <Archive className="h-4 w-4" style={{ color: "var(--accent)" }} /> Retenção de dados (somente leitura)
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="Cobranças pagas antigas" value={String(candidates["charges_paid"] ?? 0)} />
          <StatCard label="Mensagens enviadas antigas" value={String(candidates["scheduled_messages_sent"] ?? 0)} />
          <StatCard label="Solicitações do portal antigas" value={String(candidates["portal_requests"] ?? 0)} />
          <StatCard label="Atendimentos antigos" value={String(candidates["support_requests"] ?? 0)} />
          <StatCard label="Solicitações LGPD encerradas" value={String(candidates["privacy_requests_closed"] ?? 0)} />
        </div>
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          {retention?.note ??
            "Contagem apenas informativa. Nenhum registro é excluído automaticamente: a eliminação depende de análise jurídica e das obrigações legais de guarda."}
        </p>
      </div>
    </div>
  );
};
