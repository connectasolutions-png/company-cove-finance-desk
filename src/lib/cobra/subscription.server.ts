import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret } from "./crypto.server";
import { extractMercadoPagoError, loadMercadoPagoCredentials } from "./mercadopago.server";
import { ResponseError } from "./supabase.server";

export interface PlatformMpCredentials {
  accessToken: string;
  webhookSecret: string;
  environment: "sandbox" | "production";
  sourceWorkspaceId: string | null;
}

/**
 * Reutiliza as credenciais Mercado Pago já configuradas no projeto.
 * Ordem: tabela global (se existir) -> workspace do administrador global -> variáveis de ambiente.
 */
export async function loadPlatformMercadoPagoCredentials(
  admin: SupabaseClient,
): Promise<PlatformMpCredentials | null> {
  const { data: globalRow } = await admin
    .from("cf_platform_mp_credentials")
    .select("*")
    .eq("id", "global")
    .maybeSingle()
    .then((r) => (r.error ? { data: null } : r));

  if (globalRow && globalRow.access_token_ciphertext) {
    const token = await decryptSecret(String(globalRow.access_token_ciphertext), "mercadopago");
    if (token) {
      const secret = globalRow.webhook_secret_ciphertext
        ? await decryptSecret(String(globalRow.webhook_secret_ciphertext), "mercadopago")
        : "";
      return {
        accessToken: token,
        webhookSecret: secret,
        environment: globalRow.environment === "production" ? "production" : "sandbox",
        sourceWorkspaceId: null,
      };
    }
  }

  const { data: admins } = await admin
    .from("user_roles")
    .select("user_id")
    .eq("role", "global_admin")
    .limit(5);
  for (const row of admins ?? []) {
    const { data: member } = await admin
      .from("cf_workspace_members")
      .select("workspace_id")
      .eq("user_id", row.user_id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!member?.workspace_id) continue;
    const creds = await loadMercadoPagoCredentials(admin, String(member.workspace_id));
    if (creds) {
      return {
        accessToken: creds.accessToken,
        webhookSecret: creds.webhookSecret,
        environment: creds.environment,
        sourceWorkspaceId: String(member.workspace_id),
      };
    }
  }

  const envToken = process.env["MERCADO_PAGO_ACCESS_TOKEN"] ?? process.env["MP_ACCESS_TOKEN"] ?? "";
  if (envToken) {
    return {
      accessToken: envToken,
      webhookSecret: process.env["MERCADO_PAGO_WEBHOOK_SECRET"] ?? "",
      environment: process.env["MERCADO_PAGO_ENV"] === "sandbox" ? "sandbox" : "production",
      sourceWorkspaceId: null,
    };
  }
  return null;
}

export function mapMpStatusToPaymentStatus(
  mpStatus: string,
): "pending" | "approved" | "rejected" | "cancelled" | "refunded" | "in_process" {
  const s = (mpStatus ?? "").toLowerCase();
  if (s === "approved") return "approved";
  if (s === "rejected") return "rejected";
  if (s === "cancelled") return "cancelled";
  if (s === "refunded" || s === "charged_back") return "refunded";
  if (s === "in_process" || s === "authorized" || s === "pending_review") return "in_process";
  return "pending";
}

export async function createSubscriptionPixPayment(params: {
  creds: PlatformMpCredentials;
  paymentRowId: string;
  externalReference: string;
  amountCents: number;
  description: string;
  payerEmail: string;
  payerName: string;
  payerCpf: string;
  origin: string;
}): Promise<{ mpPaymentId: string; qrCode: string; qrCodeBase64: string; ticketUrl: string; expiresAt: string }> {
  const nameParts = params.payerName.trim().split(/\s+/).filter(Boolean);
  const firstName = nameParts[0] || "Cliente";
  const lastName = nameParts.slice(1).join(" ") || "Connect";
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const notificationUrl = `${params.origin}/api/public/cf-webhook-mp?subscription=1`;

  const resp = await fetch("https://api.mercadopago.com/v1/payments", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.creds.accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Idempotency-Key": `sub_${params.paymentRowId}`,
    },
    body: JSON.stringify({
      transaction_amount: Number((params.amountCents / 100).toFixed(2)),
      description: params.description.slice(0, 120),
      payment_method_id: "pix",
      external_reference: params.externalReference,
      notification_url: notificationUrl,
      date_of_expiration: expiresAt,
      payer: {
        email: params.payerEmail,
        first_name: firstName,
        last_name: lastName,
        ...(params.payerCpf ? { identification: { type: "CPF", number: params.payerCpf } } : {}),
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const mpData = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    throw new ResponseError(extractMercadoPagoError(mpData), 400);
  }
  const txData = ((mpData.point_of_interaction as Record<string, unknown> | undefined)
    ?.transaction_data ?? {}) as Record<string, unknown>;
  const qrCode = String(txData.qr_code ?? "").trim();
  const qrCodeBase64 = String(txData.qr_code_base64 ?? "").trim();
  const ticketUrl = String(txData.ticket_url ?? "").trim();
  const mpPaymentId = String(mpData.id ?? "").trim();
  if (!mpPaymentId || (!qrCode && !qrCodeBase64)) {
    throw new ResponseError(
      "O Mercado Pago não retornou QR Code PIX para a assinatura. Verifique a chave PIX da conta recebedora.",
      502,
    );
  }
  return {
    mpPaymentId,
    qrCode,
    qrCodeBase64,
    ticketUrl,
    expiresAt: String(mpData.date_of_expiration ?? expiresAt),
  };
}
