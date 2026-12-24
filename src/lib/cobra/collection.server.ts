import type { SupabaseClient } from "@supabase/supabase-js";
import { dispatchEvolutionMessage, loadEvolutionCredentials } from "./evolution.server";
import { ensurePortalLink } from "./portal.server";
import { loadTemplate, renderMessageTemplate } from "./templates.server";
import { formatCurrencyBRL, formatDateBR } from "./validators.server";
import { evaluateScheduledSendGuard } from "./advanced/automation/guard.server";
import { processDueCampaignItems } from "./campaign-processing.server";

export const DEFAULT_RULES = [
  { name: "3 dias antes do vencimento", offset_days: -3, send_time: "09:00", template_key: "before_due", sort_order: 1 },
  { name: "No dia do vencimento", offset_days: 0, send_time: "09:00", template_key: "on_due", sort_order: 2 },
  { name: "3 dias após o vencimento", offset_days: 3, send_time: "09:00", template_key: "after_due", sort_order: 3 },
  { name: "7 dias após o vencimento", offset_days: 7, send_time: "09:00", template_key: "second_overdue", sort_order: 4 },
];

export async function ensureDefaultRules(admin: SupabaseClient, workspaceId: string): Promise<void> {
  const { count } = await admin
    .from("cf_collection_rules")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  if ((count ?? 0) > 0) return;
  await admin.from("cf_collection_rules").insert(
    DEFAULT_RULES.map((r) => ({ ...r, workspace_id: workspaceId, channel: "whatsapp", is_active: true })),
  );
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Converte data local de Brasília (UTC-3) + HH:MM em ISO UTC. */
export function brasiliaDateTimeToUtcIso(dateIso: string, timeHHMM: string): string {
  const [h, m] = (timeHHMM || "09:00").split(":").map((v) => Number(v) || 0);
  const [y, mo, d] = dateIso.slice(0, 10).split("-").map((v) => Number(v));
  return new Date(Date.UTC(y, (mo || 1) - 1, d || 1, (h || 0) + 3, m || 0, 0)).toISOString();
}

export function brasiliaTodayIso(now = new Date()): string {
  return new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Recalcula agendamentos futuros de uma cobrança (após criar ou alterar vencimento).
 * Nunca duplica mensagens já enviadas: usa dedupe_key = charge:rule:dueDate.
 */
export async function rescheduleChargeMessages(
  admin: SupabaseClient,
  workspaceId: string,
  chargeId: string,
): Promise<{ scheduled: number; cancelled: number }> {
  const { data: charge } = await admin
    .from("cf_charges")
    .select("id, client_id, due_date, status")
    .eq("id", chargeId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!charge) return { scheduled: 0, cancelled: 0 };

  const { data: rules } = await admin
    .from("cf_collection_rules")
    .select("id, offset_days, send_time, template_key, is_active")
    .eq("workspace_id", workspaceId)
    .order("sort_order", { ascending: true });

  const { data: pending } = await admin
    .from("cf_scheduled_messages")
    .select("id, dedupe_key")
    .eq("workspace_id", workspaceId)
    .eq("charge_id", chargeId)
    .eq("status", "pending");

  const { data: sent } = await admin
    .from("cf_scheduled_messages")
    .select("dedupe_key")
    .eq("workspace_id", workspaceId)
    .eq("charge_id", chargeId)
    .eq("status", "sent");
  const sentKeys = new Set((sent ?? []).map((s) => String(s.dedupe_key)));

  const dueDate = String(charge.due_date ?? "").slice(0, 10);
  const nowIso = new Date().toISOString();
  const chargeOpen = charge.status === "pending" || charge.status === "overdue";

  const desired = new Map<string, Record<string, unknown>>();
  if (chargeOpen && dueDate) {
    for (const rule of rules ?? []) {
      if (rule.is_active === false) continue;
      const targetDate = addDaysIso(dueDate, Number(rule.offset_days ?? 0));
      const scheduledFor = brasiliaDateTimeToUtcIso(targetDate, String(rule.send_time ?? "09:00"));
      const dedupeKey = `${chargeId}:${rule.id}:${dueDate}`;
      if (sentKeys.has(dedupeKey)) continue;
      if (scheduledFor <= nowIso) continue;
      desired.set(dedupeKey, {
        workspace_id: workspaceId,
        charge_id: chargeId,
        client_id: charge.client_id,
        rule_id: rule.id,
        template_key: rule.template_key,
        scheduled_for: scheduledFor,
        status: "pending",
        dedupe_key: dedupeKey,
        updated_at: nowIso,
      });
    }
  }

  let cancelled = 0;
  for (const row of pending ?? []) {
    if (!desired.has(String(row.dedupe_key))) {
      await admin
        .from("cf_scheduled_messages")
        .update({ status: "cancelled", updated_at: nowIso })
        .eq("id", row.id)
        .eq("status", "pending");
      cancelled += 1;
    }
  }

  let scheduled = 0;
  for (const [dedupeKey, payload] of desired) {
    const { error } = await admin
      .from("cf_scheduled_messages")
      .upsert(payload, { onConflict: "dedupe_key", ignoreDuplicates: false });
    if (!error) scheduled += 1;
    void dedupeKey;
  }
  return { scheduled, cancelled };
}

export async function cancelPendingMessages(
  admin: SupabaseClient,
  workspaceId: string,
  chargeId: string,
): Promise<number> {
  const { data } = await admin
    .from("cf_scheduled_messages")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("charge_id", chargeId)
    .eq("status", "pending")
    .select("id");
  return (data ?? []).length;
}

export interface ProcessResult {
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
  autoSendEnabled: boolean;
  /** Etapa 17 — itens de campanha processados no mesmo ciclo do cron. */
  campaigns: { processed: number; sent: number; failed: number; skipped: number };
}

const NO_CAMPAIGNS = { processed: 0, sent: 0, failed: 0, skipped: 0 };

/**
 * Processa a fila da régua automática. Executado no backend (cron ou ação manual).
 * Envios automáticos só ocorrem se o administrador da empresa ativou auto_send_enabled.
 */
export async function processDueScheduledMessages(params: {
  admin: SupabaseClient;
  workspaceId: string;
  origin?: string;
  force?: boolean;
  limit?: number;
  /** Etapa 27 — dados extras da execução agendada (ex.: recorrência de contratos e retentativa de webhooks). */
  runDetails?: Record<string, unknown>;
}): Promise<ProcessResult> {
  const { admin, workspaceId } = params;
  const startedAt = Date.now();
  const { data: ws } = await admin
    .from("cf_workspaces")
    .select("name, auto_send_enabled, portal_base_url")
    .eq("id", workspaceId)
    .maybeSingle();
  const autoSendEnabled = ws?.auto_send_enabled === true;
  if (!autoSendEnabled && !params.force) {
    return { processed: 0, sent: 0, failed: 0, skipped: 0, autoSendEnabled: false, campaigns: NO_CAMPAIGNS };
  }

  // Proteção Fase 8: automação pausada pelo responsável não processa a fila.
  const { data: controlRow } = await admin
    .from("cf_automation_controls")
    .select("paused, reason")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (controlRow?.paused === true) {
    return { processed: 0, sent: 0, failed: 0, skipped: 0, autoSendEnabled, campaigns: NO_CAMPAIGNS };
  }

  const nowIso = new Date().toISOString();
  const { data: due } = await admin
    .from("cf_scheduled_messages")
    .select("id, charge_id, client_id, template_key, attempts")
    .eq("workspace_id", workspaceId)
    .eq("status", "pending")
    .lte("scheduled_for", nowIso)
    .order("scheduled_for", { ascending: true })
    .limit(Math.min(50, params.limit ?? 25));

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const evoCreds = await loadEvolutionCredentials(admin, workspaceId).catch(() => null);

  for (const item of due ?? []) {
    const attempts = Number(item.attempts ?? 0);
    if (attempts >= 3) {
      await admin
        .from("cf_scheduled_messages")
        .update({ status: "failed", last_error: "Máximo de tentativas atingido.", updated_at: nowIso })
        .eq("id", item.id);
      failed += 1;
      continue;
    }

    // Etapa 44 — reivindicação atômica (lease otimista): só o worker que conseguir
    // incrementar `attempts` a partir do valor lido processa a mensagem. Impede
    // envio duplicado quando cron e processamento manual rodam ao mesmo tempo.
    const { data: claimedRows } = await admin
      .from("cf_scheduled_messages")
      .update({ attempts: attempts + 1, updated_at: nowIso })
      .eq("id", item.id)
      .eq("workspace_id", workspaceId)
      .eq("status", "pending")
      .eq("attempts", attempts)
      .select("id");
    if (!claimedRows || claimedRows.length === 0) {
      skipped += 1;
      continue;
    }

    const { data: charge } = await admin
      .from("cf_charges")
      .select("*, cf_clients(id, name, phone_sanitized, email, whatsapp_opt_out, contact_consent)")
      .eq("id", item.charge_id)
      .eq("workspace_id", workspaceId)
      .maybeSingle();

    if (!charge || charge.status === "paid" || charge.status === "cancelled" || charge.status === "refunded") {
      await admin
        .from("cf_scheduled_messages")
        .update({ status: "skipped", last_error: "Cobrança paga ou cancelada.", updated_at: nowIso })
        .eq("id", item.id);
      skipped += 1;
      continue;
    }

    const client = (charge.cf_clients ?? {}) as Record<string, unknown>;

    // Proteção Fase 8: consentimento, opt-out, janela de horário, limites de frequência
    // e revisão humana por segmento antes de qualquer envio.
    const guard = await evaluateScheduledSendGuard({
      admin,
      workspaceId,
      charge: charge as Record<string, unknown>,
      client,
    }).catch(() => null);
    if (guard && !guard.allowed) {
      if (guard.action === "reschedule" && guard.nextAllowedAt) {
        await admin
          .from("cf_scheduled_messages")
          .update({
            scheduled_for: guard.nextAllowedAt,
            // Reagendamento por janela de horário não consome tentativa.
            attempts,
            last_error: guard.reasons.join(" ").slice(0, 300),
            updated_at: nowIso,
          })
          .eq("id", item.id);
        skipped += 1;
        continue;
      }
      await admin
        .from("cf_scheduled_messages")
        .update({
          status: "skipped",
          last_error: guard.reasons.join(" ").slice(0, 300) || "Envio bloqueado pelas proteções.",
          updated_at: nowIso,
        })
        .eq("id", item.id);
      skipped += 1;
      continue;
    }

    const phone = String(client.phone_sanitized ?? "");
    if (!phone) {
      // Defeito permanente do cadastro: não há como enviar por WhatsApp.
      await admin
        .from("cf_scheduled_messages")
        .update({
          status: "failed",
          attempts: attempts + 1,
          last_error: "Cliente sem WhatsApp.",
          updated_at: nowIso,
        })
        .eq("id", item.id);
      failed += 1;
      continue;
    }
    if (!evoCreds) {
      // Etapa 27 — integração indisponível é falha transitória: mantém a mensagem na fila
      // com backoff de 15 min (até 3 tentativas) em vez de descartá-la no primeiro ciclo.
      const nextAttempts = attempts + 1;
      const exhausted = nextAttempts >= 3;
      const patch: Record<string, unknown> = {
        status: exhausted ? "failed" : "pending",
        attempts: nextAttempts,
        last_error: "Evolution API não configurada.",
        updated_at: nowIso,
      };
      if (!exhausted) {
        patch["scheduled_for"] = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      }
      await admin.from("cf_scheduled_messages").update(patch).eq("id", item.id);
      failed += 1;
      continue;
    }

    const tpl = await loadTemplate(admin, workspaceId, String(item.template_key || "before_due"));
    if (!tpl.isActive) {
      await admin
        .from("cf_scheduled_messages")
        .update({ status: "skipped", last_error: "Modelo desativado.", updated_at: nowIso })
        .eq("id", item.id);
      skipped += 1;
      continue;
    }

    const portalClientId = String(charge.client_id ?? "").trim();
    const portal = portalClientId
      ? await ensurePortalLink(admin, workspaceId, portalClientId, params.origin).catch(() => null)
      : null;
    // Auditoria Etapa 5: nenhuma mensagem de cobrança pode sair sem o link individual do portal.
    if (!portal?.url) {
      await admin
        .from("cf_scheduled_messages")
        .update({
          status: attempts + 1 >= 3 ? "failed" : "pending",
          attempts: attempts + 1,
          last_error: "Não foi possível gerar o link individual do portal do cliente.",
          updated_at: nowIso,
        })
        .eq("id", item.id);
      failed += 1;
      continue;
    }
    const dueDate = String(charge.due_date ?? "").slice(0, 10);
    const today = brasiliaTodayIso();
    const diffDays = Math.round(
      (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${dueDate}T12:00:00Z`).getTime()) / 86400000,
    );
    const fullName = String(client.name ?? "Cliente");
    const message = renderMessageTemplate(tpl.content, {
      primeiro_nome: fullName.split(/\s+/)[0] || "Cliente",
      nome_completo: fullName,
      descricao: String(charge.title ?? ""),
      valor: formatCurrencyBRL(Number(charge.amount_cents ?? 0)),
      vencimento: formatDateBR(dueDate),
      dias_atraso: String(Math.max(0, diffDays)),
      link_pagamento: String(charge.pix_ticket_url ?? ""),
      qr_code_pix: String(charge.pix_qr_code_base64 ?? ""),
      codigo_pix: String(charge.pix_qr_code ?? ""),
      proximo_vencimento: "",
      comprovante: String(charge.receipt_url ?? ""),
      link_portal: portal.url,
    }).trim();
    const portalUrl = portal.url;
    const baseWithPortal =
      portalUrl && !message.includes(portalUrl)
        ? `${message}\n\nAcompanhe sua cobrança no portal: ${portalUrl}`
        : message;
    // White label: assinatura personalizada da empresa (quando configurada).
    let signature = "";
    try {
      const { data: brand } = await admin
        .from("cf_workspace_branding")
        .select("message_signature")
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      signature = String(brand?.message_signature ?? "").trim();
    } catch {
      signature = "";
    }
    const messageWithPortal =
      signature && !baseWithPortal.includes(signature) ? `${baseWithPortal}\n\n${signature}` : baseWithPortal;

    // Auditoria Etapa 5: respeita o limite mensal de mensagens do plano também na régua automática.
    try {
      const { assertWithinLimit } = await import("./plan-limits.server");
      await assertWithinLimit(admin, workspaceId, "messages", 1);
    } catch (limitErr) {
      await admin
        .from("cf_scheduled_messages")
        .update({
          status: "skipped",
          last_error:
            limitErr instanceof Error ? limitErr.message : "Limite de mensagens do plano atingido.",
          updated_at: nowIso,
        })
        .eq("id", item.id);
      skipped += 1;
      continue;
    }

    const dispatch = await dispatchEvolutionMessage({
      admin,
      workspaceId,
      phoneRaw: phone,
      message: messageWithPortal,
      eventType: tpl.key === "after_due" || tpl.key === "second_overdue" ? "overdue_notice" : "due_reminder",
      clientId: String(charge.client_id ?? ""),
      chargeId: String(charge.id ?? ""),
      qrCodeBase64: String(charge.pix_qr_code_base64 ?? ""),
      followUpText: String(charge.pix_qr_code ?? "") || null,
      maxRetries: 2,
    });

    if (dispatch.ok) {
      await admin
        .from("cf_scheduled_messages")
        .update({
          status: "sent",
          sent_at: new Date().toISOString(),
          attempts: attempts + 1,
          message_id: dispatch.messageId,
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", item.id);
      sent += 1;
    } else {
      await admin
        .from("cf_scheduled_messages")
        .update({
          status: attempts + 1 >= 3 ? "failed" : "pending",
          attempts: attempts + 1,
          last_error: dispatch.error ?? "Falha no envio.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", item.id);
      failed += 1;
    }
  }

  // Etapa 17: itens de campanha ativa são consumidos no MESMO ciclo do cron,
  // reutilizando guard, limites do plano, portal e dispatchEvolutionMessage.
  const campaigns = await processDueCampaignItems({
    admin,
    workspaceId,
    origin: params.origin,
    now: new Date(),
  }).catch(() => NO_CAMPAIGNS);

  // Monitoramento Fase 8: registra a execução (sem nunca bloquear o processamento).
  await admin
    .from("cf_automation_runs")
    .insert({
      workspace_id: workspaceId,
      trigger: params.force ? "cron" : "manual",
      processed: (due ?? []).length,
      sent,
      failed,
      skipped,
      duration_ms: Math.max(0, Date.now() - startedAt),
      details: { auto_send_enabled: autoSendEnabled, campaigns, ...(params.runDetails ?? {}) },
    })
    .then(
      () => undefined,
      () => undefined,
    );

  return { processed: (due ?? []).length, sent, failed, skipped, autoSendEnabled, campaigns };
}
