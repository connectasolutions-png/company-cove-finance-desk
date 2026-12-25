import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Megaphone, Play, Plus, RefreshCw, XCircle } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { commApi } from "@/services/comm";
import { formatCurrencyBRL } from "@/utils/validators";

const CHANNELS = [
  { key: "whatsapp", label: "WhatsApp" },
  { key: "email", label: "E-mail" },
  { key: "sms", label: "SMS" },
];

const STATUS_LABEL: Record<string, string> = {
  draft: "Rascunho",
  review: "Em revisão",
  approved: "Aprovada",
  running: "Em execução",
  completed: "Concluída",
  cancelled: "Cancelada",
};

export const CommCampaignsTab: React.FC = () => {
  const { notify } = useApp();
  const [campaigns, setCampaigns] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: "",
    channel: "whatsapp",
    template_key: "recovery",
    segment_min_amount_cents: "0",
    segment_max_amount_cents: "0",
    segment_min_days_overdue: "0",
    segment_max_days_overdue: "0",
  });
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setCampaigns(await commApi.campaigns());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar campanhas.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create() {
    if (form.name.trim().length < 2) {
      notify("Informe o nome da campanha.", "warn");
      return;
    }
    setBusy(true);
    try {
      await commApi.createCampaign({
        name: form.name.trim(),
        channel: form.channel,
        template_key: form.template_key,
        segment_min_amount_cents: Math.round(Number(form.segment_min_amount_cents) || 0),
        segment_max_amount_cents: Math.round(Number(form.segment_max_amount_cents) || 0),
        segment_min_days_overdue: Number(form.segment_min_days_overdue) || 0,
        segment_max_days_overdue: Number(form.segment_max_days_overdue) || 0,
      });
      notify("Campanha criada como rascunho. Revise e aprove antes do envio.", "good");
      setForm({ ...form, name: "" });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao criar campanha.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function doPreview(id: string) {
    setBusy(true);
    try {
      setPreview(await commApi.previewCampaign(id));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao pré-visualizar.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function approve(id: string) {
    setBusy(true);
    try {
      await commApi.approveCampaign(id, "Revisão aprovada no painel.");
      notify("Campanha aprovada e público selecionado.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao aprovar campanha.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function run(id: string) {
    setBusy(true);
    try {
      const res = (await commApi.runCampaign(id)) as Record<string, unknown>;
      notify(
        `Campanha processada: ${Number(res["sent"] ?? 0)} enviada(s), ${Number(res["failed"] ?? 0)} falha(s).`,
        Number(res["failed"] ?? 0) > 0 ? "warn" : "good",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao executar campanha.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    setBusy(true);
    try {
      await commApi.cancelCampaign(id);
      notify("Campanha cancelada.", "info");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao cancelar.", "bad");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="cf-card p-6 h-48 animate-pulse" />;

  return (
    <div className="space-y-4">
      <section className="cf-card p-5 space-y-3">
        <h3 className="font-display font-bold text-base flex items-center gap-2">
          <Megaphone className="w-4 h-4" /> Nova campanha de recuperação
        </h3>
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          Selecione clientes inadimplentes por valor e período de atraso. Toda campanha nasce como
          rascunho e exige revisão e aprovação antes do envio. O sistema respeita consentimento, opt-out
          e não envia para cobranças já pagas.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Nome</span>
            <input
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
              placeholder="Ex.: Recuperação outubro"
            />
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Canal</span>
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
            <span style={{ color: "var(--ink-2)" }}>Valor mínimo (centavos)</span>
            <input
              type="number"
              value={form.segment_min_amount_cents}
              onChange={(e) => setForm((p) => ({ ...p, segment_min_amount_cents: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Valor máximo (centavos)</span>
            <input
              type="number"
              value={form.segment_max_amount_cents}
              onChange={(e) => setForm((p) => ({ ...p, segment_max_amount_cents: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Atraso mínimo (dias)</span>
            <input
              type="number"
              value={form.segment_min_days_overdue}
              onChange={(e) => setForm((p) => ({ ...p, segment_min_days_overdue: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs space-y-1">
            <span style={{ color: "var(--ink-2)" }}>Atraso máximo (dias)</span>
            <input
              type="number"
              value={form.segment_max_days_overdue}
              onChange={(e) => setForm((p) => ({ ...p, segment_max_days_overdue: e.target.value }))}
              className="cf-input w-full px-3 py-2 text-sm"
            />
          </label>
          <div className="sm:col-span-2 flex items-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => void create()}
              className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Plus className="w-4 h-4" /> Criar campanha
            </button>
          </div>
        </div>
      </section>

      {preview ? (
        <section className="cf-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">Pré-visualização do público</h3>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="cf-btn-secondary px-3 py-1.5 text-xs"
            >
              Fechar
            </button>
          </div>
          <p className="text-sm">
            <strong>{Number(preview["total"] ?? 0)}</strong> cobrança(s) elegível(is) ·{" "}
            <strong>{formatCurrencyBRL(Number(preview["total_cents"] ?? 0))}</strong> em aberto.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="pb-1 pr-3">Cobrança</th>
                  <th className="pb-1 pr-3">Cliente</th>
                  <th className="pb-1 pr-3">Valor</th>
                  <th className="pb-1">Vencimento</th>
                </tr>
              </thead>
              <tbody>
                {((preview["sample"] as Array<Record<string, unknown>>) ?? []).map((c) => (
                  <tr key={String(c["id"])} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="py-1 pr-3">{String(c["title"] ?? "")}</td>
                    <td className="py-1 pr-3">{String((c["cf_clients"] as Record<string, unknown> | undefined)?.["name"] ?? "—")}</td>
                    <td className="py-1 pr-3">{formatCurrencyBRL(Number(c["amount_cents"] ?? 0))}</td>
                    <td className="py-1">{String(c["due_date"] ?? "").slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="cf-card p-5 overflow-x-auto">
        <h3 className="font-display font-bold text-base mb-3">Campanhas</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs" style={{ color: "var(--ink-3)" }}>
              <th className="pb-2 pr-3">Nome</th>
              <th className="pb-2 pr-3">Canal</th>
              <th className="pb-2 pr-3">Status</th>
              <th className="pb-2 pr-3">Público</th>
              <th className="pb-2 pr-3">Enviadas</th>
              <th className="pb-2 pr-3">Falhas</th>
              <th className="pb-2">Ações</th>
            </tr>
          </thead>
          <tbody>
            {campaigns.map((c) => {
              const id = String(c["id"]);
              const status = String(c["status"] ?? "draft");
              return (
                <tr key={id} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="py-2 pr-3 text-xs font-semibold">{String(c["name"] ?? "")}</td>
                  <td className="py-2 pr-3 text-xs">{String(c["channel"] ?? "")}</td>
                  <td className="py-2 pr-3 text-xs">{STATUS_LABEL[status] ?? status}</td>
                  <td className="py-2 pr-3 text-xs font-mono-num">{Number(c["total_targets"] ?? 0)}</td>
                  <td className="py-2 pr-3 text-xs font-mono-num">{Number(c["sent_count"] ?? 0)}</td>
                  <td className="py-2 pr-3 text-xs font-mono-num">{Number(c["failed_count"] ?? 0)}</td>
                  <td className="py-2">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void doPreview(id)}
                        className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-60"
                      >
                        <RefreshCw className="w-3 h-3" /> Prévia
                      </button>
                      {status === "draft" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void approve(id)}
                          className="cf-btn-primary px-2 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Aprovar
                        </button>
                      ) : null}
                      {status === "approved" || status === "running" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void run(id)}
                          className="cf-btn-primary px-2 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          <Play className="w-3 h-3" /> Enviar lote
                        </button>
                      ) : null}
                      {status !== "cancelled" && status !== "completed" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void cancel(id)}
                          className="cf-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          <XCircle className="w-3 h-3" /> Cancelar
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
            {campaigns.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-4 text-xs" style={{ color: "var(--ink-3)" }}>
                  Nenhuma campanha criada ainda.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>
    </div>
  );
};
