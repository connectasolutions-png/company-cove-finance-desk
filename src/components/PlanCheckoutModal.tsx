import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, Clock, Copy, Loader2, XCircle } from "lucide-react";
import { Modal } from "./Modal";
import { subscriptionApi, type CheckoutResult } from "@/services/subscription";
import { getOfficialPlan, formatPlanLimit } from "@/lib/plans";
import { formatCurrencyBRL } from "@/utils/validators";
import { readStoredReferralCode } from "@/services/promo";

interface Props {
  open: boolean;
  planSlug: string | null;
  onClose: () => void;
  onActivated: () => void;
}

type Phase = "summary" | "creating" | "pix" | "approved" | "pending" | "rejected" | "cancelled";

export const PlanCheckoutModal: React.FC<Props> = ({ open, planSlug, onClose, onActivated }) => {
  const plan = getOfficialPlan(planSlug);
  const [phase, setPhase] = useState<Phase>("summary");
  const [checkout, setCheckout] = useState<CheckoutResult | null>(null);
  const [qrImage, setQrImage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [couponCode, setCouponCode] = useState("");

  useEffect(() => {
    if (!open) {
      setPhase("summary");
      setCheckout(null);
      setQrImage("");
      setError(null);
      setCopied(false);
      setCouponCode("");
    }
  }, [open]);

  useEffect(() => {
    if (!checkout?.pix_qr_code) return;
    if (checkout.pix_qr_code_base64) {
      setQrImage(`data:image/png;base64,${checkout.pix_qr_code_base64}`);
      return;
    }
    QRCode.toDataURL(checkout.pix_qr_code, { width: 240, margin: 1 })
      .then(setQrImage)
      .catch(() => setQrImage(""));
  }, [checkout]);

  useEffect(() => {
    if (phase !== "pix" || !checkout?.payment_id) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await subscriptionApi.verify(checkout.payment_id as string);
        const status = res.payment?.status ?? "pending";
        if (status === "approved") {
          setPhase("approved");
          onActivated();
        } else if (status === "rejected") setPhase("rejected");
        else if (status === "cancelled") setPhase("cancelled");
      } catch {
        // mantém aguardando
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [phase, checkout, onActivated]);

  async function startCheckout() {
    if (!plan) return;
    setError(null);
    setPhase("creating");
    try {
      const res = await subscriptionApi.checkout(
        plan.slug,
        undefined,
        couponCode.trim().toUpperCase() || undefined,
        readStoredReferralCode() || undefined,
      );
      if (res.mode === "trial") {
        setPhase("approved");
        onActivated();
        return;
      }
      setCheckout(res);
      setPhase("pix");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível iniciar o pagamento.");
      setPhase("summary");
    }
  }

  if (!open || !plan) return null;

  return (
    <Modal open={open} onClose={onClose} title={`Contratar plano ${plan.name}`}>
      <div className="space-y-4">
        {phase === "summary" && (
          <>
            <div className="cf-card p-4 space-y-1">
              <p className="font-display text-lg font-bold">{plan.name}</p>
              <p className="text-2xl font-bold">{plan.priceLabel}</p>
              <p className="text-sm text-muted-foreground">{plan.periodLabel}</p>
            </div>
            <ul className="text-sm space-y-1 text-muted-foreground">
              <li>Clientes: {formatPlanLimit(plan.clientLimit)}</li>
              <li>Cobranças: {formatPlanLimit(plan.chargeLimit)}</li>
              <li>Mensagens: {formatPlanLimit(plan.messageLimit)}</li>
              <li>Usuários: {formatPlanLimit(plan.memberLimit)}</li>
            </ul>
            {plan.billingType === "lifetime" && (
              <p className="text-sm font-medium" style={{ color: "var(--good)" }}>
                Pagamento único de {formatCurrencyBRL(plan.priceCents)}. Sem mensalidade, renovação ou
                cobrança recorrente.
              </p>
            )}
            {plan.billingType !== "trial" && (
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">Cupom de desconto (opcional)</span>
                <input
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="Informe o código do cupom"
                  className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent"
                  style={{ borderColor: "var(--line)" }}
                />
              </label>
            )}
            {error && (
              <p role="alert" className="text-sm" style={{ color: "var(--bad)" }}>
                {error}
              </p>
            )}
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={onClose} className="cf-btn-secondary px-4 py-2 text-sm">
                Cancelar
              </button>
              <button
                type="button"
                onClick={startCheckout}
                className="cf-btn-primary px-4 py-2 text-sm"
              >
                {plan.billingType === "trial" ? "Ativar teste gratuito" : "Ir para o pagamento PIX"}
              </button>
            </div>
          </>
        )}

        {phase === "creating" && (
          <div className="flex items-center gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" /> Gerando cobrança no Mercado Pago...
          </div>
        )}

        {phase === "pix" && checkout && (
          <>
            <p className="text-sm text-muted-foreground">
              Escaneie o QR Code ou use o PIX copia e cola. A confirmação é feita pelo Mercado Pago.
            </p>
            {Number(checkout.discount_cents ?? 0) > 0 ? (
              <div
                className="rounded-lg px-3 py-2 text-xs"
                style={{ backgroundColor: "color-mix(in srgb, var(--good) 12%, transparent)" }}
              >
                <p className="font-semibold">
                  Benefício aplicado: {checkout.benefit_label || "desconto promocional"}
                </p>
                <p className="mt-0.5">
                  De {formatCurrencyBRL(Number(checkout.original_amount_cents ?? 0))} por{" "}
                  <strong>{formatCurrencyBRL(Number(checkout.amount_cents ?? 0))}</strong> — economia de{" "}
                  {formatCurrencyBRL(Number(checkout.discount_cents ?? 0))}.
                </p>
              </div>
            ) : null}
            {qrImage && (
              <img
                src={qrImage}
                alt="QR Code PIX da assinatura"
                className="mx-auto rounded-xl border"
                style={{ borderColor: "var(--line)" }}
              />
            )}
            <div className="flex gap-2">
              <input
                readOnly
                value={checkout.pix_qr_code ?? ""}
                className="flex-1 text-xs px-3 py-2 rounded-lg border bg-transparent"
                style={{ borderColor: "var(--line)" }}
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(checkout.pix_qr_code ?? "");
                  setCopied(true);
                }}
                className="cf-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" /> {copied ? "Copiado" : "Copiar"}
              </button>
            </div>
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> Aguardando pagamento...
            </p>
          </>
        )}

        {phase === "approved" && (
          <div className="flex items-start gap-2 text-sm" style={{ color: "var(--good)" }}>
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>
              {plan.billingType === "trial"
                ? "Teste gratuito de 7 dias ativado com sucesso."
                : "Pagamento aprovado e plano ativado com sucesso."}
            </span>
          </div>
        )}
        {phase === "pending" && (
          <p className="text-sm" style={{ color: "var(--warn)" }}>
            Pagamento pendente. Assim que o Mercado Pago confirmar, o plano será ativado.
          </p>
        )}
        {phase === "rejected" && (
          <div className="flex items-start gap-2 text-sm" style={{ color: "var(--bad)" }}>
            <XCircle className="w-5 h-5 shrink-0" /> Pagamento recusado. Tente novamente.
          </div>
        )}
        {phase === "cancelled" && (
          <div className="flex items-start gap-2 text-sm" style={{ color: "var(--bad)" }}>
            <XCircle className="w-5 h-5 shrink-0" /> Pagamento cancelado.
          </div>
        )}

        {(phase === "approved" || phase === "rejected" || phase === "cancelled") && (
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="cf-btn-primary px-4 py-2 text-sm">
              Fechar
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
};
