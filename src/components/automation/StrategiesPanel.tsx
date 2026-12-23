import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Save, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type AutomationStrategy } from "@/services/advanced";
import { EmptyState } from "@/components/advanced/PageHeader";

const WEEKDAYS = [
  { value: 1, label: "Seg" },
  { value: 2, label: "Ter" },
  { value: 3, label: "Qua" },
  { value: 4, label: "Qui" },
  { value: 5, label: "Sex" },
  { value: 6, label: "Sáb" },
  { value: 0, label: "Dom" },
];

const TEMPLATE_OPTIONS = ["before_due", "on_due", "after_due", "second_overdue"];

export const StrategiesPanel: React.FC = () => {
  const { notify } = useApp();
  const [strategies, setStrategies] = useState<AutomationStrategy[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await advancedApi.automation.strategies();
      setStrategies(res.strategies);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar estratégias.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  function patch(segment: string, changes: Partial<AutomationStrategy>) {
    setStrategies((prev) => prev.map((s) => (s.segment_key === segment ? { ...s, ...changes } : s)));
  }

  async function save(s: AutomationStrategy) {
    setSavingKey(s.segment_key);
    try {
      await advancedApi.automation.saveStrategy({
        segment_key: s.segment_key,
        name: s.name,
        description: s.description,
        channels: s.channels,
        allowed_days: s.allowed_days,
        allowed_start: s.allowed_start,
        allowed_end: s.allowed_end,
        min_interval_hours: s.min_interval_hours,
        max_contacts_per_charge: s.max_contacts_per_charge,
        max_contacts_per_week: s.max_contacts_per_week,
        template_sequence: s.template_sequence,
        requires_human_review: s.requires_human_review,
        is_active: s.is_active,
      });
      notify(`Estratégia "${s.name}" salva.`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar estratégia.", "bad");
    } finally {
      setSavingKey(null);
    }
  }

  if (loading) {
    return <p className="text-xs" style={{ color: "var(--ink-3)" }}>Carregando estratégias...</p>;
  }
  if (strategies.length === 0) {
    return <EmptyState icon={<ShieldCheck className="h-6 w-6" />} title="Nenhuma estratégia configurada" />;
  }

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Estratégias de cobrança por segmento</p>
          <p className="text-xs mt-1" style={{ color: "var(--ink-3)" }}>
            Horários, dias, intervalos, canais e limites de frequência aplicados antes de qualquer envio da régua.
            Clientes com opt-out ou sem consentimento nunca recebem mensagens.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs">
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </button>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {strategies.map((s) => (
          <div key={s.segment_key} className="cf-card p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="cf-eyebrow">{s.segment_key.replace("_", " ")}</p>
                <input
                  value={s.name}
                  onChange={(e) => patch(s.segment_key, { name: e.target.value })}
                  className="cf-input px-2 py-1 text-sm font-semibold w-full mt-1"
                />
              </div>
              <label className="flex items-center gap-1.5 text-[11px] shrink-0">
                <input
                  type="checkbox"
                  checked={s.is_active}
                  onChange={(e) => patch(s.segment_key, { is_active: e.target.checked })}
                />
                Ativa
              </label>
            </div>

            <textarea
              value={s.description}
              onChange={(e) => patch(s.segment_key, { description: e.target.value })}
              rows={2}
              className="cf-input px-2 py-1 text-xs w-full"
            />

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span style={{ color: "var(--ink-3)" }}>Início permitido</span>
                <input
                  type="time"
                  value={s.allowed_start}
                  onChange={(e) => patch(s.segment_key, { allowed_start: e.target.value })}
                  className="cf-input px-2 py-1 w-full"
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: "var(--ink-3)" }}>Fim permitido</span>
                <input
                  type="time"
                  value={s.allowed_end}
                  onChange={(e) => patch(s.segment_key, { allowed_end: e.target.value })}
                  className="cf-input px-2 py-1 w-full"
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: "var(--ink-3)" }}>Intervalo mínimo (h)</span>
                <input
                  type="number"
                  min={0}
                  max={720}
                  value={s.min_interval_hours}
                  onChange={(e) => patch(s.segment_key, { min_interval_hours: Number(e.target.value) || 0 })}
                  className="cf-input px-2 py-1 w-full"
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: "var(--ink-3)" }}>Máx. por cobrança</span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={s.max_contacts_per_charge}
                  onChange={(e) => patch(s.segment_key, { max_contacts_per_charge: Number(e.target.value) || 0 })}
                  className="cf-input px-2 py-1 w-full"
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: "var(--ink-3)" }}>Máx. por semana</span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={s.max_contacts_per_week}
                  onChange={(e) => patch(s.segment_key, { max_contacts_per_week: Number(e.target.value) || 0 })}
                  className="cf-input px-2 py-1 w-full"
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: "var(--ink-3)" }}>Canal</span>
                <input value="WhatsApp (Evolution API)" disabled className="cf-input px-2 py-1 w-full opacity-70" />
              </label>
            </div>

            <div className="space-y-1">
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>Dias permitidos</p>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((d) => {
                  const active = s.allowed_days.includes(d.value);
                  return (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() =>
                        patch(s.segment_key, {
                          allowed_days: active
                            ? s.allowed_days.filter((v) => v !== d.value)
                            : [...s.allowed_days, d.value],
                        })
                      }
                      className={active ? "cf-btn-primary px-2 py-1 text-[11px]" : "cf-btn-secondary px-2 py-1 text-[11px]"}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>Sequência de modelos</p>
              <div className="flex flex-wrap gap-1.5">
                {TEMPLATE_OPTIONS.map((t) => {
                  const active = s.template_sequence.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() =>
                        patch(s.segment_key, {
                          template_sequence: active
                            ? s.template_sequence.filter((v) => v !== t)
                            : [...s.template_sequence, t],
                        })
                      }
                      className={active ? "cf-btn-primary px-2 py-1 text-[11px]" : "cf-btn-secondary px-2 py-1 text-[11px]"}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={s.requires_human_review}
                  onChange={(e) => patch(s.segment_key, { requires_human_review: e.target.checked })}
                />
                Exige análise humana antes do contato
              </label>
              <button
                type="button"
                onClick={() => void save(s)}
                disabled={savingKey === s.segment_key}
                className="cf-btn-primary px-3 py-1.5 text-xs"
              >
                <Save className="h-3.5 w-3.5" /> {savingKey === s.segment_key ? "Salvando..." : "Salvar"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
