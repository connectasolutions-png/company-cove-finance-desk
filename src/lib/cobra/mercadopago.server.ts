import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret } from "./crypto.server";
import { dispatchEvolutionMessage, loadEvolutionCredentials } from "./evolution.server";
import { formatCurrencyBRL, formatDateBR, renderTemplate } from "./validators.server";

export interface MercadoPagoCredentials {
  publicKey: string;
  accessToken: string;
  webhookSecret: string;
  environment: "sandbox" | "production";
  pixEnabled: boolean;
}

export async function loadMercadoPagoCredentials(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<MercadoPagoCredentials | null> {
  const { data } = await admin
    .from("cf_mp_credentials")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!data || !data.access_token_ciphertext) return null;
  const accessToken = await decryptSecret(String(data.access_token_ciphertext), "mercadopago");
  if (!accessToken) return null;

  const webhookSecret = data.webhook_secret_ciphertext
    ? await decryptSecret(String(data.webhook_secret_ciphertext), "mercadopago")
    : "";

  return {
    publicKey: String(data.public_key ?? ""),
    accessToken,
    webhookSecret,
    environment: data.environment === "production" ? "production" : "sandbox",
    pixEnabled: data.pix_enabled !== false,
  };
}

export function extractMercadoPagoError(mpData: Record<string, unknown>): string {
  const cause = Array.isArray(mpData?.cause) ? (mpData.cause[0] as Record<string, unknown>) : null;
  const raw = String(cause?.description ?? mpData?.message ?? mpData?.error ?? "").trim();

  if (/payer.*collector|same user/i.test(raw)) {
    return "O e-mail do pagador não pode ser o mesmo da conta Mercado Pago recebedora.";
  }
  if (/invalid.*token|unauthorized/i.test(raw)) {
    return "Access Token do Mercado Pago inválido ou expirado. Verifique em Integrações.";
  }
  if (/key enabled|qr|pix/i.test(raw)) {
    return "Verifique se a conta Mercado Pago possui uma chave PIX cadastrada e ativa.";
  }
  if (/identification|cpf|document/i.test(raw)) {
    return "CPF do pagador recusado pelo Mercado Pago. Confira os dados do cliente.";
  }
  return raw || "Não foi possível processar a cobrança PIX no Mercado Pago.";
}

export function mapMercadoPagoStatusToChargeStatus(
  mpStatus: string,
  dueDateIso?: string | null,
): "pending" | "paid" | "overdue" | "cancelled" | "refunded" {
  const s = (mpStatus ?? "").toLowerCase();
  if (s === "approved") return "paid";
  if (s === "refunded" || s === "charged_back") return "refunded";
  if (s === "cancelled" || s === "rejected") return "cancelled";

  if (dueDateIso) {
    const today = new Date().toISOString().slice(0, 10);
    if (dueDateIso.slice(0, 10) < today) return "overdue";
  }
  return "pending";
}

export async function verifyAndSyncChargePayment(params: {
  admin: SupabaseClient;
  workspaceId: string;
  charge: Record<string, unknown>;
  accessToken: string;
  source: string;
}): Promise<{
  updatedCharge: Record<string, unknown>;
  mpStatus: string;
  mpStatusDetail: string;
  transitionedToPaid: boolean;
}> {
  const mpPaymentId = String(params.charge.mp_payment_id ?? "").trim();
  if (!mpPaymentId) {
    throw new Error("Esta cobrança ainda não possui um pagamento PIX vinculado no Mercado Pago.");
  }

  const resp = await fetch(
    `https://api.mercadopago.com/v1/payments/${encodeURIComponent(mpPaymentId)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(12_000),
    },
  );

  const mpData = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    throw new Error(extractMercadoPagoError(mpData));
  }

  // Integridade financeira estrita
  const paymentMethod = String(mpData.payment_method_id ?? "");
  const externalRef = String(mpData.external_reference ?? "");
  const expectedRef = String(params.charge.mp_external_reference ?? "");
  const mpAmountCents = Math.round(Number(mpData.transaction_amount ?? 0) * 100);
  const expectedAmountCents = Number(params.charge.amount_cents ?? 0);

  if (paymentMethod !== "pix") {
    throw new Error("Método de pagamento retornado pelo Mercado Pago não corresponde a PIX.");
  }
  // Etapa 23 — quando a cobrança tem referência externa registrada, o pagamento
  // oficial precisa trazê-la idêntica (referência ausente também é divergência).
  if (expectedRef && externalRef !== expectedRef) {
    throw new Error("Referência externa divergente na confirmação do pagamento.");
  }
  if (mpAmountCents !== expectedAmountCents) {
    throw new Error("Valor confirmado no Mercado Pago diverge do valor registrado na cobrança.");
  }
  const currency = String(mpData.currency_id ?? "BRL");
  if (currency !== "BRL") {
    throw new Error("Moeda do pagamento divergente (esperado BRL).");
  }
  // Etapa 44 — identidade do recebedor: o pagamento precisa ter sido recebido pela conta
  // Mercado Pago da empresa (collector_id obrigatório e igual ao mp_user_id salvo).
  const collectorId = String(mpData.collector_id ?? "").trim();
  if (!collectorId) {
    throw new Error("Pagamento sem identificação de recebedor (collector_id) no Mercado Pago.");
  }
  {
    const { data: mpCred } = await params.admin
      .from("cf_mp_credentials")
      .select("mp_user_id")
      .eq("workspace_id", params.workspaceId)
      .maybeSingle();
    const expectedCollector = String(mpCred?.mp_user_id ?? "").trim();
    if (expectedCollector && collectorId !== expectedCollector) {
      throw new Error("Recebedor do pagamento divergente da conta Mercado Pago da empresa.");
    }
  }

  const mpStatus = String(mpData.status ?? "pending");
  const mpStatusDetail = String(mpData.status_detail ?? "");
  const nextStatus = mapMercadoPagoStatusToChargeStatus(
    mpStatus,
    params.charge.due_date ? String(params.charge.due_date) : null,
  );
  const prevStatus = String(params.charge.status ?? "pending");

  // Fase 52 — taxas e liquidação informadas pelo PSP (nunca estimadas aqui).
  const feeDetails = Array.isArray(mpData.fee_details)
    ? (mpData.fee_details as Array<Record<string, unknown>>)
    : [];
  const pspFeeCents =
    feeDetails.length > 0
      ? Math.round(
          feeDetails.reduce((sum, f) => sum + Number(f.amount ?? 0), 0) * 100,
        )
      : null;
  const txDetails = (mpData.transaction_details ?? {}) as Record<string, unknown>;
  const pspNetCents =
    txDetails.net_received_amount !== undefined && txDetails.net_received_amount !== null
      ? Math.round(Number(txDetails.net_received_amount) * 100)
      : null;
  const releaseRaw = String(mpData.money_release_date ?? mpData.date_approved ?? "").trim();
  const settlementDate = /^\d{4}-\d{2}-\d{2}/.test(releaseRaw) ? releaseRaw.slice(0, 10) : null;
  const methodDetail = String(mpData.payment_type_id ?? mpData.payment_method_id ?? "pix");

  let updated: unknown = null;
  let error: unknown = null;
  {
    const v2 = await params.admin.rpc("cf_apply_mp_payment_status_v2", {
      p_charge_id: params.charge.id,
      p_next_status: nextStatus,
      p_mp_status: mpStatus,
      p_mp_status_detail: mpStatusDetail || null,
      p_mp_payment_id: mpPaymentId,
      p_amount_cents: mpAmountCents,
      p_source: params.source,
      p_fee_cents: pspFeeCents,
      p_net_amount_cents: pspNetCents,
      p_fee_source: pspFeeCents !== null || pspNetCents !== null ? "psp" : null,
      p_settlement_date: settlementDate,
      p_payment_method_detail: methodDetail,
    });
    if (!v2.error && v2.data) {
      updated = v2.data;
    } else {
      // Compatibilidade: banco ainda sem a RPC v2 da Fase 52.
      const legacy = await params.admin.rpc("cf_apply_mp_payment_status", {
        p_charge_id: params.charge.id,
        p_next_status: nextStatus,
        p_mp_status: mpStatus,
        p_mp_status_detail: mpStatusDetail || null,
        p_mp_payment_id: mpPaymentId,
        p_amount_cents: mpAmountCents,
        p_source: params.source,
      });
      updated = legacy.data;
      error = legacy.error;
    }
  }

  if (error || !updated) {
    throw new Error("Erro ao sincronizar status do pagamento no banco de dados.");
  }

  // Fase 52 — histórico financeiro imutável (append-only) de toda mudança relevante.
  try {
    const { recordFinancialEvent } = await import("./advanced/pix-robustez.server");
    await recordFinancialEvent(params.admin, {
      workspaceId: params.workspaceId,
      chargeId: String(params.charge.id ?? ""),
      mpPaymentId,
      eventType: prevStatus !== nextStatus ? "charge_status_changed" : "payment_status_checked",
      source: params.source,
      amountCents: mpAmountCents,
      previousStatus: prevStatus,
      newStatus: nextStatus,
      details: {
        mp_status: mpStatus,
        mp_status_detail: mpStatusDetail,
        fee_cents: pspFeeCents,
        net_cents: pspNetCents,
      },
    });
  } catch {
    // histórico best-effort
  }

  const transitionedToPaid = prevStatus !== "paid" && nextStatus === "paid";
  if (transitionedToPaid) {
    // Etapa 35 — histórico de atividades: pagamento confirmado pelo Mercado Pago.
    try {
      const { recordActivity } = await import("./advanced/activity.server");
      const row = updated as Record<string, unknown>;
      await recordActivity(params.admin, {
        workspaceId: params.workspaceId,
        actorName: "Mercado Pago",
        action: "payment_confirmed",
        entityType: "charge",
        entityId: String(params.charge.id ?? ""),
        entityLabel: String(row["charge_code"] ?? params.charge.charge_code ?? ""),
        summary: `Pagamento PIX confirmado (${params.source}).`,
        metadata: { amount_cents: mpAmountCents, source: params.source },
      });
    } catch {
      // Histórico best-effort.
    }
  }

  return {
    updatedCharge: updated as Record<string, unknown>,
    mpStatus,
    mpStatusDetail,
    transitionedToPaid,
  };
}

/**
 * Envia confirmação de pagamento PIX no WhatsApp no máximo UMA vez por cobrança,
 * usando claim atômico no PostgreSQL (cf_claim_payment_confirmed_whatsapp) para
 * impedir duplicidade entre webhook do Mercado Pago e polling/verificação manual.
 */
export async function sendPaymentConfirmedWhatsAppOnce(
  admin: SupabaseClient,
  workspaceId: string,
  charge: Record<string, unknown>,
  origin?: string,
): Promise<boolean> {
  const chargeId = String(charge.id ?? "").trim();
  if (!chargeId) return false;

  // WhatsApp is optional: its setup must never turn a confirmed payment into an error.
  const evoCreds = await loadEvolutionCredentials(admin, workspaceId).catch(() => null);
  if (!evoCreds || evoCreds.rawRow?.auto_on_payment_confirmed === false) return false;

  const client = (charge.cf_clients ?? {}) as Record<string, unknown>;
  const phone = String(client.phone_sanitized ?? "");
  if (!phone) return false;

  // Auditoria Etapa 5: a confirmação também precisa do link individual do portal.
  // Resolvido antes do claim para não consumir a trava única quando o link falhar.
  const { ensurePortalLink } = await import("./portal.server");
  const portal = await ensurePortalLink(
    admin,
    workspaceId,
    String(charge.client_id ?? ""),
    origin,
  ).catch(() => null);
  const portalUrl = portal?.url ?? "";
  if (!portalUrl) return false;

  // Claim atômico via RPC no banco (apenas 1 requisição concorrente recebe true)
  const { data: claimed, error: claimErr } = await admin.rpc(
    "cf_claim_payment_confirmed_whatsapp",
    {
      p_charge_id: chargeId,
    },
  );

  let usedRpcClaim = false;
  if (!claimErr) {
    usedRpcClaim = true;
    if (claimed !== true) return false;
  } else {
    // Fallback caso a migration ainda não tenha sido aplicada: verifica cf_messages
    const { count } = await admin
      .from("cf_messages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("charge_id", chargeId)
      .eq("event_type", "payment_confirmed")
      .eq("status", "sent");
    if ((count ?? 0) > 0) return false;
  }

  const { data: ws } = await admin
    .from("cf_workspaces")
    .select("name")
    .eq("id", workspaceId)
    .maybeSingle();
  const tpl = String(
    evoCreds.rawRow?.tpl_payment_confirmed ??
      "Obrigado, {{nome}}! Confirmamos o recebimento do seu PIX de {{valor}} referente à cobrança #{{codigo}} em {{empresa}}.",
  );

  // Próximo vencimento em aberto do mesmo cliente (quando houver)
  let nextDueLabel = "";
  if (charge.client_id) {
    const { data: nextCharge } = await admin
      .from("cf_charges")
      .select("due_date")
      .eq("workspace_id", workspaceId)
      .eq("client_id", charge.client_id)
      .eq("status", "pending")
      .neq("id", chargeId)
      .order("due_date", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (nextCharge?.due_date) nextDueLabel = formatDateBR(String(nextCharge.due_date));
  }

  const msgBase = renderTemplate(tpl, {
    nome: String(client.name ?? "Cliente"),
    primeiro_nome: String(client.name ?? "Cliente").split(/\s+/)[0] || "Cliente",
    codigo: String(charge.charge_code ?? ""),
    descricao: String(charge.title ?? ""),
    valor: formatCurrencyBRL(Number(charge.amount_cents ?? 0)),
    proximo_vencimento: nextDueLabel,
    comprovante: String(charge.receipt_url ?? ""),
    link_portal: portalUrl,
    empresa: String(ws?.name ?? "Nossa empresa"),
  }).trim();
  const extras: string[] = [];
  if (nextDueLabel && !msgBase.includes(nextDueLabel)) extras.push(`Próximo vencimento: ${nextDueLabel}`);
  if (portalUrl && !msgBase.includes(portalUrl)) extras.push(`Seu portal: ${portalUrl}`);
  const msg = extras.length ? `${msgBase}\n\n${extras.join("\n")}` : msgBase;

  const dispatch = await dispatchEvolutionMessage({
    admin,
    workspaceId,
    phoneRaw: phone,
    message: msg,
    eventType: "payment_confirmed",
    clientId: String(charge.client_id ?? ""),
    chargeId,
    maxRetries: 2,
  });

  // Se o envio falhou, libera o claim para permitir retentativa
  if (!dispatch.ok && usedRpcClaim) {
    await admin
      .from("cf_charges")
      .update({ payment_confirmed_whatsapp_sent_at: null })
      .eq("id", chargeId);
  }

  return dispatch.ok;
}
