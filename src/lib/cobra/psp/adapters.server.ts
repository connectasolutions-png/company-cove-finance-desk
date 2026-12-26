/**
 * Fase 54 — Adaptadores reais por PSP: Mercado Pago, Asaas, Efí Bank e PagBank.
 * Cada adaptador chama a API oficial do provedor. Sem credenciais válidas retorna erro real.
 */
import type {
  PspAdapter,
  PspChargeInput,
  PspChargeResult,
  PspCredentials,
  PspPaymentSnapshot,
} from "./types";

function timeout(ms = 20_000): AbortSignal {
  return AbortSignal.timeout(ms);
}

function errText(err: unknown): string {
  return err instanceof Error ? err.message : "Falha de rede ao contatar o PSP.";
}

function digits(value: string | undefined): string {
  return (value ?? "").replace(/\D+/g, "");
}

function onlyDigitsOrEmpty(value: string | undefined): string {
  return digits(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? (value as Array<Record<string, unknown>>) : [];
}

function firstError(value: unknown): string {
  const arr = asArray(value);
  return String(arr[0]?.["description"] ?? arr[0]?.["message"] ?? "");
}

function mapStatus(raw: string): PspChargeResult["status"] {
  const s = (raw ?? "").toLowerCase();
  if (["approved", "paid", "received", "confirmed", "received_in_cash", "pago", "paid_out", "succeeded"].includes(s)) return "paid";
  if (
    [
      "authorized",
      "in_process",
      "processing",
      "analysis",
      "awaiting_risk_analysis",
      "pending",
      "requires_action",
      "requires_payment_method",
      "requires_confirmation",
      "requires_capture",
      "waiting_payment",
    ].includes(s)
  ) {
    return "pending";
  }
  if (["refunded", "charged_back", "estornado"].includes(s)) return "refunded";
  if (["cancelled", "canceled", "rejected", "declined", "failed", "expired", "overdue", "refused"].includes(s)) return "cancelled";
  return "unknown";
}

// ── Mercado Pago ─────────────────────────────────────────────────────────────
const mercadoPagoAdapter: PspAdapter = {
  key: "mercadopago",
  async createCharge(input, creds): Promise<PspChargeResult> {
    const token = String(creds["access_token"] ?? "").trim();
    if (!token) return { ok: false, pspChargeId: "", status: "failed", error: "Access Token do Mercado Pago não configurado." };
    const body: Record<string, unknown> = {
      transaction_amount: Math.round(input.amountCents) / 100,
      description: input.description,
      external_reference: input.externalReference,
      notification_url: input.metadata?.["webhook_url"],
      payer: {
        email: input.payer.email || "pagador@connectfinance.app",
        first_name: input.payer.name.split(/\s+/)[0] || input.payer.name,
        last_name: input.payer.name.split(/\s+/).slice(1).join(" ") || undefined,
        identification: input.payer.document
          ? { type: input.payer.document.replace(/\D/g, "").length === 11 ? "CPF" : "CNPJ", number: input.payer.document.replace(/\D/g, "") }
          : undefined,
      },
      payment_method_id: input.method === "pix" ? "pix" : input.method === "boleto" ? "bolbradesco" : undefined,
      date_of_expiration: input.expiresInMinutes
        ? new Date(Date.now() + input.expiresInMinutes * 60_000).toISOString().replace(/\.\d{3}Z$/, ".000-03:00")
        : undefined,
    };
    if (input.method === "card") {
      body["token"] = input.cardToken;
      body["installments"] = input.installments ?? 1;
      body["payment_method_id"] = input.cardPaymentToken;
    }
    try {
      const resp = await fetch("https://api.mercadopago.com/v1/payments", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-Idempotency-Key": input.externalReference },
        body: JSON.stringify(body),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        return { ok: false, pspChargeId: "", status: "failed", error: `Mercado Pago HTTP ${resp.status}: ${String(payload["message"] ?? "").slice(0, 240)}`, raw: payload };
      }
      const txData = asRecord(payload["point_of_interaction"]);
      const tx = asRecord(txData["transaction_data"]);
      const details = asRecord(payload["transaction_details"]);
      const feeDetails = asArray(payload["fee_details"]);
      const feeCents = feeDetails.reduce((s, f) => s + Math.round(Number(f["amount"] ?? 0) * 100), 0);
      return {
        ok: true,
        pspChargeId: String(payload["id"] ?? ""),
        status: mapStatus(String(payload["status"] ?? "")),
        qrCode: String(tx["qr_code"] ?? ""),
        qrCodeBase64: String(tx["qr_code_base64"] ?? ""),
        ticketUrl: String(tx["ticket_url"] ?? ""),
        barcode: String(payload["barcode"] ?? ""),
        digitableLine: String(details["digitable_line"] ?? ""),
        pdfUrl: String(tx["ticket_url"] ?? ""),
        feeCents: feeCents || undefined,
        netAmountCents: details["net_received_amount"] !== undefined
          ? Math.round(Number(details["net_received_amount"]) * 100)
          : undefined,
        expiresAt: payload["date_of_expiration"] ? String(payload["date_of_expiration"]) : undefined,
        raw: payload,
      };
    } catch (err) {
      return { ok: false, pspChargeId: "", status: "failed", error: errText(err) };
    }
  },
  async getPayment(pspChargeId, creds): Promise<PspPaymentSnapshot | null> {
    const token = String(creds["access_token"] ?? "").trim();
    if (!token) return null;
    try {
      const resp = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(pspChargeId)}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: timeout(),
      });
      if (!resp.ok) return null;
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      const details = asRecord(payload["transaction_details"]);
      const feeDetails = asArray(payload["fee_details"]);
      const feeCents = feeDetails.reduce((s, f) => s + Math.round(Number(f["amount"] ?? 0) * 100), 0);
      return {
        pspChargeId,
        status: mapStatus(String(payload["status"] ?? "")),
        amountCents: Math.round(Number(payload["transaction_amount"] ?? 0) * 100),
        feeCents: feeCents || undefined,
        netAmountCents: details["net_received_amount"] !== undefined
          ? Math.round(Number(details["net_received_amount"]) * 100)
          : undefined,
        paidAt: payload["date_approved"] ? String(payload["date_approved"]) : undefined,
        settledAt: payload["money_release_date"] ? String(payload["money_release_date"]) : undefined,
        raw: payload,
      };
    } catch {
      return null;
    }
  },
  async cancel(pspChargeId, creds) {
    const token = String(creds["access_token"] ?? "").trim();
    if (!token) return { ok: false, error: "Access Token não configurado." };
    try {
      const resp = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(pspChargeId)}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" }),
        signal: timeout(),
      });
      return resp.ok ? { ok: true } : { ok: false, error: `Mercado Pago HTTP ${resp.status}` };
    } catch (err) {
      return { ok: false, error: errText(err) };
    }
  },
  async refund(pspChargeId, amountCents, creds) {
    const token = String(creds["access_token"] ?? "").trim();
    if (!token) return { ok: false, error: "Access Token não configurado." };
    try {
      const resp = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(pspChargeId)}/refunds`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(amountCents ? { amount: Math.round(amountCents) / 100 } : {}),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) return { ok: false, error: `Mercado Pago HTTP ${resp.status}: ${String(payload["message"] ?? "")}` };
      return { ok: true, refundId: String(payload["id"] ?? "") };
    } catch (err) {
      return { ok: false, error: errText(err) };
    }
  },
  async verify(creds) {
    const token = String(creds["access_token"] ?? "").trim();
    if (!token) return { ok: false, message: "Informe o Access Token." };
    try {
      const resp = await fetch("https://api.mercadopago.com/users/me", {
        headers: { Authorization: `Bearer ${token}` },
        signal: timeout(10_000),
      });
      if (resp.ok) {
        const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        return { ok: true, message: `Conta Mercado Pago verificada: ${String(payload["nickname"] ?? payload["id"] ?? "")}` };
      }
      return { ok: false, message: `Mercado Pago retornou HTTP ${resp.status}.` };
    } catch (err) {
      return { ok: false, message: errText(err) };
    }
  },
};

// ── Asaas ────────────────────────────────────────────────────────────────────
function asaasBase(creds: PspCredentials): string {
  const sandbox = String(creds["environment"] ?? "").toLowerCase() === "sandbox";
  return sandbox ? "https://sandbox.asaas.com/api/v3" : "https://api.asaas.com/v3";
}

const asaasAdapter: PspAdapter = {
  key: "asaas",
  async createCharge(input, creds, config): Promise<PspChargeResult> {
    const apiKey = String(creds["api_key"] ?? "").trim();
    if (!apiKey) return { ok: false, pspChargeId: "", status: "failed", error: "API Key do Asaas não configurada." };
    const base = asaasBase(creds);
    const headers = { access_token: apiKey, "Content-Type": "application/json" };
    try {
      // 1) Cria/obtém o cliente no Asaas
      const customerResp = await fetch(`${base}/customers`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: input.payer.name,
          cpfCnpj: onlyDigitsOrEmpty(input.payer.document) || undefined,
          email: input.payer.email || undefined,
          mobilePhone: onlyDigitsOrEmpty(input.payer.phone) || undefined,
          externalReference: input.externalReference,
        }),
        signal: timeout(),
      });
      const customer = (await customerResp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!customerResp.ok || !customer["id"]) {
        return { ok: false, pspChargeId: "", status: "failed", error: `Asaas (cliente) HTTP ${customerResp.status}: ${(firstError(customer["errors"]) || String(customer["errors"] ?? "")).slice(0, 240)}`, raw: customer };
      }
      const billingType = input.method === "boleto" ? "BOLETO" : input.method === "card" ? "CREDIT_CARD" : "PIX";
      const dueDate = input.dueDate ?? new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      const body: Record<string, unknown> = {
        customer: customer["id"],
        billingType,
        value: Math.round(input.amountCents) / 100,
        dueDate,
        description: input.description,
        externalReference: input.externalReference,
      };
      if (input.method === "card" && input.cardToken) {
        body["creditCardToken"] = input.cardToken;
        body["installmentCount"] = input.installments ?? 1;
      }
      if (input.split?.length) {
        body["split"] = input.split.map((s) => ({
          walletId: s.recipientId,
          value: Math.round(s.amountCents) / 100,
        }));
      }
      const resp = await fetch(`${base}/payments`, { method: "POST", headers, body: JSON.stringify(body), signal: timeout() });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok || !payload["id"]) {
        return { ok: false, pspChargeId: "", status: "failed", error: `Asaas HTTP ${resp.status}: ${(firstError(payload["errors"]) || String(payload["errors"] ?? "")).slice(0, 240)}`, raw: payload };
      }
      const pspChargeId = String(payload["id"]);
      let qrCode = "";
      let qrCodeBase64 = "";
      let ticketUrl = String(payload["invoiceUrl"] ?? "");
      let barcode = String(payload["nossoNumero"] ?? "");
      let digitableLine = String(payload["nossoNumero"] ?? "");
      let pdfUrl = String(payload["invoiceUrl"] ?? "");
      if (input.method === "pix") {
        const qrResp = await fetch(`${base}/payments/${pspChargeId}/pixQrCode`, { headers, signal: timeout() });
        const qr = (await qrResp.json().catch(() => ({}))) as Record<string, unknown>;
        if (qrResp.ok) {
          qrCode = String(qr["payload"] ?? "");
          qrCodeBase64 = String(qr["encodedImage"] ?? "");
          ticketUrl = ticketUrl || String(qr["payload"] ?? "");
        }
      }
      if (input.method === "boleto") {
        const idResp = await fetch(`${base}/payments/${pspChargeId}/identificationField`, { headers, signal: timeout() });
        const idf = (await idResp.json().catch(() => ({}))) as Record<string, unknown>;
        if (idResp.ok) {
          digitableLine = String(idf["identificationField"] ?? digitableLine);
          barcode = String(idf["barCode"] ?? barcode);
        }
        pdfUrl = String(payload["bankSlipUrl"] ?? pdfUrl);
      }
      return {
        ok: true,
        pspChargeId,
        status: mapStatus(String(payload["status"] ?? "PENDING")),
        qrCode,
        qrCodeBase64,
        ticketUrl,
        barcode,
        digitableLine,
        pdfUrl,
        checkoutUrl: String(payload["invoiceUrl"] ?? ""),
        feeCents: payload["netValue"] !== undefined ? Math.round((Number(payload["value"] ?? 0) - Number(payload["netValue"] ?? 0)) * 100) : undefined,
        netAmountCents: payload["netValue"] !== undefined ? Math.round(Number(payload["netValue"]) * 100) : undefined,
        expiresAt: payload["dueDate"] ? `${String(payload["dueDate"])}T23:59:59Z` : undefined,
        raw: payload,
      };
    } catch (err) {
      return { ok: false, pspChargeId: "", status: "failed", error: errText(err) };
    }
  },
  async getPayment(pspChargeId, creds): Promise<PspPaymentSnapshot | null> {
    const apiKey = String(creds["api_key"] ?? "").trim();
    if (!apiKey) return null;
    try {
      const resp = await fetch(`${asaasBase(creds)}/payments/${encodeURIComponent(pspChargeId)}`, {
        headers: { access_token: apiKey },
        signal: timeout(),
      });
      if (!resp.ok) return null;
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      return {
        pspChargeId,
        status: mapStatus(String(payload["status"] ?? "")),
        amountCents: Math.round(Number(payload["value"] ?? 0) * 100),
        feeCents: payload["netValue"] !== undefined ? Math.round((Number(payload["value"] ?? 0) - Number(payload["netValue"] ?? 0)) * 100) : undefined,
        netAmountCents: payload["netValue"] !== undefined ? Math.round(Number(payload["netValue"]) * 100) : undefined,
        paidAt: payload["paymentDate"] ? `${String(payload["paymentDate"])}T12:00:00Z` : undefined,
        raw: payload,
      };
    } catch {
      return null;
    }
  },
  async cancel(pspChargeId, creds) {
    const apiKey = String(creds["api_key"] ?? "").trim();
    if (!apiKey) return { ok: false, error: "API Key não configurada." };
    try {
      const resp = await fetch(`${asaasBase(creds)}/payments/${encodeURIComponent(pspChargeId)}`, {
        method: "DELETE",
        headers: { access_token: apiKey },
        signal: timeout(),
      });
      return resp.ok ? { ok: true } : { ok: false, error: `Asaas HTTP ${resp.status}` };
    } catch (err) {
      return { ok: false, error: errText(err) };
    }
  },
  async refund(pspChargeId, amountCents, creds) {
    const apiKey = String(creds["api_key"] ?? "").trim();
    if (!apiKey) return { ok: false, error: "API Key não configurada." };
    try {
      const resp = await fetch(`${asaasBase(creds)}/payments/${encodeURIComponent(pspChargeId)}/refund`, {
        method: "POST",
        headers: { access_token: apiKey, "Content-Type": "application/json" },
        body: JSON.stringify(amountCents ? { value: Math.round(amountCents) / 100 } : {}),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) return { ok: false, error: `Asaas HTTP ${resp.status}: ${firstError(payload["errors"])}` };
      return { ok: true, refundId: String(payload["id"] ?? "") };
    } catch (err) {
      return { ok: false, error: errText(err) };
    }
  },
  async verify(creds) {
    const apiKey = String(creds["api_key"] ?? "").trim();
    if (!apiKey) return { ok: false, message: "Informe a API Key do Asaas." };
    try {
      const resp = await fetch(`${asaasBase(creds)}/myAccount`, {
        headers: { access_token: apiKey },
        signal: timeout(10_000),
      });
      if (resp.ok) {
        const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        return { ok: true, message: `Conta Asaas verificada: ${String(payload["name"] ?? payload["email"] ?? "")}` };
      }
      return { ok: false, message: `Asaas retornou HTTP ${resp.status}. Verifique a API Key.` };
    } catch (err) {
      return { ok: false, message: errText(err) };
    }
  },
};

// ── Efí Bank (Gerencianet) ───────────────────────────────────────────────────
async function efiToken(creds: PspCredentials): Promise<{ token: string; base: string } | { error: string }> {
  const clientId = String(creds["client_id"] ?? "").trim();
  const clientSecret = String(creds["client_secret"] ?? "").trim();
  if (!clientId || !clientSecret) return { error: "Client ID e Client Secret da Efí não configurados." };
  const sandbox = String(creds["environment"] ?? "").toLowerCase() === "sandbox";
  const base = sandbox ? "https://sandbox.api-pix.efipay.com.br" : "https://api-pix.efipay.com.br";
  const basic = btoa(`${clientId}:${clientSecret}`);
  try {
    const resp = await fetch(`${base}/oauth/token`, {
      method: "POST",
      headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json" },
      body: JSON.stringify({ grant_type: "client_credentials" }),
      signal: timeout(),
    });
    const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok || !payload["access_token"]) {
      return { error: `Efí HTTP ${resp.status}: ${String(payload["error_description"] ?? payload["error"] ?? "").slice(0, 200)}` };
    }
    return { token: String(payload["access_token"]), base };
  } catch (err) {
    return { error: errText(err) };
  }
}

const efiAdapter: PspAdapter = {
  key: "efi",
  async createCharge(input, creds): Promise<PspChargeResult> {
    const auth = await efiToken(creds);
    if ("error" in auth) return { ok: false, pspChargeId: "", status: "failed", error: auth.error };
    try {
      const txid = input.externalReference.replace(/[^a-zA-Z0-9]/g, "").slice(0, 35) || `cf${Date.now()}`;
      const resp = await fetch(`${auth.base}/v2/cob/${txid}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${auth.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          calendario: { expiracao: Math.max(300, (input.expiresInMinutes ?? 30) * 60) },
          devedor: input.payer.document
            ? { cpf: onlyDigitsOrEmpty(input.payer.document), nome: input.payer.name }
            : { nome: input.payer.name },
          valor: { original: (Math.round(input.amountCents) / 100).toFixed(2) },
          chave: String(creds["pix_key"] ?? "").trim() || undefined,
          solicitacaoPagador: input.description.slice(0, 140),
        }),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        return { ok: false, pspChargeId: "", status: "failed", error: `Efí HTTP ${resp.status}: ${String(payload["mensagem"] ?? payload["nome"] ?? "").slice(0, 240)}`, raw: payload };
      }
      const loc = asRecord(payload["loc"]);
      const calendario = asRecord(payload["calendario"]);
      let qrCode = String(payload["pixCopiaECola"] ?? "");
      let qrCodeBase64 = "";
      if (loc["id"]) {
        const qrResp = await fetch(`${auth.base}/v2/loc/${String(loc["id"])}/qrcode`, {
          headers: { Authorization: `Bearer ${auth.token}` },
          signal: timeout(),
        });
        const qr = (await qrResp.json().catch(() => ({}))) as Record<string, unknown>;
        if (qrResp.ok) {
          qrCode = String(qr["qrcode"] ?? qrCode);
          qrCodeBase64 = String(qr["imagemQrcode"] ?? "");
        }
      }
      return {
        ok: true,
        pspChargeId: String(payload["txid"] ?? txid),
        status: mapStatus(String(payload["status"] ?? "ATIVA")),
        qrCode,
        qrCodeBase64,
        ticketUrl: qrCode,
        expiresAt: calendario["criacao"]
          ? new Date(new Date(String(calendario["criacao"])).getTime() + Number(calendario["expiracao"] ?? 1800) * 1000).toISOString()
          : undefined,
        raw: payload,
      };
    } catch (err) {
      return { ok: false, pspChargeId: "", status: "failed", error: errText(err) };
    }
  },
  async getPayment(pspChargeId, creds): Promise<PspPaymentSnapshot | null> {
    const auth = await efiToken(creds);
    if ("error" in auth) return null;
    try {
      const resp = await fetch(`${auth.base}/v2/cob/${encodeURIComponent(pspChargeId)}`, {
        headers: { Authorization: `Bearer ${auth.token}` },
        signal: timeout(),
      });
      if (!resp.ok) return null;
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      const pix = asArray(payload["pix"]);
      const valor = asRecord(payload["valor"]);
      return {
        pspChargeId,
        status: mapStatus(String(payload["status"] ?? "")),
        amountCents: Math.round(Number(valor["original"] ?? 0) * 100),
        paidAt: pix[0]?.["horario"] ? String(pix[0]["horario"]) : undefined,
        raw: payload,
      };
    } catch {
      return null;
    }
  },
  async cancel(pspChargeId, creds) {
    const auth = await efiToken(creds);
    if ("error" in auth) return { ok: false, error: auth.error };
    try {
      const resp = await fetch(`${auth.base}/v2/cob/${encodeURIComponent(pspChargeId)}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${auth.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status: "REMOVIDA_PELO_USUARIO_RECEBEDOR" }),
        signal: timeout(),
      });
      return resp.ok ? { ok: true } : { ok: false, error: `Efí HTTP ${resp.status}` };
    } catch (err) {
      return { ok: false, error: errText(err) };
    }
  },
  async verify(creds) {
    const auth = await efiToken(creds);
    if ("error" in auth) return { ok: false, message: auth.error };
    return { ok: true, message: "Credenciais Efí aceitas (token obtido com sucesso)." };
  },
};

// ── PagBank ──────────────────────────────────────────────────────────────────
const pagbankAdapter: PspAdapter = {
  key: "pagbank",
  async createCharge(input, creds): Promise<PspChargeResult> {
    const token = String(creds["token"] ?? "").trim();
    if (!token) return { ok: false, pspChargeId: "", status: "failed", error: "Token do PagBank não configurado." };
    const base = String(creds["environment"] ?? "").toLowerCase() === "sandbox"
      ? "https://sandbox.api.pagseguro.com"
      : "https://api.pagseguro.com";
    const body: Record<string, unknown> = {
      reference_id: input.externalReference,
      description: input.description,
      customer: {
        name: input.payer.name,
        email: input.payer.email || "pagador@connectfinance.app",
        tax_id: onlyDigitsOrEmpty(input.payer.document) || undefined,
        phones: input.payer.phone
          ? [{ country: "55", area: onlyDigitsOrEmpty(input.payer.phone).slice(0, 2), number: onlyDigitsOrEmpty(input.payer.phone).slice(2), type: "MOBILE" }]
          : undefined,
      },
      items: [{ reference_id: input.externalReference, name: input.description.slice(0, 60), quantity: 1, unit_amount: Math.round(input.amountCents) }],
      notification_urls: input.metadata?.["webhook_url"] ? [String(input.metadata["webhook_url"])] : undefined,
    };
    if (input.method === "pix") {
      body["qr_codes"] = [{ amount: { value: Math.round(input.amountCents) }, expiration_date: input.expiresInMinutes ? new Date(Date.now() + input.expiresInMinutes * 60_000).toISOString() : undefined }];
    } else if (input.method === "boleto") {
      body["charges"] = [{
        reference_id: input.externalReference,
        description: input.description,
        amount: { value: Math.round(input.amountCents), currency: "BRL" },
        payment_method: {
          type: "BOLETO",
          boleto: {
            due_date: input.dueDate ?? new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
            instruction_lines: { line_1: "Pagamento referente a cobrança", line_2: "Connect Finance" },
          },
        },
      }];
    } else if (input.method === "card" && input.cardToken) {
      body["charges"] = [{
        reference_id: input.externalReference,
        description: input.description,
        amount: { value: Math.round(input.amountCents), currency: "BRL" },
        payment_method: { type: "CREDIT_CARD", installments: input.installments ?? 1, capture: true, card: { encrypted: input.cardToken } },
      }];
    }
    try {
      const resp = await fetch(`${base}/orders`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        return { ok: false, pspChargeId: "", status: "failed", error: `PagBank HTTP ${resp.status}: ${(firstError(payload["error_messages"]) || String(payload["message"] ?? "")).slice(0, 240)}`, raw: payload };
      }
      const qrCodes = asArray(payload["qr_codes"]);
      const charges = asArray(payload["charges"]);
      const boleto = asRecord(asRecord(charges[0]?.["payment_method"])["boleto"]);
      const links = asArray(qrCodes[0]?.["links"]);
      const orderLinks = asArray(payload["links"]);
      return {
        ok: true,
        pspChargeId: String(payload["id"] ?? ""),
        status: mapStatus(String(charges[0]?.["status"] ?? payload["status"] ?? "WAITING")),
        qrCode: String(qrCodes[0]?.["text"] ?? ""),
        qrCodeBase64: "",
        ticketUrl: String(links.find((l) => l["rel"] === "QRCODE.PNG")?.["href"] ?? ""),
        barcode: String(boleto["barcode"] ?? ""),
        digitableLine: String(boleto["formatted_line"] ?? ""),
        pdfUrl: String(asRecord(boleto["pdf"])["href"] ?? ""),
        checkoutUrl: String(orderLinks.find((l) => l["rel"] === "PAY")?.["href"] ?? ""),
        expiresAt: qrCodes[0]?.["expiration_date"] ? String(qrCodes[0]["expiration_date"]) : undefined,
        raw: payload,
      };
    } catch (err) {
      return { ok: false, pspChargeId: "", status: "failed", error: errText(err) };
    }
  },
  async getPayment(pspChargeId, creds): Promise<PspPaymentSnapshot | null> {
    const token = String(creds["token"] ?? "").trim();
    if (!token) return null;
    const base = String(creds["environment"] ?? "").toLowerCase() === "sandbox"
      ? "https://sandbox.api.pagseguro.com"
      : "https://api.pagseguro.com";
    try {
      const resp = await fetch(`${base}/orders/${encodeURIComponent(pspChargeId)}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: timeout(),
      });
      if (!resp.ok) return null;
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      const charges = asArray(payload["charges"]);
      const qrCodes = asArray(payload["qr_codes"]);
      const amount = Number(asRecord(charges[0]?.["amount"])["value"] ?? asRecord(qrCodes[0]?.["amount"])["value"] ?? 0);
      return {
        pspChargeId,
        status: mapStatus(String(charges[0]?.["status"] ?? payload["status"] ?? "")),
        amountCents: Math.round(amount),
        paidAt: charges[0]?.["paid_at"] ? String(charges[0]["paid_at"]) : undefined,
        raw: payload,
      };
    } catch {
      return null;
    }
  },
  async cancel(pspChargeId, creds) {
    const token = String(creds["token"] ?? "").trim();
    if (!token) return { ok: false, error: "Token não configurado." };
    const base = String(creds["environment"] ?? "").toLowerCase() === "sandbox"
      ? "https://sandbox.api.pagseguro.com"
      : "https://api.pagseguro.com";
    try {
      const resp = await fetch(`${base}/orders/${encodeURIComponent(pspChargeId)}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({}),
        signal: timeout(),
      });
      return resp.ok ? { ok: true } : { ok: false, error: `PagBank HTTP ${resp.status}` };
    } catch (err) {
      return { ok: false, error: errText(err) };
    }
  },
  async refund(pspChargeId, amountCents, creds) {
    const token = String(creds["token"] ?? "").trim();
    if (!token) return { ok: false, error: "Token não configurado." };
    const base = String(creds["environment"] ?? "").toLowerCase() === "sandbox"
      ? "https://sandbox.api.pagseguro.com"
      : "https://api.pagseguro.com";
    try {
      const resp = await fetch(`${base}/charges/${encodeURIComponent(pspChargeId)}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(amountCents ? { amount: { value: Math.round(amountCents) } } : {}),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) return { ok: false, error: `PagBank HTTP ${resp.status}: ${String(payload["message"] ?? "")}` };
      return { ok: true, refundId: String(payload["id"] ?? "") };
    } catch (err) {
      return { ok: false, error: errText(err) };
    }
  },
  async verify(creds) {
    const token = String(creds["token"] ?? "").trim();
    if (!token) return { ok: false, message: "Informe o token do PagBank." };
    const base = String(creds["environment"] ?? "").toLowerCase() === "sandbox"
      ? "https://sandbox.api.pagseguro.com"
      : "https://api.pagseguro.com";
    try {
      const resp = await fetch(`${base}/public-keys`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: timeout(10_000),
      });
      if (resp.ok) return { ok: true, message: "Token PagBank aceito." };
      return { ok: false, message: `PagBank retornou HTTP ${resp.status}. Verifique o token.` };
    } catch (err) {
      return { ok: false, message: errText(err) };
    }
  },
};

// ── Pagar.me (API v5 — Orders) ───────────────────────────────────────────────
const PAGARME_BASE = "https://api.pagar.me/core/v5";

function pagarmeAuth(creds: PspCredentials): string {
  const secret = String(creds["secret_key"] ?? "").trim();
  return `Basic ${btoa(`${secret}:`)}`;
}

function pagarmeStatus(raw: string): PspChargeResult["status"] {
  const s = (raw ?? "").toLowerCase();
  if (["paid", "captured"].includes(s)) return "paid";
  if (["pending", "waiting_payment", "authorized_pending_capture", "processing"].includes(s)) return "pending";
  if (["refunded", "chargedback"].includes(s)) return "refunded";
  if (["canceled", "failed", "not_authorized", "voided"].includes(s)) return "cancelled";
  return mapStatus(s);
}

const pagarmeAdapter: PspAdapter = {
  key: "pagarme",
  async createCharge(input, creds): Promise<PspChargeResult> {
    const secret = String(creds["secret_key"] ?? "").trim();
    if (!secret) return { ok: false, pspChargeId: "", status: "failed", error: "Secret Key do Pagar.me não configurada." };
    const amount = Math.round(input.amountCents);
    const payment: Record<string, unknown> = {
      payment_method: input.method === "boleto" ? "boleto" : input.method === "card" ? "credit_card" : "pix",
      amount,
    };
    if (input.method === "pix") {
      payment["pix"] = { expires_in: Math.max(300, (input.expiresInMinutes ?? 3600)) };
    } else if (input.method === "boleto") {
      payment["boleto"] = {
        due_at: input.dueDate ? new Date(`${input.dueDate}T23:59:59Z`) : new Date(Date.now() + 3 * 86400000),
        instructions: input.description.slice(0, 120),
      };
    } else if (input.method === "card") {
      payment["credit_card"] = {
        installments: input.installments ?? 1,
        card_token: input.cardToken,
        capture: true,
      };
    }
    const body = {
      customer: {
        name: input.payer.name,
        email: input.payer.email || "pagador@connectfinance.app",
        document: onlyDigitsOrEmpty(input.payer.document) || undefined,
        type: onlyDigitsOrEmpty(input.payer.document).length === 14 ? "company" : "individual",
        phones: input.payer.phone
          ? {
              mobile_phone: {
                country_code: "55",
                area_code: onlyDigitsOrEmpty(input.payer.phone).slice(0, 2),
                number: onlyDigitsOrEmpty(input.payer.phone).slice(2),
              },
            }
          : undefined,
      },
      items: [
        {
          amount,
          description: input.description.slice(0, 120),
          quantity: 1,
          code: input.externalReference.slice(0, 60),
        },
      ],
      payments: [payment],
      closed: true,
      metadata: { external_reference: input.externalReference },
    };
    try {
      const resp = await fetch(`${PAGARME_BASE}/orders`, {
        method: "POST",
        headers: { Authorization: pagarmeAuth(creds), "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        return {
          ok: false,
          pspChargeId: "",
          status: "failed",
          error: `Pagar.me HTTP ${resp.status}: ${String(payload["message"] ?? "").slice(0, 240)}`,
          raw: payload,
        };
      }
      const charges = asArray(payload["charges"]);
      const charge = charges[0] ?? {};
      const tx = asRecord(charge["last_transaction"]);
      const status = pagarmeStatus(String(charge["status"] ?? payload["status"] ?? ""));
      return {
        ok: true,
        pspChargeId: String(payload["id"] ?? ""),
        status,
        qrCode: String(tx["qr_code"] ?? ""),
        qrCodeBase64: "",
        ticketUrl: String(tx["qr_code_url"] ?? tx["url"] ?? ""),
        barcode: String(tx["barcode"] ?? ""),
        digitableLine: String(tx["line"] ?? ""),
        pdfUrl: String(tx["pdf"] ?? ""),
        cardBrand: tx["brand"] ? String(tx["brand"]) : undefined,
        cardLast4: tx["last_four_digits"] ? String(tx["last_four_digits"]) : undefined,
        authorizationCode: tx["authorization_code"] ? String(tx["authorization_code"]) : undefined,
        declineReason: tx["acquirer_message"] ? String(tx["acquirer_message"]) : undefined,
        expiresAt: tx["expires_at"] ? String(tx["expires_at"]) : undefined,
        raw: payload,
      };
    } catch (err) {
      return { ok: false, pspChargeId: "", status: "failed", error: errText(err) };
    }
  },
  async getPayment(pspChargeId, creds): Promise<PspPaymentSnapshot | null> {
    const secret = String(creds["secret_key"] ?? "").trim();
    if (!secret) return null;
    try {
      const resp = await fetch(`${PAGARME_BASE}/orders/${encodeURIComponent(pspChargeId)}`, {
        headers: { Authorization: pagarmeAuth(creds) },
        signal: timeout(),
      });
      if (!resp.ok) return null;
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      const charge = asArray(payload["charges"])[0] ?? {};
      const amount = Number(charge["amount"] ?? 0);
      return {
        pspChargeId,
        status: pagarmeStatus(String(charge["status"] ?? payload["status"] ?? "")),
        amountCents: Math.round(amount),
        paidAt: charge["paid_at"] ? String(charge["paid_at"]) : undefined,
        raw: payload,
      };
    } catch {
      return null;
    }
  },
  async cancel(pspChargeId, creds) {
    const secret = String(creds["secret_key"] ?? "").trim();
    if (!secret) return { ok: false, error: "Secret Key não configurada." };
    try {
      const resp = await fetch(`${PAGARME_BASE}/orders/${encodeURIComponent(pspChargeId)}/closed`, {
        method: "DELETE",
        headers: { Authorization: pagarmeAuth(creds) },
        signal: timeout(),
      });
      return resp.ok ? { ok: true } : { ok: false, error: `Pagar.me HTTP ${resp.status}` };
    } catch (err) {
      return { ok: false, error: errText(err) };
    }
  },
  async refund(pspChargeId, amountCents, creds) {
    const secret = String(creds["secret_key"] ?? "").trim();
    if (!secret) return { ok: false, error: "Secret Key não configurada." };
    try {
      const resp = await fetch(`${PAGARME_BASE}/charges/${encodeURIComponent(pspChargeId)}/refund`, {
        method: "POST",
        headers: { Authorization: pagarmeAuth(creds), "Content-Type": "application/json" },
        body: JSON.stringify(amountCents ? { amount: Math.round(amountCents) } : {}),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) return { ok: false, error: `Pagar.me HTTP ${resp.status}: ${String(payload["message"] ?? "")}` };
      return { ok: true, refundId: String(payload["id"] ?? "") };
    } catch (err) {
      return { ok: false, error: errText(err) };
    }
  },
  async verify(creds) {
    const secret = String(creds["secret_key"] ?? "").trim();
    if (!secret) return { ok: false, message: "Informe a Secret Key do Pagar.me." };
    try {
      const resp = await fetch(`${PAGARME_BASE}/orders?size=1`, {
        headers: { Authorization: pagarmeAuth(creds) },
        signal: timeout(10_000),
      });
      if (resp.ok) return { ok: true, message: "Credencial Pagar.me aceita." };
      return { ok: false, message: `Pagar.me retornou HTTP ${resp.status}. Verifique a Secret Key.` };
    } catch (err) {
      return { ok: false, message: errText(err) };
    }
  },
};

// ── Stripe (Payment Intents em BRL) ──────────────────────────────────────────
const STRIPE_BASE = "https://api.stripe.com/v1";

function stripeForm(data: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined && v !== "") params.append(k, String(v));
  }
  return params.toString();
}

const stripeAdapter: PspAdapter = {
  key: "stripe",
  async createCharge(input, creds): Promise<PspChargeResult> {
    const secret = String(creds["secret_key"] ?? "").trim();
    if (!secret) return { ok: false, pspChargeId: "", status: "failed", error: "Secret Key da Stripe não configurada." };
    const methodType = input.method === "boleto" ? "boleto" : input.method === "card" ? "card" : "pix";
    const form = stripeForm({
      amount: Math.round(input.amountCents),
      currency: "brl",
      description: input.description.slice(0, 240),
      "metadata[external_reference]": input.externalReference,
      "automatic_payment_methods[enabled]": methodType === "card" ? "true" : undefined,
      payment_method_types: methodType === "card" ? undefined : methodType,
      "payment_method_data[type]": methodType,
      "payment_method_data[billing_details][name]": input.payer.name,
      "payment_method_data[billing_details][email]": input.payer.email || "pagador@connectfinance.app",
      "payment_method_data[billing_details][address][country]": "BR",
      "payment_method_data[billing_details][tax_id]": onlyDigitsOrEmpty(input.payer.document) || undefined,
      confirm: "true",
      "next_action[pix_display_qr_code][expires_at]": undefined,
    });
    try {
      const resp = await fetch(`${STRIPE_BASE}/payment_intents`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": input.externalReference,
        },
        body: form,
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        const errObj = asRecord(payload["error"]);
        return {
          ok: false,
          pspChargeId: "",
          status: "failed",
          error: `Stripe HTTP ${resp.status}: ${String(errObj["message"] ?? "").slice(0, 240)}`,
          raw: payload,
        };
      }
      const nextAction = asRecord(payload["next_action"]);
      const pixQr = asRecord(nextAction["pix_display_qr_code"]);
      const boleto = asRecord(nextAction["boleto_display_details"]);
      const lastSetup = asRecord(payload["last_payment_error"]);
      return {
        ok: true,
        pspChargeId: String(payload["id"] ?? ""),
        status: mapStatus(String(payload["status"] ?? "")),
        qrCode: String(pixQr["data"] ?? ""),
        qrCodeBase64: "",
        ticketUrl: String(pixQr["hosted_instructions_url"] ?? boleto["hosted_voucher_url"] ?? ""),
        barcode: String(boleto["number"] ?? ""),
        digitableLine: String(boleto["number"] ?? ""),
        pdfUrl: String(boleto["hosted_voucher_url"] ?? ""),
        checkoutUrl: String(pixQr["hosted_instructions_url"] ?? boleto["hosted_voucher_url"] ?? ""),
        declineReason: lastSetup["message"] ? String(lastSetup["message"]) : undefined,
        raw: payload,
      };
    } catch (err) {
      return { ok: false, pspChargeId: "", status: "failed", error: errText(err) };
    }
  },
  async getPayment(pspChargeId, creds): Promise<PspPaymentSnapshot | null> {
    const secret = String(creds["secret_key"] ?? "").trim();
    if (!secret) return null;
    try {
      const resp = await fetch(`${STRIPE_BASE}/payment_intents/${encodeURIComponent(pspChargeId)}`, {
        headers: { Authorization: `Bearer ${secret}` },
        signal: timeout(),
      });
      if (!resp.ok) return null;
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      const charges = asRecord(payload["charges"]);
      const chargeList = asArray(charges["data"]);
      const charge = chargeList[0] ?? {};
      const balanceTx = asRecord(charge["balance_transaction"]);
      const feeCents = balanceTx["fee"] !== undefined ? Math.round(Number(balanceTx["fee"])) : undefined;
      const netCents = balanceTx["net"] !== undefined ? Math.round(Number(balanceTx["net"])) : undefined;
      return {
        pspChargeId,
        status: mapStatus(String(payload["status"] ?? "")),
        amountCents: Math.round(Number(payload["amount_received"] ?? payload["amount"] ?? 0)),
        feeCents,
        netAmountCents: netCents,
        paidAt: charge["created"] ? new Date(Number(charge["created"]) * 1000).toISOString() : undefined,
        raw: payload,
      };
    } catch {
      return null;
    }
  },
  async cancel(pspChargeId, creds) {
    const secret = String(creds["secret_key"] ?? "").trim();
    if (!secret) return { ok: false, error: "Secret Key não configurada." };
    try {
      const resp = await fetch(`${STRIPE_BASE}/payment_intents/${encodeURIComponent(pspChargeId)}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: "",
        signal: timeout(),
      });
      return resp.ok ? { ok: true } : { ok: false, error: `Stripe HTTP ${resp.status}` };
    } catch (err) {
      return { ok: false, error: errText(err) };
    }
  },
  async refund(pspChargeId, amountCents, creds) {
    const secret = String(creds["secret_key"] ?? "").trim();
    if (!secret) return { ok: false, error: "Secret Key não configurada." };
    try {
      const resp = await fetch(`${STRIPE_BASE}/refunds`, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: stripeForm({
          payment_intent: pspChargeId,
          amount: amountCents ? Math.round(amountCents) : undefined,
        }),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        const errObj = asRecord(payload["error"]);
        return { ok: false, error: `Stripe HTTP ${resp.status}: ${String(errObj["message"] ?? "")}` };
      }
      return { ok: true, refundId: String(payload["id"] ?? "") };
    } catch (err) {
      return { ok: false, error: errText(err) };
    }
  },
  async verify(creds) {
    const secret = String(creds["secret_key"] ?? "").trim();
    if (!secret) return { ok: false, message: "Informe a Secret Key da Stripe." };
    try {
      const resp = await fetch(`${STRIPE_BASE}/balance`, {
        headers: { Authorization: `Bearer ${secret}` },
        signal: timeout(10_000),
      });
      if (resp.ok) return { ok: true, message: "Credencial Stripe aceita." };
      return { ok: false, message: `Stripe retornou HTTP ${resp.status}. Verifique a Secret Key.` };
    } catch (err) {
      return { ok: false, message: errText(err) };
    }
  },
};

export const PSP_ADAPTERS: Record<string, PspAdapter> = {
  mercadopago: mercadoPagoAdapter,
  asaas: asaasAdapter,
  efi: efiAdapter,
  pagbank: pagbankAdapter,
  pagarme: pagarmeAdapter,
  stripe: stripeAdapter,
};
