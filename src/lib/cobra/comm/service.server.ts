/**
 * Fase 53 — Núcleo da central multicanal: credenciais por empresa, consentimento/opt-out,
 * despacho com fallback entre canais, deduplicação, limites do plano e registro unificado.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { encryptSecret, decryptSecret } from "../crypto.server";
import { dispatchEvolutionMessage, loadEvolutionCredentials } from "../evolution.server";
import { ensurePortalLink } from "../portal.server";
import { formatCurrencyBRL, formatDateBR } from "../validators.server";
import { EMAIL_ADAPTERS } from "./email-adapters.server";
import { MESSAGING_ADAPTERS, normalizeE164 } from "./messaging-adapters.server";
import {
  emailTemplateDef,
  renderEmailHtml,
  renderVars,
  type EmailBrand,
} from "./templates";
import {
  providerMeta,
  providersByChannel,
  type CommChannel,
  type CommCredentials,
  type CommProviderKey,
  type CommSendInput,
  type CommSendResult,
} from "./types";

export interface ProviderRow {
  id: string;
  workspace_id: string;
  channel: CommChannel;
  provider_key: CommProviderKey;
  is_enabled: boolean;
  is_default: boolean;
  priority: number;
  environment: string;
  config: Record<string, unknown>;
  credentials_ciphertext: string;
  credentials_last4: string;
  status: string;
  last_verified_at: string | null;
  last_verified_message: string;
  last_error: string;
  updated_at: string;
}

const CRED_DOMAIN = "comm-provider";

export async function listProviderRows(admin: SupabaseClient, workspaceId: string): Promise<ProviderRow[]> {
  const { data } = await admin
    .from("cf_comm_providers")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("priority", { ascending: true });
  return (data ?? []) as ProviderRow[];
}

export async function loadProviderRow(
  admin: SupabaseClient,
  workspaceId: string,
  providerKey: string,
): Promise<ProviderRow | null> {
  const { data } = await admin
    .from("cf_comm_providers")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("provider_key", providerKey)
    .maybeSingle();
  return (data as ProviderRow | null) ?? null;
}

export async function openProviderCredentials(row: ProviderRow | null): Promise<CommCredentials> {
  if (!row?.credentials_ciphertext) return {};
  try {
    const raw = await decryptSecret(row.credentials_ciphertext, CRED_DOMAIN);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: CommCredentials = {};
    for (const [k, v] of Object.entries(parsed)) out[k] = String(v ?? "");
    return out;
  } catch {
    return {};
  }
}

export async function saveProviderConfig(params: {
  admin: SupabaseClient;
  workspaceId: string;
  providerKey: string;
  body: Record<string, unknown>;
}): Promise<ProviderRow> {
  const { admin, workspaceId, providerKey, body } = params;
  const meta = providerMeta(providerKey);
  if (!meta) throw new Error("Provedor de comunicação desconhecido.");
  const existing = await loadProviderRow(admin, workspaceId, providerKey);
  const existingCreds = await openProviderCredentials(existing);

  const incomingCreds = (body["credentials"] ?? {}) as Record<string, unknown>;
  const creds: CommCredentials = { ...existingCreds };
  for (const field of meta.credentialFields) {
    const value = incomingCreds[field.key];
    if (typeof value === "string" && value.trim()) creds[field.key] = value.trim();
    if (body[`clear_${field.key}`] === true) delete creds[field.key];
  }
  // Campos de credencial também podem vir na raiz do body (compatibilidade).
  for (const field of meta.credentialFields) {
    const value = body[field.key];
    if (typeof value === "string" && value.trim()) creds[field.key] = value.trim();
  }

  const incomingConfig = (body["config"] ?? {}) as Record<string, unknown>;
  const config: Record<string, unknown> = { ...(existing?.config ?? {}) };
  for (const field of meta.configFields) {
    if (incomingConfig[field.key] !== undefined) config[field.key] = incomingConfig[field.key];
    else if (body[field.key] !== undefined) config[field.key] = body[field.key];
  }

  const ciphertext = Object.keys(creds).length ? await encryptSecret(JSON.stringify(creds), CRED_DOMAIN) : "";
  const last4 = String(creds[meta.credentialFields[0]?.key ?? "api_key"] ?? "").slice(-4);

  const payload = {
    workspace_id: workspaceId,
    channel: meta.channel,
    provider_key: providerKey,
    is_enabled: body["is_enabled"] !== undefined ? body["is_enabled"] === true : (existing?.is_enabled ?? false),
    is_default: body["is_default"] !== undefined ? body["is_default"] === true : (existing?.is_default ?? false),
    priority: Number.isFinite(Number(body["priority"])) ? Number(body["priority"]) : (existing?.priority ?? 100),
    environment: body["environment"] === "sandbox" ? "sandbox" : "production",
    config,
    credentials_ciphertext: ciphertext,
    credentials_last4: last4,
    status: ciphertext ? "configured" : "unconfigured",
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await admin
    .from("cf_comm_providers")
    .upsert(payload, { onConflict: "workspace_id,provider_key" })
    .select("*")
    .single();
  if (error) throw new Error(`Não foi possível salvar o provedor: ${error.message}`);

  if (payload.is_default) {
    await admin
      .from("cf_comm_providers")
      .update({ is_default: false })
      .eq("workspace_id", workspaceId)
      .eq("channel", meta.channel)
      .neq("provider_key", providerKey);
  }
  return data as ProviderRow;
}

export async function verifyProviderConnection(params: {
  admin: SupabaseClient;
  workspaceId: string;
  providerKey: string;
}): Promise<{ ok: boolean; message: string }> {
  const { admin, workspaceId, providerKey } = params;
  const meta = providerMeta(providerKey);
  if (!meta) return { ok: false, message: "Provedor desconhecido." };
  const row = await loadProviderRow(admin, workspaceId, providerKey);
  const creds = await openProviderCredentials(row);
  const config = (row?.config ?? {}) as Record<string, unknown>;
  let result: { ok: boolean; message: string };

  if (providerKey === "whatsapp_evolution") {
    const evo = await loadEvolutionCredentials(admin, workspaceId).catch(() => null);
    result = evo
      ? { ok: true, message: `Evolution API configurada (instância ${evo.selectedInstance || "padrão"}).` }
      : { ok: false, message: "Evolution API não configurada. Configure em Integrações → Evolution." };
  } else {
    const adapter = EMAIL_ADAPTERS[providerKey] ?? MESSAGING_ADAPTERS[providerKey];
    if (!adapter?.verify) {
      result = { ok: false, message: "Este provedor não possui verificação automática de conexão." };
    } else {
      result = await adapter.verify(creds, config);
    }
  }

  await admin
    .from("cf_comm_providers")
    .update({
      status: result.ok ? "verified" : "error",
      last_verified_at: new Date().toISOString(),
      last_verified_message: result.message.slice(0, 500),
      last_error: result.ok ? "" : result.message.slice(0, 500),
      updated_at: new Date().toISOString(),
    })
    .eq("workspace_id", workspaceId)
    .eq("provider_key", providerKey);
  return result;
}

// ── Consentimento / opt-out ──────────────────────────────────────────────────
export async function isOptedOut(
  admin: SupabaseClient,
  workspaceId: string,
  channel: CommChannel,
  recipient: string,
): Promise<boolean> {
  const normalized = channel === "email" ? recipient.trim().toLowerCase() : normalizeE164(recipient);
  if (!normalized) return false;
  const { data } = await admin
    .from("cf_comm_consents")
    .select("status")
    .eq("workspace_id", workspaceId)
    .eq("channel", channel)
    .eq("recipient", normalized)
    .maybeSingle();
  return data?.status === "opted_out";
}

export async function setConsent(params: {
  admin: SupabaseClient;
  workspaceId: string;
  channel: CommChannel;
  recipient: string;
  status: "subscribed" | "opted_out";
  clientId?: string;
  source?: string;
  reason?: string;
}): Promise<void> {
  const { admin, workspaceId, channel, recipient, status } = params;
  const normalized = channel === "email" ? recipient.trim().toLowerCase() : normalizeE164(recipient);
  if (!normalized) return;
  await admin.from("cf_comm_consents").upsert(
    {
      workspace_id: workspaceId,
      client_id: params.clientId ?? null,
      channel,
      recipient: normalized,
      status,
      source: params.source ?? "manual",
      reason: params.reason ?? "",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "workspace_id,channel,recipient" },
  );
}

// ── Identidade visual da empresa ─────────────────────────────────────────────
export async function loadEmailBrand(admin: SupabaseClient, workspaceId: string): Promise<EmailBrand> {
  const [{ data: ws }, { data: brand }] = await Promise.all([
    admin.from("cf_workspaces").select("name, portal_base_url").eq("id", workspaceId).maybeSingle(),
    admin.from("cf_workspace_branding").select("*").eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  const b = (brand ?? {}) as Record<string, unknown>;
  return {
    companyName: String(b["commercial_name"] || ws?.name || "Connect Finance"),
    primaryColor: String(b["primary_color"] || "#0b0f14"),
    logoUrl: String(b["logo_url"] ?? "") || undefined,
    supportEmail: "suporteconnectasolutions@gmail.com",
    supportPhone: undefined,
    signature: String(b["message_signature"] ?? "") || undefined,
    portalUrl: String(ws?.portal_base_url ?? "") || undefined,
  };
}

// ── Registro unificado ───────────────────────────────────────────────────────
export interface CommLogInput {
  workspaceId: string;
  channel: CommChannel;
  providerKey: string;
  clientId?: string | null;
  chargeId?: string | null;
  campaignId?: string | null;
  templateKey?: string;
  eventType?: string;
  recipient: string;
  subject?: string;
  body: string;
  status: string;
  providerMessageId?: string;
  errorDetail?: string;
  costCents?: number;
  fallbackFrom?: string;
  dedupeKey?: string;
  metadata?: Record<string, unknown>;
}

export async function logCommMessage(admin: SupabaseClient, input: CommLogInput): Promise<string> {
  const nowIso = new Date().toISOString();
  const payload = {
    workspace_id: input.workspaceId,
    channel: input.channel,
    provider_key: input.providerKey,
    client_id: input.clientId ?? null,
    charge_id: input.chargeId ?? null,
    campaign_id: input.campaignId ?? null,
    template_key: input.templateKey ?? "",
    event_type: input.eventType ?? "manual",
    recipient: input.recipient,
    subject: input.subject ?? "",
    body: input.body.slice(0, 8000),
    status: input.status,
    provider_message_id: input.providerMessageId ?? "",
    error_detail: (input.errorDetail ?? "").slice(0, 500),
    cost_cents: input.costCents ?? 0,
    fallback_from: input.fallbackFrom ?? "",
    dedupe_key: input.dedupeKey ?? "",
    metadata: input.metadata ?? {},
    sent_at: input.status === "sent" || input.status === "queued" ? nowIso : null,
    updated_at: nowIso,
  };
  if (input.dedupeKey) {
    const { data: existing } = await admin
      .from("cf_comm_messages")
      .select("id")
      .eq("workspace_id", input.workspaceId)
      .eq("dedupe_key", input.dedupeKey)
      .maybeSingle();
    if (existing?.id) {
      await admin.from("cf_comm_messages").update(payload).eq("id", existing.id);
      return String(existing.id);
    }
  }
  const { data: inserted } = await admin.from("cf_comm_messages").insert(payload).select("id").maybeSingle();
  return String(inserted?.id ?? "");
}

// ── Despacho por provedor ────────────────────────────────────────────────────
async function sendViaProvider(params: {
  admin: SupabaseClient;
  workspaceId: string;
  providerKey: CommProviderKey;
  input: CommSendInput;
  origin?: string;
}): Promise<CommSendResult> {
  const { admin, workspaceId, providerKey, input } = params;
  const meta = providerMeta(providerKey);
  if (!meta) return { ok: false, providerMessageId: "", status: "failed", error: "Provedor desconhecido." };

  if (providerKey === "whatsapp_evolution") {
    const evo = await loadEvolutionCredentials(admin, workspaceId).catch(() => null);
    if (!evo) {
      return { ok: false, providerMessageId: "", status: "failed", error: "Evolution API não configurada." };
    }
    const dispatch = await dispatchEvolutionMessage({
      admin,
      workspaceId,
      phoneRaw: input.to,
      message: input.text,
      eventType: (String(input.metadata?.["event_type"] ?? "manual") as
        | "manual"
        | "bulk"
        | "charge_pix"
        | "due_reminder"
        | "overdue_notice"
        | "payment_confirmed"
        | "appointment_reminder"
        | "ai_reply"),
      clientId: String(input.metadata?.["client_id"] ?? "") || null,
      chargeId: String(input.metadata?.["charge_id"] ?? "") || null,
      qrCodeBase64: input.imageBase64 ?? null,
      followUpText: input.imageCaption ?? null,
      maxRetries: 2,
    });
    return {
      ok: dispatch.ok,
      providerMessageId: dispatch.messageId ?? "",
      status: dispatch.ok ? "sent" : "failed",
      error: dispatch.error,
    };
  }

  const row = await loadProviderRow(admin, workspaceId, providerKey);
  if (!row?.is_enabled) {
    return { ok: false, providerMessageId: "", status: "failed", error: "Provedor desativado para esta empresa." };
  }
  const creds = await openProviderCredentials(row);
  const config = (row?.config ?? {}) as Record<string, unknown>;
  const adapter = EMAIL_ADAPTERS[providerKey] ?? MESSAGING_ADAPTERS[providerKey];
  if (!adapter) return { ok: false, providerMessageId: "", status: "failed", error: "Adaptador não implementado." };
  const result = await adapter.send(input, creds, config);
  if (!result.ok) {
    await admin
      .from("cf_comm_providers")
      .update({ last_error: (result.error ?? "").slice(0, 500), updated_at: new Date().toISOString() })
      .eq("workspace_id", workspaceId)
      .eq("provider_key", providerKey);
  }
  return result;
}

export interface DispatchResult {
  ok: boolean;
  channel: CommChannel;
  providerKey: string;
  messageId: string;
  error?: string;
  skipped?: boolean;
  skipReason?: string;
  attempts: Array<{ channel: CommChannel; providerKey: string; ok: boolean; error?: string }>;
}

/**
 * Despacha uma mensagem por um canal com fallback automático para os canais alternativos.
 * Respeita opt-out, deduplicação e limites do plano. Nunca envia duplicado.
 */
export async function dispatchComm(params: {
  admin: SupabaseClient;
  workspaceId: string;
  channel: CommChannel;
  fallbackChannels?: CommChannel[];
  to: { email?: string; phone?: string };
  subject?: string;
  text: string;
  html?: string;
  templateKey?: string;
  eventType?: string;
  clientId?: string | null;
  chargeId?: string | null;
  campaignId?: string | null;
  dedupeKey?: string;
  imageBase64?: string;
  imageCaption?: string;
  clickUrl?: string;
  metadata?: Record<string, unknown>;
  origin?: string;
  skipPlanLimit?: boolean;
}): Promise<DispatchResult> {
  const { admin, workspaceId } = params;
  const attempts: DispatchResult["attempts"] = [];

  if (params.dedupeKey) {
    const { data: existing } = await admin
      .from("cf_comm_messages")
      .select("id, channel, provider_key, status")
      .eq("workspace_id", workspaceId)
      .eq("dedupe_key", params.dedupeKey)
      .maybeSingle();
    if (existing && existing.status !== "failed") {
      return {
        ok: true,
        channel: existing.channel as CommChannel,
        providerKey: String(existing.provider_key),
        messageId: String(existing.id),
        skipped: true,
        skipReason: "Mensagem já registrada (deduplicação).",
        attempts,
      };
    }
  }

  const channels: CommChannel[] = [params.channel, ...(params.fallbackChannels ?? [])].filter(
    (c, i, arr) => arr.indexOf(c) === i,
  );

  let fallbackFrom = "";
  for (const channel of channels) {
    const recipient = channel === "email" ? (params.to.email ?? "").trim() : (params.to.phone ?? "").trim();
    if (!recipient) {
      attempts.push({ channel, providerKey: "", ok: false, error: "Destinatário sem contato para este canal." });
      continue;
    }
    if (await isOptedOut(admin, workspaceId, channel, recipient)) {
      attempts.push({ channel, providerKey: "", ok: false, error: "Cliente optou por não receber neste canal (LGPD)." });
      continue;
    }
    if (!params.skipPlanLimit) {
      try {
        const { assertWithinLimit } = await import("../plan-limits.server");
        await assertWithinLimit(admin, workspaceId, "messages", 1);
      } catch (limitErr) {
        const msg = limitErr instanceof Error ? limitErr.message : "Limite de mensagens do plano atingido.";
        attempts.push({ channel, providerKey: "", ok: false, error: msg });
        return {
          ok: false,
          channel,
          providerKey: "",
          messageId: "",
          error: msg,
          attempts,
        };
      }
    }

    const rows = (await listProviderRows(admin, workspaceId)).filter(
      (r) => r.channel === channel && r.is_enabled,
    );
    const ordered = rows.sort((a, b) => {
      if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
      return a.priority - b.priority;
    });
    const candidates: CommProviderKey[] =
      ordered.length > 0
        ? ordered.map((r) => r.provider_key)
        : channel === "whatsapp"
          ? ["whatsapp_evolution"]
          : providersByChannel(channel).map((p) => p.key);

    for (const providerKey of candidates) {
      const meta = providerMeta(providerKey);
      // Etapa 61 — WhatsApp Cloud: usa o template aprovado vinculado à régua (nunca template não aprovado).
      let templateName: string | undefined;
      let templateLanguage: string | undefined;
      let templateParams: string[] | undefined;
      if (providerKey === "whatsapp_cloud") {
        const ruleKey = params.templateKey || params.eventType || "manual";
        const { resolveApprovedTemplate } = await import("./whatsapp-templates.server");
        const tpl = await resolveApprovedTemplate(admin, workspaceId, ruleKey);
        if (tpl) {
          templateName = tpl.name;
          templateLanguage = tpl.language;
          templateParams = tpl.variables.map((v) => tpl.sample_values[v] ?? "");
        } else {
          const { data: bindings } = await admin
            .from("cf_whatsapp_template_bindings")
            .select("id")
            .eq("workspace_id", workspaceId)
            .eq("rule_key", ruleKey)
            .eq("is_active", true)
            .limit(1);
          if ((bindings ?? []).length > 0) {
            attempts.push({ channel, providerKey, ok: false, error: "Template vinculado à régua não está aprovado pela Meta." });
            continue;
          }
        }
      }
      const input: CommSendInput = {
        to: recipient,
        subject: params.subject,
        text: params.text,
        html: params.html,
        imageBase64: params.imageBase64,
        imageCaption: params.imageCaption,
        clickUrl: params.clickUrl,
        templateName,
        templateLanguage,
        templateParams,
        metadata: {
          workspace_id: workspaceId,
          client_id: params.clientId ?? "",
          charge_id: params.chargeId ?? "",
          event_type: params.eventType ?? "manual",
          status_callback: params.origin
            ? `${params.origin}/api/public/cf-webhook-comm?workspace=${encodeURIComponent(workspaceId)}&provider=${providerKey}`
            : undefined,
        },
      };
      const result = await sendViaProvider({ admin, workspaceId, providerKey, input, origin: params.origin });
      attempts.push({ channel, providerKey, ok: result.ok, error: result.error });
      if (result.ok) {
        const messageId = await logCommMessage(admin, {
          workspaceId,
          channel,
          providerKey,
          clientId: params.clientId,
          chargeId: params.chargeId,
          campaignId: params.campaignId,
          templateKey: params.templateKey,
          eventType: params.eventType,
          recipient,
          subject: params.subject,
          body: params.html ?? params.text,
          status: result.status === "queued" ? "sent" : result.status,
          providerMessageId: result.providerMessageId,
          costCents: result.costCents ?? meta?.defaultCostCents ?? 0,
          fallbackFrom,
          dedupeKey: params.dedupeKey,
          metadata: { ...(params.metadata ?? {}), attempts },
        });
        return {
          ok: true,
          channel,
          providerKey,
          messageId,
          attempts,
        };
      }
      // Falha registrada para auditoria; tenta o próximo provedor do mesmo canal.
      await logCommMessage(admin, {
        workspaceId,
        channel,
        providerKey,
        clientId: params.clientId,
        chargeId: params.chargeId,
        campaignId: params.campaignId,
        templateKey: params.templateKey,
        eventType: params.eventType,
        recipient,
        subject: params.subject,
        body: params.text,
        status: "failed",
        errorDetail: result.error ?? "Falha no envio.",
        fallbackFrom,
        dedupeKey: params.dedupeKey ? `${params.dedupeKey}:fail:${providerKey}:${Date.now()}` : undefined,
        metadata: { ...(params.metadata ?? {}), attempts },
      });
    }
    fallbackFrom = channel;
  }

  return {
    ok: false,
    channel: params.channel,
    providerKey: "",
    messageId: "",
    error: attempts[attempts.length - 1]?.error ?? "Nenhum provedor disponível para envio.",
    attempts,
  };
}

// ── Envio de mensagem de cobrança (e-mail/SMS/WhatsApp) ──────────────────────
export interface ChargeMessageResult extends DispatchResult {
  renderedSubject: string;
  renderedText: string;
}

export async function sendChargeMessage(params: {
  admin: SupabaseClient;
  workspaceId: string;
  chargeId: string;
  templateKey: string;
  channel: CommChannel;
  fallbackChannels?: CommChannel[];
  eventType?: string;
  origin?: string;
  dedupeKey?: string;
  campaignId?: string | null;
}): Promise<ChargeMessageResult> {
  const { admin, workspaceId, chargeId, templateKey, channel } = params;
  const { data: charge } = await admin
    .from("cf_charges")
    .select("*, cf_clients(id, name, email, phone_sanitized, whatsapp_opt_out, contact_consent)")
    .eq("id", chargeId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!charge) {
    return {
      ok: false,
      channel,
      providerKey: "",
      messageId: "",
      error: "Cobrança não encontrada.",
      attempts: [],
      renderedSubject: "",
      renderedText: "",
    };
  }
  if (charge.status === "paid" || charge.status === "cancelled" || charge.status === "refunded") {
    return {
      ok: false,
      channel,
      providerKey: "",
      messageId: "",
      skipped: true,
      skipReason: "Cobrança já encerrada (paga ou cancelada).",
      attempts: [],
      renderedSubject: "",
      renderedText: "",
    };
  }

  const client = (charge.cf_clients ?? {}) as Record<string, unknown>;
  const brand = await loadEmailBrand(admin, workspaceId);
  const portal = charge.client_id
    ? await ensurePortalLink(admin, workspaceId, String(charge.client_id), params.origin).catch(() => null)
    : null;
  const dueDate = String(charge.due_date ?? "").slice(0, 10);
  const today = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  const diffDays = Math.round(
    (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${dueDate}T12:00:00Z`).getTime()) / 86400000,
  );
  const fullName = String(client["name"] ?? "Cliente");
  const vars: Record<string, string> = {
    primeiro_nome: fullName.split(/\s+/)[0] || "Cliente",
    nome_completo: fullName,
    descricao: String(charge.title ?? "Cobrança"),
    valor: formatCurrencyBRL(Number(charge.amount_cents ?? 0)),
    vencimento: formatDateBR(dueDate),
    dias_atraso: String(Math.max(0, diffDays)),
    codigo_cobranca: String(charge.charge_code ?? ""),
    link_pagamento: String(charge.pix_ticket_url ?? "") || (portal?.url ?? ""),
    link_portal: portal?.url ?? "",
    codigo_pix: String(charge.pix_qr_code ?? ""),
    linha_digitavel: String(charge.boleto_digitable_line ?? ""),
    link_boleto: String(charge.boleto_pdf_url ?? ""),
    proximo_vencimento: String(charge.next_due_date ?? ""),
    comprovante: String(charge.receipt_url ?? ""),
    data_pagamento: charge.paid_at ? formatDateBR(String(charge.paid_at).slice(0, 10)) : "",
    motivo_recusa: String(charge.decline_reason ?? ""),
    suporte: brand.supportEmail,
  };

  const def = emailTemplateDef(templateKey);
  const templateChannel = channel === "email" ? "email" : channel === "sms" ? "sms" : "whatsapp";
  const { data: workspaceTpl } = await admin
    .from("cf_comm_templates")
    .select("subject, body, is_active")
    .eq("workspace_id", workspaceId)
    .eq("template_key", templateKey)
    .eq("channel", templateChannel)
    .maybeSingle();
  let customTpl = workspaceTpl;
  // Fase 55 — sem personalização da empresa, usa o padrão editado na Central Administrativa.
  if (!customTpl) {
    const { data: platformTpl } = await admin
      .from("cf_platform_message_templates")
      .select("subject, body, is_active")
      .eq("scope", "comm")
      .eq("template_key", templateKey)
      .eq("channel", templateChannel)
      .maybeSingle();
    if (platformTpl) customTpl = platformTpl;
  }
  if (customTpl && customTpl.is_active === false) {
    return {
      ok: false,
      channel,
      providerKey: "",
      messageId: "",
      skipped: true,
      skipReason: "Modelo desativado pela empresa.",
      attempts: [],
      renderedSubject: "",
      renderedText: "",
    };
  }

  const subjectTpl = String(customTpl?.subject ?? def.subject);
  const bodyTpl = String(customTpl?.body ?? def.text);
  const renderedSubject = renderVars(subjectTpl, vars);
  const renderedText = renderVars(bodyTpl, vars);

  const html =
    channel === "email"
      ? renderEmailHtml({
          brand,
          vars,
          subject: renderedSubject,
          text: renderedText,
          highlight: def.highlight,
          qrCodeBase64: templateKey === "pix_generated" ? String(charge.pix_qr_code_base64 ?? "") : undefined,
          pixCode: templateKey === "pix_generated" ? String(charge.pix_qr_code ?? "") : undefined,
          digitableLine: templateKey === "boleto_generated" ? String(charge.boleto_digitable_line ?? "") : undefined,
          boletoUrl: templateKey === "boleto_generated" ? String(charge.boleto_pdf_url ?? "") : undefined,
          paymentUrl: vars["link_pagamento"],
        })
      : undefined;

  const result = await dispatchComm({
    admin,
    workspaceId,
    channel,
    fallbackChannels: params.fallbackChannels,
    to: {
      email: String(client["email"] ?? ""),
      phone: String(client["phone_sanitized"] ?? ""),
    },
    subject: renderedSubject,
    text: renderedText,
    html,
    templateKey,
    eventType: params.eventType ?? templateKey,
    clientId: charge.client_id ? String(charge.client_id) : null,
    chargeId,
    campaignId: params.campaignId ?? null,
    dedupeKey: params.dedupeKey,
    imageBase64: channel === "whatsapp" ? String(charge.pix_qr_code_base64 ?? "") : undefined,
    imageCaption: channel === "whatsapp" ? String(charge.pix_qr_code ?? "") || undefined : undefined,
    metadata: { charge_code: charge.charge_code, amount_cents: charge.amount_cents },
    origin: params.origin,
  });

  return { ...result, renderedSubject, renderedText };
}

// ── Estatísticas do painel ───────────────────────────────────────────────────
export interface CommStats {
  totals: {
    sent: number;
    delivered: number;
    failed: number;
    opened: number;
    clicked: number;
    skipped: number;
    cost_cents: number;
  };
  by_channel: Array<{
    channel: string;
    sent: number;
    delivered: number;
    failed: number;
    opened: number;
    clicked: number;
    cost_cents: number;
  }>;
  by_provider: Array<{ provider_key: string; channel: string; sent: number; failed: number; cost_cents: number }>;
  recovery: { recovered_count: number; recovered_cents: number; recovery_rate_pct: number | null };
  campaigns: Array<Record<string, unknown>>;
}

export async function buildCommStats(
  admin: SupabaseClient,
  workspaceId: string,
  range: { from?: string; to?: string } = {},
): Promise<CommStats> {
  let query = admin
    .from("cf_comm_messages")
    .select("channel, provider_key, status, cost_cents, charge_id, created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(5000);
  if (range.from) query = query.gte("created_at", `${range.from}T00:00:00Z`);
  if (range.to) query = query.lte("created_at", `${range.to}T23:59:59Z`);
  const { data } = await query;
  const rows = (data ?? []) as Array<Record<string, unknown>>;

  const totals = { sent: 0, delivered: 0, failed: 0, opened: 0, clicked: 0, skipped: 0, cost_cents: 0 };
  const channelMap = new Map<string, CommStats["by_channel"][number]>();
  const providerMap = new Map<string, CommStats["by_provider"][number]>();
  const chargeIds = new Set<string>();

  for (const row of rows) {
    const status = String(row["status"] ?? "");
    const channel = String(row["channel"] ?? "");
    const provider = String(row["provider_key"] ?? "");
    const cost = Number(row["cost_cents"] ?? 0);
    const ch = channelMap.get(channel) ?? {
      channel,
      sent: 0,
      delivered: 0,
      failed: 0,
      opened: 0,
      clicked: 0,
      cost_cents: 0,
    };
    const pr = providerMap.get(provider) ?? { provider_key: provider, channel, sent: 0, failed: 0, cost_cents: 0 };
    if (status === "sent" || status === "delivered" || status === "read" || status === "opened" || status === "clicked") {
      totals.sent += 1;
      ch.sent += 1;
      pr.sent += 1;
      if (row["charge_id"]) chargeIds.add(String(row["charge_id"]));
    }
    if (status === "delivered" || status === "read" || status === "opened" || status === "clicked") {
      totals.delivered += 1;
      ch.delivered += 1;
    }
    if (status === "opened" || status === "clicked") {
      totals.opened += 1;
      ch.opened += 1;
    }
    if (status === "clicked") {
      totals.clicked += 1;
      ch.clicked += 1;
    }
    if (status === "failed" || status === "bounced" || status === "undelivered") {
      totals.failed += 1;
      ch.failed += 1;
      pr.failed += 1;
    }
    if (status === "skipped") totals.skipped += 1;
    totals.cost_cents += cost;
    ch.cost_cents += cost;
    pr.cost_cents += cost;
    channelMap.set(channel, ch);
    providerMap.set(provider, pr);
  }

  let recoveredCount = 0;
  let recoveredCents = 0;
  const ids = Array.from(chargeIds);
  if (ids.length > 0) {
    const { data: paid } = await admin
      .from("cf_charges")
      .select("id, amount_cents, status")
      .eq("workspace_id", workspaceId)
      .eq("status", "paid")
      .in("id", ids.slice(0, 500));
    recoveredCount = (paid ?? []).length;
    recoveredCents = (paid ?? []).reduce((sum, c) => sum + Number(c.amount_cents ?? 0), 0);
  }

  const { data: campaigns } = await admin
    .from("cf_recovery_campaigns")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(50);

  return {
    totals,
    by_channel: Array.from(channelMap.values()).sort((a, b) => b.sent - a.sent),
    by_provider: Array.from(providerMap.values()).sort((a, b) => b.sent - a.sent),
    recovery: {
      recovered_count: recoveredCount,
      recovered_cents: recoveredCents,
      recovery_rate_pct: ids.length > 0 ? Math.round((recoveredCount / ids.length) * 1000) / 10 : null,
    },
    campaigns: (campaigns ?? []) as Array<Record<string, unknown>>,
  };
}
