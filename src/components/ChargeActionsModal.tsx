import React, { useCallback, useEffect, useState } from "react";
import { Ban, CheckCircle2, Copy, History, Pencil, Receipt, Upload } from "lucide-react";
import { Modal } from "./Modal";
import { api } from "@/services/api";
import { collectionApi, type ChargeHistoryPayload } from "@/services/collection";
import type { Charge } from "@/types";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR, parseCurrencyToCents } from "@/utils/validators";

type Tab = "edit" | "confirm" | "partial" | "cancel" | "second" | "history";

export const ChargeActionsModal: React.FC<{
  charge: Charge | null;
  open: boolean;
  onClose: () => void;
  onUpdated: (charge: Charge) => void;
  onNotify: (msg: string, tone?: "good" | "bad" | "info" | "warn") => void;
}> = ({ charge, open, onClose, onUpdated, onNotify }) => {
  const [tab, setTab] = useState<Tab>("edit");
  const [busy, setBusy] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [title, setTitle] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState("pix");
  const [confirmAmount, setConfirmAmount] = useState("");
  const [partialAmount, setPartialAmount] = useState("");
  const [receipt, setReceipt] = useState<{ path: string; public_url: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [history, setHistory] = useState<ChargeHistoryPayload | null>(null);
  const [secondCopy, setSecondCopy] = useState<{
    portal_url: string;
    pix_code: string;
    ticket_url: string;
    amounts?: {
      open_base_cents: number;
      days_late: number;
      fine_cents: number;
      interest_cents: number;
      discount_cents: number;
      total_due_cents: number;
    };
  } | null>(null);
  const [copied, setCopied] = useState(false);
  // Etapa 20 — encargos e desconto da cobrança
  const [finePct, setFinePct] = useState("0");
  const [interestPct, setInterestPct] = useState("0");
  const [discountPct, setDiscountPct] = useState("0");
  const [discountUntil, setDiscountUntil] = useState("");

  const loadHistory = useCallback(async () => {
    if (!charge) return;
    try {
      const res = await collectionApi.chargeHistory(charge.id);
      setHistory(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao carregar histórico.", "bad");
    }
  }, [charge, onNotify]);

  useEffect(() => {
    if (!open || !charge) return;
    setTab("edit");
    setDueDate(charge.due_date.slice(0, 10));
    setAmountInput((charge.amount_cents / 100).toFixed(2).replace(".", ","));
    setTitle(charge.title);
    setCancelReason("");
    setPaidAt(new Date().toISOString().slice(0, 10));
    setMethod("pix");
    setConfirmAmount((charge.amount_cents / 100).toFixed(2).replace(".", ","));
    setPartialAmount("");
    setReceipt(null);
    setSecondCopy(null);
    setHistory(null);
    const raw = charge as unknown as Record<string, unknown>;
    setFinePct(String(Number(raw["fine_pct"] ?? 0)));
    setInterestPct(String(Number(raw["interest_pct_month"] ?? 0)));
    setDiscountPct(String(Number(raw["discount_pct"] ?? 0)));
    setDiscountUntil(raw["discount_until"] ? String(raw["discount_until"]).slice(0, 10) : "");
  }, [open, charge]);

  useEffect(() => {
    if (tab === "history" && open) void loadHistory();
  }, [tab, open, loadHistory]);

  if (!charge) return null;

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await api.uploadMedia(file, "receipts", charge?.id);
      setReceipt({ path: res.path, public_url: res.public_url, name: file.name });
      onNotify("Comprovante anexado.", "good");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao enviar comprovante.", "bad");
    } finally {
      setUploading(false);
    }
  }

  async function handleEdit() {
    const cents = parseCurrencyToCents(amountInput);
    if (cents < 100) {
      onNotify("Valor mínimo de R$ 1,00.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await collectionApi.editCharge(charge!.id, {
        due_date: dueDate,
        amount_cents: cents,
        title: title.trim(),
        fine_pct: Number(finePct) || 0,
        interest_pct_month: Number(interestPct) || 0,
        discount_pct: Number(discountPct) || 0,
        discount_until: discountUntil,
      });
      onUpdated({ ...charge!, ...res.charge });
      onNotify("Cobrança atualizada e agendamentos recalculados.", "good");
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao editar cobrança.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function handleManualConfirm() {
    const cents = parseCurrencyToCents(confirmAmount);
    if (cents < 1) {
      onNotify("Informe o valor recebido.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await collectionApi.manualConfirm(charge!.id, {
        amount_cents: cents,
        paid_at: paidAt,
        method,
        receipt_path: receipt?.path ?? "",
        receipt_url: receipt?.public_url ?? "",
        send_confirmation: true,
      });
      onUpdated({ ...charge!, ...res.charge, status: "paid" });
      onNotify(
        res.whatsapp_sent
          ? "Pagamento confirmado e cliente avisado no WhatsApp."
          : "Pagamento confirmado. A confirmação no WhatsApp não foi enviada (verifique a integração).",
        res.whatsapp_sent ? "good" : "warn",
      );
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao confirmar pagamento.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function handlePartial() {
    const cents = parseCurrencyToCents(partialAmount);
    if (cents < 1) {
      onNotify("Informe o valor do pagamento parcial.", "warn");
      return;
    }
    setBusy(true);
    try {
      const res = await collectionApi.partialPayment(charge!.id, {
        amount_cents: cents,
        paid_at: paidAt,
        method,
        receipt_path: receipt?.path ?? "",
        receipt_url: receipt?.public_url ?? "",
      });
      onUpdated({ ...charge!, ...res.charge });
      onNotify("Pagamento parcial registrado.", "good");
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao registrar pagamento parcial.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    setBusy(true);
    try {
      const res = await collectionApi.cancelCharge(charge!.id, cancelReason.trim());
      onUpdated({ ...charge!, ...res.charge, status: "cancelled" });
      onNotify("Cobrança cancelada e mensagens pendentes canceladas.", "info");
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao cancelar cobrança.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function handleSecondCopy() {
    setBusy(true);
    try {
      const res = await collectionApi.secondCopy(charge!.id);
      setSecondCopy({
        portal_url: res.portal_url,
        pix_code: res.pix_code,
        ticket_url: res.ticket_url,
        amounts: res.amounts,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao gerar segunda via.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify("Não foi possível copiar.", "warn");
    }
  }

  const tabs: Array<{ key: Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: "edit", label: "Editar", icon: Pencil },
    { key: "confirm", label: "Confirmar", icon: CheckCircle2 },
    { key: "partial", label: "Parcial", icon: Receipt },
    { key: "second", label: "2ª via", icon: Copy },
    { key: "cancel", label: "Cancelar", icon: Ban },
    { key: "history", label: "Histórico", icon: History },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Cobrança #${charge.charge_code}`}
      subtitle={`${charge.title} · ${charge.cf_clients?.name ?? "Cliente"} · ${formatCurrencyBRL(charge.amount_cents)}`}
      size="lg"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`${tab === t.key ? "cf-btn-primary" : "cf-btn-secondary"} px-3 py-1.5 text-xs inline-flex items-center gap-1.5`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === "edit" && (
          <div className="space-y-3">
            <label className="block text-sm space-y-1">
              <span>Título</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="cf-input w-full px-3 py-2" maxLength={140} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm space-y-1">
                <span>Valor (R$)</span>
                <input value={amountInput} onChange={(e) => setAmountInput(e.target.value)} className="cf-input w-full px-3 py-2 font-mono-num" />
              </label>
              <label className="block text-sm space-y-1">
                <span>Vencimento</span>
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="cf-input w-full px-3 py-2 font-mono-num" />
              </label>
            </div>
            <div className="rounded-lg p-3 space-y-2" style={{ backgroundColor: "var(--card-3)" }}>
              <p className="cf-eyebrow">Encargos e desconto (opcional)</p>
              <div className="grid grid-cols-3 gap-2">
                <label className="block text-xs space-y-1">
                  <span>Multa (%)</span>
                  <input value={finePct} onChange={(e) => setFinePct(e.target.value)} inputMode="decimal" className="cf-input w-full px-2 py-1.5 font-mono-num" />
                </label>
                <label className="block text-xs space-y-1">
                  <span>Juros ao mês (%)</span>
                  <input value={interestPct} onChange={(e) => setInterestPct(e.target.value)} inputMode="decimal" className="cf-input w-full px-2 py-1.5 font-mono-num" />
                </label>
                <label className="block text-xs space-y-1">
                  <span>Desconto (%)</span>
                  <input value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} inputMode="decimal" className="cf-input w-full px-2 py-1.5 font-mono-num" />
                </label>
              </div>
              <label className="block text-xs space-y-1">
                <span>Desconto válido até</span>
                <input type="date" value={discountUntil} onChange={(e) => setDiscountUntil(e.target.value)} className="cf-input w-full px-2 py-1.5 font-mono-num" />
              </label>
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                Multa e juros são calculados no servidor sobre o saldo em aberto e aparecem na segunda via.
              </p>
            </div>
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Ao alterar o vencimento, os agendamentos futuros ainda não enviados são recalculados sem
              duplicar mensagens já enviadas.
            </p>
            <button type="button" onClick={() => void handleEdit()} disabled={busy} className="cf-btn-primary px-4 py-2 text-sm">
              {busy ? "Salvando..." : "Salvar alterações"}
            </button>
          </div>
        )}

        {tab === "confirm" && (
          <div className="space-y-3">
            <p className="text-xs" style={{ color: "var(--ink-2)" }}>
              Registro manual por usuário autorizado. A confirmação ao cliente só é enviada após o
              registro efetivo.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm space-y-1">
                <span>Valor recebido (R$)</span>
                <input value={confirmAmount} onChange={(e) => setConfirmAmount(e.target.value)} className="cf-input w-full px-3 py-2 font-mono-num" />
              </label>
              <label className="block text-sm space-y-1">
                <span>Data do pagamento</span>
                <input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className="cf-input w-full px-3 py-2 font-mono-num" />
              </label>
            </div>
            <label className="block text-sm space-y-1">
              <span>Forma de pagamento</span>
              <select value={method} onChange={(e) => setMethod(e.target.value)} className="cf-input w-full px-3 py-2">
                <option value="pix">PIX</option>
                <option value="boleto">Boleto</option>
                <option value="cartao">Cartão</option>
                <option value="dinheiro">Dinheiro</option>
                <option value="transferencia">Transferência</option>
              </select>
            </label>
            <label className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {uploading ? "Enviando..." : receipt ? `Comprovante: ${receipt.name}` : "Anexar comprovante (opcional)"}
              <input type="file" className="hidden" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => void handleUpload(e)} />
            </label>
            <button type="button" onClick={() => void handleManualConfirm()} disabled={busy} className="cf-btn-primary px-4 py-2 text-sm">
              {busy ? "Confirmando..." : "Confirmar pagamento"}
            </button>
          </div>
        )}

        {tab === "partial" && (
          <div className="space-y-3">
            <p className="text-xs" style={{ color: "var(--ink-2)" }}>
              Registre um pagamento parcial. Quando o total pago atingir o valor da cobrança, ela é
              quitada automaticamente.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm space-y-1">
                <span>Valor recebido (R$)</span>
                <input value={partialAmount} onChange={(e) => setPartialAmount(e.target.value)} className="cf-input w-full px-3 py-2 font-mono-num" />
              </label>
              <label className="block text-sm space-y-1">
                <span>Data</span>
                <input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className="cf-input w-full px-3 py-2 font-mono-num" />
              </label>
            </div>
            <label className="block text-sm space-y-1">
              <span>Forma</span>
              <select value={method} onChange={(e) => setMethod(e.target.value)} className="cf-input w-full px-3 py-2">
                <option value="pix">PIX</option>
                <option value="boleto">Boleto</option>
                <option value="cartao">Cartão</option>
                <option value="dinheiro">Dinheiro</option>
                <option value="transferencia">Transferência</option>
              </select>
            </label>
            <button type="button" onClick={() => void handlePartial()} disabled={busy} className="cf-btn-primary px-4 py-2 text-sm">
              {busy ? "Registrando..." : "Registrar pagamento parcial"}
            </button>
          </div>
        )}

        {tab === "cancel" && (
          <div className="space-y-3">
            <p className="text-xs" style={{ color: "var(--ink-2)" }}>
              O cancelamento impede novos envios e cancela mensagens pendentes da régua.
            </p>
            <label className="block text-sm space-y-1">
              <span>Motivo (opcional)</span>
              <textarea value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="cf-input w-full px-3 py-2 min-h-[70px]" maxLength={300} />
            </label>
            <button type="button" onClick={() => void handleCancel()} disabled={busy} className="cf-btn-primary px-4 py-2 text-sm" style={{ backgroundColor: "var(--bad)" }}>
              {busy ? "Cancelando..." : "Cancelar cobrança"}
            </button>
          </div>
        )}

        {tab === "second" && (
          <div className="space-y-3">
            <button type="button" onClick={() => void handleSecondCopy()} disabled={busy} className="cf-btn-primary px-4 py-2 text-sm">
              {busy ? "Gerando..." : "Gerar segunda via"}
            </button>
            {secondCopy && (
              <div className="space-y-2">
                {secondCopy.amounts && (
                  <div className="rounded-lg p-3 text-xs space-y-1" style={{ backgroundColor: "var(--card-3)" }}>
                    <p className="cf-eyebrow mb-1">Valores atualizados</p>
                    <div className="flex justify-between">
                      <span>Saldo em aberto</span>
                      <span className="font-mono-num">{formatCurrencyBRL(secondCopy.amounts.open_base_cents)}</span>
                    </div>
                    {secondCopy.amounts.fine_cents > 0 && (
                      <div className="flex justify-between">
                        <span>Multa</span>
                        <span className="font-mono-num">{formatCurrencyBRL(secondCopy.amounts.fine_cents)}</span>
                      </div>
                    )}
                    {secondCopy.amounts.interest_cents > 0 && (
                      <div className="flex justify-between">
                        <span>Juros ({secondCopy.amounts.days_late} dia(s) de atraso)</span>
                        <span className="font-mono-num">{formatCurrencyBRL(secondCopy.amounts.interest_cents)}</span>
                      </div>
                    )}
                    {secondCopy.amounts.discount_cents > 0 && (
                      <div className="flex justify-between" style={{ color: "var(--good)" }}>
                        <span>Desconto</span>
                        <span className="font-mono-num">- {formatCurrencyBRL(secondCopy.amounts.discount_cents)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-semibold pt-1 border-t" style={{ borderColor: "var(--line)" }}>
                      <span>Total a pagar</span>
                      <span className="font-mono-num">{formatCurrencyBRL(secondCopy.amounts.total_due_cents)}</span>
                    </div>
                  </div>
                )}
                <div className="rounded-lg p-3" style={{ backgroundColor: "var(--card-3)" }}>
                  <p className="cf-eyebrow mb-1">Link do portal</p>
                  <p className="text-xs font-mono-num break-all">{secondCopy.portal_url}</p>
                  <button type="button" onClick={() => void copyText(secondCopy.portal_url)} className="cf-btn-secondary px-2.5 py-1 text-xs mt-1.5">
                    {copied ? "Copiado!" : "Copiar link"}
                  </button>
                </div>
                {secondCopy.pix_code && (
                  <div className="rounded-lg p-3" style={{ backgroundColor: "var(--card-3)" }}>
                    <p className="cf-eyebrow mb-1">PIX copia e cola</p>
                    <p className="text-xs font-mono-num break-all">{secondCopy.pix_code}</p>
                    <button type="button" onClick={() => void copyText(secondCopy.pix_code)} className="cf-btn-secondary px-2.5 py-1 text-xs mt-1.5">
                      Copiar código PIX
                    </button>
                  </div>
                )}
                {secondCopy.ticket_url && (
                  <a href={secondCopy.ticket_url} target="_blank" rel="noreferrer" className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex">
                    Abrir link de pagamento
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {tab === "history" && (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto">
            {!history ? (
              <div className="h-32 rounded-lg animate-pulse" style={{ backgroundColor: "var(--card-3)" }} />
            ) : (
              <>
                <div>
                  <p className="cf-eyebrow mb-2">Alterações ({history.history.length})</p>
                  {history.history.length === 0 ? (
                    <p className="text-xs" style={{ color: "var(--ink-3)" }}>Sem alterações registradas.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {history.history.map((h) => (
                        <li key={String(h["id"])} className="rounded p-2" style={{ backgroundColor: "var(--card-3)" }}>
                          <strong>{String(h["action"])}</strong> · {formatDateTimeBR(String(h["created_at"] ?? ""))}
                          <pre className="text-[10px] mt-1 whitespace-pre-wrap" style={{ color: "var(--ink-3)" }}>
                            {JSON.stringify(h["changes"] ?? {})}
                          </pre>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <p className="cf-eyebrow mb-2">Pagamentos ({history.payments.length})</p>
                  {history.payments.length === 0 ? (
                    <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhum pagamento registrado.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {history.payments.map((p) => (
                        <li key={p.id} className="rounded p-2 flex justify-between gap-2" style={{ backgroundColor: "var(--card-3)" }}>
                          <span>{formatDateBR(p.paid_at)} · {p.method.toUpperCase()} · {p.status}</span>
                          <span className="font-mono-num font-semibold">{formatCurrencyBRL(p.amount_cents)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <p className="cf-eyebrow mb-2">Agendamentos da régua ({history.scheduled.length})</p>
                  {history.scheduled.length === 0 ? (
                    <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhum agendamento.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {history.scheduled.map((s) => (
                        <li key={s.id} className="rounded p-2 flex justify-between gap-2" style={{ backgroundColor: "var(--card-3)" }}>
                          <span>{formatDateTimeBR(s.scheduled_for)} · {s.template_key}</span>
                          <span>{s.status}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
