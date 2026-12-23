import type { SupabaseClient } from "@supabase/supabase-js";
import { dispatchEvolutionMessage } from "./evolution.server";
import { formatCurrencyBRL, formatDateBR } from "./validators.server";
import type { ResolvedPortal } from "./portal.server";
import { ensurePortalLink } from "./portal.server";

export type PortalRequestKind = "discount" | "installment" | "due_date_change" | "agreement";
export type PortalRequestStatus =
  | "received"
  | "in_review"
  | "needs_info"
  | "approved"
  | "rejected"
  | "cancelled";

export const PORTAL_REQUEST_KIND_LABEL: Record<PortalRequestKind, string> = {
  discount: "Desconto",
  installment: "Parcelamento",
  due_date_change: "Alteração de vencimento",
  agreement: "Proposta de acordo",
};

export const PORTAL_REQUEST_STATUS_LABEL: Record<PortalRequestStatus, string> = {
  received: "Solicitação recebida",
  in_review: "Em análise",
  needs_info: "Necessita de informações",
  approved: "Aprovada",
  rejected: "Recusada",
  cancelled: "Cancelada",
};

export interface PortalSettings {
  allow_discount_requests: boolean;
  max_discount_pct: number;
  allow_installments: boolean;
  max_installments: number;
  allow_due_date_change: boolean;
  allow_agreement: boolean;
  allow_attachment: boolean;
}

export const DEFAULT_PORTAL_SETTINGS: PortalSettings = {
  allow_discount_requests: true,
  max_discount_pct: 30,
  allow_installments: true,
  max_installments: 12,
  allow_due_date_change: true,
  allow_agreement: true,
  allow_attachment: true,
};

export function normalizePortalSettings(raw: Record<string, unknown> | null | undefined): PortalSettings {
  const r = raw ?? {};
  const pct = Number(r["max_discount_pct"]);
  const inst = Math.round(Number(r["max_installments"]));
  return {
    allow_discount_requests: r["allow_discount_requests"] !== false,
    max_discount_pct: Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 30,
    allow_installments: r["allow_installments"] !== false,
    max_installments: Number.isFinite(inst) ? Math.max(1, Math.min(24, inst)) : 12,
    allow_due_date_change: r["allow_due_date_change"] !== false,
    allow_agreement: r["allow_agreement"] !== false,
    allow_attachment: r["allow_attachment"] !== false,
  };
}

export async function loadPortalSettings(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<PortalSettings> {
  const { data } = await admin
    .from("cf_portal_settings")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return normalizePortalSettings(data as Record<string, unknown> | null);
}

export function addMonthsIso(isoDate: string, months: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function logPortalRequestHistory(
  admin: SupabaseClient,
  input: {
    workspaceId: string;
    requestId: string;
    actorType: "client" | "company" | "system";
    actorId?: string | null;
    actorName?: string;
    action: string;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  await admin.from("cf_portal_request_history").insert({
    workspace_id: input.workspaceId,
    request_id: input.requestId,
    actor_type: input.actorType,
    actor_id: input.actorId ?? null,
    actor_name: (input.actorName ?? "").slice(0, 120),
    action: input.action,
    details: input.details ?? {},
  });
}

/** Registra a notificação no portal e tenta enviar pelo WhatsApp respeitando consentimento/opt-out. */
export async function notifyPortalClient(
  admin: SupabaseClient,
  input: {
    workspaceId: string;
    requestId: string;
    clientId: string;
    event: string;
    message: string;
  },
): Promise<void> {
  await admin.from("cf_portal_request_notifications").insert({
    workspace_id: input.workspaceId,
    request_id: input.requestId,
    client_id: input.clientId,
    event: input.event,
    channel: "portal",
    status: "recorded",
    message: input.message.slice(0, 1000),
  });

  try {
    const { data: client } = await admin
      .from("cf_clients")
      .select("*")
      .eq("id", input.clientId)
      .eq("workspace_id", input.workspaceId)
      .maybeSingle();
    const row = (client ?? {}) as Record<string, unknown>;
    const phone = String(row["phone_sanitized"] ?? "");
    const optedOut = row["whatsapp_opt_out"] === true || row["contact_consent"] === false;
    if (!phone || optedOut) {
      await admin.from("cf_portal_request_notifications").insert({
        workspace_id: input.workspaceId,
        request_id: input.requestId,
        client_id: input.clientId,
        event: input.event,
        channel: "whatsapp",
        status: "skipped",
        message: optedOut ? "Cliente sem consentimento ou com opt-out." : "Cliente sem WhatsApp.",
      });
      return;
    }
    // Etapa 21 — toda notificação de solicitação leva o link individual do portal.
    let messageWithPortal = input.message;
    try {
      const link = await ensurePortalLink(admin, input.workspaceId, input.clientId);
      if (link.url && !messageWithPortal.includes(link.url)) {
        messageWithPortal = `${messageWithPortal}\n\nAcompanhe pelo seu portal: ${link.url}`;
      }
    } catch {
      // sem URL pública configurada: mantém a mensagem original
    }
    const dispatch = await dispatchEvolutionMessage({
      admin,
      workspaceId: input.workspaceId,
      phoneRaw: phone,
      message: messageWithPortal,
      eventType: "manual",
      clientId: input.clientId,
      maxRetries: 1,
    });
    await admin.from("cf_portal_request_notifications").insert({
      workspace_id: input.workspaceId,
      request_id: input.requestId,
      client_id: input.clientId,
      event: input.event,
      channel: "whatsapp",
      status: dispatch.ok ? "sent" : "failed",
      message: dispatch.ok ? "Enviado." : (dispatch.error ?? "Falha no envio.").slice(0, 500),
    });
  } catch {
    // Notificação nunca bloqueia a solicitação.
  }
}

export interface PortalRequestRow {
  id: string;
  kind: PortalRequestKind;
  status: PortalRequestStatus;
  charge_id: string;
  original_amount_cents: number;
  open_amount_cents: number;
  requested_discount_cents: number;
  requested_installments: number;
  requested_due_date: string | null;
  requested_total_cents: number;
  justification: string;
  payment_proposal: string;
  attachment_name: string;
  decided_discount_cents: number;
  decided_final_cents: number;
  decided_installments: number;
  decided_first_due_date: string | null;
  decision_reason: string;
  info_request: string;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function listPortalRequests(
  admin: SupabaseClient,
  portal: ResolvedPortal,
): Promise<PortalRequestRow[]> {
  const { data } = await admin
    .from("cf_portal_requests")
    .select(
      "id, kind, status, charge_id, original_amount_cents, open_amount_cents, requested_discount_cents, requested_installments, requested_due_date, requested_total_cents, justification, payment_proposal, attachment_name, decided_discount_cents, decided_final_cents, decided_installments, decided_first_due_date, decision_reason, info_request, decided_at, created_at, updated_at",
    )
    .eq("workspace_id", portal.workspaceId)
    .eq("client_id", portal.clientId)
    .order("created_at", { ascending: false })
    .limit(80);
  return (data ?? []) as unknown as PortalRequestRow[];
}

export async function listPortalRequestHistory(
  admin: SupabaseClient,
  portal: ResolvedPortal,
  requestIds: string[],
): Promise<Array<Record<string, unknown>>> {
  if (requestIds.length === 0) return [];
  const { data } = await admin
    .from("cf_portal_request_history")
    .select("id, request_id, actor_type, actor_name, action, details, created_at")
    .eq("workspace_id", portal.workspaceId)
    .in("request_id", requestIds)
    .order("created_at", { ascending: false })
    .limit(200);
  return (data ?? []) as Array<Record<string, unknown>>;
}

export interface CreatePortalRequestInput {
  charge_id: string;
  kind: PortalRequestKind;
  requested_discount_cents?: number;
  requested_installments?: number;
  requested_due_date?: string;
  justification?: string;
  payment_proposal?: string;
  attachment_path?: string;
  attachment_name?: string;
}

const KINDS: PortalRequestKind[] = ["discount", "installment", "due_date_change", "agreement"];

export async function createPortalRequest(
  admin: SupabaseClient,
  portal: ResolvedPortal,
  input: CreatePortalRequestInput,
): Promise<{ request: PortalRequestRow; message: string }> {
  const kind = input.kind;
  if (!KINDS.includes(kind)) throw new Error("Tipo de solicitação inválido.");
  const chargeId = String(input.charge_id ?? "").trim();
  if (!chargeId) throw new Error("Informe a fatura.");

  const { data: chargeRaw } = await admin
    .from("cf_charges")
    .select("id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, portal_requests_enabled")
    .eq("id", chargeId)
    .eq("workspace_id", portal.workspaceId)
    .eq("client_id", portal.clientId)
    .maybeSingle();
  if (!chargeRaw) throw new Error("Fatura não encontrada neste portal.");
  const charge = chargeRaw as Record<string, unknown>;
  const status = String(charge["status"] ?? "pending");
  if (status === "paid") throw new Error("Esta fatura já foi paga e não aceita solicitações.");
  if (status === "cancelled" || status === "refunded")
    throw new Error("Esta fatura foi cancelada e não aceita solicitações.");
  if (charge["portal_requests_enabled"] === false)
    throw new Error("A empresa não está aceitando solicitações para esta fatura.");

  const originalCents = Number(charge["amount_cents"] ?? 0);
  const paidCents = Number(charge["paid_amount_cents"] ?? 0);
  const openCents = Math.max(0, originalCents - paidCents);
  if (openCents <= 0) throw new Error("Esta fatura não possui saldo em aberto.");

  const settings = await loadPortalSettings(admin, portal.workspaceId);
  const justification = String(input.justification ?? "").trim().slice(0, 2000);
  const proposal = String(input.payment_proposal ?? "").trim().slice(0, 1000);
  if (justification.length < 10)
    throw new Error("Descreva a justificativa com pelo menos 10 caracteres.");

  let discountCents = Math.round(Number(input.requested_discount_cents ?? 0));
  let installments = Math.round(Number(input.requested_installments ?? 1));
  let dueDate: string | null = null;

  if (kind === "discount" || kind === "agreement") {
    if (!settings.allow_discount_requests && kind === "discount")
      throw new Error("A empresa não está aceitando solicitações de desconto.");
    if (!Number.isFinite(discountCents) || discountCents < 0)
      throw new Error("O desconto solicitado não pode ser negativo.");
    if (discountCents > openCents)
      throw new Error("O desconto solicitado não pode ultrapassar o valor em aberto da fatura.");
    const maxCents = Math.floor((openCents * settings.max_discount_pct) / 100);
    if (discountCents > maxCents)
      throw new Error(
        `O desconto máximo permitido pela empresa é de ${settings.max_discount_pct}% (${formatCurrencyBRL(maxCents)}).`,
      );
  } else {
    discountCents = 0;
  }

  if (kind === "installment" || kind === "agreement") {
    if (!settings.allow_installments)
      throw new Error("A empresa não está aceitando parcelamento pelo portal.");
    if (!Number.isFinite(installments) || installments < 1)
      throw new Error("Informe a quantidade de parcelas.");
    if (installments > settings.max_installments)
      throw new Error(`O parcelamento máximo permitido é de ${settings.max_installments}x.`);
    if (kind === "installment" && installments < 2)
      throw new Error("Para parcelamento, informe ao menos 2 parcelas.");
  } else {
    installments = 1;
  }

  if (kind === "due_date_change" || kind === "agreement") {
    if (!settings.allow_due_date_change && kind === "due_date_change")
      throw new Error("A empresa não está aceitando alteração de vencimento pelo portal.");
    const raw = String(input.requested_due_date ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new Error("Informe a nova data de vencimento.");
    if (raw <= todayIso()) throw new Error("A nova data de vencimento deve ser posterior a hoje.");
    dueDate = raw;
  }

  if (kind === "agreement" && !settings.allow_agreement)
    throw new Error("A empresa não está aceitando propostas de acordo pelo portal.");

  const attachmentPath = String(input.attachment_path ?? "").trim().slice(0, 400);
  const attachmentName = String(input.attachment_name ?? "").trim().slice(0, 160);
  if (attachmentPath && !settings.allow_attachment)
    throw new Error("A empresa não está aceitando anexos nas solicitações.");
  if (attachmentPath && !attachmentPath.startsWith(`${portal.workspaceId}/portal-requests/`))
    throw new Error("Anexo inválido.");

  const requestedTotal = Math.max(0, openCents - discountCents);

  const { data: existing } = await admin
    .from("cf_portal_requests")
    .select("id")
    .eq("workspace_id", portal.workspaceId)
    .eq("charge_id", chargeId)
    .eq("kind", kind)
    .in("status", ["received", "in_review", "needs_info"])
    .maybeSingle();
  if (existing)
    throw new Error("Já existe uma solicitação deste tipo em andamento para esta fatura.");

  const { data: created, error } = await admin
    .from("cf_portal_requests")
    .insert({
      workspace_id: portal.workspaceId,
      client_id: portal.clientId,
      charge_id: chargeId,
      token_id: portal.tokenId,
      kind,
      status: "received",
      original_amount_cents: originalCents,
      open_amount_cents: openCents,
      requested_discount_cents: discountCents,
      requested_installments: installments,
      requested_due_date: dueDate,
      requested_total_cents: requestedTotal,
      justification,
      payment_proposal: proposal,
      attachment_path: attachmentPath,
      attachment_name: attachmentName,
    })
    .select("*")
    .single();
  if (error || !created) {
    if (String(error?.code ?? "") === "23505")
      throw new Error("Já existe uma solicitação deste tipo em andamento para esta fatura.");
    throw new Error("Não foi possível registrar a solicitação.");
  }

  await logPortalRequestHistory(admin, {
    workspaceId: portal.workspaceId,
    requestId: String(created.id),
    actorType: "client",
    actorId: portal.clientId,
    actorName: String(portal.client["name"] ?? ""),
    action: "request_created",
    details: {
      kind,
      charge_id: chargeId,
      charge_code: String(charge["charge_code"] ?? ""),
      original_amount_cents: originalCents,
      open_amount_cents: openCents,
      requested_discount_cents: discountCents,
      requested_installments: installments,
      requested_due_date: dueDate,
      requested_total_cents: requestedTotal,
    },
  });
  await admin.from("cf_charge_history").insert({
    workspace_id: portal.workspaceId,
    charge_id: chargeId,
    action: "portal_request_created",
    changes: { request_id: created.id, kind },
  });

  const label = PORTAL_REQUEST_KIND_LABEL[kind];
  await notifyPortalClient(admin, {
    workspaceId: portal.workspaceId,
    requestId: String(created.id),
    clientId: portal.clientId,
    event: "request_received",
    message: `Olá, ${String(portal.client["name"] ?? "").split(/\s+/)[0] || "cliente"}! Recebemos sua solicitação de ${label.toLowerCase()} para a fatura #${String(charge["charge_code"] ?? "")} (${formatCurrencyBRL(openCents)}). Ela está em análise pela empresa e você será avisado por aqui.`,
  });

  return {
    request: created as unknown as PortalRequestRow,
    message:
      "Solicitação recebida! A empresa vai analisar e você acompanhará a resposta nesta área do portal.",
  };
}

export function describePortalRequest(r: PortalRequestRow): string {
  const parts: string[] = [];
  if (r.requested_discount_cents > 0)
    parts.push(`desconto de ${formatCurrencyBRL(r.requested_discount_cents)}`);
  if (r.requested_installments > 1) parts.push(`${r.requested_installments}x`);
  if (r.requested_due_date) parts.push(`novo vencimento ${formatDateBR(r.requested_due_date)}`);
  return parts.length ? parts.join(" · ") : "sem alteração de valores";
}
