import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret, maskLast4, sha256Hex } from "./crypto.server";
import {
  extractMercadoPagoError,
  loadMercadoPagoCredentials,
  sendPaymentConfirmedWhatsAppOnce,
  verifyAndSyncChargePayment,
} from "./mercadopago.server";
import { isValidCpf, maskCpfDisplay } from "./validators.server";
import type { ResolvedPortal } from "./portal.server";

export interface PortalPixResult {
  charge: Record<string, unknown>;
  reused: boolean;
}

async function logChargeHistory(
  admin: SupabaseClient,
  workspaceId: string,
  chargeId: string,
  action: string,
  changes: Record<string, unknown>,
) {
  await admin.from("cf_charge_history").insert({
    workspace_id: workspaceId,
    charge_id: chargeId,
    action,
    changes,
  });
}

/**
 * Gera (ou reaproveita) o PIX Mercado Pago de uma cobrança do próprio cliente.
 * O valor é sempre lido do banco — nunca do navegador — e a confirmação só
 * acontece pelo webhook/consulta oficial do Mercado Pago.
 */
export async function generatePortalPix(params: {
  admin: SupabaseClient;
  portal: ResolvedPortal;
  chargeId: string;
  origin: string;
  payerCpf?: string;
}): Promise<PortalPixResult> {
  const { admin, portal, chargeId, origin } = params;
  const { data: charge } = await admin
    .from("cf_charges")
    .select("*, cf_clients(id, name, email, phone_sanitized, cpf_masked, cpf_ciphertext)")
    .eq("id", chargeId)
    .eq("workspace_id", portal.workspaceId)
    .eq("client_id", portal.clientId)
    .maybeSingle();
  if (!charge) throw new Error("Cobrança não encontrada neste portal.");

  const status = String(charge.status ?? "pending");
  if (status === "paid") throw new Error("Esta cobrança já está paga.");
  if (status === "cancelled" || status === "refunded")
    throw new Error("Esta cobrança foi cancelada e não pode ser paga.");
  if (Number(charge.paid_amount_cents ?? 0) > 0)
    throw new Error(
      "Esta cobrança possui pagamento parcial. Fale com a empresa para gerar o PIX do saldo restante.",
    );

  const now = Date.now();
  const expiresAtMs = charge.pix_expires_at ? new Date(String(charge.pix_expires_at)).getTime() : 0;
  if (String(charge.pix_qr_code ?? "") && expiresAtMs > now + 60_000) {
    return { charge: charge as Record<string, unknown>, reused: true };
  }

  const creds = await loadMercadoPagoCredentials(admin, portal.workspaceId);
  if (!creds || !creds.pixEnabled)
    throw new Error("O pagamento Pix não está habilitado para esta empresa no momento.");

  const client = (charge.cf_clients ?? {}) as Record<string, unknown>;
  const payerEmail = String(client.email ?? "").trim();
  if (!payerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payerEmail))
    throw new Error("Cadastre um e-mail válido com a empresa para gerar o Pix.");

  const fullName = String(client.name ?? "").trim();
  const parts = fullName.split(/\s+/).filter(Boolean);
  if (parts.length < 2) throw new Error("Informe nome e sobrenome completos com a empresa.");

  const rawCpf = String(params.payerCpf ?? "").replace(/\D/g, "");
  let cpf = "";
  if (rawCpf.length > 0) {
    if (!isValidCpf(rawCpf)) throw new Error("CPF inválido. Informe os 11 dígitos.");
    cpf = rawCpf;
  } else if (typeof client.cpf_ciphertext === "string" && client.cpf_ciphertext.length > 0) {
    const decrypted = await decryptSecret(client.cpf_ciphertext, "client_cpf").catch(() => "");
    if (decrypted && isValidCpf(decrypted)) cpf = decrypted;
  }
  if (!cpf) throw new Error("Informe seu CPF para gerar o Pix.");

  if (rawCpf.length === 11) {
    const cpfHash = await sha256Hex(`${portal.workspaceId}:${rawCpf}`);
    const cpfCiphertext = await encryptSecret(rawCpf, "client_cpf");
    await admin
      .from("cf_clients")
      .update({
        cpf_masked: maskCpfDisplay(rawCpf),
        cpf_digits_hash: cpfHash,
        cpf_ciphertext: cpfCiphertext,
        updated_at: new Date().toISOString(),
      })
      .eq("id", portal.clientId)
      .eq("workspace_id", portal.workspaceId);
  }

  const amountCents = Number(charge.amount_cents ?? 0);
  const externalRef = `cf_${charge.id}`;
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const notificationUrl = `${origin}/api/public/cf-webhook-mp?workspace=${encodeURIComponent(portal.workspaceId)}`;

  const mpResp = await fetch("https://api.mercadopago.com/v1/payments", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Idempotency-Key": `${externalRef}_${amountCents}_portal`,
    },
    body: JSON.stringify({
      transaction_amount: Number((amountCents / 100).toFixed(2)),
      description: `${String(charge.title ?? "Cobrança")} (#${String(charge.charge_code ?? "")})`.slice(0, 120),
      payment_method_id: "pix",
      external_reference: externalRef,
      notification_url: notificationUrl,
      payer: {
        email: payerEmail,
        first_name: parts[0],
        last_name: parts.slice(1).join(" "),
        identification: { type: "CPF", number: cpf },
      },
      date_of_expiration: expiresAt,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const mpData = (await mpResp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!mpResp.ok) throw new Error(extractMercadoPagoError(mpData));

  const txData = ((mpData.point_of_interaction as Record<string, unknown> | undefined)
    ?.transaction_data ?? {}) as Record<string, unknown>;
  const qrCode = String(txData.qr_code ?? "").trim();
  const qrBase64 = String(txData.qr_code_base64 ?? "").trim();
  const ticketUrl = String(txData.ticket_url ?? "").trim();
  const mpPaymentId = String(mpData.id ?? "").trim();
  if (!mpPaymentId || (!qrCode && !qrBase64))
    throw new Error("O Mercado Pago não retornou QR Code Pix para esta cobrança.");

  const { data: updated, error } = await admin
    .from("cf_charges")
    .update({
      mp_payment_id: mpPaymentId,
      mp_external_reference: externalRef,
      mp_status_detail: String(mpData.status_detail ?? "pending_waiting_transfer"),
      mp_last_checked_at: new Date().toISOString(),
      pix_qr_code: qrCode,
      pix_qr_code_base64: qrBase64,
      pix_ticket_url: ticketUrl,
      pix_expires_at: String(mpData.date_of_expiration ?? expiresAt),
      updated_at: new Date().toISOString(),
    })
    .eq("id", charge.id)
    .eq("workspace_id", portal.workspaceId)
    .select("*")
    .single();
  if (error || !updated) throw new Error("Pix gerado, mas falhou ao atualizar a cobrança.");

  await logChargeHistory(admin, portal.workspaceId, String(charge.id), "portal_pix_generated", {
    mp_payment_id: mpPaymentId,
    amount_cents: amountCents,
    last4: maskLast4(mpPaymentId),
  });

  return { charge: updated as Record<string, unknown>, reused: false };
}

/** Consulta o status oficial no Mercado Pago e sincroniza pelo mecanismo seguro existente. */
export async function verifyPortalPix(params: {
  admin: SupabaseClient;
  portal: ResolvedPortal;
  chargeId: string;
  origin: string;
}): Promise<{ charge: Record<string, unknown>; mp_status: string; paid: boolean }> {
  const { admin, portal, chargeId, origin } = params;
  const { data: charge } = await admin
    .from("cf_charges")
    .select("*, cf_clients(id, name, phone_sanitized)")
    .eq("id", chargeId)
    .eq("workspace_id", portal.workspaceId)
    .eq("client_id", portal.clientId)
    .maybeSingle();
  if (!charge) throw new Error("Cobrança não encontrada neste portal.");
  if (String(charge.status) === "paid")
    return { charge: charge as Record<string, unknown>, mp_status: "approved", paid: true };
  if (!charge.mp_payment_id)
    throw new Error("Gere o Pix antes de consultar o pagamento.");

  const creds = await loadMercadoPagoCredentials(admin, portal.workspaceId);
  if (!creds) throw new Error("Integração Mercado Pago não configurada pela empresa.");

  const synced = await verifyAndSyncChargePayment({
    admin,
    workspaceId: portal.workspaceId,
    charge: charge as Record<string, unknown>,
    accessToken: creds.accessToken,
    source: "portal_verify",
  });

  if (synced.transitionedToPaid) {
    await sendPaymentConfirmedWhatsAppOnce(
      admin,
      portal.workspaceId,
      charge as Record<string, unknown>,
      origin,
    ).catch(() => false);
    try {
      const { dispatchWorkspaceWebhook } = await import("./advanced/webhooks.server");
      const payload = {
        charge_id: charge.id,
        charge_code: charge.charge_code,
        amount_cents: charge.amount_cents,
        paid_at: new Date().toISOString(),
        client_id: charge.client_id,
        source: "portal_verify",
      };
      await dispatchWorkspaceWebhook({
        admin,
        workspaceId: portal.workspaceId,
        event: "charge.paid",
        dedupeKey: `charge.paid:${charge.id}`,
        data: payload,
      });
      await dispatchWorkspaceWebhook({
        admin,
        workspaceId: portal.workspaceId,
        event: "payment.confirmed",
        dedupeKey: `payment.confirmed:${charge.id}`,
        data: payload,
      });
    } catch {
      // webhook nunca bloqueia a confirmação
    }
  }

  return {
    charge: synced.updatedCharge,
    mp_status: synced.mpStatus,
    paid: String(synced.updatedCharge.status ?? "") === "paid",
  };
}
