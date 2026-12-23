import React, { useEffect, useState } from "react";
import { Copy, Link2, RefreshCw, ShieldOff } from "lucide-react";
import { Modal } from "./Modal";
import { collectionApi, type ClientHistoryPayload, type PortalLinkInfo } from "@/services/collection";
import type { Client } from "@/types";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR } from "@/utils/validators";

const PERIODICITY_LABEL: Record<string, string> = {
  monthly: "Mensal",
  bimonthly: "Bimestral",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
};

export const ClientHistoryModal: React.FC<{
  client: Client | null;
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string, tone?: "good" | "bad" | "info" | "warn") => void;
}> = ({ client, open, onClose, onNotify }) => {
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<ClientHistoryPayload | null>(null);
  const [portal, setPortal] = useState<PortalLinkInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !client) return;
    let active = true;
    setLoading(true);
    setHistory(null);
    setPortal(null);
    (async () => {
      try {
        const [hist, link] = await Promise.all([
          collectionApi.clientHistory(client.id),
          collectionApi.getPortalLink(client.id).catch(() => null),
        ]);
        if (!active) return;
        setHistory(hist);
        setPortal(link);
      } catch (err) {
        if (active) onNotify(err instanceof Error ? err.message : "Erro ao carregar histórico.", "bad");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [open, client, onNotify]);

  async function handleCopy() {
    if (!portal?.url) return;
    try {
      await navigator.clipboard.writeText(portal.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify("Não foi possível copiar o link.", "warn");
    }
  }

  async function handleRenew() {
    if (!client) return;
    setBusy(true);
    try {
      const link = await collectionApi.renewPortalLink(client.id);
      setPortal(link);
      onNotify("Novo link individual gerado. O link anterior foi revogado.", "good");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao renovar link.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke() {
    if (!client) return;
    setBusy(true);
    try {
      await collectionApi.revokePortalLink(client.id);
      setPortal(null);
      onNotify("Link do portal revogado.", "info");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao revogar link.", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={client ? `Histórico · ${client.name}` : "Histórico do cliente"}
      subtitle="Contratos, cobranças, pagamentos, mensagens e link individual do portal"
      size="lg"
    >
      {loading ? (
        <div className="space-y-3">
          <div className="h-20 rounded-lg animate-pulse" style={{ backgroundColor: "var(--card-3)" }} />
          <div className="h-40 rounded-lg animate-pulse" style={{ backgroundColor: "var(--card-3)" }} />
        </div>
      ) : (
        <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
          {/* Link individual do portal */}
          <section className="rounded-xl p-3.5 space-y-2" style={{ backgroundColor: "var(--card-2)", border: "1px solid var(--line)" }}>
            <p className="cf-eyebrow flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />
              Link individual do portal
            </p>
            {portal ? (
              <>
                <p className="text-xs font-mono-num break-all" style={{ color: "var(--ink-2)" }}>
                  {portal.url}
                </p>
                <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                  Válido até {formatDateTimeBR(portal.expiresAt)} · incluído automaticamente nas mensagens de cobrança.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copied ? "Copiado!" : "Copiar link"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRenew()}
                    disabled={busy}
                    className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Renovar link
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRevoke()}
                    disabled={busy}
                    className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                    style={{ color: "var(--bad)" }}
                  >
                    <ShieldOff className="w-3.5 h-3.5" />
                    Revogar
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                  Nenhum link ativo. Gere um novo link individual seguro.
                </p>
                <button
                  type="button"
                  onClick={() => void handleRenew()}
                  disabled={busy}
                  className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Gerar link
                </button>
              </div>
            )}
          </section>

          {/* Contratos */}
          <section>
            <p className="cf-eyebrow mb-2">Contratos ({history?.contracts.length ?? 0})</p>
            {(history?.contracts.length ?? 0) === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Nenhum contrato cadastrado.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {history?.contracts.map((c) => (
                  <li key={c.id} className="rounded-lg p-2.5 text-xs flex justify-between gap-2" style={{ backgroundColor: "var(--card-3)" }}>
                    <span>
                      <strong>{c.name}</strong> · {PERIODICITY_LABEL[c.periodicity] ?? c.periodicity} · {c.status}
                    </span>
                    <span className="font-mono-num font-semibold">{formatCurrencyBRL(c.amount_cents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Cobranças */}
          <section>
            <p className="cf-eyebrow mb-2">Cobranças ({history?.charges.length ?? 0})</p>
            {(history?.charges.length ?? 0) === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Nenhuma cobrança registrada.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                      <th className="pb-1.5 pr-2">Cobrança</th>
                      <th className="pb-1.5 pr-2">Vencimento</th>
                      <th className="pb-1.5 pr-2 text-right">Valor</th>
                      <th className="pb-1.5">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history?.charges.map((ch) => (
                      <tr key={String(ch["id"])} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-1.5 pr-2">
                          {String(ch["title"])} <span className="font-mono-num">#{String(ch["charge_code"])}</span>
                        </td>
                        <td className="py-1.5 pr-2 font-mono-num">{formatDateBR(String(ch["due_date"] ?? ""))}</td>
                        <td className="py-1.5 pr-2 text-right font-mono-num font-semibold">
                          {formatCurrencyBRL(Number(ch["amount_cents"] ?? 0))}
                        </td>
                        <td className="py-1.5">{String(ch["status"])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Pagamentos */}
          <section>
            <p className="cf-eyebrow mb-2">Pagamentos ({history?.payments.length ?? 0})</p>
            {(history?.payments.length ?? 0) === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Nenhum pagamento registrado.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {history?.payments.map((p) => (
                  <li key={p.id} className="rounded-lg p-2.5 text-xs flex justify-between gap-2" style={{ backgroundColor: "var(--card-3)" }}>
                    <span>
                      {formatDateBR(p.paid_at)} · {p.method.toUpperCase()} · {p.status === "confirmed" ? "Confirmado" : p.status === "pending_review" ? "Aguardando conferência" : "Recusado"}
                    </span>
                    <span className="font-mono-num font-semibold">{formatCurrencyBRL(p.amount_cents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Acordos / negociações — Etapa 20 */}
          <section>
            <p className="cf-eyebrow mb-2">Acordos ({history?.negotiations?.length ?? 0})</p>
            {(history?.negotiations?.length ?? 0) === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Nenhum acordo registrado.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {history?.negotiations?.map((n) => (
                  <li key={String(n["id"])} className="rounded-lg p-2.5 text-xs flex justify-between gap-2" style={{ backgroundColor: "var(--card-3)" }}>
                    <span>
                      {String(n["status"])} · {Number(n["installments"] ?? 1)}x · desconto {Number(n["discount_pct"] ?? 0)}%
                      {n["first_due_date"] ? ` · 1º venc. ${formatDateBR(String(n["first_due_date"]))}` : ""}
                    </span>
                    <span className="font-mono-num font-semibold">
                      {formatCurrencyBRL(Number(n["negotiated_total_cents"] ?? 0))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Observações e anexo privado — Etapa 20 */}
          {(history?.client?.notes || history?.client?.document_url) ? (
            <section className="rounded-xl p-3.5 space-y-2" style={{ backgroundColor: "var(--card-2)", border: "1px solid var(--line)" }}>
              <p className="cf-eyebrow">Observações e anexo</p>
              {history?.client?.notes ? (
                <p className="text-xs whitespace-pre-wrap" style={{ color: "var(--ink-2)" }}>
                  {history.client.notes}
                </p>
              ) : null}
              {history?.client?.document_url ? (
                <a
                  href={history.client.document_url}
                  target="_blank"
                  rel="noreferrer"
                  className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  Abrir anexo privado
                </a>
              ) : null}
            </section>
          ) : null}

          {/* Mensagens */}
          <section>
            <p className="cf-eyebrow mb-2">Mensagens ({history?.messages.length ?? 0})</p>
            {(history?.messages.length ?? 0) === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                Nenhuma mensagem enviada.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {history?.messages.slice(0, 12).map((m) => (
                  <li key={String(m["id"])} className="rounded-lg p-2.5 text-xs" style={{ backgroundColor: "var(--card-3)" }}>
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold">{String(m["event_type"])}</span>
                      <span style={{ color: String(m["status"]) === "sent" ? "var(--good)" : "var(--bad)" }}>
                        {String(m["status"])} · {formatDateTimeBR(String(m["created_at"] ?? ""))}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2" style={{ color: "var(--ink-2)" }}>
                      {String(m["message"] ?? "")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
};
