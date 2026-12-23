import React, { useCallback, useEffect, useState } from "react";
import { LifeBuoy, RefreshCw, RotateCcw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type AutomationRecoveryPayload } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";

const KIND_LABEL: Record<string, string> = {
  pending_payment: "Pagamento pendente",
  expired_link: "Link/PIX expirado",
  rejected_payment: "Pagamento recusado",
  unidentified_pix: "PIX não identificado",
  unconfirmed_charge: "Cobrança sem confirmação",
  webhook_failure: "Webhook com falha",
};

const STATUS_LABEL: Record<string, string> = {
  open: "Aberta",
  in_progress: "Em andamento",
  awaiting_customer: "Aguardando cliente",
  manual_review: "Análise manual",
  resolved: "Resolvida",
  ignored: "Ignorada",
};

const STATUS_TONE: Record<string, string> = {
  open: "var(--warn)",
  in_progress: "var(--info)",
  awaiting_customer: "var(--warn)",
  manual_review: "var(--bad)",
  resolved: "var(--good)",
  ignored: "var(--ink-3)",
};

export const RecoveryPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<AutomationRecoveryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [kindFilter, setKindFilter] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.automation.recovery(statusFilter || undefined, kindFilter || undefined));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar pendências.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify, statusFilter, kindFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function scan() {
    setBusy("scan");
    try {
      const res = await advancedApi.automation.scanRecovery();
      notify(`Varredura concluída: ${res.detected} detectada(s), ${res.created} nova(s), ${res.updated} atualizada(s).`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro na varredura.", "bad");
    } finally {
      setBusy(null);
    }
  }

  async function reprocess(id: string) {
    setBusy(id);
    try {
      const res = await advancedApi.automation.reprocessRecovery(id);
      notify(`Reprocessamento idempotente concluído (status: ${String(res["status"] ?? "atualizado")}).`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao reprocessar.", "bad");
    } finally {
      setBusy(null);
    }
  }

  async function finish(id: string, action: "resolve" | "ignore") {
    setBusy(id);
    try {
      await advancedApi.automation.resolveRecovery(id, action, action === "ignore" ? "Ignorada pelo operador." : "Resolvida manualmente.");
      notify(action === "resolve" ? "Pendência marcada como resolvida." : "Pendência ignorada.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar pendência.", "bad");
    } finally {
      setBusy(null);
    }
  }

  const events = data?.events ?? [];
  const counts = data?.counts ?? {};
  const openCount = events.filter((e) => e.status === "open" || e.status === "in_progress").length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pendências listadas" value={String(events.length)} />
        <StatCard label="Em aberto" value={String(openCount)} tone="warn" />
        <StatCard label="Webhooks com falha" value={String(counts["webhook_failure"] ?? 0)} tone="bad" />
        <StatCard label="PIX não identificado" value={String(counts["unidentified_pix"] ?? 0)} tone="info" />
      </div>

      <div className="cf-card p-4 flex flex-wrap items-center gap-2">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="cf-input px-3 py-1.5 text-xs">
          <option value="">Todos os status</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value)} className="cf-input px-3 py-1.5 text-xs">
          <option value="">Todos os tipos</option>
          {Object.entries(KIND_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => void scan()} disabled={busy === "scan"} className="cf-btn-primary px-3 py-1.5 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${busy === "scan" ? "animate-spin" : ""}`} />
          {busy === "scan" ? "Varrendo..." : "Varrer pendências"}
        </button>
        <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs">
          Atualizar lista
        </button>
      </div>

      {loading ? (
        <p className="text-xs" style={{ color: "var(--ink-3)" }}>Carregando pendências...</p>
      ) : events.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy className="h-6 w-6" />}
          title="Nenhuma pendência registrada"
          hint="Use 'Varrer pendências' para detectar pagamentos pendentes, links expirados, PIX não identificados e webhooks com falha."
        />
      ) : (
        <div className="cf-card p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                <th className="py-2 pr-3">Tipo</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Tentativas</th>
                <th className="py-2 pr-3">Detalhe</th>
                <th className="py-2 pr-3">Ações</th>
              </tr>
            </thead>
            <tbody>
              {events.slice(0, 120).map((e) => (
                <tr key={e.id} className="border-t align-top" style={{ borderColor: "var(--border)" }}>
                  <td className="py-2 pr-3 font-semibold">{KIND_LABEL[e.kind] ?? e.kind}</td>
                  <td className="py-2 pr-3" style={{ color: STATUS_TONE[e.status] ?? "var(--ink-3)" }}>
                    {STATUS_LABEL[e.status] ?? e.status}
                  </td>
                  <td className="py-2 pr-3 font-mono-num">{e.attempts}</td>
                  <td className="py-2 pr-3 max-w-[320px]">
                    <p className="truncate">{e.last_error || e.resolution_note || "—"}</p>
                    <p className="text-[10px] font-mono-num" style={{ color: "var(--ink-3)" }}>
                      {e.dedupe_key}
                    </p>
                  </td>
                  <td className="py-2 pr-3">
                    {e.status !== "resolved" && e.status !== "ignored" ? (
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={busy === e.id}
                          onClick={() => void reprocess(e.id)}
                          className="cf-btn-secondary px-2 py-1 text-[11px]"
                        >
                          <RotateCcw className="h-3 w-3" /> Reprocessar
                        </button>
                        <button
                          type="button"
                          disabled={busy === e.id}
                          onClick={() => void finish(e.id, "resolve")}
                          className="cf-btn-secondary px-2 py-1 text-[11px]"
                        >
                          Resolver
                        </button>
                        <button
                          type="button"
                          disabled={busy === e.id}
                          onClick={() => void finish(e.id, "ignore")}
                          className="cf-btn-secondary px-2 py-1 text-[11px]"
                        >
                          Ignorar
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                        Finalizada
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
