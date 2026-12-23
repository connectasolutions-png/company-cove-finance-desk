import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  FileText,
  HandCoins,
  MessageCircleQuestion,
  RefreshCw,
  Settings2,
  XCircle,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { useApp } from "@/context/AppContext";
import { useMemberAccess } from "@/hooks/useMemberAccess";
import {
  advancedApi,
  type PortalRequestAdminRow,
  type PortalRequestSettings,
} from "@/services/advanced";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR, parseCurrencyToCents } from "@/utils/validators";

const KIND_LABEL: Record<string, string> = {
  discount: "Desconto",
  installment: "Parcelamento",
  due_date_change: "Alteração de vencimento",
  agreement: "Proposta de acordo",
};

const STATUS_LABEL: Record<string, string> = {
  received: "Recebida",
  in_review: "Em análise",
  needs_info: "Aguarda informação",
  approved: "Aprovada",
  rejected: "Recusada",
  cancelled: "Cancelada",
};

const STATUS_FILTERS: Array<{ key: string; label: string }> = [
  { key: "", label: "Todas" },
  { key: "received", label: "Recebidas" },
  { key: "in_review", label: "Em análise" },
  { key: "needs_info", label: "Aguardando cliente" },
  { key: "approved", label: "Aprovadas" },
  { key: "rejected", label: "Recusadas" },
];

function statusColor(status: string): string {
  if (status === "approved") return "var(--good)";
  if (status === "rejected") return "var(--bad)";
  if (status === "needs_info") return "var(--warn)";
  return "var(--info)";
}

export const PortalRequestsAdminPanel: React.FC = () => {
  const { notify } = useApp();
  const { can } = useMemberAccess();
  const canEdit = can("charges", "edit");
  const canApprove = can("charges", "approve");

  const [requests, setRequests] = useState<PortalRequestAdminRow[]>([]);
  const [settings, setSettings] = useState<PortalRequestSettings | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [detail, setDetail] = useState<{
    request: PortalRequestAdminRow;
    history: Array<Record<string, unknown>>;
    client: Record<string, unknown> | null;
    charge: Record<string, unknown> | null;
    attachment_url: string;
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [decision, setDecision] = useState<"approve" | "reject" | "info" | null>(null);
  const [discountInput, setDiscountInput] = useState("");
  const [installments, setInstallments] = useState(1);
  const [firstDue, setFirstDue] = useState("");
  const [reason, setReason] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await advancedApi.portalRequests.list({ status: statusFilter || undefined });
      setRequests(res.requests);
      setSettings(res.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar as solicitações.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const base: Record<string, number> = { "": requests.length };
    for (const r of requests) base[r.status] = (base[r.status] ?? 0) + 1;
    return base;
  }, [requests]);

  async function openDetail(requestId: string) {
    setDetailLoading(true);
    setDecision(null);
    try {
      const res = await advancedApi.portalRequests.detail(requestId);
      setDetail(res);
      const r = res.request;
      setDiscountInput((r.decided_discount_cents || r.requested_discount_cents || 0) > 0
        ? (Number(r.decided_discount_cents || r.requested_discount_cents) / 100).toFixed(2).replace(".", ",")
        : "");
      setInstallments(r.decided_installments || r.requested_installments || 1);
      setFirstDue(r.decided_first_due_date || r.requested_due_date || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
      setReason("");
      setInfoMessage("");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao abrir a solicitação.", "bad");
    } finally {
      setDetailLoading(false);
    }
  }

  async function runAction(fn: () => Promise<unknown>, successMessage: string) {
    setSaving(true);
    try {
      await fn();
      notify(successMessage, "good");
      setDecision(null);
      await load();
      if (detail) await openDetail(detail.request.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível concluir a ação.", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function saveSettings() {
    if (!settings) return;
    setSaving(true);
    try {
      const saved = await advancedApi.portalRequests.saveSettings(settings);
      setSettings(saved);
      notify("Regras de autoatendimento salvas.", "good");
      setShowSettings(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar as regras.", "bad");
    } finally {
      setSaving(false);
    }
  }

  const openStatuses = ["received", "in_review", "needs_info"];
  const detailRequest = detail?.request ?? null;
  const detailOpen = detailRequest ? openStatuses.includes(detailRequest.status) : false;
  const chargeStatus = String(detail?.charge?.["status"] ?? "");
  const chargeBlocked = chargeStatus === "paid" || chargeStatus === "cancelled" || chargeStatus === "refunded";
  const openCents = detailRequest ? detailRequest.open_amount_cents : 0;
  const discountCents = Math.max(0, parseCurrencyToCents(discountInput) || 0);
  const finalCents = Math.max(0, openCents - discountCents);

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="cf-eyebrow">Portal do cliente</p>
          <h2 className="font-display text-lg font-bold">Solicitações de desconto, parcelamento e acordos</h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--ink-2)" }}>
            Aprovar, recusar ou pedir informações. A fatura só muda depois da aprovação e a decisão fica registrada
            em histórico imutável.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            disabled={!canEdit}
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Regras do portal
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.key || "all"}
            type="button"
            onClick={() => setStatusFilter(f.key)}
            className={`${statusFilter === f.key ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-1.5 text-xs`}
          >
            {f.label}
            {f.key === "" ? ` (${requests.length})` : counts[f.key] ? ` (${counts[f.key]})` : ""}
          </button>
        ))}
      </div>

      {error ? (
        <p className="rounded-lg p-3 text-sm" style={{ backgroundColor: "var(--bad-soft)", color: "var(--bad)" }}>
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="cf-card p-6 h-48 animate-pulse" />
      ) : requests.length === 0 ? (
        <div className="cf-card p-8 text-center space-y-1">
          <HandCoins className="w-6 h-6 mx-auto" style={{ color: "var(--ink-3)" }} />
          <p className="text-sm font-semibold">Nenhuma solicitação neste filtro</p>
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            As solicitações feitas pelos clientes no Portal do Cliente aparecem aqui.
          </p>
        </div>
      ) : (
        <div className="cf-card overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr style={{ color: "var(--ink-3)" }}>
                <th className="p-3">Cliente</th>
                <th className="p-3">Fatura</th>
                <th className="p-3">Tipo</th>
                <th className="p-3">Pedido</th>
                <th className="p-3">Situação</th>
                <th className="p-3">Recebida</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="p-3">
                    <p className="font-semibold">{r.client?.name ?? "Cliente"}</p>
                    <p style={{ color: "var(--ink-3)" }}>{r.client?.phone_sanitized ?? r.client?.email ?? ""}</p>
                  </td>
                  <td className="p-3">
                    <p className="font-mono-num">#{r.charge?.charge_code ?? "—"}</p>
                    <p style={{ color: "var(--ink-3)" }}>{r.charge?.title ?? ""}</p>
                  </td>
                  <td className="p-3">{KIND_LABEL[r.kind] ?? r.kind}</td>
                  <td className="p-3 font-mono-num">
                    {r.requested_discount_cents > 0 ? `-${formatCurrencyBRL(r.requested_discount_cents)}` : ""}
                    {r.requested_installments > 1 ? ` ${r.requested_installments}x` : ""}
                    {r.requested_due_date ? ` ${formatDateBR(r.requested_due_date)}` : ""}
                    {r.requested_discount_cents === 0 && r.requested_installments <= 1 && !r.requested_due_date
                      ? formatCurrencyBRL(r.open_amount_cents)
                      : ""}
                  </td>
                  <td className="p-3">
                    <span
                      className="font-semibold px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: "var(--card-3)", color: statusColor(r.status) }}
                    >
                      {STATUS_LABEL[r.status] ?? r.status}
                    </span>
                  </td>
                  <td className="p-3 font-mono-num">{formatDateBR(r.created_at.slice(0, 10))}</td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => void openDetail(r.id)}
                      className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      Analisar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(detail) || detailLoading}
        onClose={() => setDetail(null)}
        title={detailRequest ? `${KIND_LABEL[detailRequest.kind] ?? detailRequest.kind} · ${detail?.client?.["name"] ?? "Cliente"}` : "Solicitação"}
        subtitle={
          detailRequest
            ? `Fatura #${detail?.charge?.["charge_code"] ?? ""} · aberta em ${formatDateTimeBR(detailRequest.created_at)}`
            : undefined
        }
        size="xl"
      >
        {detailLoading || !detail || !detailRequest ? (
          <div className="h-40 animate-pulse rounded-lg" style={{ backgroundColor: "var(--card-2)" }} />
        ) : (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-lg p-2.5" style={{ backgroundColor: "var(--card-2)" }}>
                <p style={{ color: "var(--ink-3)" }}>Valor original</p>
                <p className="font-mono-num font-bold">{formatCurrencyBRL(detailRequest.original_amount_cents)}</p>
              </div>
              <div className="rounded-lg p-2.5" style={{ backgroundColor: "var(--card-2)" }}>
                <p style={{ color: "var(--ink-3)" }}>Em aberto</p>
                <p className="font-mono-num font-bold">{formatCurrencyBRL(detailRequest.open_amount_cents)}</p>
              </div>
              <div className="rounded-lg p-2.5" style={{ backgroundColor: "var(--card-2)" }}>
                <p style={{ color: "var(--ink-3)" }}>Situação da fatura</p>
                <p className="font-bold">{chargeStatus || "—"}</p>
              </div>
              <div className="rounded-lg p-2.5" style={{ backgroundColor: "var(--card-2)" }}>
                <p style={{ color: "var(--ink-3)" }}>Situação da solicitação</p>
                <p className="font-bold" style={{ color: statusColor(detailRequest.status) }}>
                  {STATUS_LABEL[detailRequest.status] ?? detailRequest.status}
                </p>
              </div>
            </div>

            <div className="rounded-lg p-3 space-y-1 text-xs" style={{ backgroundColor: "var(--card-2)" }}>
              <p>
                <strong>Cliente:</strong> {String(detail.client?.["name"] ?? "")} ·{" "}
                {String(detail.client?.["email"] ?? "")} · {String(detail.client?.["phone_sanitized"] ?? "")}
              </p>
              <p>
                <strong>Pedido:</strong>{" "}
                {detailRequest.requested_discount_cents > 0
                  ? `desconto de ${formatCurrencyBRL(detailRequest.requested_discount_cents)} · `
                  : ""}
                {detailRequest.requested_installments > 1 ? `${detailRequest.requested_installments} parcelas · ` : ""}
                {detailRequest.requested_due_date
                  ? `novo vencimento ${formatDateBR(detailRequest.requested_due_date)} · `
                  : ""}
                valor pretendido {formatCurrencyBRL(detailRequest.requested_total_cents)}
              </p>
              <p>
                <strong>Justificativa:</strong> {detailRequest.justification}
              </p>
              {detailRequest.payment_proposal ? (
                <p>
                  <strong>Proposta:</strong> {detailRequest.payment_proposal}
                </p>
              ) : null}
              {detail.attachment_url ? (
                <a
                  href={detail.attachment_url}
                  target="_blank"
                  rel="noreferrer"
                  className="underline inline-flex items-center gap-1"
                >
                  <FileText className="w-3 h-3" />
                  Ver anexo {detailRequest.attachment_name}
                </a>
              ) : null}
            </div>

            {detailRequest.status === "approved" ? (
              <div className="rounded-lg p-3 text-xs" style={{ backgroundColor: "var(--good-soft)", color: "var(--good)" }}>
                Aprovada em {formatDateTimeBR(String(detailRequest.decided_at ?? ""))} · valor final{" "}
                {formatCurrencyBRL(detailRequest.decided_final_cents)} · desconto{" "}
                {formatCurrencyBRL(detailRequest.decided_discount_cents)} ·{" "}
                {detailRequest.decided_installments > 1
                  ? `${detailRequest.decided_installments}x a partir de ${formatDateBR(String(detailRequest.decided_first_due_date ?? ""))}`
                  : `vencimento ${formatDateBR(String(detailRequest.decided_first_due_date ?? ""))}`}
                {detailRequest.decision_reason ? ` · ${detailRequest.decision_reason}` : ""}
              </div>
            ) : null}
            {detailRequest.status === "rejected" ? (
              <div className="rounded-lg p-3 text-xs" style={{ backgroundColor: "var(--bad-soft)", color: "var(--bad)" }}>
                Recusada em {formatDateTimeBR(String(detailRequest.decided_at ?? ""))} · {detailRequest.decision_reason}
              </div>
            ) : null}

            {detailOpen && chargeBlocked ? (
              <p className="rounded-lg p-3 text-xs" style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}>
                A fatura está {chargeStatus === "paid" ? "paga" : "cancelada"}. A solicitação não pode ser aprovada —
                recuse ou registre a decisão.
              </p>
            ) : null}

            {detailOpen && !chargeBlocked && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {detailRequest.status === "received" && canEdit && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void runAction(
                          () => advancedApi.portalRequests.startReview(detailRequest.id),
                          "Solicitação marcada como em análise.",
                        )
                      }
                      className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Iniciar análise
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setDecision(decision === "info" ? null : "info")}
                      className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                    >
                      <MessageCircleQuestion className="w-3.5 h-3.5" />
                      Pedir informação
                    </button>
                  )}
                  {canApprove && (
                    <>
                      <button
                        type="button"
                        onClick={() => setDecision(decision === "approve" ? null : "approve")}
                        className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Aprovar
                      </button>
                      <button
                        type="button"
                        onClick={() => setDecision(decision === "reject" ? null : "reject")}
                        className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                        style={{ color: "var(--bad)" }}
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Recusar
                      </button>
                    </>
                  )}
                </div>

                {decision === "info" && (
                  <div className="rounded-lg p-3 space-y-2" style={{ backgroundColor: "var(--card-2)" }}>
                    <textarea
                      value={infoMessage}
                      onChange={(e) => setInfoMessage(e.target.value)}
                      className="cf-input w-full px-3 py-2 text-xs min-h-[70px]"
                      placeholder="O que o cliente precisa enviar ou esclarecer?"
                    />
                    <button
                      type="button"
                      disabled={saving || infoMessage.trim().length < 5}
                      onClick={() =>
                        void runAction(
                          () => advancedApi.portalRequests.requestInfo(detailRequest.id, infoMessage.trim()),
                          "Informação solicitada ao cliente.",
                        )
                      }
                      className="cf-btn-primary px-3 py-1.5 text-xs disabled:opacity-50"
                    >
                      Enviar pedido de informação
                    </button>
                  </div>
                )}

                {decision === "reject" && (
                  <div className="rounded-lg p-3 space-y-2" style={{ backgroundColor: "var(--card-2)" }}>
                    <input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      className="cf-input w-full px-3 py-2 text-xs"
                      placeholder="Motivo da recusa (será informado ao cliente)"
                    />
                    <button
                      type="button"
                      disabled={saving || reason.trim().length < 5}
                      onClick={() =>
                        void runAction(
                          () => advancedApi.portalRequests.reject(detailRequest.id, reason.trim()),
                          "Solicitação recusada.",
                        )
                      }
                      className="cf-btn-primary px-3 py-1.5 text-xs disabled:opacity-50"
                    >
                      Confirmar recusa
                    </button>
                  </div>
                )}

                {decision === "approve" && (
                  <div className="rounded-lg p-3 space-y-3" style={{ backgroundColor: "var(--card-2)" }}>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <label className="space-y-1">
                        <span>Desconto aprovado (R$)</span>
                        <input
                          value={discountInput}
                          onChange={(e) => setDiscountInput(e.target.value)}
                          inputMode="decimal"
                          disabled={detailRequest.kind === "installment" || detailRequest.kind === "due_date_change"}
                          className="cf-input w-full px-3 py-1.5 font-mono-num disabled:opacity-50"
                          placeholder="0,00"
                        />
                      </label>
                      <label className="space-y-1">
                        <span>Parcelas</span>
                        <input
                          type="number"
                          min={1}
                          max={24}
                          value={installments}
                          onChange={(e) => setInstallments(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
                          disabled={detailRequest.kind === "discount" || detailRequest.kind === "due_date_change"}
                          className="cf-input w-full px-3 py-1.5 font-mono-num disabled:opacity-50"
                        />
                      </label>
                      <label className="space-y-1">
                        <span>1º vencimento</span>
                        <input
                          type="date"
                          value={firstDue}
                          min={new Date().toISOString().slice(0, 10)}
                          onChange={(e) => setFirstDue(e.target.value)}
                          className="cf-input w-full px-3 py-1.5"
                        />
                      </label>
                    </div>
                    <p className="text-xs" style={{ color: "var(--ink-2)" }}>
                      Valor final: <strong className="font-mono-num">{formatCurrencyBRL(finalCents)}</strong>
                      {installments > 1
                        ? ` · ${installments}x de ${formatCurrencyBRL(Math.floor(finalCents / installments))}`
                        : ""}
                      {discountCents > openCents ? " · desconto maior que o saldo em aberto" : ""}
                    </p>
                    <input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      className="cf-input w-full px-3 py-2 text-xs"
                      placeholder="Justificativa da aprovação (obrigatória, registrada no histórico)"
                    />
                    <button
                      type="button"
                      disabled={
                        saving ||
                        discountCents > openCents ||
                        finalCents < 100 ||
                        !firstDue ||
                        reason.trim().length < 5
                      }
                      onClick={() =>
                        void runAction(
                          () =>
                            advancedApi.portalRequests.approve({
                              request_id: detailRequest.id,
                              discount_cents: discountCents,
                              installments,
                              first_due_date: firstDue,
                              reason: reason.trim(),
                            }),
                          "Solicitação aprovada e condição aplicada à fatura.",
                        )
                      }
                      className="cf-btn-primary px-3 py-1.5 text-xs disabled:opacity-50"
                    >
                      Confirmar aprovação
                    </button>
                    <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                      Ao aprovar, a fatura original passa a valer o valor final e o novo vencimento; parcelas
                      adicionais são criadas como cobranças próprias. O PIX anterior é invalidado para que o cliente
                      gere um novo com o valor aprovado.
                    </p>
                  </div>
                )}
              </div>
            )}

            <div>
              <h3 className="font-display font-bold text-sm mb-1.5">Histórico da solicitação</h3>
              <ul className="space-y-1.5">
                {detail.history.map((h) => (
                  <li
                    key={String(h["id"])}
                    className="rounded-lg p-2.5 text-xs"
                    style={{ backgroundColor: "var(--card-2)" }}
                  >
                    <p className="font-semibold">
                      {String(h["action"])} · {String(h["actor_type"])}
                      {h["actor_name"] ? ` (${String(h["actor_name"])})` : ""}
                    </p>
                    <p style={{ color: "var(--ink-3)" }}>{formatDateTimeBR(String(h["created_at"] ?? ""))}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={showSettings && Boolean(settings)}
        onClose={() => setShowSettings(false)}
        title="Regras de autoatendimento do portal"
        subtitle="Definem o que o cliente pode solicitar e os limites aceitos."
        size="lg"
      >
        {settings ? (
          <div className="space-y-3 text-sm">
            <label className="flex items-center justify-between gap-3 rounded-lg p-3" style={{ backgroundColor: "var(--card-2)" }}>
              <span>Aceitar solicitação de desconto</span>
              <input
                type="checkbox"
                checked={settings.allow_discount_requests}
                onChange={(e) => setSettings({ ...settings, allow_discount_requests: e.target.checked })}
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span>Desconto máximo permitido (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={settings.max_discount_pct}
                onChange={(e) =>
                  setSettings({ ...settings, max_discount_pct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                }
                className="cf-input w-full px-3 py-1.5 font-mono-num"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg p-3" style={{ backgroundColor: "var(--card-2)" }}>
              <span>Aceitar parcelamento</span>
              <input
                type="checkbox"
                checked={settings.allow_installments}
                onChange={(e) => setSettings({ ...settings, allow_installments: e.target.checked })}
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span>Máximo de parcelas</span>
              <input
                type="number"
                min={1}
                max={24}
                value={settings.max_installments}
                onChange={(e) =>
                  setSettings({ ...settings, max_installments: Math.max(1, Math.min(24, Number(e.target.value) || 1)) })
                }
                className="cf-input w-full px-3 py-1.5 font-mono-num"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg p-3" style={{ backgroundColor: "var(--card-2)" }}>
              <span>Aceitar alteração de vencimento</span>
              <input
                type="checkbox"
                checked={settings.allow_due_date_change}
                onChange={(e) => setSettings({ ...settings, allow_due_date_change: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg p-3" style={{ backgroundColor: "var(--card-2)" }}>
              <span>Aceitar proposta de acordo</span>
              <input
                type="checkbox"
                checked={settings.allow_agreement}
                onChange={(e) => setSettings({ ...settings, allow_agreement: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-lg p-3" style={{ backgroundColor: "var(--card-2)" }}>
              <span>Aceitar anexo nas solicitações</span>
              <input
                type="checkbox"
                checked={settings.allow_attachment}
                onChange={(e) => setSettings({ ...settings, allow_attachment: e.target.checked })}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowSettings(false)} className="cf-btn-secondary px-3 py-2 text-xs">
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveSettings()}
                className="cf-btn-primary px-4 py-2 text-xs disabled:opacity-50"
              >
                {saving ? "Salvando..." : "Salvar regras"}
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};
