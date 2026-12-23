import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, RefreshCw, Save } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type CrmOverview, type CrmStage } from "@/services/advanced";
import { EmptyState } from "@/components/advanced/PageHeader";

const CONTACT_KINDS = [
  { value: "contato", label: "Contato" },
  { value: "reuniao", label: "Reunião" },
  { value: "ligacao", label: "Ligação" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "E-mail" },
  { value: "visita", label: "Visita" },
  { value: "tarefa", label: "Tarefa" },
  { value: "observacao", label: "Observação" },
];

export const CrmJourneyPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<CrmOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [clientId, setClientId] = useState("");
  const [toStage, setToStage] = useState("em_negociacao");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [stageDraft, setStageDraft] = useState<CrmStage[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await advancedApi.crm.overview();
      setData(res);
      setStageDraft(res.stages);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar jornada.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function moveStage() {
    if (!clientId) return notify("Selecione um cliente.", "warn");
    setSaving(true);
    try {
      await advancedApi.crm.moveStage({ client_id: clientId, to_stage: toStage, note });
      notify("Etapa da jornada atualizada.", "good");
      setNote("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao mover etapa.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function saveStage(stage: CrmStage) {
    try {
      await advancedApi.crm.saveStage({
        stage_key: stage.stage_key,
        label: stage.label,
        color: stage.color,
        is_active: stage.is_active,
      });
      notify(`Etapa "${stage.label}" salva.`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar etapa.", "bad");
    }
  }

  if (loading) return <div className="cf-card p-6 h-64 animate-pulse" />;
  if (!data) return <EmptyState title="Sem dados de jornada" />;

  return (
    <div className="space-y-4">
      <section className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Mover cliente de etapa</p>
        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
          A movimentação registra histórico com responsável e data. Leads convertidos vinculam-se ao cadastro
          existente, sem duplicar clientes.
        </p>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="block text-xs space-y-1">
            <span>Cliente</span>
            <select value={clientId} onChange={(e) => setClientId(e.target.value)} className="cf-input w-full px-3 py-2 text-sm">
              <option value="">Selecione</option>
              {data.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs space-y-1">
            <span>Nova etapa</span>
            <select value={toStage} onChange={(e) => setToStage(e.target.value)} className="cf-input w-full px-3 py-2 text-sm">
              {data.stages.map((s) => (
                <option key={s.stage_key} value={s.stage_key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs space-y-1">
            <span>Observação (motivo do cancelamento, se inativar)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} className="cf-input w-full px-3 py-2 text-sm" maxLength={500} />
          </label>
        </div>
        <button
          type="button"
          onClick={() => void moveStage()}
          disabled={saving}
          className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5"
        >
          <ArrowRight className="h-3.5 w-3.5" /> {saving ? "Salvando..." : "Registrar movimentação"}
        </button>
      </section>

      <section className="cf-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">Configuração das etapas</p>
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1">
            <RefreshCw className="h-3.5 w-3.5" /> Atualizar
          </button>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {stageDraft.map((s, idx) => (
            <div key={s.stage_key} className="rounded-lg p-3 space-y-2" style={{ backgroundColor: "var(--card-3)" }}>
              <div className="flex items-center gap-2">
                <input
                  value={s.label}
                  onChange={(e) =>
                    setStageDraft((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))
                  }
                  className="cf-input flex-1 px-2 py-1 text-sm"
                  maxLength={60}
                />
                <input
                  type="color"
                  value={s.color}
                  onChange={(e) =>
                    setStageDraft((prev) => prev.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x)))
                  }
                  className="h-8 w-10 rounded border"
                  aria-label={`Cor da etapa ${s.label}`}
                />
              </div>
              <div className="flex items-center justify-between">
                <label className="text-xs inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={s.is_active}
                    onChange={(e) =>
                      setStageDraft((prev) => prev.map((x, i) => (i === idx ? { ...x, is_active: e.target.checked } : x)))
                    }
                  />
                  Etapa ativa
                </label>
                <button type="button" onClick={() => void saveStage(s)} className="cf-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1">
                  <Save className="h-3.5 w-3.5" /> Salvar
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="cf-card p-4 space-y-2">
        <p className="text-sm font-semibold">Tipos de registro de contato disponíveis</p>
        <div className="flex flex-wrap gap-1.5">
          {CONTACT_KINDS.map((k) => (
            <span key={k.value} className="text-[11px] px-2 py-0.5 rounded-full" style={{ backgroundColor: "var(--card-3)", color: "var(--ink-2)" }}>
              {k.label}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
};
