import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type PrivacyPayload } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";

const TYPE_LABEL: Record<string, string> = {
  export: "Exportação de dados",
  correction: "Correção de dados",
  deletion: "Exclusão",
  consent: "Consentimento",
  info: "Informações",
};

const STATUS_LABEL: Record<string, string> = {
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

export const PrivacyPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<PrivacyPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    request_type: "export",
    requester_name: "",
    requester_email: "",
    subject: "",
    details: "",
  });
  const [busy, setBusy] = useState(false);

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

  async function submit() {
    if (form.requester_name.trim().length < 2 || form.subject.trim().length < 3 || form.details.trim().length < 10) {
      notify("Informe nome, assunto e detalhamento da solicitação.", "bad");
      return;
    }
    setBusy(true);
    try {
      await advancedApi.privacy.create(form);
      notify("Solicitação registrada.", "good");
      setForm({ ...form, requester_name: "", requester_email: "", subject: "", details: "" });
      await load();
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
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar solicitação.", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Solicitações registradas" value={String(data?.summary.total ?? 0)} tone="info" />
        <StatCard label="Em aberto" value={String(data?.summary.open ?? 0)} tone={(data?.summary.open ?? 0) > 0 ? "warn" : "good"} />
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
                {TYPE_LABEL[t] ?? t}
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
            className="cf-input px-3 py-2 text-xs"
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
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </div>
        {(data?.requests ?? []).length === 0 ? (
          <EmptyState title="Nenhuma solicitação registrada" hint="Os pedidos de exportação, correção ou exclusão aparecem aqui." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-1.5 pr-3">Data</th>
                  <th className="py-1.5 pr-3">Tipo</th>
                  <th className="py-1.5 pr-3">Solicitante</th>
                  <th className="py-1.5 pr-3">Assunto</th>
                  <th className="py-1.5 pr-3">Situação</th>
                  <th className="py-1.5 pr-3">Ação</th>
                </tr>
              </thead>
              <tbody>
                {(data?.requests ?? []).map((r, idx) => (
                  <tr key={String(r["id"] ?? idx)} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDate(r["created_at"])}</td>
                    <td className="py-1.5 pr-3">{TYPE_LABEL[String(r["request_type"] ?? "")] ?? String(r["request_type"] ?? "—")}</td>
                    <td className="py-1.5 pr-3">{String(r["requester_name"] ?? "—")}</td>
                    <td className="py-1.5 pr-3 max-w-[260px] truncate">{String(r["subject"] ?? "—")}</td>
                    <td className="py-1.5 pr-3">{STATUS_LABEL[String(r["status"] ?? "")] ?? String(r["status"] ?? "—")}</td>
                    <td className="py-1.5 pr-3">
                      <select
                        disabled={busy}
                        value={String(r["status"] ?? "received")}
                        onChange={(e) => void updateStatus(String(r["id"]), e.target.value)}
                        className="cf-input px-2 py-1 text-[11px]"
                      >
                        {(data?.statuses ?? ["received", "in_review", "completed", "rejected"]).map((s) => (
                          <option key={s} value={s}>
                            {STATUS_LABEL[s] ?? s}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
