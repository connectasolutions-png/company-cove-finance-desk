import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  QrCode,
  RefreshCw,
  Send,
} from "lucide-react";
import { Modal } from "./Modal";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import type { Charge } from "../types";
import {
  formatCountdown,
  formatCpfInput,
  formatCurrencyBRL,
  formatDateBR,
  formatPhoneBR,
  isSafeHttpsUrl,
  toSafePngDataUrl,
  translateMpStatusDetail,
  validatePixPayerInput,
} from "../utils/validators";

interface PixChargeModalProps {
  charge: Charge | null;
  open: boolean;
  onClose: () => void;
  onUpdated: (charge: Charge) => void;
}

export const PixChargeModal: React.FC<PixChargeModalProps> = ({
  charge,
  open,
  onClose,
  onUpdated,
}) => {
  const { notify } = useApp();
  const [payerName, setPayerName] = useState("");
  const [payerEmail, setPayerEmail] = useState("");
  const [payerCpf, setPayerCpf] = useState("");
  const [overrideSavedCpf, setOverrideSavedCpf] = useState(false);
  const [forceRegenerate, setForceRegenerate] = useState(false);
  const [sendWhatsappOnCreate, setSendWhatsappOnCreate] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [sendingWpp, setSendingWpp] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(true);
  const [fallbackQrUrl, setFallbackQrUrl] = useState<string>("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!charge || !open) return;
    setPayerName(charge.cf_clients?.name ?? "");
    setPayerEmail(charge.cf_clients?.email ?? "");
    setPayerCpf("");
    setOverrideSavedCpf(false);
    setForceRegenerate(false);
    setErrorMsg(null);
    setShowQr(true);
  }, [charge, open]);

  // Fallback determinístico via lib `qrcode` a partir do EMV oficial do Mercado Pago
  useEffect(() => {
    let active = true;
    const safeB64 = toSafePngDataUrl(charge?.pix_qr_code_base64);
    if (!safeB64 && charge?.pix_qr_code) {
      QRCode.toDataURL(charge.pix_qr_code, { width: 240, margin: 1 })
        .then((url) => {
          if (active) setFallbackQrUrl(url);
        })
        .catch(() => {
          if (active) setFallbackQrUrl("");
        });
    } else {
      setFallbackQrUrl("");
    }
    return () => {
      active = false;
    };
  }, [charge?.pix_qr_code, charge?.pix_qr_code_base64]);

  // Cronômetro regressivo 1s
  useEffect(() => {
    if (!open || !charge?.pix_expires_at || charge.status === "paid") return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open, charge?.pix_expires_at, charge?.status]);

  // Polling automático a cada 5s enquanto PIX está pendente e válido
  useEffect(() => {
    if (
      !open ||
      !charge?.mp_payment_id ||
      charge.status === "paid" ||
      charge.status === "cancelled"
    ) {
      return;
    }
    const cd = formatCountdown(charge.pix_expires_at, Date.now());
    if (cd.expired) return;

    const timer = window.setInterval(async () => {
      try {
        const res = await api.verifyChargePix(charge.id);
        if (res.charge) {
          onUpdated(res.charge);
          if (res.transitioned_to_paid) {
            notify("Pagamento PIX confirmado automaticamente!", "good");
          }
        }
      } catch {
        // Silencioso durante polling
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [
    open,
    charge?.id,
    charge?.mp_payment_id,
    charge?.status,
    charge?.pix_expires_at,
    onUpdated,
    notify,
  ]);

  if (!charge) return null;

  const hasPix = Boolean(charge.pix_qr_code || charge.pix_qr_code_base64) && !forceRegenerate;
  const qrImgSrc = toSafePngDataUrl(charge.pix_qr_code_base64) || fallbackQrUrl;
  const countdown = formatCountdown(charge.pix_expires_at, nowMs);
  const hasSavedClientCpf = Boolean(charge.cf_clients?.has_cpf);
  const savedCpfMasked = charge.cf_clients?.cpf_masked || "";
  const payerValidation = validatePixPayerInput({
    payerName,
    payerEmail,
    payerCpf,
    hasSavedClientCpf,
    overrideSavedCpf,
  });
  const canGeneratePix = payerValidation.valid && !generating;

  async function handleGeneratePix(e: React.FormEvent) {
    e.preventDefault();
    if (!charge) return;
    if (!payerValidation.valid) {
      setErrorMsg(
        payerValidation.error || "Confira os dados obrigatórios do pagador (incluindo CPF).",
      );
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    try {
      const res = await api.generateChargePix({
        charge_id: charge.id,
        payer_name: payerName.trim(),
        payer_email: payerEmail.trim(),
        ...(payerValidation.usingSavedCpf ? {} : { payer_cpf: payerValidation.cpfDigits }),
        send_whatsapp: sendWhatsappOnCreate,
      });
      setForceRegenerate(false);
      onUpdated(res.charge);
      if (sendWhatsappOnCreate) {
        const wpp = res.whatsapp as {
          ok?: boolean;
          mediaSent?: boolean;
          mediaError?: string;
          error?: string;
        } | null;
        if (wpp && wpp.ok === false) {
          notify(
            `PIX gerado no Mercado Pago, mas o WhatsApp falhou: ${wpp.error || "verifique a Evolution API."}`,
            "warn",
          );
        } else if (wpp && wpp.mediaSent === false && wpp.mediaError) {
          notify(
            `PIX gerado e texto enviado, mas a imagem do QR Code falhou: ${wpp.mediaError}`,
            "warn",
          );
        } else {
          notify("PIX gerado no Mercado Pago e enviado no WhatsApp com QR Code!", "good");
        }
      } else {
        notify("QR Code PIX gerado com sucesso no Mercado Pago!", "good");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao gerar cobrança PIX.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleVerifyNow() {
    if (!charge) return;
    setVerifying(true);
    setErrorMsg(null);
    try {
      const res = await api.verifyChargePix(charge.id);
      onUpdated(res.charge);
      if (res.transitioned_to_paid || res.charge.status === "paid") {
        notify("Pagamento PIX confirmado e baixado no financeiro!", "good");
      } else {
        notify(translateMpStatusDetail(res.mp_status_detail), "info");
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Não foi possível consultar o Mercado Pago.",
      );
    } finally {
      setVerifying(false);
    }
  }

  async function handleSendWhatsApp() {
    if (!charge) return;
    setSendingWpp(true);
    setErrorMsg(null);
    try {
      const res = (await api.sendChargePixWhatsApp(charge.id)) as {
        mediaSent?: boolean;
        mediaError?: string;
      };
      onUpdated({
        ...charge,
        whatsapp_sent_at: new Date().toISOString(),
        whatsapp_send_count: (charge.whatsapp_send_count ?? 0) + 1,
      });
      if (res.mediaSent === false && res.mediaError) {
        notify(`Chave PIX enviada, mas a imagem do QR Code falhou: ${res.mediaError}`, "warn");
      } else {
        notify("Cobrança enviada no WhatsApp com QR Code e chave PIX!", "good");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Falha ao enviar cobrança no WhatsApp.");
    } finally {
      setSendingWpp(false);
    }
  }

  async function handleCopyPix() {
    if (!charge?.pix_qr_code) return;
    try {
      await navigator.clipboard.writeText(charge.pix_qr_code);
      setCopied(true);
      notify("Código PIX Copia e Cola copiado.", "good");
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      notify("Não foi possível copiar automaticamente.", "warn");
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Cobrança PIX · #${charge.charge_code}`}
      subtitle={`${charge.title} · Vencimento ${formatDateBR(charge.due_date)}`}
      size="lg"
    >
      <div className="space-y-5">
        {/* Resumo financeiro limpo */}
        <div
          className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border"
          style={{ backgroundColor: "var(--card-2)", borderColor: "var(--line)" }}
        >
          <div>
            <p className="text-xs font-medium" style={{ color: "var(--ink-3)" }}>
              Cliente · {formatPhoneBR(charge.cf_clients?.phone_sanitized)}
            </p>
            <p className="text-base font-semibold mt-0.5" style={{ color: "var(--ink)" }}>
              {charge.cf_clients?.name ?? "Cliente"}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Valor da cobrança
            </p>
            <p className="font-mono-num text-2xl font-bold" style={{ color: "var(--ink)" }}>
              {formatCurrencyBRL(charge.amount_cents)}
            </p>
          </div>
        </div>

        {errorMsg && (
          <div
            className="p-3.5 rounded-xl border text-sm"
            style={{
              backgroundColor: "var(--bad-soft)",
              borderColor: "var(--bad)",
              color: "var(--bad)",
            }}
          >
            {errorMsg}
          </div>
        )}

        {charge.status === "paid" ? (
          <div
            className="p-5 rounded-xl border text-center space-y-2"
            style={{
              backgroundColor: "var(--good-soft)",
              borderColor: "var(--good)",
            }}
          >
            <CheckCircle2 className="w-10 h-10 mx-auto" style={{ color: "var(--good)" }} />
            <h3 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
              Pagamento PIX Confirmado
            </h3>
            <p className="text-sm" style={{ color: "var(--ink-2)" }}>
              Recebido e conciliado automaticamente no fluxo de caixa.
            </p>
          </div>
        ) : !hasPix ? (
          /* Formulário de emissão PIX com validação estrita (Nome+Sobrenome, CPF obrigatório mod11, Email) */
          <form onSubmit={handleGeneratePix} className="space-y-4">
            <p className="text-sm" style={{ color: "var(--ink-2)" }}>
              O Mercado Pago exige <strong>nome completo, CPF válido e e-mail do pagador</strong>{" "}
              para emitir o QR Code PIX oficial.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: "var(--ink-2)" }}
                >
                  Nome e sobrenome do pagador *
                </label>
                <input
                  type="text"
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="Ex.: Mariana Costa"
                  className="cf-input w-full px-3.5 py-2.5 text-sm"
                  required
                />
                {payerName.trim() !== "" && !payerValidation.nameValid && (
                  <p className="text-xs mt-1" style={{ color: "var(--bad)" }}>
                    Informe nome e sobrenome completos.
                  </p>
                )}
              </div>

              <div>
                <label
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: "var(--ink-2)" }}
                >
                  CPF do pagador * (obrigatório Mercado Pago)
                </label>
                {hasSavedClientCpf && !overrideSavedCpf ? (
                  <div
                    className="px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2"
                    style={{ backgroundColor: "var(--good-soft)", borderColor: "var(--good)" }}
                  >
                    <div className="min-w-0">
                      <p
                        className="text-xs font-semibold font-mono-num"
                        style={{ color: "var(--good)" }}
                      >
                        {savedCpfMasked || "CPF cadastrado"}
                      </p>
                      <p className="text-[11px]" style={{ color: "var(--ink-2)" }}>
                        CPF salvo criptografado · será enviado ao Mercado Pago
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOverrideSavedCpf(true)}
                      className="text-xs font-semibold underline shrink-0"
                      style={{ color: "var(--ink)" }}
                    >
                      Trocar
                    </button>
                  </div>
                ) : (
                  <>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={payerCpf}
                      onChange={(e) => setPayerCpf(formatCpfInput(e.target.value))}
                      placeholder="000.000.000-00"
                      className="cf-input w-full px-3.5 py-2.5 text-sm font-mono-num"
                      required
                    />
                    {payerValidation.cpfDigits.length > 0 && !payerValidation.cpfValid ? (
                      <p className="text-xs mt-1" style={{ color: "var(--bad)" }}>
                        Informe um CPF válido (11 dígitos).
                      </p>
                    ) : payerValidation.cpfDigits.length === 11 && payerValidation.cpfValid ? (
                      <p className="text-xs mt-1 font-medium" style={{ color: "var(--good)" }}>
                        CPF válido · será enviado ao Mercado Pago e salvo no cliente.
                      </p>
                    ) : (
                      <p className="text-[11px] mt-1" style={{ color: "var(--ink-3)" }}>
                        Obrigatório para emissão PIX. Também será salvo criptografado no cadastro do
                        cliente.
                      </p>
                    )}
                    {hasSavedClientCpf && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayerCpf("");
                          setOverrideSavedCpf(false);
                        }}
                        className="text-[11px] font-semibold mt-1 underline"
                        style={{ color: "var(--accent)" }}
                      >
                        Usar CPF já cadastrado ({savedCpfMasked})
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--ink-2)" }}>
                E-mail do pagador (para comprovante) *
              </label>
              <input
                type="email"
                value={payerEmail}
                onChange={(e) => setPayerEmail(e.target.value)}
                placeholder="cliente@empresa.com.br"
                className="cf-input w-full px-3.5 py-2.5 text-sm"
                required
              />
              {payerEmail.trim() !== "" && !payerValidation.emailValid && (
                <p className="text-xs mt-1" style={{ color: "var(--bad)" }}>
                  Digite um e-mail válido.
                </p>
              )}
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={sendWhatsappOnCreate}
                onChange={(e) => setSendWhatsappOnCreate(e.target.checked)}
                className="w-4 h-4 rounded accent-[var(--accent)]"
              />
              <span className="text-sm" style={{ color: "var(--ink-2)" }}>
                Enviar cobrança automaticamente no WhatsApp (imagem do QR Code + chave PIX Copia e
                Cola)
              </span>
            </label>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="cf-btn-secondary px-4 py-2.5 text-sm"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!canGeneratePix}
                className="cf-btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
              >
                <QrCode className="w-4 h-4" />
                {generating ? "Gerando PIX..." : "Gerar QR Code PIX"}
              </button>
            </div>
          </form>
        ) : (
          /* Exibição do QR Code PIX oficial + Copia e Cola + Disparo WhatsApp + Verificação */
          <div className="space-y-4">
            <div
              className="flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{ color: "var(--ink-3)" }}
            >
              <span>{translateMpStatusDetail(charge.mp_status_detail)}</span>
              <span
                className="inline-flex items-center gap-1.5 font-mono-num font-medium"
                style={{ color: countdown.expired ? "var(--bad)" : "var(--warn)" }}
              >
                <Clock className="w-3.5 h-3.5" />
                {countdown.expired ? "QR Code expirado" : `Expira em ${countdown.label}`}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              {/* QR Code */}
              <div className="md:col-span-5 flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowQr((s) => !s)}
                  className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  {showQr ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showQr ? "Ocultar QR Code" : "Mostrar QR Code"}
                </button>
                {showQr && (
                  <div className="p-3 rounded-xl bg-white border border-black/10">
                    {qrImgSrc ? (
                      <img
                        src={qrImgSrc}
                        alt={`QR Code PIX da cobrança ${charge.charge_code}`}
                        className="w-48 h-48 object-contain"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-48 h-48 flex items-center justify-center text-xs text-neutral-500 text-center p-3">
                        QR Code indisponível; utilize a chave PIX Copia e Cola ao lado.
                      </div>
                    )}
                  </div>
                )}
                {charge.mp_payment_id && (
                  <p className="text-[11px] font-mono-num" style={{ color: "var(--ink-3)" }}>
                    Transação MP #{charge.mp_payment_id}
                  </p>
                )}
              </div>

              {/* PIX Copia e Cola + Ações */}
              <div className="md:col-span-7 space-y-3.5">
                <div>
                  <label
                    className="block text-xs font-medium mb-1.5"
                    style={{ color: "var(--ink-2)" }}
                  >
                    PIX Copia e Cola
                  </label>
                  <textarea
                    readOnly
                    rows={4}
                    value={charge.pix_qr_code}
                    className="cf-input w-full p-3 text-xs font-mono-num resize-none"
                  />
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <button
                      type="button"
                      onClick={handleCopyPix}
                      className="cf-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copied ? "Chave copiada" : "Copiar chave PIX"}
                    </button>
                    {isSafeHttpsUrl(charge.pix_ticket_url) && (
                      <a
                        href={charge.pix_ticket_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cf-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Abrir recibo oficial
                      </a>
                    )}
                  </div>
                </div>

                {/* Ação de envio automático via Evolution API */}
                <div
                  className="p-3.5 rounded-xl border space-y-2.5"
                  style={{ backgroundColor: "var(--card-2)", borderColor: "var(--line)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
                      Cobrança via WhatsApp (Evolution API)
                    </p>
                    <span className="text-[11px] font-mono-num" style={{ color: "var(--ink-3)" }}>
                      {charge.whatsapp_send_count} envio(s)
                    </span>
                  </div>
                  <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                    Envia a imagem do QR Code PIX e a mensagem com a chave Copia e Cola direto para
                    o WhatsApp do cliente.
                  </p>
                  <button
                    type="button"
                    onClick={handleSendWhatsApp}
                    disabled={sendingWpp}
                    className="cf-btn-primary w-full px-4 py-2.5 text-sm inline-flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    {sendingWpp
                      ? "Enviando no WhatsApp..."
                      : "Enviar QR Code + Chave PIX no WhatsApp"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleVerifyNow}
                      disabled={verifying}
                      className="cf-btn-secondary px-4 py-2 text-xs inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${verifying ? "animate-spin" : ""}`} />
                      {verifying
                        ? "Consultando Mercado Pago..."
                        : "Já fiz o PIX — Confirmar pagamento"}
                    </button>
                    {countdown.expired && (
                      <button
                        type="button"
                        onClick={() => setForceRegenerate(true)}
                        className="cf-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Gerar novo PIX
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="text-xs font-medium px-2 py-1"
                    style={{ color: "var(--ink-3)" }}
                  >
                    Fechar
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
