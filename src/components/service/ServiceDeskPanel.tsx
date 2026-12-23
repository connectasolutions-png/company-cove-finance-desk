import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Clock, LifeBuoy, Paperclip, RefreshCw, Send, UserCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type CrmOverview, type ServicePayload } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { formatDateTimeBR } from "@/utils/validators";

const STATUS_LABEL: Record<string, string> = {
  received: "Recebida",
  in_review: "Em análise",
  answered: "Respondida",
  completed: "Concluída",
};
const PRIORITY_LABEL: Record<string, string> = {
  low: "Baixa",
  normal: "Normal",
  high: "Alta",
  urgent: "Urgente",
};
const PRIORITY_COLOR: Record<string, string> = {
  low: "var(--ink-3)",
  normal: "var(--info)",
  high: "var(--warn)",
  urgent: "var(--bad)",
};

export const ServiceDeskPanel: React.FC = () => {
  const { notify } = useApp();
  const [payload, setPayload] = useState<ServicePayload | null>(null);
  const [crm, setCrm] = useState<CrmOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyStatus, setReplyStatus] = useState("answered");
  const [busy, setBusy] = useState(false);
  const [clientFilter, setClientFilter] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [svc, overview] = await Promise.all([
        advancedApi.service.list(clientFilter || undefined),
        advancedApi.crm.overview().catch(() => null),
      ]);
      setPayload(svc);
      setCrm(overview);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar atendimentos.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify, clientFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const requests = payload?.requests ?? [];
  const selected = useMemo(
    () => requests.find((r) => String(r["id"]) === selectedId) ?? null,
    [requests, selectedId],
  );
  const replies = useMemo(
    () => (payload?.replies ?? []).filter((r) => String(r["request_id"]) === selectedId),
    [payload, selectedId],
  );
  const attachments = useMemo(
    () => (payload?.attachments ?? []).filter((a) => String(a["request_id"]) === selectedId),
    [payload, selectedId],
  );

  async function updateRequest(patch: Record<string, unknown>) {
    if (!selectedId) return;
    setBusy(true);
    try {
      await advancedApi.service.update({ request_id: selectedId, ...patch });
      notify("Solicitação atualizada.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar solicitação.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function sendReply() {
    if (!selectedId) return;
    if (replyText.trim().length < 2) return notify("Escreva a resposta.", "warn");
    setBusy(true);
    try {
      await advancedApi.service.reply({ request_id: selectedId, message: replyText.trim(), status: replyStatus });
      setReplyText("");
      notify("Resposta registrada.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao responder.", "bad");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="cf-card p-6 h-64 animate-pulse" />;
  if (!payload) return <EmptyState icon={<LifeBuoy className="h-6 w-6" />} title="Sem atendimentos" />;

  const ind = payload.indicators;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Solicitações abertas" value={String(ind.open)} hint={`${ind.total} no total`} tone="info" />
        <StatCard label="Fora do prazo" value={String(ind.overdue)} tone={ind.overdue > 0 ? "bad" : "good"} />
        <StatCard label="Taxa de resolução" value={`${ind.resolution_rate_pct}%`} hint={`${ind.resolved} resolvidas`} tone="good" />
        <StatCard
          label="Tempo médio de resolução"
          value={`${ind.avg_resolution_hours}h`}
          hint={`1ª resposta: ${ind.avg_first_response_hours}h`}
        />
      </div>

      <div className="cf-card p-4 flex flex-wrap items-end gap-3">
        <label className="block text-xs space-y-1 flex-1 min-w-[220px]">
          <span>Filtrar por cliente</span>
          <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} className="cf-input w-full px-3 py-2 text-sm">
            <option value="">Todos os clientes</option>
            {(crm?.clients ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1">
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <section className="cf-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ color: "var(--ink-3)" }}>
                <th className="text-left p-3">Protocolo</th>
                <th className="text-left p-3">Assunto</th>
                <th className="text-left p-3">Prioridade</th>
                <th className="text-left p-3">Status</th>
                <th className="text-left p-3">Prazo</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => {
                const id = String(r["id"]);
                const priority = String(r["priority"] ?? "normal");
                return (
                  <tr
                    key={id}
                    onClick={() => setSelectedId(id)}
                    className="cursor-pointer border-t"
                    style={{
                      borderColor: "var(--line)",
                      backgroundColor: selectedId === id ? "var(--card-3)" : "transparent",
                    }}
                  >
                    <td className="p-3 font-mono-num">{String(r["protocol"] ?? "")}</td>
                    <td className="p-3">{String(r["subject"] ?? "")}</td>
                    <td className="p-3 font-semibold" style={{ color: PRIORITY_COLOR[priority] }}>
                      {PRIORITY_LABEL[priority] ?? priority}
                    </td>
                    <td className="p-3">{STATUS_LABEL[String(r["status"] ?? "")] ?? String(r["status"] ?? "")}</td>
                    <td className="p-3">{r["due_at"] ? formatDateTimeBR(String(r["due_at"])) : "—"}</td>
                  </tr>
                );
              })}
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center" style={{ color: "var(--ink-3)" }}>
                    Nenhuma solicitação encontrada.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </section>

        <aside className="cf-card p-4 space-y-3">
          {!selected ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Selecione uma solicitação para ver o histórico, definir responsável, prazo e responder.
            </p>
          ) : (
            <>
              <div>
                <p className="font-semibold text-sm">{String(selected["subject"] ?? "")}</p>
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  {String(selected["protocol"] ?? "")} · {String(selected["requester_name"] ?? "")}
                </p>
              </div>
              <p className="text-xs" style={{ color: "var(--ink-2)" }}>
                {String(selected["description"] ?? "")}
              </p>

              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-xs space-y-1">
                  <span>Prioridade</span>
                  <select
                    value={String(selected["priority"] ?? "normal")}
                    onChange={(e) => void updateRequest({ priority: e.target.value })}
                    className="cf-input w-full px-3 py-2 text-sm"
                  >
                    {Object.entries(PRIORITY_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs space-y-1">
                  <span>Status</span>
                  <select
                    value={String(selected["status"] ?? "received")}
                    onChange={(e) => void updateRequest({ status: e.target.value })}
                    className="cf-input w-full px-3 py-2 text-sm"
                  >
                    {Object.entries(STATUS_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs space-y-1">
                  <span>Responsável</span>
                  <select
                    value={String(selected["assignee_user_id"] ?? "")}
                    onChange={(e) => void updateRequest({ assignee_user_id: e.target.value || null })}
                    className="cf-input w-full px-3 py-2 text-sm"
                  >
                    <option value="">Sem responsável</option>
                    {(crm?.owners ?? []).map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs space-y-1">
                  <span>Prazo de atendimento</span>
                  <input
                    type="datetime-local"
                    value={selected["due_at"] ? String(selected["due_at"]).slice(0, 16) : ""}
                    onChange={(e) => void updateRequest({ due_at: e.target.value ? new Date(e.target.value).toISOString() : null })}
                    className="cf-input w-full px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <label className="block text-xs space-y-1">
                  <span>Cliente vinculado</span>
                  <select
                    value={String(selected["client_id"] ?? "")}
                    onChange={(e) => void updateRequest({ client_id: e.target.value || null })}
                    className="cf-input w-full px-2 py-1.5 text-xs"
                  >
                    <option value="">Nenhum</option>
                    {(crm?.clients ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs space-y-1">
                  <span>ID da cobrança</span>
                  <input
                    defaultValue={String(selected["charge_id"] ?? "")}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v !== String(selected["charge_id"] ?? "")) void updateRequest({ charge_id: v || null });
                    }}
                    className="cf-input w-full px-2 py-1.5 text-xs"
                  />
                </label>
                <label className="block text-xs space-y-1">
                  <span>ID do contrato</span>
                  <input
                    defaultValue={String(selected["contract_id"] ?? "")}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v !== String(selected["contract_id"] ?? "")) void updateRequest({ contract_id: v || null });
                    }}
                    className="cf-input w-full px-2 py-1.5 text-xs"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5" /> Histórico de respostas
                </p>
                {replies.length === 0 ? (
                  <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                    Nenhuma resposta registrada.
                  </p>
                ) : (
                  <ul className="space-y-1.5 text-xs max-h-48 overflow-y-auto">
                    {replies.map((r) => (
                      <li key={String(r["id"])} className="rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                        <p className="font-semibold">{String(r["author_name"] ?? "Equipe")}</p>
                        <p style={{ color: "var(--ink-2)" }}>{String(r["message"] ?? "")}</p>
                        <p style={{ color: "var(--ink-3)" }}>{formatDateTimeBR(String(r["created_at"] ?? ""))}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {attachments.length > 0 ? (
                <div className="space-y-1">
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <Paperclip className="h-3.5 w-3.5" /> Anexos privados
                  </p>
                  <ul className="text-xs space-y-1">
                    {attachments.map((a) => (
                      <li key={String(a["id"])} className="rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                        {String(a["file_name"] ?? "Arquivo")}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="space-y-2">
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Escreva a resposta ao solicitante"
                  className="cf-input w-full px-3 py-2 text-sm min-h-[80px]"
                  maxLength={4000}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select value={replyStatus} onChange={(e) => setReplyStatus(e.target.value)} className="cf-input px-2 py-1.5 text-xs">
                    {Object.entries(STATUS_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void sendReply()}
                    disabled={busy}
                    className="cf-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    <Send className="h-3.5 w-3.5" /> {busy ? "Enviando..." : "Responder"}
                  </button>
                </div>
              </div>
            </>
          )}
        </aside>
      </div>

      <p className="text-[11px] flex items-center gap-1.5" style={{ color: "var(--ink-3)" }}>
        <Clock className="h-3.5 w-3.5" /> Indicadores calculados sobre as solicitações da própria empresa. O fluxo de
        suporte conectado à Central Administrativa permanece preservado.
      </p>
    </div>
  );
};
