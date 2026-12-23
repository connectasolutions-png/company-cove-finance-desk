import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, MessageSquare, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type CrmContact, type CrmOverview, type CrmTimeline } from "@/services/advanced";
import { EmptyState } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL, formatDateTimeBR } from "@/utils/validators";

const KIND_LABEL: Record<string, string> = {
  contato: "Contato",
  reuniao: "Reunião",
  ligacao: "Ligação",
  whatsapp: "WhatsApp",
  email: "E-mail",
  visita: "Visita",
  tarefa: "Tarefa",
  observacao: "Observação",
};

export const CrmTimelinePanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<CrmOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [clientId, setClientId] = useState("");
  const [timeline, setTimeline] = useState<CrmTimeline | null>(null);
  const [contacts, setContacts] = useState<CrmContact[]>([]);
  const [kind, setKind] = useState("contato");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [occurredAt, setOccurredAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [followUp, setFollowUp] = useState("");
  const [saving, setSaving] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.crm.overview());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar clientes.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const loadClient = useCallback(
    async (id: string) => {
      if (!id) {
        setTimeline(null);
        setContacts([]);
        return;
      }
      try {
        const [tl, ct] = await Promise.all([advancedApi.crm.timeline(id), advancedApi.crm.contacts(id)]);
        setTimeline(tl);
        setContacts(ct);
      } catch (err) {
        notify(err instanceof Error ? err.message : "Erro ao carregar linha do tempo.", "bad");
      }
    },
    [notify],
  );

  useEffect(() => {
    void loadClient(clientId);
  }, [clientId, loadClient]);

  async function addContact() {
    if (!clientId) return notify("Selecione um cliente.", "warn");
    if (title.trim().length < 2) return notify("Informe um título para o registro.", "warn");
    setSaving(true);
    try {
      await advancedApi.crm.addContact({
        client_id: clientId,
        kind,
        title: title.trim(),
        description: description.trim(),
        occurred_at: new Date(occurredAt).toISOString(),
        follow_up_at: followUp ? new Date(followUp).toISOString() : null,
      });
      setTitle("");
      setDescription("");
      setFollowUp("");
      notify("Registro adicionado à linha do tempo.", "good");
      await loadClient(clientId);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao registrar contato.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function removeContact(id: string) {
    try {
      await advancedApi.crm.deleteContact(id);
      notify("Registro removido.", "good");
      await loadClient(clientId);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao remover registro.", "bad");
    }
  }

  if (loading) return <div className="cf-card p-6 h-64 animate-pulse" />;
  if (!data) return <EmptyState title="Sem clientes cadastrados" />;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-end gap-3">
        <label className="block text-xs space-y-1 flex-1 min-w-[220px]">
          <span>Cliente</span>
          <select value={clientId} onChange={(e) => setClientId(e.target.value)} className="cf-input w-full px-3 py-2 text-sm">
            <option value="">Selecione um cliente</option>
            {data.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void loadClient(clientId)}
          className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </button>
      </div>

      {clientId ? (
        <>
          <section className="cf-card p-4 space-y-3">
            <p className="text-sm font-semibold">Registrar contato, reunião ou atividade</p>
            <div className="grid gap-3 md:grid-cols-4">
              <label className="block text-xs space-y-1">
                <span>Tipo</span>
                <select value={kind} onChange={(e) => setKind(e.target.value)} className="cf-input w-full px-3 py-2 text-sm">
                  {Object.entries(KIND_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs space-y-1 md:col-span-2">
                <span>Título</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} className="cf-input w-full px-3 py-2 text-sm" maxLength={160} />
              </label>
              <label className="block text-xs space-y-1">
                <span>Data e hora</span>
                <input type="datetime-local" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} className="cf-input w-full px-3 py-2 text-sm" />
              </label>
              <label className="block text-xs space-y-1 md:col-span-3">
                <span>Descrição</span>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} className="cf-input w-full px-3 py-2 text-sm min-h-[70px]" maxLength={4000} />
              </label>
              <label className="block text-xs space-y-1">
                <span>Próximo retorno (opcional)</span>
                <input type="datetime-local" value={followUp} onChange={(e) => setFollowUp(e.target.value)} className="cf-input w-full px-3 py-2 text-sm" />
              </label>
            </div>
            <button
              type="button"
              onClick={() => void addContact()}
              disabled={saving}
              className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" /> {saving ? "Salvando..." : "Adicionar registro"}
            </button>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="cf-card p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-1.5">
                <MessageSquare className="h-4 w-4" /> Histórico de contatos e atividades
              </p>
              {contacts.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  Nenhum contato registrado para este cliente.
                </p>
              ) : (
                <ul className="space-y-2">
                  {contacts.map((c) => (
                    <li key={c.id} className="rounded-lg p-3 text-xs space-y-1" style={{ backgroundColor: "var(--card-3)" }}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold">
                            {KIND_LABEL[c.kind] ?? c.kind} · {c.title}
                          </p>
                          <p style={{ color: "var(--ink-3)" }}>{formatDateTimeBR(c.occurred_at)}</p>
                        </div>
                        <button type="button" onClick={() => void removeContact(c.id)} aria-label="Remover registro">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {c.description ? <p style={{ color: "var(--ink-2)" }}>{c.description}</p> : null}
                      {c.follow_up_at ? (
                        <p className="inline-flex items-center gap-1" style={{ color: "var(--warn)" }}>
                          <CalendarClock className="h-3 w-3" /> Retorno: {formatDateTimeBR(c.follow_up_at)}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="cf-card p-4 space-y-3">
              <p className="text-sm font-semibold">Linha do tempo do cliente</p>
              {!timeline ? (
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  Carregando linha do tempo...
                </p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div>
                    <p className="cf-eyebrow mb-1">Movimentações de jornada</p>
                    {timeline.journey.length === 0 ? (
                      <p style={{ color: "var(--ink-3)" }}>Sem movimentações registradas.</p>
                    ) : (
                      <ul className="space-y-1">
                        {timeline.journey.map((j) => (
                          <li key={j.id} className="rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                            {j.from_stage ? `${j.from_stage} → ` : ""}
                            <strong>{j.to_stage}</strong> · {formatDateTimeBR(j.created_at)}
                            {j.note ? <span style={{ color: "var(--ink-3)" }}> — {j.note}</span> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="cf-eyebrow mb-1">Cobranças</p>
                    {timeline.charges.length === 0 ? (
                      <p style={{ color: "var(--ink-3)" }}>Nenhuma cobrança vinculada.</p>
                    ) : (
                      <ul className="space-y-1">
                        {timeline.charges.slice(0, 8).map((ch) => (
                          <li key={String(ch["id"])} className="flex justify-between gap-2 rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                            <span>{String(ch["title"] ?? "Cobrança")}</span>
                            <span className="font-mono-num font-semibold">
                              {formatCurrencyBRL(Number(ch["amount_cents"] ?? 0))} · {String(ch["status"] ?? "")}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="cf-eyebrow mb-1">Contratos</p>
                    {timeline.contracts.length === 0 ? (
                      <p style={{ color: "var(--ink-3)" }}>Nenhum contrato vinculado.</p>
                    ) : (
                      <ul className="space-y-1">
                        {timeline.contracts.slice(0, 6).map((ct) => (
                          <li key={String(ct["id"])} className="flex justify-between gap-2 rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                            <span>{String(ct["name"] ?? "Contrato")}</span>
                            <span className="font-mono-num font-semibold">
                              {formatCurrencyBRL(Number(ct["amount_cents"] ?? 0))} · {String(ct["status"] ?? "")}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="cf-eyebrow mb-1">Atendimentos</p>
                    {timeline.support.length === 0 ? (
                      <p style={{ color: "var(--ink-3)" }}>Nenhuma solicitação de atendimento vinculada.</p>
                    ) : (
                      <ul className="space-y-1">
                        {timeline.support.slice(0, 6).map((s) => (
                          <li key={String(s["id"])} className="rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                            {String(s["protocol"] ?? "")} · {String(s["subject"] ?? "")} · {String(s["status"] ?? "")}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
      ) : (
        <EmptyState title="Selecione um cliente" hint="Escolha um cliente acima para ver a linha do tempo e registrar contatos." />
      )}
    </div>
  );
};
