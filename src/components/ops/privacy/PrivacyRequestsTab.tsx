import React, { useState } from "react";
import { CheckCircle2, Clock, Download, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type PrivacyPayload } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";

export const PRIVACY_TYPE_LABEL: Record<string, string> = {
  export: "Exportação de dados",
  correction: "Correção de dados",
  deletion: "Exclusão",
  consent: "Consentimento",
  info: "Informações",
};

export const PRIVACY_STATUS_LABEL: Record<string, string> = {
  received: "Recebida",
  in_review: "Em análise",
  completed: "Concluída",
  rejected: "Indeferida",
};

function fmtDate(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR");
}

function isOverdue(row: Record<string, unknown>): boolean {
  const st = String(row["status"] ?? "");
  if (st !== "received" && st !== "in_review") return false;
  const due = row["due_at"] ? Date.parse(String(row["due_at"])) : NaN;
  return Number.isFinite(due) && due < Date.now();
}

interface Props {
  data: PrivacyPayload | null;
  loading: boolean;
  onReload: () => Promise<void>;
}

export const PrivacyRequestsTab: React.FC<Props> = ({ data, loading, onReload }) => {
  const { notify } = useApp();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    request_type: "export",
    client_id: "",
    requester_name: "",
    requester_email: "",
    subject: "",
    details: "",
  });

  async function submit() {
    if (form.requester_name.trim().length < 2 || form.subject.trim().length < 3 || form.details.trim().length < 10) {
      notify("Informe nome, assunto e detalhamento da solicitação.", "bad");
      return;
    }
    setBusy(true);
    try {
      await advancedApi.privacy.create(form);
      notify("Solicitação registrada com protocolo e prazo de resposta.", "good");
      setForm({ ...form, client_id: "", requester_name: "", requester_email: "", subject: "", details: "" });
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao registrar solicitação.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus(request_id: string, status: string) {
    setBusy(true);
    try {
      await advancedApi.privacy.update({ request_id, status });
      notify("Situação atualizada.", "good");
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar solicitação.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function toggleIdentity(row: Record<string, unknown>) {
    setBusy(true);
    try {
      await advancedApi.privacy.verify({
        request_id: String(row["id"]),
        identity_verified: row["identity_verified"] !== true,
      });
      notify("Verificação de identidade atualizada.", "good");
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar verificação.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function toggleLegalHold(row: Record<string, unknown>) {
    setBusy(true);
    try {
      const next = row["legal_hold"] !== true;
      await advancedApi.privacy.update({
        request_id: String(row["id"]),
        status: String(row["status"] ?? "received"),
        legal_hold: next,
        legal_hold_reason: next ? "Guarda obrigatória (fiscal, contratual ou regulatória)." : "",
      });
      notify(next ? "Guarda legal marcada." : "Guarda legal removida.", "good");
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar guarda legal.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function exportClient(row: Record<string, unknown>) {
    const clientId = String(row["client_id"] ?? "");
    if (!clientId) {
      notify("Vincule a solicitação a um cliente para gerar a exportação.", "bad");
      return;
    }
    setBusy(true);
    try {
      const payload = await advancedApi.privacy.exportClient(clientId, String(row["id"]));
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `dados-titular-${clientId.slice(0, 8)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify("Exportação gerada e registrada na auditoria.", "good");
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao exportar dados.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const requests = data?.requests ?? [];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Solicitações registradas" value={String(data?.summary.total ?? 0)} tone="info" />
        <StatCard label="Em aberto" value={String(data?.summary.open ?? 0)} tone={(data?.summary.open ?? 0) > 0 ? "warn" : "good"} />
        <StatCard label="Prazo vencido" value={String(data?.summary.overdue ?? 0)} tone={(data?.summary.overdue ?? 0) > 0 ? "bad" : "good"} />
        <StatCard label="Concluídas" value={String(data?.summary.completed ?? 0)} tone="good" />
        <StatCard label="Indeferidas" value={String(data?.summary.rejected ?? 0)} />
      </div>

      <div className="cf-card p-4 space-y-3">
        <p className="text-sm font-semibold">Registrar solicitação do titular</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <select
            value={form.request_type}
            onChange={(e) => setForm({ ...form, request_type: e.target.value })}
            className="cf-input px-3 py-2 text-xs"
          >
            {(data?.types ?? ["export", "correction", "deletion", "consent", "info"]).map((t) => (
              <option key={t} value={t}>
                {PRIVACY_TYPE_LABEL[t] ?? t}
              </option>
            ))}
          </select>
          <select
            value={form.client_id}
            onChange={(e) => setForm({ ...form, client_id: e.target.value })}
            className="cf-input px-3 py-2 text-xs"
          >
            <option value="">Sem vínculo com cliente</option>
            {(data?.clients ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            value={form.requester_name}
            onChange={(e) => setForm({ ...form, requester_name: e.target.value })}
            placeholder="Nome do solicitante"
            className="cf-input px-3 py-2 text-xs"
          />
          <input
            value={form.requester_email}
            onChange={(e) => setForm({ ...form, requester_email: e.target.value })}
            placeholder="E-mail do solicitante"
            className="cf-input px-3 py-2 text-xs"
          />
          <input
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })}
            placeholder="Assunto"
            className="cf-input px-3 py-2 text-xs sm:col-span-2"
          />
        </div>
        <textarea
          value={form.details}
          onChange={(e) => setForm({ ...form, details: e.target.value })}
          placeholder="Detalhamento da solicitação (dados envolvidos, finalidade, prazo desejado)"
          rows={3}
          className="cf-input px-3 py-2 text-xs w-full"
        />
        <button type="button" disabled={busy} onClick={() => void submit()} className="cf-btn-primary px-3 py-1.5 text-xs">
          Registrar solicitação
        </button>
        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          {data?.notice ??
            "O registro organiza as solicitações do titular; a exclusão definitiva depende de análise jurídica e das obrigações legais de guarda."}
        </p>
      </div>

      <div className="cf-card p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" style={{ color: "var(--good)" }} /> Solicitações registradas
          </p>
          <button type="button" onClick={() => void onReload()} className="cf-btn-secondary px-3 py-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </div>
        {requests.length === 0 ? (
          <EmptyState title="Nenhuma solicitação registrada" hint="Os pedidos de exportação, correção ou exclusão aparecem aqui." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-1.5 pr-3">Protocolo</th>
                  <th className="py-1.5 pr-3">Data</th>
                  <th className="py-1.5 pr-3">Tipo</th>
                  <th className="py-1.5 pr-3">Solicitante</th>
                  <th className="py-1.5 pr-3">Assunto</th>
                  <th className="py-1.5 pr-3">Prazo</th>
                  <th className="py-1.5 pr-3">Identidade</th>
                  <th className="py-1.5 pr-3">Situação</th>
                  <th className="py-1.5 pr-3">Ações</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r, idx) => {
                  const overdue = isOverdue(r);
                  const verified = r["identity_verified"] === true;
                  const hold = r["legal_hold"] === true;
                  return (
                    <tr key={String(r["id"] ?? idx)} className="border-t" style={{ borderColor: "var(--border)" }}>
                      <td className="py-1.5 pr-3 whitespace-nowrap font-mono-num">{String(r["protocol"] || "—")}</td>
                      <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDate(r["created_at"])}</td>
                      <td className="py-1.5 pr-3">{PRIVACY_TYPE_LABEL[String(r["request_type"] ?? "")] ?? String(r["request_type"] ?? "—")}</td>
                      <td className="py-1.5 pr-3">{String(r["requester_name"] ?? "—")}</td>
                      <td className="py-1.5 pr-3 max-w-[220px] truncate">{String(r["subject"] ?? "—")}</td>
                      <td className="py-1.5 pr-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1" style={{ color: overdue ? "var(--bad)" : "var(--ink-2)" }}>
                          {overdue ? <ShieldAlert className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                          {fmtDate(r["due_at"])}
                        </span>
                      </td>
                      <td className="py-1.5 pr-3">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void toggleIdentity(r)}
                          className="inline-flex items-center gap-1 hover:underline"
                          style={{ color: verified ? "var(--good)" : "var(--warn)" }}
                        >
                          <CheckCircle2 className="h-3 w-3" /> {verified ? "Verificada" : "Pendente"}
                        </button>
                      </td>
                      <td className="py-1.5 pr-3">
                        <select
                          disabled={busy}
                          value={String(r["status"] ?? "received")}
                          onChange={(e) => void updateStatus(String(r["id"]), e.target.value)}
                          className="cf-input px-2 py-1 text-[11px]"
                        >
                          {(data?.statuses ?? ["received", "in_review", "completed", "rejected"]).map((s) => (
                            <option key={s} value={s}>
                              {PRIVACY_STATUS_LABEL[s] ?? s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 pr-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy || !r["client_id"]}
                            onClick={() => void exportClient(r)}
                            title="Exportar dados do cliente vinculado"
                            className="cf-btn-secondary px-2 py-1 text-[11px]"
                          >
                            <Download className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggleLegalHold(r)}
                            title="Marcar ou remover guarda legal obrigatória"
                            className={hold ? "cf-btn-primary px-2 py-1 text-[11px]" : "cf-btn-secondary px-2 py-1 text-[11px]"}
                          >
                            Guarda
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
