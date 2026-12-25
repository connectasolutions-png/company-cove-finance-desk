/**
 * Fase 54 — Serviço multi-PSP: configuração por empresa, roteamento com fallback seguro,
 * emissão de PIX/boleto/cartão, conciliação, split, PIX Automático e dashboard.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { encryptSecret, decryptSecret } from "../crypto.server";
import { PSP_ADAPTERS } from "./adapters.server";
import {
  PSP_PROVIDERS,
  pspMeta,
  pspSupports,
  type PaymentMethod,
  type PspChargeInput,
  type PspChargeResult,
  type PspCredentials,
  type PspKey,
} from "./types";

const CRED_DOMAIN = "psp-provider";

export interface PspProviderRow {
  id: string;
  workspace_id: string;
  psp_key: PspKey;
  is_enabled: boolean;
  is_primary: boolean;
  is_secondary: boolean;
  environment: string;
  supported_methods: string[];
  credentials_ciphertext: string;
  credentials_last4: string;
  status: string;
  last_verified_at: string | null;
  last_verified_message: string;
  last_error: string;
  priority: number;
  updated_at: string;
}

export async function listPspRows(admin: SupabaseClient, workspaceId: string): Promise<PspProviderRow[]> {
  const { data } = await admin
    .from("cf_psp_providers")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("priority", { ascending: true });
  return (data ?? []) as PspProviderRow[];
}

export async function loadPspRow(
  admin: SupabaseClient,
  workspaceId: string,
  pspKey: string,
): Promise<PspProviderRow | null> {
  const { data } = await admin
    .from("cf_psp_providers")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("psp_key", pspKey)
    .maybeSingle();
  return (data as PspProviderRow | null) ?? null;
}

export async function openPspCredentials(row: PspProviderRow | null): Promise<PspCredentials> {
  if (!row?.credentials_ciphertext) return {};
  try {
    const raw = await decryptSecret(row.credentials_ciphertext, CRED_DOMAIN);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: PspCredentials = { environment: row.environment };
    for (const [k, v] of Object.entries(parsed)) out[k] = String(v ?? "");
    return out;
  } catch {
    return { environment: row?.environment ?? "sandbox" };
  }
}

export async function savePspConfig(params: {
  admin: SupabaseClient;
  workspaceId: string;
  pspKey: string;
  body: Record<string, unknown>;
}): Promise<PspProviderRow> {
  const { admin, workspaceId, pspKey, body } = params;
  const meta = pspMeta(pspKey);
  if (!meta) throw new Error("PSP desconhecido.");
  const existing = await loadPspRow(admin, workspaceId, pspKey);
  const existingCreds = await openPspCredentials(existing);

  const incoming = (body["credentials"] ?? {}) as Record<string, unknown>;
  const creds: PspCredentials = { ...existingCreds };
  for (const field of meta.credentialFields) {
    const value = incoming[field.key] ?? body[field.key];
    if (typeof value === "string" && value.trim()) creds[field.key] = value.trim();
    if (body[`clear_${field.key}`] === true) delete creds[field.key];
  }
  const ciphertext = Object.keys(creds).filter((k) => k !== "environment").length
    ? await encryptSecret(
        JSON.stringify(Object.fromEntries(Object.entries(creds).filter(([k]) => k !== "environment"))),
        CRED_DOMAIN,
      )
    : "";
  const firstSecret = meta.credentialFields[0]?.key ?? "api_key";
  const last4 = String(creds[firstSecret] ?? "").slice(-4);

  const methods = Array.isArray(body["supported_methods"])
    ? (body["supported_methods"] as string[]).filter((m) => meta.methods.includes(m as PaymentMethod))
    : (existing?.supported_methods ?? meta.methods);

  const payload = {
    workspace_id: workspaceId,
    psp_key: pspKey,
    is_enabled: body["is_enabled"] !== undefined ? body["is_enabled"] === true : (existing?.is_enabled ?? false),
    is_primary: body["is_primary"] !== undefined ? body["is_primary"] === true : (existing?.is_primary ?? false),
    is_secondary: body["is_secondary"] !== undefined ? body["is_secondary"] === true : (existing?.is_secondary ?? false),
    environment: body["environment"] === "production" ? "production" : "sandbox",
    supported_methods: methods,
    credentials_ciphertext: ciphertext,
    credentials_last4: last4,
    status: ciphertext ? "configured" : "unconfigured",
    priority: Number.isFinite(Number(body["priority"])) ? Number(body["priority"]) : (existing?.priority ?? 100),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await admin
    .from("cf_psp_providers")
    .upsert(payload, { onConflict: "workspace_id,psp_key" })
    .select("*")
    .single();
  if (error) throw new Error(`Não foi possível salvar o PSP: ${error.message}`);

  if (payload.is_primary) {
    await admin
      .from("cf_psp_providers")
      .update({ is_primary: false })
      .eq("workspace_id", workspaceId)
      .neq("psp_key", pspKey);
  }
  return data as PspProviderRow;
}

export async function verifyPspConnection(params: {
  admin: SupabaseClient;
  workspaceId: string;
  pspKey: string;
}): Promise<{ ok: boolean; message: string }> {
  const { admin, workspaceId, pspKey } = params;
  const meta = pspMeta(pspKey);
  if (!meta) return { ok: false, message: "PSP desconhecido." };
  if (!meta.implemented) {
    return { ok: false, message: "Integração não implementada nesta fase. Adaptador previsto na arquitetura." };
  }
  const row = await loadPspRow(admin, workspaceId, pspKey);
  const creds = await openPspCredentials(row);
  const adapter = PSP_ADAPTERS[pspKey];
  const result = adapter?.verify
    ? await adapter.verify(creds, {})
    : { ok: false, message: "Adaptador sem verificação de conexão." };
  await admin
    .from("cf_psp_providers")
    .update({
      status: result.ok ? "verified" : "error",
      last_verified_at: new Date().toISOString(),
      last_verified_message: result.message.slice(0, 500),
      last_error: result.ok ? "" : result.message.slice(0, 500),
      updated_at: new Date().toISOString(),
    })
    .eq("workspace_id", workspaceId)
    .eq("psp_key", pspKey);
  return result;
}

// ── Roteamento ───────────────────────────────────────────────────────────────
export interface RoutingDecision {
  pspKey: PspKey;
  fallbacks: PspKey[];
  reason: string;
}

export async function resolveRouting(params: {
  admin: SupabaseClient;
  workspaceId: string;
  method: PaymentMethod;
  preferredPsp?: string;
}): Promise<RoutingDecision> {
  const { admin, workspaceId, method } = params;
  const rows = (await listPspRows(admin, workspaceId)).filter(
    (r) => r.is_enabled && r.status !== "error" && pspSupports(r.psp_key, method),
  );
  const ordered = rows.sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    if (a.is_secondary !== b.is_secondary) return a.is_secondary ? -1 : 1;
    return a.priority - b.priority;
  });
  const keys = ordered.map((r) => r.psp_key);
  if (params.preferredPsp && keys.includes(params.preferredPsp as PspKey)) {
    return {
      pspKey: params.preferredPsp as PspKey,
      fallbacks: keys.filter((k) => k !== params.preferredPsp),
      reason: "Preferência informada na operação.",
    };
  }
  if (keys.length > 0) {
    return {
      pspKey: keys[0]!,
      fallbacks: keys.slice(1),
      reason: ordered[0]!.is_primary ? "PSP principal da empresa." : "PSP secundário por prioridade.",
    };
  }
  // Compatibilidade: sem configuração multi-PSP, usa o Mercado Pago já existente.
  const { loadMercadoPagoCredentials } = await import("../mercadopago.server");
  const mp = await loadMercadoPagoCredentials(admin, workspaceId).catch(() => null);
  if (mp && method === "pix") {
    return { pspKey: "mercadopago", fallbacks: [], reason: "Mercado Pago já configurado na empresa (compatibilidade)." };
  }
  throw new Error(
    `Nenhum PSP habilitado para ${method.toUpperCase()}. Configure um provedor em Multi-PSP.`,
  );
}

// ── Emissão de cobrança multi-PSP ────────────────────────────────────────────
export interface CreatePspChargeResult {
  ok: boolean;
  pspKey: string;
  pspChargeId: string;
  recordId: string;
  status: PspChargeResult["status"];
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
  barcode?: string;
  digitableLine?: string;
  pdfUrl?: string;
  checkoutUrl?: string;
  expiresAt?: string;
  error?: string;
  attempts: Array<{ pspKey: string; ok: boolean; error?: string; unknown?: boolean }>;
}

/**
 * Cria a cobrança no PSP escolhido. REGRA CRÍTICA: se o resultado da primeira
 * operação for desconhecido (timeout/erro de rede), consulta o primeiro provedor
 * antes de tentar outro — nunca cria cobrança duplicada em segundo PSP.
 */
export async function createPspCharge(params: {
  admin: SupabaseClient;
  workspaceId: string;
  chargeId: string;
  method: PaymentMethod;
  amountCents: number;
  description: string;
  externalReference: string;
  payer: { name: string; email?: string; document?: string; phone?: string };
  dueDate?: string;
  expiresInMinutes?: number;
  installments?: number;
  cardToken?: string;
  cardPaymentToken?: string;
  preferredPsp?: string;
  origin?: string;
}): Promise<CreatePspChargeResult> {
  const { admin, workspaceId, chargeId } = params;
  const routing = await resolveRouting({
    admin,
    workspaceId,
    method: params.method,
    preferredPsp: params.preferredPsp,
  });
  const attempts: CreatePspChargeResult["attempts"] = [];
  const candidates = [routing.pspKey, ...routing.fallbacks];

  for (let i = 0; i < candidates.length; i += 1) {
    const pspKey = candidates[i]!;
    const row = await loadPspRow(admin, workspaceId, pspKey);
    const creds = await openPspCredentials(row);
    const adapter = PSP_ADAPTERS[pspKey];
    if (!adapter) {
      attempts.push({ pspKey, ok: false, error: "Adaptador não implementado." });
      continue;
    }
    const input: PspChargeInput = {
      amountCents: params.amountCents,
      description: params.description,
      externalReference: params.externalReference,
      payer: params.payer,
      method: params.method,
      dueDate: params.dueDate,
      expiresInMinutes: params.expiresInMinutes,
      installments: params.installments,
      cardToken: params.cardToken,
      cardPaymentToken: params.cardPaymentToken,
      metadata: {
        webhook_url: params.origin
          ? `${params.origin}/api/public/cf-webhook-psp?workspace=${encodeURIComponent(workspaceId)}&psp=${pspKey}`
          : undefined,
      },
    };
    const result = await adapter.createCharge(input, creds, {});
    const unknown = !result.ok && /timeout|aborted|network|fetch failed|rede/i.test(result.error ?? "");
    attempts.push({ pspKey, ok: result.ok, error: result.error, unknown });

    if (result.ok) {
      const { data: record } = await admin
        .from("cf_psp_charges")
        .insert({
          workspace_id: workspaceId,
          charge_id: chargeId,
          psp_key: pspKey,
          method: params.method,
          psp_charge_id: result.pspChargeId,
          psp_external_reference: params.externalReference,
          status: result.status,
          amount_cents: params.amountCents,
          fee_cents: result.feeCents ?? null,
          net_amount_cents: result.netAmountCents ?? null,
          fee_source: result.feeCents !== undefined ? "psp" : "",
          barcode: result.barcode ?? "",
          digitable_line: result.digitableLine ?? "",
          pdf_url: result.pdfUrl ?? "",
          checkout_url: result.checkoutUrl ?? "",
          qr_code: result.qrCode ?? "",
          qr_code_base64: result.qrCodeBase64 ?? "",
          card_brand: result.cardBrand ?? "",
          card_last4: result.cardLast4 ?? "",
          installments: params.installments ?? 1,
          authorization_code: result.authorizationCode ?? "",
          decline_reason: result.declineReason ?? "",
          expires_at: result.expiresAt ?? null,
          paid_at: result.status === "paid" ? new Date().toISOString() : null,
          attempt_number: i + 1,
          routing_reason: routing.reason,
          raw_response: result.raw ?? {},
        })
        .select("id")
        .maybeSingle();

      // Atualiza a cobrança existente com os dados do meio escolhido (sem alterar histórico do MP).
      const chargeUpdate: Record<string, unknown> = {
        payment_method: params.method,
        psp_key: pspKey,
        updated_at: new Date().toISOString(),
      };
      if (params.method === "pix") {
        chargeUpdate["pix_qr_code"] = result.qrCode ?? "";
        chargeUpdate["pix_qr_code_base64"] = result.qrCodeBase64 ?? "";
        chargeUpdate["pix_ticket_url"] = result.ticketUrl ?? "";
        chargeUpdate["mp_payment_id"] = result.pspChargeId;
      }
      if (params.method === "boleto") {
        chargeUpdate["boleto_barcode"] = result.barcode ?? "";
        chargeUpdate["boleto_digitable_line"] = result.digitableLine ?? "";
        chargeUpdate["boleto_pdf_url"] = result.pdfUrl ?? "";
      }
      if (result.status === "paid") chargeUpdate["status"] = "paid";
      await admin.from("cf_charges").update(chargeUpdate).eq("id", chargeId).eq("workspace_id", workspaceId);

      return {
        ok: true,
        pspKey,
        pspChargeId: result.pspChargeId,
        recordId: String(record?.id ?? ""),
        status: result.status,
        qrCode: result.qrCode,
        qrCodeBase64: result.qrCodeBase64,
        ticketUrl: result.ticketUrl,
        barcode: result.barcode,
        digitableLine: result.digitableLine,
        pdfUrl: result.pdfUrl,
        checkoutUrl: result.checkoutUrl,
        expiresAt: result.expiresAt,
        attempts,
      };
    }

    // Resultado desconhecido: consulta o provedor antes de qualquer fallback.
    if (unknown) {
      const snapshot = await adapter.getPayment(params.externalReference, creds, {}).catch(() => null);
      if (snapshot) {
        attempts.push({ pspKey, ok: false, error: "Resultado desconhecido confirmado por consulta; fallback bloqueado." });
        return {
          ok: false,
          pspKey,
          pspChargeId: snapshot.pspChargeId,
          recordId: "",
          status: snapshot.status,
          error: "Resultado da operação desconhecido. Consulte o PSP antes de tentar novamente.",
          attempts,
        };
      }
      return {
        ok: false,
        pspKey,
        pspChargeId: "",
        recordId: "",
        status: "unknown",
        error: "Resultado da operação desconhecido no PSP. Não foi criada cobrança em outro provedor.",
        attempts,
      };
    }
  }

  return {
    ok: false,
    pspKey: routing.pspKey,
    pspChargeId: "",
    recordId: "",
    status: "failed",
    error: attempts[attempts.length - 1]?.error ?? "Falha ao criar cobrança no PSP.",
    attempts,
  };
}

// ── Consulta e sincronização ─────────────────────────────────────────────────
export async function syncPspCharge(params: {
  admin: SupabaseClient;
  workspaceId: string;
  pspChargeRecordId: string;
}): Promise<{ ok: boolean; status: string; error?: string }> {
  const { admin, workspaceId, pspChargeRecordId } = params;
  const { data: record } = await admin
    .from("cf_psp_charges")
    .select("*")
    .eq("id", pspChargeRecordId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!record) return { ok: false, status: "unknown", error: "Registro multi-PSP não encontrado." };
  const adapter = PSP_ADAPTERS[String(record.psp_key)];
  if (!adapter) return { ok: false, status: "unknown", error: "Adaptador não implementado." };
  const row = await loadPspRow(admin, workspaceId, String(record.psp_key));
  const creds = await openPspCredentials(row);
  const snapshot = await adapter.getPayment(String(record.psp_charge_id), creds, {});
  if (!snapshot) return { ok: false, status: String(record.status), error: "Não foi possível consultar o PSP." };

  const nowIso = new Date().toISOString();
  await admin
    .from("cf_psp_charges")
    .update({
      status: snapshot.status,
      fee_cents: snapshot.feeCents ?? record.fee_cents,
      net_amount_cents: snapshot.netAmountCents ?? record.net_amount_cents,
      fee_source: snapshot.feeCents !== undefined ? "psp" : record.fee_source,
      paid_at: snapshot.paidAt ?? record.paid_at,
      settled_at: snapshot.settledAt ?? record.settled_at,
      updated_at: nowIso,
    })
    .eq("id", pspChargeRecordId);

  if (snapshot.status === "paid") {
    await admin
      .from("cf_charges")
      .update({ status: "paid", paid_at: snapshot.paidAt ?? nowIso, updated_at: nowIso })
      .eq("id", String(record.charge_id))
      .eq("workspace_id", workspaceId)
      .neq("status", "paid");
  }
  return { ok: true, status: snapshot.status };
}

// ── Dashboard multi-PSP ──────────────────────────────────────────────────────
export interface PspDashboard {
  totals: {
    gross_cents: number;
    fee_cents: number;
    net_cents: number;
    paid_count: number;
    pending_count: number;
    failed_count: number;
    refunded_count: number;
    fee_estimated_cents: number;
  };
  by_psp: Array<{
    psp_key: string;
    gross_cents: number;
    fee_cents: number;
    net_cents: number;
    paid_count: number;
    failed_count: number;
    approval_rate_pct: number | null;
  }>;
  by_method: Array<{ method: string; count: number; gross_cents: number; paid_count: number }>;
  recent: Array<Record<string, unknown>>;
}

export async function buildPspDashboard(
  admin: SupabaseClient,
  workspaceId: string,
  range: { from?: string; to?: string } = {},
): Promise<PspDashboard> {
  let query = admin
    .from("cf_psp_charges")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(2000);
  if (range.from) query = query.gte("created_at", `${range.from}T00:00:00Z`);
  if (range.to) query = query.lte("created_at", `${range.to}T23:59:59Z`);
  const { data } = await query;
  const rows = (data ?? []) as Array<Record<string, unknown>>;

  const totals = {
    gross_cents: 0,
    fee_cents: 0,
    net_cents: 0,
    paid_count: 0,
    pending_count: 0,
    failed_count: 0,
    refunded_count: 0,
    fee_estimated_cents: 0,
  };
  const pspMap = new Map<string, PspDashboard["by_psp"][number]>();
  const methodMap = new Map<string, PspDashboard["by_method"][number]>();

  for (const row of rows) {
    const psp = String(row["psp_key"] ?? "");
    const method = String(row["method"] ?? "pix");
    const status = String(row["status"] ?? "");
    const amount = Number(row["amount_cents"] ?? 0);
    const fee = Number(row["fee_cents"] ?? 0);
    const net = row["net_amount_cents"] !== null && row["net_amount_cents"] !== undefined
      ? Number(row["net_amount_cents"])
      : amount - fee;
    const p = pspMap.get(psp) ?? {
      psp_key: psp,
      gross_cents: 0,
      fee_cents: 0,
      net_cents: 0,
      paid_count: 0,
      failed_count: 0,
      approval_rate_pct: null,
    };
    const m = methodMap.get(method) ?? { method, count: 0, gross_cents: 0, paid_count: 0 };
    m.count += 1;
    m.gross_cents += amount;
    if (status === "paid") {
      totals.paid_count += 1;
      totals.gross_cents += amount;
      totals.fee_cents += fee;
      totals.net_cents += net;
      if (row["fee_source"] !== "psp") totals.fee_estimated_cents += fee;
      p.gross_cents += amount;
      p.fee_cents += fee;
      p.net_cents += net;
      p.paid_count += 1;
      m.paid_count += 1;
    } else if (status === "pending" || status === "authorized") {
      totals.pending_count += 1;
    } else if (status === "failed" || status === "cancelled" || status === "expired") {
      totals.failed_count += 1;
      p.failed_count += 1;
    } else if (status === "refunded") {
      totals.refunded_count += 1;
    }
    pspMap.set(psp, p);
    methodMap.set(method, m);
  }

  const byPsp = Array.from(pspMap.values()).map((p) => ({
    ...p,
    approval_rate_pct:
      p.paid_count + p.failed_count > 0
        ? Math.round((p.paid_count / (p.paid_count + p.failed_count)) * 1000) / 10
        : null,
  }));

  return {
    totals,
    by_psp: byPsp.sort((a, b) => b.gross_cents - a.gross_cents),
    by_method: Array.from(methodMap.values()).sort((a, b) => b.count - a.count),
    recent: rows.slice(0, 40),
  };
}

// ── Split ────────────────────────────────────────────────────────────────────
export async function computeSplitForCharge(params: {
  admin: SupabaseClient;
  workspaceId: string;
  chargeId: string;
  pspChargeRecordId: string;
  pspKey: string;
  method: PaymentMethod;
  amountCents: number;
}): Promise<Array<{ recipientId: string; amountCents: number; name: string }>> {
  const { admin, workspaceId } = params;
  const { data: rules } = await admin
    .from("cf_split_rules")
    .select("*, cf_split_recipients(id, name, is_active, psp_recipient_id)")
    .eq("workspace_id", workspaceId)
    .eq("is_active", true);
  const out: Array<{ recipientId: string; amountCents: number; name: string }> = [];
  for (const rule of rules ?? []) {
    const recipient = (rule.cf_split_recipients ?? {}) as Record<string, unknown>;
    if (!recipient["is_active"]) continue;
    if (rule.applies_to !== "all" && rule.applies_to !== params.method) continue;
    const amount =
      rule.split_type === "percentage"
        ? Math.round((params.amountCents * Number(rule.percentage ?? 0)) / 100)
        : Number(rule.fixed_cents ?? 0);
    if (amount <= 0) continue;
    out.push({ recipientId: String(recipient["id"]), amountCents: amount, name: String(recipient["name"] ?? "") });
  }
  return out;
}

export async function recordSplitTransfers(params: {
  admin: SupabaseClient;
  workspaceId: string;
  chargeId: string;
  pspChargeRecordId: string;
  pspKey: string;
  method: PaymentMethod;
  amountCents: number;
  nativeSplit: boolean;
}): Promise<number> {
  const splits = await computeSplitForCharge(params);
  if (splits.length === 0) return 0;
  const rows = splits.map((s) => ({
    workspace_id: params.workspaceId,
    charge_id: params.chargeId,
    psp_charge_id: params.pspChargeRecordId || null,
    recipient_id: s.recipientId,
    psp_key: params.pspKey,
    amount_cents: s.amountCents,
    status: params.nativeSplit ? "processing" : "internal_wallet",
    is_native: params.nativeSplit,
    note: params.nativeSplit
      ? "Split nativo enviado ao PSP."
      : "Registro interno: o PSP atual não realiza divisão financeira nativa para esta operação.",
  }));
  await params.admin.from("cf_split_transfers").insert(rows);
  return rows.length;
}

// ── PIX Automático ───────────────────────────────────────────────────────────
export async function createPixAutomaticAuthorization(params: {
  admin: SupabaseClient;
  workspaceId: string;
  clientId: string;
  contractId?: string;
  pspKey: string;
  periodicity: string;
  customDays?: number;
  amountCents: number;
  maxAmountCents?: number;
  nextChargeDate?: string;
}): Promise<Record<string, unknown>> {
  const { admin, workspaceId } = params;
  const meta = pspMeta(params.pspKey);
  if (!meta?.operations.includes("pix_automatic")) {
    throw new Error("O PSP selecionado não suporta PIX Automático.");
  }
  const { data, error } = await admin
    .from("cf_pix_automatic_authorizations")
    .insert({
      workspace_id: workspaceId,
      client_id: params.clientId,
      contract_id: params.contractId ?? null,
      psp_key: params.pspKey,
      status: "pending",
      periodicity: params.periodicity,
      custom_days: params.customDays ?? 0,
      amount_cents: params.amountCents,
      max_amount_cents: params.maxAmountCents ?? params.amountCents,
      next_charge_date: params.nextChargeDate ?? null,
      consent_reference: `consent:${params.clientId}:${Date.now()}`,
    })
    .select("*")
    .single();
  if (error) throw new Error(`Não foi possível registrar a autorização: ${error.message}`);
  return data as Record<string, unknown>;
}

export async function updatePixAutomaticStatus(params: {
  admin: SupabaseClient;
  workspaceId: string;
  authorizationId: string;
  status: string;
  reason?: string;
}): Promise<Record<string, unknown>> {
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = { status: params.status, updated_at: nowIso };
  if (params.status === "authorized" || params.status === "active") patch["consent_granted_at"] = nowIso;
  if (params.status === "cancelled") {
    patch["cancelled_at"] = nowIso;
    patch["cancel_reason"] = params.reason ?? "";
  }
  const { data, error } = await params.admin
    .from("cf_pix_automatic_authorizations")
    .update(patch)
    .eq("id", params.authorizationId)
    .eq("workspace_id", params.workspaceId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}

export function pspCatalog() {
  return PSP_PROVIDERS;
}
