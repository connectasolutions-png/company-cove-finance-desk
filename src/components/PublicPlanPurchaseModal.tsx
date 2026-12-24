import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, Clock, Copy, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { Modal } from "./Modal";
import { publicCheckoutApi, type PublicCheckoutResult, type BenefitPreviewResult } from "@/services/publicCheckout";
import { getOfficialPlan, formatPlanLimit } from "@/lib/plans";
import { formatCurrencyBRL } from "@/utils/validators";
import { trackEvent } from "@/lib/analytics";
import { readStoredReferralCode } from "@/services/promo";

export interface PendingPurchase {
  purchase_id: string;
  access_token: string;
  plan_slug: string;
  plan_name: string;
  billing_type: string;
  amount_cents: number;
}

const PENDING_PURCHASE_KEY = "cf_pending_purchase";

export function readPendingPurchase(): PendingPurchase | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PENDING_PURCHASE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingPurchase;
    return parsed?.purchase_id && parsed?.access_token ? parsed : null;
  } catch {
    return null;
  }
}

export function storePendingPurchase(purchase: PendingPurchase) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PENDING_PURCHASE_KEY, JSON.stringify(purchase));
  } catch {
    // ignore storage failures
  }
}

export function clearPendingPurchase() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PENDING_PURCHASE_KEY);
  } catch {
    // ignore storage failures
  }
}

interface Props {
  open: boolean;
  planSlug: string | null;
  onClose: () => void;
  onProceedToSignup: (purchase: PendingPurchase) => void;
}

type Phase = "form" | "creating" | "pix" | "approved" | "rejected" | "cancelled";

export const PublicPlanPurchaseModal: React.FC<Props> = ({
  open,
  planSlug,
  onClose,
  onProceedToSignup,
}) => {
  const plan = getOfficialPlan(planSlug);
  const [phase, setPhase] = useState<Phase>("form");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [cpf, setCpf] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [couponInfo, setCouponInfo] = useState<{ code: string; discountCents: number; finalCents: number } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [referralCode, setReferralCode] = useState("");
  const [partnerCode, setPartnerCode] = useState("");
  const [offerCode, setOfferCode] = useState("");
  const [partnerInfo, setPartnerInfo] = useState<{
    valid: boolean;
    error: string | null;
    partner_name: string;
    offer_name: string;
    amount_cents: number;
    discount_cents: number;
  } | null>(null);
  const [checkingPartner, setCheckingPartner] = useState(false);
  const [benefit, setBenefit] = useState<BenefitPreviewResult | null>(null);
  const [checkingBenefit, setCheckingBenefit] = useState(false);
  const [checkout, setCheckout] = useState<PublicCheckoutResult | null>(null);
  const [qrImage, setQrImage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) {
      setPhase("form");
      setCheckout(null);
      setQrImage("");
      setError(null);
      setCopied(false);
      setCouponCode("");
      setCouponInfo(null);
      setCouponError(null);
      setReferralCode("");
      setPartnerCode("");
      setOfferCode("");
      setPartnerInfo(null);
      setCheckingPartner(false);
      setBenefit(null);
      setCheckingBenefit(false);
    }
  }, [open]);

  // Etapa 49 — pré-visualização do benefício (campanha, indicação ou cupom) sempre calculada no servidor.
  useEffect(() => {
    if (!open || !plan || plan.billingType === "trial") {
      setBenefit(null);
      return;
    }
    let cancelled = false;
    setCheckingBenefit(true);
    publicCheckoutApi
      .benefitPreview({
        planSlug: plan.slug,
        referralCode: referralCode.trim() || undefined,
        couponCode: couponInfo?.code,
        email: email.trim() || undefined,
      })
      .then((res) => {
        if (!cancelled) setBenefit(res);
      })
      .catch(() => {
        if (!cancelled) setBenefit(null);
      })
      .finally(() => {
        if (!cancelled) setCheckingBenefit(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, plan, referralCode, couponInfo?.code, email]);

  // Etapa 37 — valida no servidor a oferta/parceiro do link e exibe apenas o preço autorizado.
  useEffect(() => {
    if (!open || !plan || (!partnerCode.trim() && !offerCode.trim())) {
      setPartnerInfo(null);
      return;
    }
    let cancelled = false;
    setCheckingPartner(true);
    publicCheckoutApi
      .partnerOffer({
        planSlug: plan.slug,
        partnerCode: partnerCode.trim() || undefined,
        offerCode: offerCode.trim() || undefined,
      })
      .then((res) => {
        if (!cancelled) setPartnerInfo(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setPartnerInfo({
            valid: false,
            error: err instanceof Error ? err.message : "Oferta indisponível.",
            partner_name: "",
            offer_name: "",
            amount_cents: plan.priceCents,
            discount_cents: 0,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingPartner(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, plan, partnerCode, offerCode]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref") ?? params.get("indicacao") ?? "";
    if (ref) setReferralCode(ref.toUpperCase().slice(0, 32));
    else {
      const stored = readStoredReferralCode();
      if (stored) setReferralCode(stored);
    }
    // Etapa 19 — link de parceiro/oferta. Apenas captura o código; preço, parceiro e
    // comissão são sempre validados no servidor (nunca aceitos do navegador).
    const partner = params.get("parceiro") ?? params.get("partner") ?? "";
    if (partner) setPartnerCode(partner.toLowerCase().slice(0, 64));
    const offer = params.get("oferta") ?? params.get("offer") ?? "";
    if (offer) setOfferCode(offer.toLowerCase().slice(0, 64));
  }, [open]);

  async function applyCoupon() {
    if (!plan) return;
    const code = couponCode.trim().toUpperCase();
    setCouponError(null);
    setCouponInfo(null);
    if (!code) return;
    setCheckingCoupon(true);
    try {
      const res = await publicCheckoutApi.coupon(code, plan.slug);
      if (!res.valid) {
        setCouponError(res.error ?? "Cupom inválido.");
        return;
      }
      setCouponInfo({ code: res.code, discountCents: res.discount_cents, finalCents: res.final_amount_cents });
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : "Não foi possível validar o cupom.");
    } finally {
      setCheckingCoupon(false);
    }
  }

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
    if (phase !== "approved" || !plan) return;
    trackEvent("purchase_completed", { plan: plan.slug });
  }, [phase, plan]);

  useEffect(() => {
    if (phase !== "pix" || !checkout) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await publicCheckoutApi.status(checkout.purchase_id, checkout.access_token);
        if (res.status === "approved") {
          // Etapa 18 — guarda a compra paga assim que confirmada, mesmo se o visitante fechar o modal.
          storePendingPurchase({
            purchase_id: checkout.purchase_id,
            access_token: checkout.access_token,
            plan_slug: checkout.plan_slug,
            plan_name: checkout.plan_name,
            billing_type: checkout.billing_type,
            amount_cents: checkout.amount_cents,
          });
          setPhase("approved");
        } else if (res.status === "rejected") setPhase("rejected");
        else if (res.status === "cancelled") setPhase("cancelled");
      } catch {
        // mantém aguardando
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [phase, checkout]);

  async function startPurchase(e: React.FormEvent) {
    e.preventDefault();
    if (!plan) return;
    setError(null);
    if (name.trim().length < 2) {
      setError("Informe seu nome completo.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Informe um e-mail válido para receber a confirmação.");
      return;
    }
    if (partnerInfo && !partnerInfo.valid) {
      setError(partnerInfo.error ?? "Oferta do parceiro inválida para este plano.");
      return;
    }
    setPhase("creating");
    try {
      const res = await publicCheckoutApi.create({
        plan_slug: plan.slug,
        name: name.trim(),
        email: email.trim(),
        cpf: cpf.replace(/\D/g, ""),
        coupon_code: couponInfo?.code,
        referral_code: referralCode.trim() || undefined,
        partner_code: partnerCode.trim() || undefined,
        offer_code: offerCode.trim() || undefined,
      });
      setCheckout(res);
      if (res.mode === "trial") {
        storePendingPurchase({
          purchase_id: res.purchase_id,
          access_token: res.access_token,
          plan_slug: res.plan_slug,
          plan_name: res.plan_name,
          billing_type: res.billing_type,
          amount_cents: res.amount_cents,
        });
        setPhase("approved");
        trackEvent("trial_started", { plan: plan.slug });
        return;
      }
      trackEvent("checkout_started", { plan: plan.slug });
      setPhase("pix");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível iniciar a compra do plano.");
      setPhase("form");
    }
  }

  function proceedToSignup() {
    if (!checkout) return;
    const pending: PendingPurchase = {
      purchase_id: checkout.purchase_id,
      access_token: checkout.access_token,
      plan_slug: checkout.plan_slug,
      plan_name: checkout.plan_name,
      billing_type: checkout.billing_type,
      amount_cents: checkout.amount_cents,
    };
    storePendingPurchase(pending);
    onProceedToSignup(pending);
  }

  if (!open || !plan) return null;

  return (
    <Modal open={open} onClose={onClose} title={`Comprar plano ${plan.name}`} size="lg">
      <div className="space-y-4">
        {phase === "form" && (
          <form onSubmit={startPurchase} className="space-y-4">
            <div className="cf-card p-4 flex items-start justify-between gap-4">
              <div>
                <p className="font-display text-lg font-bold">{plan.name}</p>
                <p className="text-sm text-muted-foreground">{plan.description}</p>
                <ul className="text-xs mt-2 space-y-0.5 text-muted-foreground">
                  <li>Clientes: {formatPlanLimit(plan.clientLimit)}</li>
                  <li>Cobranças: {formatPlanLimit(plan.chargeLimit)}</li>
                  <li>Mensagens: {formatPlanLimit(plan.messageLimit)}</li>
                  <li>Usuários: {formatPlanLimit(plan.memberLimit)}</li>
                </ul>
              </div>
              <div className="text-right shrink-0">
                <p className="text-2xl font-bold whitespace-nowrap">{plan.priceLabel}</p>
                <p className="text-xs text-muted-foreground">{plan.periodLabel}</p>
              </div>
            </div>

            {plan.billingType === "lifetime" && (
              <p className="text-sm font-medium" style={{ color: "var(--good)" }}>
                Pagamento único de {formatCurrencyBRL(plan.priceCents)}. Sem mensalidade, renovação ou
                cobrança recorrente.
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs font-semibold text-muted-foreground">Nome completo</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Seu nome completo"
                  className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent"
                  style={{ borderColor: "var(--line)" }}
                  autoComplete="name"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">E-mail</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@empresa.com.br"
                  className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent"
                  style={{ borderColor: "var(--line)" }}
                  autoComplete="email"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">CPF (opcional)</span>
                <input
                  value={cpf}
                  onChange={(e) => setCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent"
                  style={{ borderColor: "var(--line)" }}
                  inputMode="numeric"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">Cupom de desconto (opcional)</span>
                <div className="flex gap-2">
                  <input
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    placeholder="EX: BEMVINDO10"
                    className="flex-1 text-sm px-3 py-2 rounded-lg border bg-transparent"
                    style={{ borderColor: "var(--line)" }}
                  />
                  <button
                    type="button"
                    onClick={applyCoupon}
                    disabled={checkingCoupon || !couponCode.trim()}
                    className="cf-btn-secondary px-3 py-2 text-xs"
                  >
                    {checkingCoupon ? "Validando..." : "Aplicar"}
                  </button>
                </div>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">Código de indicação (opcional)</span>
                <input
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                  placeholder="Código da empresa que indicou"
                  className="w-full text-sm px-3 py-2 rounded-lg border bg-transparent"
                  style={{ borderColor: "var(--line)" }}
                />
              </label>
            </div>

            {couponError && (
              <p role="alert" className="text-xs" style={{ color: "var(--bad)" }}>
                {couponError}
              </p>
            )}
            {checkingPartner && (
              <p className="text-xs flex items-center gap-1.5 text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Validando oferta do parceiro...
              </p>
            )}
            {!checkingPartner && partnerInfo && partnerInfo.valid && (
              <div
                className="rounded-lg border px-3 py-2 text-xs space-y-0.5"
                style={{ borderColor: "var(--line)", backgroundColor: "var(--accent-soft)" }}
              >
                <p className="font-semibold">
                  Oferta autorizada{partnerInfo.partner_name ? ` · ${partnerInfo.partner_name}` : ""}
                  {partnerInfo.offer_name ? ` — ${partnerInfo.offer_name}` : ""}
                </p>
                <p>
                  Valor autorizado: {formatCurrencyBRL(partnerInfo.amount_cents)}
                  {partnerInfo.discount_cents > 0
                    ? ` (desconto de ${formatCurrencyBRL(partnerInfo.discount_cents)} sobre o preço oficial)`
                    : " (preço oficial do plano)"}
                </p>
              </div>
            )}
            {!checkingPartner && partnerInfo && !partnerInfo.valid && (
              <p role="alert" className="text-xs" style={{ color: "var(--bad)" }}>
                {partnerInfo.error ?? "Oferta indisponível para este plano."} Remova o código do parceiro/oferta
                do link ou escolha outro plano para continuar.
              </p>
            )}
            {couponInfo && (
              <p className="text-xs font-medium" style={{ color: "var(--good)" }}>
                Cupom {couponInfo.code} aplicado: desconto de {formatCurrencyBRL(couponInfo.discountCents)} — total{" "}
                {formatCurrencyBRL(couponInfo.finalCents)}.
              </p>
            )}

            {checkingBenefit && (
              <p className="text-xs flex items-center gap-1.5 text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Calculando o melhor benefício disponível...
              </p>
            )}
            {!checkingBenefit && benefit && benefit.discount_cents > 0 && (
              <div
                className="rounded-lg border px-3 py-2 text-xs space-y-0.5"
                style={{ borderColor: "var(--line)", backgroundColor: "var(--accent-soft)" }}
              >
                <p className="font-semibold">Benefício aplicado: {benefit.benefit_label}</p>
                <p>
                  Preço oficial {formatCurrencyBRL(benefit.original_amount_cents)} · desconto{" "}
                  {formatCurrencyBRL(benefit.discount_cents)} · total{" "}
                  <strong>{formatCurrencyBRL(benefit.final_amount_cents)}</strong>
                </p>
                {benefit.notes.length > 0 ? (
                  <ul className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                    {benefit.notes.map((n, i) => (
                      <li key={i}>• {n}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
            {!checkingBenefit && benefit && benefit.discount_cents === 0 && benefit.notes.length > 0 && (
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                {benefit.notes.join(" ")}
              </p>
            )}

            <p className="text-xs flex items-center gap-1.5 text-muted-foreground">
              <ShieldCheck className="w-3.5 h-3.5" /> Pagamento processado pelo Mercado Pago. A conta
              da sua empresa é criada logo após a confirmação.
            </p>

            {error && (
              <p role="alert" className="text-sm" style={{ color: "var(--bad)" }}>
                {error}
              </p>
            )}

            <div className="flex gap-2 justify-end">
              <button type="button" onClick={onClose} className="cf-btn-secondary px-4 py-2 text-sm">
                Cancelar
              </button>
              <button type="submit" className="cf-btn-primary px-4 py-2 text-sm">
                {plan.billingType === "trial"
                  ? "Iniciar teste gratuito"
                  : benefit && benefit.discount_cents > 0
                    ? `Pagar ${formatCurrencyBRL(benefit.final_amount_cents)} via PIX`
                    : couponInfo
                      ? `Pagar ${formatCurrencyBRL(couponInfo.finalCents)} via PIX`
                      : `Pagar ${plan.priceLabel} via PIX`}
              </button>
            </div>
          </form>
        )}

        {phase === "creating" && (
          <div className="flex items-center gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" /> Gerando cobrança PIX no Mercado Pago...
          </div>
        )}

        {phase === "pix" && checkout && (
          <>
            <p className="text-sm text-muted-foreground">
              Escaneie o QR Code ou use o PIX copia e cola. A confirmação é feita pelo Mercado Pago e
              a criação da conta é liberada automaticamente.
            </p>
            {qrImage && (
              <img
                src={qrImage}
                alt="QR Code PIX do plano"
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
          <>
            <div className="flex items-start gap-2 text-sm" style={{ color: "var(--good)" }}>
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>
                {plan.billingType === "trial"
                  ? "Teste gratuito de 7 dias liberado. Agora crie a conta da sua empresa para começar."
                  : "Pagamento aprovado! Agora crie a conta da sua empresa para ativar o plano."}
              </span>
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={onClose} className="cf-btn-secondary px-4 py-2 text-sm">
                Fechar
              </button>
              <button
                type="button"
                onClick={proceedToSignup}
                className="cf-btn-primary px-4 py-2 text-sm"
              >
                Criar minha conta
              </button>
            </div>
          </>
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

        {(phase === "rejected" || phase === "cancelled") && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setPhase("form");
                setCheckout(null);
              }}
              className="cf-btn-primary px-4 py-2 text-sm"
            >
              Tentar novamente
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
};
