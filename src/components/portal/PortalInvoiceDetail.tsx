import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  FileText,
  HandCoins,
  QrCode,
  RefreshCw,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import {
  generatePortalPix,
  verifyPortalPix,
  type PortalRequest,
  type PortalSettings,
} from "@/services/collection";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR } from "@/utils/validators";
import { computeChargeAmounts } from "@/utils/chargeCalc";
import { PortalRequestForm, type PortalRequestKind } from "./PortalRequestForm";

const STATUS_LABEL: Record<string, string> = {
  pending: "Em aberto",
  overdue: "Vencida",
  paid: "Paga",
  cancelled: "Cancelada",
  refunded: "Estornada",
};

const KIND_LABEL: Record<string, string> = {
  discount: "Desconto",
  installment: "Parcelamento",
  due_date_change: "Alteração de vencimento",
  agreement: "Proposta de acordo",
};

const REQUEST_STATUS_LABEL: Record<string, string> = {
  received: "Recebida",
  in_review: "Em análise",
  needs_info: "Aguarda informação",
  approved: "Aprovada",
  rejected: "Recusada",
  cancelled: "Cancelada",
};

export function chargeStatusLabel(ch: Record<string, unknown>, todayIso: string): string {
  const status = String(ch["status"] ?? "pending");
  if (status === "pending" && String(ch["due_date"] ?? "").slice(0, 10) < todayIso) return "Vencida";
  return STATUS_LABEL[status] ?? status;
}

export function chargeIsOverdue(ch: Record<string, unknown>, todayIso: string): boolean {
  const status = String(ch["status"] ?? "pending");
  return status === "overdue" || (status === "pending" && String(ch["due_date"] ?? "").slice(0, 10) < todayIso);
}

export function chargeOpenCents(ch: Record<string, unknown>): number {
  return Math.max(0, Number(ch["amount_cents"] ?? 0) - Number(ch["paid_amount_cents"] ?? 0));
}

export const PortalInvoiceDetail: React.FC<{
  token: string;
  charge: Record<string, unknown>;
  companyName: string;
  payments: Array<Record<string, unknown>>;
  requests: PortalRequest[];
  settings: PortalSettings | null;
  todayIso: string;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onFeedback: (message: string) => void;
}> = ({ token, charge, companyName, payments, requests, settings, todayIso, onClose, onRefresh, onFeedback }) => {
  const chargeId = String(charge["id"]);
  const status = String(charge["status"] ?? "pending");
  const overdue = chargeIsOverdue(charge, todayIso);
  const amount = Number(charge["amount_cents"] ?? 0);
  const paidAmount = Number(charge["paid_amount_cents"] ?? 0);
  const openCents = chargeOpenCents(charge);
  const isOpen = status === "pending" || status === "overdue";
  const canRequest = isOpen && charge["portal_requests_enabled"] !== false && openCents > 0;

  const [pixCode, setPixCode] = useState(String(charge["pix_qr_code"] ?? ""));
  const [pixBase64, setPixBase64] = useState(String(charge["pix_qr_code_base64"] ?? ""));
  const [ticketUrl, setTicketUrl] = useState(String(charge["pix_ticket_url"] ?? ""));
  const [pixExpiresAt, setPixExpiresAt] = useState(String(charge["pix_expires_at"] ?? ""));
  const [cpf, setCpf] = useState("");
  const [busy, setBusy] = useState<"pix" | "verify" | "upload" | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [requestKind, setRequestKind] = useState<PortalRequestKind | null>(null);

  const chargePayments = useMemo(
    () => payments.filter((p) => String(p["charge_id"] ?? "") === chargeId),
    [payments, chargeId],
  );
  const chargeRequests = useMemo(
    () => requests.filter((r) => r.charge_id === chargeId),
    [requests, chargeId],
  );
  const approvedRequest = chargeRequests.find((r) => r.status === "approved");
  const method = String(charge["payment_method"] ?? "pix");
  // Etapa 21 — encargos (multa/juros) e desconto pontual calculados no servidor.
  const amounts = useMemo(
    () =>
      computeChargeAmounts(
        {
          amount_cents: amount,
          paid_amount_cents: paidAmount,
          due_date: String(charge["due_date"] ?? ""),
          status,
          fine_pct: Number(charge["fine_pct"] ?? 0),
          interest_pct_month: Number(charge["interest_pct_month"] ?? 0),
          discount_pct: Number(charge["discount_pct"] ?? 0),
          discount_until: charge["discount_until"] ? String(charge["discount_until"]) : null,
        },
        todayIso,
      ),
    [amount, paidAmount, charge, status, todayIso],
  );
  const hasAdjustments =
    amounts.fine_cents > 0 || amounts.interest_cents > 0 || amounts.discount_applied;

  async function handleCopy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione o código manualmente.");
    }
  }

  async function handleGeneratePix() {
    setBusy("pix");
    setError(null);
    setNotice(null);
    try {
      const res = await generatePortalPix(token, chargeId, cpf.replace(/\D/g, ""));
      setPixCode(String(res.charge["pix_qr_code"] ?? ""));
      setPixBase64(String(res.charge["pix_qr_code_base64"] ?? ""));
      setTicketUrl(String(res.charge["pix_ticket_url"] ?? ""));
      setPixExpiresAt(String(res.charge["pix_expires_at"] ?? ""));
      setNotice(
        res.reused
          ? "Pix disponível para pagamento. O código foi reaproveitado da geração anterior."
          : "Pix gerado! Pague pelo QR Code ou pelo código copia e cola.",
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível gerar o Pix.");
    } finally {
      setBusy(null);
    }
  }

  async function handleVerify() {
    setBusy("verify");
    setError(null);
    setNotice(null);
    try {
      const res = await verifyPortalPix(token, chargeId);
      if (res.paid) {
        setNotice("Pagamento confirmado pelo Mercado Pago! Obrigado.");
        onFeedback("Pagamento confirmado! A fatura foi atualizada.");
      } else {
        setNotice(
          `Ainda não identificamos o pagamento (situação no Mercado Pago: ${res.mp_status}). Se você já pagou, aguarde alguns instantes e consulte novamente.`,
        );
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível consultar o pagamento.");
    } finally {
      setBusy(null);
    }
  }

  async function handleUpload(file: File | null) {
    if (!file) return;
    setBusy("upload");
    setError(null);
    setNotice(null);
    try {
      const { uploadPortalReceipt } = await import("@/services/collection");
      const res = await uploadPortalReceipt(token, chargeId, file);
      setNotice(res.message);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao enviar o comprovante.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0,0,0,0.55)" }}
      onClick={onClose}
    >
      <div
        className="cf-card p-5 max-w-2xl w-full space-y-4 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="cf-eyebrow">Fatura #{String(charge["charge_code"] ?? "")}</p>
            <h2 className="font-display text-xl font-bold">{String(charge["title"] ?? "Cobrança")}</h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-2)" }}>
              {String(charge["description"] || "Sem descrição complementar.")}
            </p>
          </div>
          <button type="button" onClick={onClose} className="cf-btn-secondary px-2.5 py-1 text-xs shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="rounded-lg p-2.5" style={{ backgroundColor: "var(--card-2)" }}>
            <p style={{ color: "var(--ink-3)" }}>Valor</p>
            <p className="font-mono-num font-bold text-sm">{formatCurrencyBRL(amount)}</p>
          </div>
          <div className="rounded-lg p-2.5" style={{ backgroundColor: "var(--card-2)" }}>
            <p style={{ color: "var(--ink-3)" }}>Em aberto</p>
            <p className="font-mono-num font-bold text-sm">{formatCurrencyBRL(openCents)}</p>
          </div>
          <div className="rounded-lg p-2.5" style={{ backgroundColor: "var(--card-2)" }}>
            <p style={{ color: "var(--ink-3)" }}>Vencimento</p>
            <p className="font-mono-num font-bold text-sm">{formatDateBR(String(charge["due_date"] ?? ""))}</p>
          </div>
          <div className="rounded-lg p-2.5" style={{ backgroundColor: "var(--card-2)" }}>
            <p style={{ color: "var(--ink-3)" }}>Situação</p>
            <p
              className="font-bold text-sm"
              style={{
                color:
                  status === "paid"
                    ? "var(--good)"
                    : overdue
                      ? "var(--bad)"
                      : status === "cancelled"
                        ? "var(--ink-3)"
                        : "var(--warn)",
              }}
            >
              {chargeStatusLabel(charge, todayIso)}
            </p>
          </div>
        </div>

        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          Empresa responsável: <strong>{companyName}</strong>
          {paidAmount > 0 && paidAmount < amount
            ? ` · pagamento parcial de ${formatCurrencyBRL(paidAmount)} já registrado`
            : ""}
          {Number(charge["approved_discount_cents"] ?? 0) > 0
            ? ` · desconto aprovado de ${formatCurrencyBRL(Number(charge["approved_discount_cents"]))}`
            : ""}
        </p>

        {isOpen && hasAdjustments ? (
          <div
            className="rounded-lg p-3 text-xs space-y-1"
            style={{ backgroundColor: "var(--card-2)" }}
          >
            <p className="font-semibold">Valores atualizados desta fatura</p>
            {amounts.fine_cents > 0 ? (
              <p style={{ color: "var(--ink-2)" }}>
                Multa por atraso: {formatCurrencyBRL(amounts.fine_cents)}
              </p>
            ) : null}
            {amounts.interest_cents > 0 ? (
              <p style={{ color: "var(--ink-2)" }}>
                Juros de mora ({amounts.days_late} dia(s) em atraso):{" "}
                {formatCurrencyBRL(amounts.interest_cents)}
              </p>
            ) : null}
            {amounts.discount_applied ? (
              <p style={{ color: "var(--good)" }}>
                Desconto pontual até {formatDateBR(String(charge["discount_until"] ?? ""))}: -
                {formatCurrencyBRL(amounts.discount_cents)}
              </p>
            ) : null}
            <p className="font-mono-num font-bold">
              Total para pagamento hoje: {formatCurrencyBRL(amounts.total_due_cents)}
            </p>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              Valores calculados pela empresa conforme as regras da cobrança. O pagamento online desta fatura
              segue o valor original registrado no Mercado Pago.
            </p>
          </div>
        ) : null}

        {approvedRequest ? (
          <div
            className="rounded-lg p-3 text-xs space-y-1"
            style={{ backgroundColor: "var(--good-soft)", color: "var(--good)" }}
          >
            <p className="font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Condição aprovada pela empresa
            </p>
            <p>
              Valor final {formatCurrencyBRL(approvedRequest.decided_final_cents)}
              {approvedRequest.decided_discount_cents > 0
                ? ` · desconto ${formatCurrencyBRL(approvedRequest.decided_discount_cents)}`
                : ""}
              {approvedRequest.decided_installments > 1
                ? ` · ${approvedRequest.decided_installments}x a partir de ${formatDateBR(String(approvedRequest.decided_first_due_date ?? ""))}`
                : ` · vencimento ${formatDateBR(String(approvedRequest.decided_first_due_date ?? ""))}`}
            </p>
            {approvedRequest.decision_reason ? <p>Observação: {approvedRequest.decision_reason}</p> : null}
          </div>
        ) : null}

        {isOpen && (
          <section className="space-y-3 rounded-lg p-3" style={{ backgroundColor: "var(--card-2)" }}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display font-bold text-sm">Pagar esta fatura</h3>
              <span
                className="text-[11px] px-2 py-0.5 rounded-full font-semibold"
                style={{ backgroundColor: "var(--card-3)", color: "var(--ink-2)" }}
              >
                {method === "pix" ? "Pix" : method === "boleto" ? "Boleto" : method === "cartao" ? "Cartão" : method}
              </span>
            </div>

            {paidAmount > 0 ? (
              <p className="text-xs" style={{ color: "var(--warn)" }}>
                Esta fatura possui pagamento parcial. O pagamento online do saldo restante deve ser combinado com a
                empresa.
              </p>
            ) : (
              <>
                {!pixCode && !pixBase64 ? (
                  <div className="space-y-2">
                    <p className="text-xs" style={{ color: "var(--ink-2)" }}>
                      Gere o Pix desta fatura para pagar por QR Code ou copia e cola. O valor é definido pela empresa
                      e confirmado pelo Mercado Pago.
                    </p>
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="text-xs space-y-1">
                        <span>Seu CPF (para o pagador)</span>
                        <input
                          value={cpf}
                          onChange={(e) => setCpf(e.target.value)}
                          inputMode="numeric"
                          placeholder="000.000.000-00"
                          className="cf-input px-3 py-1.5 text-xs font-mono-num w-44"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleGeneratePix()}
                        disabled={busy === "pix"}
                        className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        {busy === "pix" ? "Gerando Pix..." : "Gerar Pix"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pixBase64 ? (
                      <img
                        src={`data:image/png;base64,${pixBase64}`}
                        alt={`QR Code Pix da fatura ${String(charge["charge_code"] ?? "")}`}
                        className="w-52 h-52 mx-auto rounded-lg bg-white p-2"
                      />
                    ) : null}
                    {pixCode ? (
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold" style={{ color: "var(--ink-2)" }}>
                          Pix copia e cola
                        </p>
                        <textarea
                          readOnly
                          value={pixCode}
                          className="cf-input w-full px-3 py-2 text-xs font-mono-num min-h-[76px]"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopy(pixCode)}
                            className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            {copied ? "Copiado!" : "Copiar código Pix"}
                          </button>
                          {ticketUrl ? (
                            <a
                              href={ticketUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              Abrir pagamento
                            </a>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void handleVerify()}
                            disabled={busy === "verify"}
                            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            {busy === "verify" ? "Consultando..." : "Já paguei, verificar"}
                          </button>
                        </div>
                      </div>
                    ) : null}
                    {pixExpiresAt ? (
                      <p className="text-xs flex items-center gap-1" style={{ color: "var(--ink-3)" }}>
                        <Clock className="w-3 h-3" />
                        Expira em {formatDateTimeBR(pixExpiresAt)}
                      </p>
                    ) : null}
                  </div>
                )}

                {ticketUrl && !pixCode ? (
                  <a
                    href={ticketUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    Abrir pagamento (cartão/boleto)
                  </a>
                ) : null}

                <label className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {busy === "upload" ? "Enviando..." : "Enviar comprovante"}
                  <input
                    type="file"
                    className="hidden"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={(e) => void handleUpload(e.target.files?.[0] ?? null)}
                  />
                </label>
                <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                  Abrir a tela, gerar o Pix ou enviar comprovante não confirma o pagamento. A confirmação ocorre
                  somente após identificação pelo Mercado Pago ou conferência da empresa.
                </p>
              </>
            )}
          </section>
        )}

        {canRequest && (
          <section className="space-y-2">
            <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
              <HandCoins className="w-4 h-4" style={{ color: "var(--accent)" }} />
              Precisa de uma condição especial?
            </h3>
            <div className="flex flex-wrap gap-2">
              {settings?.allow_discount_requests !== false && (
                <button
                  type="button"
                  onClick={() => setRequestKind("discount")}
                  className="cf-btn-secondary px-3 py-1.5 text-xs"
                >
                  Solicitar desconto
                </button>
              )}
              {settings?.allow_installments !== false && (
                <button
                  type="button"
                  onClick={() => setRequestKind("installment")}
                  className="cf-btn-secondary px-3 py-1.5 text-xs"
                >
                  Parcelar
                </button>
              )}
              {settings?.allow_due_date_change !== false && (
                <button
                  type="button"
                  onClick={() => setRequestKind("due_date_change")}
                  className="cf-btn-secondary px-3 py-1.5 text-xs"
                >
                  Alterar vencimento
                </button>
              )}
              {settings?.allow_agreement !== false && (
                <button
                  type="button"
                  onClick={() => setRequestKind("agreement")}
                  className="cf-btn-secondary px-3 py-1.5 text-xs"
                >
                  Proposta de acordo
                </button>
              )}
            </div>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              A solicitação não altera a fatura. A empresa analisa e responde pelo portal.
            </p>
          </section>
        )}

        {chargeRequests.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-display font-bold text-sm">Solicitações desta fatura</h3>
            <ul className="space-y-1.5">
              {chargeRequests.map((r) => (
                <li
                  key={r.id}
                  className="rounded-lg p-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                  style={{ backgroundColor: "var(--card-2)" }}
                >
                  <span>
                    {KIND_LABEL[r.kind] ?? r.kind} · {formatDateBR(r.created_at.slice(0, 10))}
                  </span>
                  <span
                    className="font-semibold px-2 py-0.5 rounded-full"
                    style={{
                      backgroundColor: "var(--card-3)",
                      color:
                        r.status === "approved"
                          ? "var(--good)"
                          : r.status === "rejected"
                            ? "var(--bad)"
                            : r.status === "needs_info"
                              ? "var(--warn)"
                              : "var(--info)",
                    }}
                  >
                    {REQUEST_STATUS_LABEL[r.status] ?? r.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {chargePayments.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-display font-bold text-sm">Histórico de pagamentos desta fatura</h3>
            <ul className="space-y-1.5">
              {chargePayments.map((p) => (
                <li
                  key={String(p["id"])}
                  className="rounded-lg p-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                  style={{ backgroundColor: "var(--card-2)" }}
                >
                  <span className="font-mono-num">
                    {formatDateBR(String(p["paid_at"] ?? ""))} · {formatCurrencyBRL(Number(p["amount_cents"] ?? 0))} ·{" "}
                    {String(p["method"] ?? "").toUpperCase()}
                  </span>
                  <span style={{ color: "var(--ink-2)" }}>
                    {String(p["status"]) === "confirmed"
                      ? "Confirmado"
                      : String(p["status"]) === "pending_review"
                        ? "Aguardando conferência"
                        : "Recusado"}
                    {p["receipt_signed_url"] ? (
                      <a
                        href={String(p["receipt_signed_url"])}
                        target="_blank"
                        rel="noreferrer"
                        className="underline ml-2 inline-flex items-center gap-1"
                      >
                        <FileText className="w-3 h-3" />
                        Comprovante
                      </a>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {status === "paid" && String(charge["receipt_signed_url"] ?? charge["receipt_url"] ?? "") && (
          <a
            href={String(charge["receipt_signed_url"] ?? charge["receipt_url"])}
            target="_blank"
            rel="noreferrer"
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Baixar recibo
          </a>
        )}

        {notice ? (
          <p className="rounded-lg p-2.5 text-xs" style={{ backgroundColor: "var(--good-soft)", color: "var(--good)" }}>
            {notice}
          </p>
        ) : null}
        {error ? (
          <p
            className="rounded-lg p-2.5 text-xs flex items-start gap-1.5"
            style={{ backgroundColor: "var(--bad-soft)", color: "var(--bad)" }}
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            {error}
          </p>
        ) : null}

        {requestKind ? (
          <PortalRequestForm
            token={token}
            charge={charge}
            settings={settings}
            existing={requests}
            initialKind={requestKind}
            onClose={() => setRequestKind(null)}
            onCreated={(message) => {
              setRequestKind(null);
              setNotice(message);
              onFeedback(message);
              void onRefresh();
            }}
          />
        ) : null}
      </div>
    </div>
  );
};
