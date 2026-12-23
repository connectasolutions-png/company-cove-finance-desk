import React, { useMemo, useState } from "react";
import { Paperclip, Send, X } from "lucide-react";
import {
  createPortalRequest,
  uploadPortalRequestAttachment,
  type PortalRequest,
  type PortalSettings,
} from "@/services/collection";
import { formatCurrencyBRL, formatDateBR, parseCurrencyToCents } from "@/utils/validators";

export type PortalRequestKind = "discount" | "installment" | "due_date_change" | "agreement";

const KIND_LABEL: Record<PortalRequestKind, string> = {
  discount: "Solicitar desconto",
  installment: "Solicitar parcelamento",
  due_date_change: "Alterar vencimento",
  agreement: "Proposta de acordo",
};

export const PortalRequestForm: React.FC<{
  token: string;
  charge: Record<string, unknown>;
  settings: PortalSettings | null;
  existing: PortalRequest[];
  initialKind?: PortalRequestKind;
  onClose: () => void;
  onCreated: (message: string) => void;
}> = ({ token, charge, settings, existing, initialKind = "discount", onClose, onCreated }) => {
  const chargeId = String(charge["id"]);
  const amount = Number(charge["amount_cents"] ?? 0);
  const paid = Number(charge["paid_amount_cents"] ?? 0);
  const openCents = Math.max(0, amount - paid);
  const maxPct = settings?.max_discount_pct ?? 30;
  const maxDiscountCents = Math.floor((openCents * maxPct) / 100);
  const maxInstallments = settings?.max_installments ?? 12;

  const availableKinds = useMemo(() => {
    const list: PortalRequestKind[] = [];
    if (settings?.allow_discount_requests !== false) list.push("discount");
    if (settings?.allow_installments !== false) list.push("installment");
    if (settings?.allow_due_date_change !== false) list.push("due_date_change");
    if (settings?.allow_agreement !== false) list.push("agreement");
    return list;
  }, [settings]);

  const [kind, setKind] = useState<PortalRequestKind>(
    availableKinds.includes(initialKind) ? initialKind : (availableKinds[0] ?? "discount"),
  );
  const [discountInput, setDiscountInput] = useState("");
  const [installments, setInstallments] = useState(2);
  const [dueDate, setDueDate] = useState("");
  const [justification, setJustification] = useState("");
  const [proposal, setProposal] = useState("");
  const [attachment, setAttachment] = useState<{ path: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const discountCents = useMemo(() => {
    const parsed = parseCurrencyToCents(discountInput);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }, [discountInput]);

  const finalCents = Math.max(0, openCents - (kind === "discount" || kind === "agreement" ? discountCents : 0));
  const installmentValue = installments > 0 ? Math.floor(finalCents / installments) : finalCents;

  const pendingSameKind = existing.find(
    (r) => r.charge_id === chargeId && r.kind === kind && ["received", "in_review", "needs_info"].includes(r.status),
  );

  async function handleFile(file: File | null) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const res = await uploadPortalRequestAttachment(token, file);
      setAttachment({ path: res.path, name: res.name });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao enviar o anexo.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (justification.trim().length < 10) {
      setError("Descreva a justificativa com pelo menos 10 caracteres.");
      return;
    }
    if ((kind === "discount" || kind === "agreement") && discountCents > maxDiscountCents) {
      setError(
        `O desconto máximo permitido pela empresa é de ${maxPct}% (${formatCurrencyBRL(maxDiscountCents)}).`,
      );
      return;
    }
    if ((kind === "due_date_change" || kind === "agreement") && !dueDate) {
      setError("Informe a nova data de vencimento desejada.");
      return;
    }
    setSending(true);
    try {
      const res = await createPortalRequest(token, {
        charge_id: chargeId,
        kind,
        requested_discount_cents: kind === "discount" || kind === "agreement" ? discountCents : 0,
        requested_installments: kind === "installment" || kind === "agreement" ? installments : 1,
        requested_due_date: kind === "due_date_change" || kind === "agreement" ? dueDate : "",
        justification: justification.trim(),
        payment_proposal: proposal.trim(),
        attachment_path: attachment?.path ?? "",
        attachment_name: attachment?.name ?? "",
      });
      onCreated(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível registrar a solicitação.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0,0,0,0.55)" }}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="cf-card p-5 max-w-lg w-full space-y-4 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="cf-eyebrow">Autoatendimento</p>
            <h2 className="font-display text-lg font-bold">Solicitação sobre a fatura</h2>
            <p className="text-xs font-mono-num" style={{ color: "var(--ink-3)" }}>
              #{String(charge["charge_code"] ?? "")} · {String(charge["title"] ?? "")} · em aberto{" "}
              {formatCurrencyBRL(openCents)}
            </p>
          </div>
          <button type="button" onClick={onClose} className="cf-btn-secondary px-2.5 py-1 text-xs">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg p-2.5" style={{ backgroundColor: "var(--card-2)" }}>
            <p style={{ color: "var(--ink-3)" }}>Valor original</p>
            <p className="font-mono-num font-bold text-sm">{formatCurrencyBRL(amount)}</p>
          </div>
          <div className="rounded-lg p-2.5" style={{ backgroundColor: "var(--card-2)" }}>
            <p style={{ color: "var(--ink-3)" }}>Saldo em aberto</p>
            <p className="font-mono-num font-bold text-sm">{formatCurrencyBRL(openCents)}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {availableKinds.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`${kind === k ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-1.5 text-xs`}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>

        {pendingSameKind ? (
          <p
            className="rounded-lg p-3 text-xs"
            style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
          >
            Já existe uma solicitação deste tipo em andamento para esta fatura. Acompanhe a resposta na aba
            Solicitações.
          </p>
        ) : null}

        {(kind === "discount" || kind === "agreement") && (
          <label className="block text-sm space-y-1">
            <span>Desconto solicitado (R$)</span>
            <input
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              inputMode="decimal"
              placeholder="0,00"
              className="cf-input w-full px-3 py-2 font-mono-num"
            />
            <span className="text-[11px] block" style={{ color: "var(--ink-3)" }}>
              Máximo permitido pela empresa: {maxPct}% ({formatCurrencyBRL(maxDiscountCents)}). Valor final
              pretendido: {formatCurrencyBRL(finalCents)}.
            </span>
          </label>
        )}

        {(kind === "installment" || kind === "agreement") && (
          <label className="block text-sm space-y-1">
            <span>Parcelas desejadas</span>
            <select
              value={installments}
              onChange={(e) => setInstallments(Number(e.target.value))}
              className="cf-input w-full px-3 py-2"
            >
              {Array.from({ length: Math.max(1, maxInstallments - 1) }, (_, i) => i + 2).map((n) => (
                <option key={n} value={n}>
                  {n}x de aproximadamente {formatCurrencyBRL(Math.floor(finalCents / n))}
                </option>
              ))}
            </select>
            <span className="text-[11px] block" style={{ color: "var(--ink-3)" }}>
              A empresa define a data da primeira parcela ao aprovar. Estimativa: {installments}x de{" "}
              {formatCurrencyBRL(installmentValue)}.
            </span>
          </label>
        )}

        {(kind === "due_date_change" || kind === "agreement") && (
          <label className="block text-sm space-y-1">
            <span>Nova data de vencimento desejada</span>
            <input
              type="date"
              value={dueDate}
              min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)}
              onChange={(e) => setDueDate(e.target.value)}
              className="cf-input w-full px-3 py-2"
            />
            <span className="text-[11px] block" style={{ color: "var(--ink-3)" }}>
              Vencimento atual: {formatDateBR(String(charge["due_date"] ?? ""))}.
            </span>
          </label>
        )}

        <label className="block text-sm space-y-1">
          <span>Justificativa</span>
          <textarea
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
            className="cf-input w-full px-3 py-2 min-h-[90px]"
            placeholder="Conte o motivo da solicitação (ex.: imprevisto financeiro, pagamento à vista, etc.)"
            maxLength={2000}
          />
        </label>

        <label className="block text-sm space-y-1">
          <span>Proposta de pagamento (opcional)</span>
          <input
            value={proposal}
            onChange={(e) => setProposal(e.target.value)}
            className="cf-input w-full px-3 py-2"
            placeholder="Ex.: consigo pagar até o dia 10"
            maxLength={500}
          />
        </label>

        {settings?.allow_attachment !== false && (
          <div className="space-y-1">
            <label className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <Paperclip className="w-3.5 h-3.5" />
              {uploading ? "Enviando anexo..." : attachment ? "Trocar anexo" : "Anexar comprovante ou documento (opcional)"}
              <input
                type="file"
                className="hidden"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
              />
            </label>
            {attachment ? (
              <p className="text-[11px]" style={{ color: "var(--good)" }}>
                Anexo: {attachment.name}
              </p>
            ) : (
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                PNG, JPG, WEBP ou PDF até 5 MB.
              </p>
            )}
          </div>
        )}

        {error ? (
          <p className="rounded-lg p-2.5 text-xs" style={{ backgroundColor: "var(--bad-soft)", color: "var(--bad)" }}>
            {error}
          </p>
        ) : null}

        <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
          Enviar a solicitação não altera a fatura nem gera pagamento. A condição só passa a valer depois que a
          empresa aprovar — você acompanha a resposta por aqui.
        </p>

        <div className="flex flex-wrap gap-2 justify-end">
          <button type="button" onClick={onClose} className="cf-btn-secondary px-3 py-2 text-sm">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={sending || uploading || Boolean(pendingSameKind)}
            className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            {sending ? "Enviando..." : "Enviar solicitação"}
          </button>
        </div>
      </form>
    </div>
  );
};
