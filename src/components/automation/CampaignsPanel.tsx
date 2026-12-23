import React, { useCallback, useEffect, useState } from "react";
import { Megaphone, Plus, RefreshCw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type AutomationCampaign } from "@/services/advanced";
import { EmptyState } from "@/components/advanced/PageHeader";

const SEGMENTS = [
  { key: "pontual", label: "Cliente pontual" },
  { key: "ocasionais", label: "Atrasos ocasionais" },
  { key: "recorrentes", label: "Atrasos recorrentes" },
  { key: "divida_elevada", label: "Dívida elevada" },
  { key: "sem_historico", label: "Sem histórico" },
];

const STATUS_LABEL: Record<string, string> = {
  draft: "Rascunho",
  pending_review: "Aguardando revisão",
  approved: "Aprovada",
  active: "Ativa",
  paused: "Pausada",
  completed: "Concluída",
  cancelled: "Cancelada",
};

const STATUS_TONE: Record<string, string> = {
  draft: "var(--ink-3)",
  pending_review: "var(--warn)",
  approved: "var(--info)",
  active: "var(--good)",
  paused: "var(--warn)",
  completed: "var(--ink-3)",
  cancelled: "var(--bad)",
};

export const CampaignsPanel: React.FC = () => {
  const { notify } = useApp();
  const [campaigns, setCampaigns] = useState<AutomationCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [objective, setObjective] = useState("");
  const [segment, setSegment] = useState("recorrentes");
  const [templateKey, setTemplateKey] = useState("after_due");
  const [maxContacts, setMaxContacts] = useState("50");
  const [periodStart, setPeriodStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [periodEnd, setPeriodEnd] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await advancedApi.automation.campaigns();
      setCampaigns(res.campaigns);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar campanhas.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(label: string, fn: () => Promise<unknown>) {
    setBusy(label);
    try {
      await fn();
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro na operação da campanha.", "bad");
    } finally {
      setBusy(null);
    }
  }

  async function create() {
    if (name.trim().length < 2) {
      notify("Informe o nome da campanha.", "bad");
      return;
    }
    await run("create", async () => {
      await advancedApi.automation.createCampaign({
        name: name.trim(),
        objective: objective.trim(),
        segment_key: segment,
        template_key: templateKey,
        period_start: periodStart,
        period_end: periodEnd,
        max_contacts: Number(maxContacts) || 0,
      });
      setName("");
      setObjective("");
      notify("Campanha criada como rascunho. Envie para revisão antes de ativar.", "good");
    });
  }

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Nova campanha de cobrança</p>
        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
          Toda campanha nasce como rascunho, passa por revisão e precisa de aprovação antes de ser ativada.
          A ativação apenas enfileira contatos — nenhum envio é disparado por ela.
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome da campanha"
            className="cf-input px-3 py-1.5 text-xs"
          />
          <input
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="Objetivo"
            className="cf-input px-3 py-1.5 text-xs"
          />
          <select value={segment} onChange={(e) => setSegment(e.target.value)} className="cf-input px-3 py-1.5 text-xs">
            {SEGMENTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            value={templateKey}
            onChange={(e) => setTemplateKey(e.target.value)}
            className="cf-input px-3 py-1.5 text-xs"
          >
            <option value="before_due">Lembrete antes do vencimento</option>
            <option value="on_due">No dia do vencimento</option>
            <option value="after_due">Após o vencimento</option>
            <option value="second_overdue">Segundo aviso de atraso</option>
          </select>
          <input
            type="number"
            min={0}
            max={5000}
            value={maxContacts}
            onChange={(e) => setMaxContacts(e.target.value)}
            placeholder="Máx. contatos"
            className="cf-input px-3 py-1.5 text-xs"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="cf-input px-2 py-1.5 text-xs"
            />
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="cf-input px-2 py-1.5 text-xs"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => void create()}
          disabled={busy === "create"}
          className="cf-btn-primary px-3 py-1.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" /> {busy === "create" ? "Criando..." : "Criar rascunho"}
        </button>
      </div>

      <div className="cf-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">Campanhas</p>
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </div>

        {loading ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>Carregando campanhas...</p>
        ) : campaigns.length === 0 ? (
          <EmptyState icon={<Megaphone className="h-6 w-6" />} title="Nenhuma campanha criada" hint="Crie um rascunho acima para começar." />
        ) : (
          <div className="space-y-2">
            {campaigns.map((c) => (
              <div key={c.id} className="rounded-lg border p-3 space-y-2" style={{ borderColor: "var(--border)" }}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{c.name}</p>
                    <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                      {SEGMENTS.find((s) => s.key === c.segment_key)?.label ?? c.segment_key} · {c.period_start} a{" "}
                      {c.period_end} · modelo {c.template_key} · máx. {c.max_contacts} contatos
                    </p>
                    {c.objective ? <p className="text-xs mt-1">{c.objective}</p> : null}
                  </div>
                  <span
                    className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                    style={{ color: STATUS_TONE[c.status] ?? "var(--ink-3)", border: `1px solid ${STATUS_TONE[c.status] ?? "var(--border)"}` }}
                  >
                    {STATUS_LABEL[c.status] ?? c.status}
                  </span>
                </div>

                {c.metrics ? (
                  <p className="text-[11px] font-mono-num" style={{ color: "var(--ink-3)" }}>
                    Itens: {c.metrics.total} · enfileirados {c.metrics.queued} · enviados {c.metrics.sent} · ignorados{" "}
                    {c.metrics.skipped} · falhas {c.metrics.failed}
                  </p>
                ) : null}

                <div className="flex flex-wrap gap-1.5">
                  {c.status === "draft" ? (
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() =>
                        void run(c.id, async () => {
                          await advancedApi.automation.submitCampaign(c.id);
                          notify("Campanha enviada para revisão.", "good");
                        })
                      }
                      className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      Enviar para revisão
                    </button>
                  ) : null}
                  {c.status === "pending_review" ? (
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() =>
                        void run(c.id, async () => {
                          await advancedApi.automation.approveCampaign(c.id);
                          notify("Campanha aprovada. Ative quando estiver pronto.", "good");
                        })
                      }
                      className="cf-btn-primary px-2.5 py-1 text-[11px]"
                    >
                      Aprovar
                    </button>
                  ) : null}
                  {c.status === "approved" ? (
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() =>
                        void run(c.id, async () => {
                          const res = await advancedApi.automation.activateCampaign(c.id);
                          notify(
                            `Campanha ativada: ${res.queued} contato(s) enfileirado(s), ${res.skipped} ignorado(s). Nenhum envio imediato.`,
                            "good",
                          );
                        })
                      }
                      className="cf-btn-primary px-2.5 py-1 text-[11px]"
                    >
                      Ativar (enfileirar)
                    </button>
                  ) : null}
                  {c.status === "active" ? (
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() =>
                        void run(c.id, async () => {
                          await advancedApi.automation.campaignAction(c.id, "pause");
                          notify("Campanha pausada.", "good");
                        })
                      }
                      className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      Pausar
                    </button>
                  ) : null}
                  {c.status !== "cancelled" && c.status !== "completed" ? (
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() =>
                        void run(c.id, async () => {
                          await advancedApi.automation.campaignAction(c.id, "cancel");
                          notify("Campanha cancelada.", "good");
                        })
                      }
                      className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      Cancelar
                    </button>
                  ) : null}
                  {c.status === "draft" || c.status === "cancelled" ? (
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() =>
                        void run(c.id, async () => {
                          await advancedApi.automation.deleteCampaign(c.id);
                          notify("Campanha excluída.", "good");
                        })
                      }
                      className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      Excluir
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
