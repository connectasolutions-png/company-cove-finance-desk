import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, Plus, Save, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { commApi } from "@/services/comm";

const CHANNELS = [
  { key: "whatsapp", label: "WhatsApp" },
  { key: "email", label: "E-mail" },
  { key: "sms", label: "SMS" },
];

const TEMPLATES = [
  { key: "due_reminder", label: "Lembrete de vencimento" },
  { key: "overdue_notice", label: "Cobrança vencida" },
  { key: "recovery", label: "Recuperação de cobrança" },
  { key: "pix_generated", label: "PIX gerado" },
  { key: "boleto_generated", label: "Boleto gerado" },
];

interface StepForm {
  id?: string;
  name: string;
  offset_days: string;
  send_time: string;
  template_key: string;
  channel: string;
  fallback_channels: string[];
  max_attempts: string;
  condition_kind: string;
  condition_amount_cents: string;
  is_active: boolean;
}

const EMPTY: StepForm = {
  name: "",
  offset_days: "0",
  send_time: "09:00",
  template_key: "due_reminder",
  channel: "whatsapp",
  fallback_channels: ["email", "sms"],
  max_attempts: "2",
  condition_kind: "always",
  condition_amount_cents: "0",
  is_active: true,
};

export const CommDunningTab: React.FC = () => {
  const { notify } = useApp();
  const [steps, setSteps] = useState<Array<Record<string, unknown>>>([]);
  const [form, setForm] = useState<StepForm>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSteps(await commApi.dunningSteps());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar régua.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  function toggleFallback(channel: string) {
    setForm((prev) => ({
      ...prev,
      fallback_channels: prev.fallback_channels.includes(channel)
        ? prev.fallback_channels.filter((c) => c !== channel)
        : [...prev.fallback_channels, channel],
    }));
  }

  async function save() {
    if (form.name.trim().length < 2) {
      notify("Informe o nome do passo.", "warn");
      return;
    }
    setBusy(true);
    try {
      await commApi.saveDunningStep({
        id: form.id,
        name: form.name.trim(),
        offset_days: Number(form.offset_days) || 0,
        send_time: form.send_time,
        template_key: form.template_key,
        channel: form.channel,
        fallback_channels: form.fallback_channels,
        max_attempts: Number(form.max_attempts) || 2,
        condition_kind: form.condition_kind,
        condition_amount_cents: Math.round(Number(form.condition_amount_cents) || 0),
        is_active: form.is_active,
        sort_order: steps.length + 1,
      });
      notify("Passo da régua salvo.", "good");
      setForm(EMPTY);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar passo.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await commApi.deleteDunningStep(id);
      notify("Passo removido.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao remover passo.", "bad");
    }
  }

  if (loading) return <div className="cf-card p-6 h-48 animate-pulse" />;

  return (
    <div className="space-y-4">
      <section className="cf-card p-5">
        <h3 className="font-display font-bold text-base flex items-center gap-2">
          <CalendarClock className="w-4 h-4" /> Régua inteligente multicanal
        </h3>
        <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
          Configure intervalos, horários, canais, modelos e fallback. Se o canal principal falhar ou o
          cliente não tiver contato, o sistema tenta o próximo canal. Mensagens duplicadas são bloqueadas
          e a régua é interrompida automaticamente quando o pagamento é confirmado.
        </p>
      </section>

      <section className="cf-card p-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs" style={{ color: "var(--ink-3)" }}>
              <th className="pb-2 pr-3">Passo</th>
              <th className="pb-2 pr-3">Quando</th>
              <th className="pb-2 pr-3">Canal principal</th>
              <th className="pb-2 pr-3">Fallback</th>
              <th className="pb-2 pr-3">Modelo</th>
              <th className="pb-2 pr-3">Status</th>
              <th className="pb-2" />
            </tr>
          </thead>
          <tbody>
            {steps.map((s) => (
              <tr key={String(s["id"])} className="border-t" style={{ borderColor: "var(--line)" }}>
                <td className="py-2 pr-3 text-xs font-semibold">{String(s["name"] ?? "")}</td>
                <td className="py-2 pr-3 text-xs font-mono-num">
                  {Number(s["offset_days"]) < 0
                    ? `${Math.abs(Number(s["offset_days"]))} dia(s) antes`
                    : Number(s["offset_days"]) === 0
                      ? "No vencimento"
                      : `${Number(s["offset_days"])} dia(s) após`}{" "}
                  · {String(s["send_time"] ?? "09:00")}
                </td>
                <td className="py-2 pr-3 text-xs">{String(s["channel"] ?? "")}</td>
                <td className="py-2 pr-3 text-xs">{((s["fallback_channels"] as string[]) ?? []).join(" → ") || "—"}</td>
                <td className="py-2 pr-3 text-xs">{String(s["template_key"] ?? "")}</td>
                <td className="py-2 pr-3 text-xs">{s["is_active"] ? "Ativo" : "Inativo"}</td>
                <td className="py-2 text-right">
                  <button
                    type="button"
                    onClick={() => void remove(String(s["id"]))}
                    className="cf-btn-secondary px-2 py-1 text-xs inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
            {steps.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-4 text-xs" style={{ color: "var(--ink-3)" }}>
                  Nenhum passo configurado. A régua padrão (3 dias antes, no dia, 3 e 7 dias após) será
                  criada automaticamente na próxima execução.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>

      <section className="cf-card p-5 space-y-3">
        <h3 className="font-display font-bold text-base">Adicionar passo</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Nome</span>
            <input
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
              placeholder="Ex.: 5 dias após o vencimento"
            />
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Dias em relação ao vencimento</span>
            <input
              type="number"
              value={form.offset_days}
              onChange={(e) => setForm((p) => ({ ...p, offset_days: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Horário (Brasília)</span>
            <input
              type="time"
              value={form.send_time}
              onChange={(e) => setForm((p) => ({ ...p, send_time: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Canal principal</span>
            <select
              value={form.channel}
              onChange={(e) => setForm((p) => ({ ...p, channel: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            >
              {CHANNELS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Modelo</span>
            <select
              value={form.template_key}
              onChange={(e) => setForm((p) => ({ ...p, template_key: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            >
              {TEMPLATES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Tentativas</span>
            <input
              type="number"
              min={1}
              max={5}
              value={form.max_attempts}
              onChange={(e) => setForm((p) => ({ ...p, max_attempts: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Condição</span>
            <select
              value={form.condition_kind}
              onChange={(e) => setForm((p) => ({ ...p, condition_kind: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            >
              <option value="always">Sempre</option>
              <option value="min_amount">Valor mínimo</option>
              <option value="max_amount">Valor máximo</option>
            </select>
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Valor da condição (centavos)</span>
            <input
              type="number"
              value={form.condition_amount_cents}
              onChange={(e) => setForm((p) => ({ ...p, condition_amount_cents: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs" style={{ color: "var(--ink-2)" }}>
            Fallback:
          </span>
          {CHANNELS.filter((c) => c.key !== form.channel).map((c) => (
            <label key={c.key} className="text-xs inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={form.fallback_channels.includes(c.key)}
                onChange={() => toggleFallback(c.key)}
              />
              {c.label}
            </label>
          ))}
          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-60 ml-auto"
          >
            {form.id ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            Salvar passo
          </button>
        </div>
      </section>
    </div>
  );
};
