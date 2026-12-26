import { afterEach, describe, expect, it, vi } from "vitest";
import { PSP_ADAPTERS } from "@/lib/cobra/psp/adapters.server";
import type { PspChargeInput } from "@/lib/cobra/psp/types";

/**
 * Etapa 72 — Testes dos adaptadores Pagar.me (API v5 / Orders) e Stripe (Payment Intents).
 * Nenhuma chamada real: o fetch global é substituído por respostas simuladas dos provedores.
 */

const pagarme = PSP_ADAPTERS["pagarme"]!;
const stripe = PSP_ADAPTERS["stripe"]!;

const baseInput: PspChargeInput = {
  amountCents: 12990,
  description: "Cobrança Connect Finance · Plano Pro",
  externalReference: "chg_123456",
  payer: { name: "Maria Souza", email: "maria@exemplo.com.br", document: "123.456.789-09", phone: "(11) 98888-7777" },
  method: "pix",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Pagar.me — adaptador v5", () => {
  it("exige a Secret Key antes de chamar a API", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const res = await pagarme.createCharge(baseInput, {}, {});
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Secret Key");
    expect(spy).not.toHaveBeenCalled();
  });

  it("cria cobrança PIX e devolve QR Code, linha digitável e status pendente", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({
        id: "or_abc123",
        status: "pending",
        charges: [
          {
            id: "ch_abc123",
            status: "pending",
            amount: 12990,
            last_transaction: {
              qr_code: "00020126PIXCOPIAECOLA",
              qr_code_url: "https://pagar.me/qr/or_abc123",
              expires_at: "2026-12-31T23:59:59Z",
            },
          },
        ],
      }),
    );
    const res = await pagarme.createCharge(baseInput, { secret_key: "sk_test_pagarme" }, {});
    expect(res.ok).toBe(true);
    expect(res.pspChargeId).toBe("or_abc123");
    expect(res.status).toBe("pending");
    expect(res.qrCode).toBe("00020126PIXCOPIAECOLA");
    expect(res.ticketUrl).toBe("https://pagar.me/qr/or_abc123");
    expect(res.expiresAt).toBe("2026-12-31T23:59:59Z");

    const [url, init] = spy.mock.calls[0]!;
    expect(String(url)).toBe("https://api.pagar.me/core/v5/orders");
    expect(init?.method).toBe("POST");
    const auth = String((init?.headers as Record<string, string>)["Authorization"]);
    expect(auth.startsWith("Basic ")).toBe(true);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    const payments = body["payments"] as Array<Record<string, unknown>>;
    expect(payments[0]?.["payment_method"]).toBe("pix");
    expect(payments[0]?.["amount"]).toBe(12990);
  });

  it("mapeia cobrança paga e devolve o status paid", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({
        id: "or_paid",
        status: "paid",
        charges: [{ id: "ch_paid", status: "paid", amount: 12990, paid_at: "2026-12-20T10:00:00Z" }],
      }),
    );
    const res = await pagarme.createCharge(baseInput, { secret_key: "sk_test_pagarme" }, {});
    expect(res.ok).toBe(true);
    expect(res.status).toBe("paid");
  });

  it("traduz erro HTTP do provedor em mensagem legível", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ message: "The request is invalid: customer document is required" }, 400),
    );
    const res = await pagarme.createCharge(baseInput, { secret_key: "sk_test_pagarme" }, {});
    expect(res.ok).toBe(false);
    expect(res.status).toBe("failed");
    expect(res.error).toContain("Pagar.me HTTP 400");
    expect(res.error).toContain("customer document is required");
  });

  it("consulta pagamento, cancela, estorna e verifica credencial", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    spy.mockResolvedValueOnce(
      jsonResponse({
        id: "or_abc123",
        status: "paid",
        charges: [{ id: "ch_abc123", status: "paid", amount: 12990, paid_at: "2026-12-20T10:00:00Z" }],
      }),
    );
    const snap = await pagarme.getPayment("or_abc123", { secret_key: "sk_test_pagarme" }, {});
    expect(snap?.status).toBe("paid");
    expect(snap?.amountCents).toBe(12990);
    expect(snap?.paidAt).toBe("2026-12-20T10:00:00Z");

    spy.mockResolvedValueOnce(jsonResponse({ id: "or_abc123", status: "canceled" }));
    const cancel = await pagarme.cancel!("or_abc123", { secret_key: "sk_test_pagarme" }, {});
    expect(cancel.ok).toBe(true);
    expect(String(spy.mock.calls[1]?.[0])).toBe("https://api.pagar.me/core/v5/orders/or_abc123/closed");
    expect(spy.mock.calls[1]?.[1]?.method).toBe("DELETE");

    spy.mockResolvedValueOnce(jsonResponse({ id: "re_999", status: "refunded" }));
    const refund = await pagarme.refund!("ch_abc123", 12990, { secret_key: "sk_test_pagarme" }, {});
    expect(refund.ok).toBe(true);
    expect(refund.refundId).toBe("re_999");
    const refundBody = JSON.parse(String(spy.mock.calls[2]?.[1]?.body)) as Record<string, unknown>;
    expect(refundBody["amount"]).toBe(12990);

    spy.mockResolvedValueOnce(jsonResponse({ data: [] }));
    const verify = await pagarme.verify!({ secret_key: "sk_test_pagarme" }, {});
    expect(verify.ok).toBe(true);
    expect(verify.message).toContain("aceita");
  });

  it("retorna null na consulta quando o provedor responde erro", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ message: "not found" }, 404));
    const snap = await pagarme.getPayment("or_inexistente", { secret_key: "sk_test_pagarme" }, {});
    expect(snap).toBeNull();
  });
});

describe("Stripe — Payment Intents em BRL", () => {
  it("exige a Secret Key antes de chamar a API", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const res = await stripe.createCharge(baseInput, {}, {});
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Secret Key");
    expect(spy).not.toHaveBeenCalled();
  });

  it("cria Payment Intent PIX com formulário codificado e cabeçalho de idempotência", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({
        id: "pi_3Abc123",
        status: "requires_action",
        next_action: {
          pix_display_qr_code: {
            data: "00020126STRIPEPIX",
            hosted_instructions_url: "https://pay.stripe.com/pix/pi_3Abc123",
          },
        },
      }),
    );
    const res = await stripe.createCharge(baseInput, { secret_key: "sk_test_stripe" }, {});
    expect(res.ok).toBe(true);
    expect(res.pspChargeId).toBe("pi_3Abc123");
    expect(res.status).toBe("pending");
    expect(res.qrCode).toBe("00020126STRIPEPIX");
    expect(res.ticketUrl).toBe("https://pay.stripe.com/pix/pi_3Abc123");

    const [url, init] = spy.mock.calls[0]!;
    expect(String(url)).toBe("https://api.stripe.com/v1/payment_intents");
    const headers = init?.headers as Record<string, string>;
    expect(headers["Authorization"]).toBe("Bearer sk_test_stripe");
    expect(headers["Idempotency-Key"]).toBe("chg_123456");
    const form = new URLSearchParams(String(init?.body));
    expect(form.get("amount")).toBe("12990");
    expect(form.get("currency")).toBe("brl");
    expect(form.get("payment_method_types")).toBe("pix");
    expect(form.get("confirm")).toBe("true");
  });

  it("cria cobrança de boleto e devolve linha digitável e PDF", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({
        id: "pi_boleto",
        status: "requires_action",
        next_action: {
          boleto_display_details: {
            number: "34191090080000000001234567890123456789012345",
            hosted_voucher_url: "https://pay.stripe.com/boleto/pi_boleto",
          },
        },
      }),
    );
    const res = await stripe.createCharge({ ...baseInput, method: "boleto" }, { secret_key: "sk_test_stripe" }, {});
    expect(res.ok).toBe(true);
    expect(res.status).toBe("pending");
    expect(res.digitableLine).toContain("34191");
    expect(res.pdfUrl).toBe("https://pay.stripe.com/boleto/pi_boleto");
  });

  it("traduz erro da Stripe em mensagem legível", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ error: { message: "Invalid API Key provided: sk_test_bad" } }, 401),
    );
    const res = await stripe.createCharge(baseInput, { secret_key: "sk_test_bad" }, {});
    expect(res.ok).toBe(false);
    expect(res.status).toBe("failed");
    expect(res.error).toContain("Stripe HTTP 401");
    expect(res.error).toContain("Invalid API Key");
  });

  it("consulta pagamento com taxas líquidas, cancela, estorna e verifica credencial", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    spy.mockResolvedValueOnce(
      jsonResponse({
        id: "pi_3Abc123",
        status: "succeeded",
        amount: 12990,
        amount_received: 12990,
        charges: {
          data: [
            {
              created: 1766224800,
              balance_transaction: { fee: 420, net: 12570 },
            },
          ],
        },
      }),
    );
    const snap = await stripe.getPayment("pi_3Abc123", { secret_key: "sk_test_stripe" }, {});
    expect(snap?.status).toBe("paid");
    expect(snap?.amountCents).toBe(12990);
    expect(snap?.feeCents).toBe(420);
    expect(snap?.netAmountCents).toBe(12570);
    expect(snap?.paidAt).toBe(new Date(1766224800 * 1000).toISOString());

    spy.mockResolvedValueOnce(jsonResponse({ id: "pi_3Abc123", status: "canceled" }));
    const cancel = await stripe.cancel!("pi_3Abc123", { secret_key: "sk_test_stripe" }, {});
    expect(cancel.ok).toBe(true);
    expect(String(spy.mock.calls[1]?.[0])).toBe("https://api.stripe.com/v1/payment_intents/pi_3Abc123/cancel");

    spy.mockResolvedValueOnce(jsonResponse({ id: "re_123", status: "succeeded" }));
    const refund = await stripe.refund!("pi_3Abc123", 12990, { secret_key: "sk_test_stripe" }, {});
    expect(refund.ok).toBe(true);
    expect(refund.refundId).toBe("re_123");
    const refundForm = new URLSearchParams(String(spy.mock.calls[2]?.[1]?.body));
    expect(refundForm.get("payment_intent")).toBe("pi_3Abc123");
    expect(refundForm.get("amount")).toBe("12990");

    spy.mockResolvedValueOnce(jsonResponse({ available: [] }));
    const verify = await stripe.verify!({ secret_key: "sk_test_stripe" }, {});
    expect(verify.ok).toBe(true);
    expect(verify.message).toContain("aceita");
  });

  it("retorna null na consulta quando a Stripe responde erro", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ error: { message: "No such payment_intent" } }, 404));
    const snap = await stripe.getPayment("pi_inexistente", { secret_key: "sk_test_stripe" }, {});
    expect(snap).toBeNull();
  });
});
