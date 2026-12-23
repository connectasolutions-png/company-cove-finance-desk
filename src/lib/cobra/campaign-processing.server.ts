import type { SupabaseClient } from "@supabase/supabase-js";
import { dispatchEvolutionMessage, loadEvolutionCredentials } from "./evolution.server";
import { ensurePortalLink } from "./portal.server";
import { loadTemplate, renderMessageTemplate } from "./templates.server";
import { formatCurrencyBRL, formatDateBR } from "./validators.server";
import {
  evaluateScheduledSendGuard,
  recordAutomationRun,
} from "./advanced/automation/guard.server";

/**
 * Etapa 17 — processamento dos itens de campanha pelo MESMO ciclo do cron da régua.
 * Não cria segundo worker nem segundo mecanismo de disparo: reutiliza
 * dispatchEvolutionMessage, o guard de envio da Etapa 8 e os limites do plano.
 * Idempotência: cada item é "reivindicado" (claimed_at) antes do envio e só sai de
 * `queued` uma vez; itens já enviados/skipados nunca são reprocessados.
 */

export interface CampaignProcessResult {
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
}

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 15 * 60 * 1000;
// Reivindicação considerada abandonada (processo interrompido) após 10 minutos.
const STALE_CLAIM_MS = 10 * 60 * 1000;

function emptyResult(): CampaignProcessResult {
  return { processed: 0, sent: 0, failed: 0, skipped: 0 };
}

function retryIso(now: Date): string {
  return new Date(now.getTime() + RETRY_DELAY_MS).toISOString();
}

async function updateItem(
  admin: SupabaseClient,
  workspaceId: string,
  itemId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  await admin
    .from("cf_collection_campaign_items")
    .update(patch)
    .eq("id", itemId)
    .eq("workspace_id", workspaceId);
}

export async function processDueCampaignItems(params: {
  admin: SupabaseClient;
  workspaceId: string;
  origin?: string;
  limit?: number;
  now?: Date;
}): Promise<CampaignProcessResult> {
  const { admin, workspaceId } = params;
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const startedAt = Date.now();

  // Interruptor mestre da empresa: campanhas só saem com envio automático ligado.
  const { data: ws } = await admin
    .from("cf_workspaces")
    .select("auto_send_enabled")
    .eq("id", workspaceId)
    .maybeSingle();
  if ((ws as Record<string, unknown> | null)?.["auto_send_enabled"] !== true) return emptyResult();

  // Pausa de automação definida pelo responsável.
  const { data: controlRow } = await admin
    .from("cf_automation_controls")
    .select("paused")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if ((controlRow as Record<string, unknown> | null)?.["paused"] === true) return emptyResult();

  const { data: campaignsData } = await admin
    .from("cf_collection_campaigns")
    .select("id, name, template_key, status")
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .limit(50);
  const activeCampaigns = new Map<string, Record<string, unknown>>();
  for (const raw of (campaignsData ?? []) as Array<Record<string, unknown>>) {
    activeCampaigns.set(String(raw["id"]), raw);
  }
  if (activeCampaigns.size === 0) return emptyResult();

  // Libera reivindicações abandonadas (ex.: execução interrompida) para que o item
  // não fique preso em `queued` com claimed_at antigo. Itens já enviados/skipados
  // não são tocados porque o filtro exige status = queued.
  const staleIso = new Date(now.getTime() - STALE_CLAIM_MS).toISOString();
  try {
    await admin
      .from("cf_collection_campaign_items")
      .update({ claimed_at: null, updated_at: nowIso })
      .eq("workspace_id", workspaceId)
      .eq("status", "queued")
      .lt("claimed_at", staleIso);
  } catch {
    // Falha ao liberar reivindicações antigas não interrompe o ciclo.
  }

  const { data: itemsData } = await admin
    .from("cf_collection_campaign_items")
    .select("id, campaign_id, client_id, charge_id, attempts, dedupe_key, scheduled_for")
    .eq("workspace_id", workspaceId)
    .in("campaign_id", Array.from(activeCampaigns.keys()))
    .eq("status", "queued")
    .lte("scheduled_for", nowIso)
    .order("scheduled_for", { ascending: true })
    .limit(Math.min(50, params.limit ?? 25));
  const items = (itemsData ?? []) as Array<Record<string, unknown>>;
  if (items.length === 0) return emptyResult();

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const evoCreds = await loadEvolutionCredentials(admin, workspaceId).catch(() => null);

  for (const item of items) {
    const itemId = String(item["id"]);
    const campaign = activeCampaigns.get(String(item["campaign_id"]));
    if (!campaign) continue;
    const attempts = Number(item["attempts"] ?? 0);

    if (attempts >= MAX_ATTEMPTS) {
      await updateItem(admin, workspaceId, itemId, {
        status: "failed",
        last_error: "Máximo de tentativas atingido.",
        claimed_at: null,
        updated_at: nowIso,
      });
      failed += 1;
      continue;
    }

    // Reivindicação atômica: só um processamento consegue sair de queued/claimed_at nulo.
    const { data: claimed } = await admin
      .from("cf_collection_campaign_items")
      .update({ claimed_at: nowIso, updated_at: nowIso })
      .eq("id", itemId)
      .eq("workspace_id", workspaceId)
      .eq("status", "queued")
      .is("claimed_at", null)
      .select("id")
      .maybeSingle();
    if (!claimed) continue;

    let chargeId = String(item["charge_id"] ?? "").trim();
    if (!chargeId && item["client_id"]) {
      const { data: openCharge } = await admin
        .from("cf_charges")
        .select("id")
        .eq("workspace_id", workspaceId)
        .eq("client_id", String(item["client_id"]))
        .in("status", ["pending", "overdue"])
        .order("due_date", { ascending: true })
        .limit(1)
        .maybeSingle();
      chargeId = String((openCharge as Record<string, unknown> | null)?.["id"] ?? "");
    }
    if (!chargeId) {
      await updateItem(admin, workspaceId, itemId, {
        status: "skipped",
        skip_reason: "Cliente sem cobrança em aberto.",
        last_error: "Cliente sem cobrança em aberto.",
        claimed_at: null,
        updated_at: nowIso,
      });
      skipped += 1;
      continue;
    }

    const { data: chargeRow } = await admin
      .from("cf_charges")
      .select("*, cf_clients(id, name, phone_sanitized, email, whatsapp_opt_out, contact_consent)")
      .eq("id", chargeId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    const charge = chargeRow as Record<string, unknown> | null;
    if (!charge) {
      await updateItem(admin, workspaceId, itemId, {
        status: "skipped",
        skip_reason: "Cobrança não encontrada.",
        last_error: "Cobrança não encontrada.",
        claimed_at: null,
        updated_at: nowIso,
      });
      skipped += 1;
      continue;
    }
    const chargeStatus = String(charge["status"] ?? "");
    if (chargeStatus === "paid" || chargeStatus === "cancelled" || chargeStatus === "refunded") {
      await updateItem(admin, workspaceId, itemId, {
        status: "skipped",
        skip_reason: "Cobrança paga ou cancelada.",
        last_error: "Cobrança paga ou cancelada.",
        claimed_at: null,
        updated_at: nowIso,
      });
      skipped += 1;
      continue;
    }

    const client = (charge["cf_clients"] ?? {}) as Record<string, unknown>;
    const clientId = String(charge["client_id"] ?? item["client_id"] ?? "").trim();
    // Cliente válido é obrigatório: item sem cliente vinculado não é reenviado indefinidamente.
    if (!clientId || !client["id"]) {
      await updateItem(admin, workspaceId, itemId, {
        status: "skipped",
        skip_reason: "Cliente inválido ou não encontrado.",
        last_error: "Cliente inválido ou não encontrado.",
        claimed_at: null,
        updated_at: nowIso,
      });
      skipped += 1;
      continue;
    }

    // Proteções da Etapa 8: opt-out, consentimento, janela de envio, intervalo e limites.
    const guard = await evaluateScheduledSendGuard({
      admin,
      workspaceId,
      charge,
      client,
      now,
    }).catch(() => null);
    if (guard && !guard.allowed) {
      const reason = guard.reasons.join(" ").slice(0, 300) || "Envio bloqueado pelas proteções.";
      if (guard.action === "reschedule" && guard.nextAllowedAt) {
        await updateItem(admin, workspaceId, itemId, {
          scheduled_for: guard.nextAllowedAt,
          claimed_at: null,
          last_error: reason,
          updated_at: nowIso,
        });
        skipped += 1;
        continue;
      }
      await updateItem(admin, workspaceId, itemId, {
        status: "skipped",
        skip_reason: reason,
        last_error: reason,
        claimed_at: null,
        updated_at: nowIso,
      });
      skipped += 1;
      continue;
    }

    const phone = String(client["phone_sanitized"] ?? "");
    // Sem telefone é defeito permanente do cadastro: encerra como skipped (não reenvia).
    if (!phone) {
      await updateItem(admin, workspaceId, itemId, {
        status: "skipped",
        skip_reason: "Cliente sem WhatsApp cadastrado.",
        last_error: "Cliente sem WhatsApp cadastrado.",
        claimed_at: null,
        updated_at: nowIso,
      });
      skipped += 1;
      continue;
    }
    // Integração indisponível é falha transitória: mantém tentativa com backoff.
    if (!evoCreds) {
      const nextAttempts = attempts + 1;
      const exhausted = nextAttempts >= MAX_ATTEMPTS;
      await updateItem(admin, workspaceId, itemId, {
        status: exhausted ? "failed" : "queued",
        attempts: nextAttempts,
        claimed_at: null,
        scheduled_for: exhausted ? (item["scheduled_for"] ?? nowIso) : retryIso(now),
        last_error: "Evolution API não configurada.",
        updated_at: nowIso,
      });
      failed += 1;
      continue;
    }

    const templateKey = String(campaign["template_key"] || "after_due");
    const tpl = await loadTemplate(admin, workspaceId, templateKey);
    if (!tpl.isActive) {
      await updateItem(admin, workspaceId, itemId, {
        status: "skipped",
        skip_reason: "Modelo desativado.",
        last_error: "Modelo desativado.",
        claimed_at: null,
        updated_at: nowIso,
      });
      skipped += 1;
      continue;
    }

    const portal = await ensurePortalLink(admin, workspaceId, clientId, params.origin).catch(
      () => null,
    );
    // Link individual do Portal do Cliente é obrigatório em toda mensagem de campanha.
    if (!portal?.url) {
      const nextAttempts = attempts + 1;
      const exhausted = nextAttempts >= MAX_ATTEMPTS;
      await updateItem(admin, workspaceId, itemId, {
        status: exhausted ? "failed" : "queued",
        attempts: nextAttempts,
        claimed_at: null,
        scheduled_for: exhausted ? (item["scheduled_for"] ?? nowIso) : retryIso(now),
        last_error: "Não foi possível gerar o link individual do portal do cliente.",
        updated_at: nowIso,
      });
      failed += 1;
      continue;
    }

    const dueDate = String(charge["due_date"] ?? "").slice(0, 10);
    const today = new Date(now.getTime() - 3 * 3600000).toISOString().slice(0, 10);
    const diffDays = dueDate
      ? Math.round(
          (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${dueDate}T12:00:00Z`)) / 86400000,
        )
      : 0;
    const fullName = String(client["name"] ?? "Cliente");
    const message = renderMessageTemplate(tpl.content, {
      primeiro_nome: fullName.split(/\s+/)[0] || "Cliente",
      nome_completo: fullName,
      descricao: String(charge["title"] ?? ""),
      valor: formatCurrencyBRL(Number(charge["amount_cents"] ?? 0)),
      vencimento: formatDateBR(dueDate),
      dias_atraso: String(Math.max(0, diffDays)),
      link_pagamento: String(charge["pix_ticket_url"] ?? ""),
      qr_code_pix: String(charge["pix_qr_code_base64"] ?? ""),
      codigo_pix: String(charge["pix_qr_code"] ?? ""),
      proximo_vencimento: "",
      comprovante: String(charge["receipt_url"] ?? ""),
      link_portal: portal.url,
    }).trim();
    const portalUrl = portal.url;
    const baseWithPortal =
      portalUrl && !message.includes(portalUrl)
        ? `${message}\n\nAcompanhe sua cobrança no portal: ${portalUrl}`
        : message;

    let signature = "";
    try {
      const { data: brand } = await admin
        .from("cf_workspace_branding")
        .select("message_signature")
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      signature = String((brand as Record<string, unknown> | null)?.["message_signature"] ?? "").trim();
    } catch {
      signature = "";
    }
    const messageWithPortal =
      signature && !baseWithPortal.includes(signature)
        ? `${baseWithPortal}\n\n${signature}`
        : baseWithPortal;

    // Limite mensal de mensagens do plano também vale para campanhas.
    try {
      const { assertWithinLimit } = await import("./plan-limits.server");
      await assertWithinLimit(admin, workspaceId, "messages", 1);
    } catch (limitErr) {
      await updateItem(admin, workspaceId, itemId, {
        status: "skipped",
        skip_reason: "Limite de mensagens do plano atingido.",
        last_error:
          limitErr instanceof Error ? limitErr.message : "Limite de mensagens do plano atingido.",
        claimed_at: null,
        updated_at: nowIso,
      });
      skipped += 1;
      continue;
    }

    const dispatch = await dispatchEvolutionMessage({
      admin,
      workspaceId,
      phoneRaw: phone,
      message: messageWithPortal,
      eventType:
        templateKey === "after_due" || templateKey === "second_overdue"
          ? "overdue_notice"
          : "due_reminder",
      clientId,
      chargeId: String(charge["id"] ?? chargeId),
      qrCodeBase64: String(charge["pix_qr_code_base64"] ?? ""),
      followUpText: String(charge["pix_qr_code"] ?? "") || null,
      maxRetries: 2,
    });

    if (dispatch.ok) {
      const doneIso = new Date().toISOString();
      await updateItem(admin, workspaceId, itemId, {
        status: "sent",
        sent_at: doneIso,
        processed_at: doneIso,
        attempts: attempts + 1,
        message_id: dispatch.messageId,
        last_error: "",
        skip_reason: "",
        updated_at: doneIso,
      });
      sent += 1;
    } else {
      const nextAttempts = attempts + 1;
      const exhausted = nextAttempts >= MAX_ATTEMPTS;
      await updateItem(admin, workspaceId, itemId, {
        status: exhausted ? "failed" : "queued",
        attempts: nextAttempts,
        claimed_at: null,
        scheduled_for: exhausted ? (item["scheduled_for"] ?? nowIso) : retryIso(now),
        last_error: dispatch.error ?? "Falha no envio.",
        updated_at: new Date().toISOString(),
      });
      failed += 1;
    }
  }

  await recordAutomationRun(admin, {
    workspaceId,
    trigger: "campaign",
    processed: items.length,
    sent,
    failed,
    skipped,
    durationMs: Date.now() - startedAt,
    details: { campaign_ids: Array.from(activeCampaigns.keys()) },
  });

  return { processed: items.length, sent, failed, skipped };
}
