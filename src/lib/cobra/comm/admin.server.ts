/**
 * Fase 53 — Endpoints administrativos da Central de Comunicação.
 * Roteado por /api/cf-collection?resource=advanced&sub=comm&action=...
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { assertAdminRole, ResponseError, type AuthContext } from "../supabase.server";
import { assertCan, type MemberAccess } from "../access.server";
import {
  buildCommStats,
  listProviderRows,
  loadProviderRow,
  saveProviderConfig,
  sendChargeMessage,
  setConsent,
  verifyProviderConnection,
} from "./service.server";
import { COMM_PROVIDERS, providerMeta, type CommChannel } from "./types";
import { EMAIL_TEMPLATE_DEFS } from "./templates";

interface CommCtx {
  req: Request;
  admin: SupabaseClient;
  auth: AuthContext;
  access: MemberAccess;
  url: URL;
  action: string;
  body: Record<string, unknown>;
  origin: string;
}

const VALID_CHANNELS = new Set(["whatsapp", "email", "sms", "voice"]);

function maskRow(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row["id"],
    channel: row["channel"],
    provider_key: row["provider_key"],
    is_enabled: row["is_enabled"],
    is_default: row["is_default"],
    priority: row["priority"],
    environment: row["environment"],
    config: row["config"] ?? {},
    has_credentials: Boolean(row["credentials_ciphertext"]),
    credentials_last4: row["credentials_last4"] ?? "",
    status: row["status"],
    last_verified_at: row["last_verified_at"],
    last_verified_message: row["last_verified_message"],
    last_error: row["last_error"],
    updated_at: row["updated_at"],
  };
}

export async function handleComm(ctx: CommCtx): Promise<Response> {
  const { req, admin, auth, url, action, body } = ctx;
  const workspaceId = auth.workspaceId;

  try {
    // ── Catálogo de provedores e metadados ──────────────────────────────────
    if (action === "comm-catalog") {
      assertCan(ctx.access, "charges", "view");
      return jsonResponse(req, { data: { providers: COMM_PROVIDERS, templates: EMAIL_TEMPLATE_DEFS }, error: null });
    }

    // ── Provedores configurados ─────────────────────────────────────────────
    if (action === "comm-providers") {
      assertCan(ctx.access, "charges", "view");
      if (req.method === "GET") {
        const rows = await listProviderRows(admin, workspaceId);
        return jsonResponse(req, { data: rows.map((r) => maskRow(r as unknown as Record<string, unknown>)), error: null });
      }
      assertAdminRole(auth);
      const providerKey = String(body["provider_key"] ?? "").trim();
      if (!providerMeta(providerKey)) throw new ResponseError("Provedor inválido.", 400);
      const saved = await saveProviderConfig({ admin, workspaceId, providerKey, body });
      return jsonResponse(req, { data: maskRow(saved as unknown as Record<string, unknown>), error: null });
    }

    if (action === "comm-provider-verify") {
      assertAdminRole(auth);
      const providerKey = String(body["provider_key"] ?? "").trim();
      if (!providerMeta(providerKey)) throw new ResponseError("Provedor inválido.", 400);
      const result = await verifyProviderConnection({ admin, workspaceId, providerKey });
      return jsonResponse(req, { data: result, error: null });
    }

    // ── Modelos de mensagem ─────────────────────────────────────────────────
    if (action === "comm-templates") {
      assertCan(ctx.access, "charges", "view");
      if (req.method === "GET") {
        const { data } = await admin
          .from("cf_comm_templates")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("template_key", { ascending: true });
        return jsonResponse(req, { data: data ?? [], error: null });
      }
      assertAdminRole(auth);
      const templateKey = String(body["template_key"] ?? "").trim();
      const channel = String(body["channel"] ?? "email");
      if (!templateKey) throw new ResponseError("Informe o modelo.", 400);
      const { data, error } = await admin
        .from("cf_comm_templates")
        .upsert(
          {
            workspace_id: workspaceId,
            template_key: templateKey,
            channel,
            name: String(body["name"] ?? templateKey),
            subject: String(body["subject"] ?? ""),
            body: String(body["body"] ?? ""),
            is_active: body["is_active"] !== false,
            updated_by: auth.userId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "workspace_id,template_key,channel" },
        )
        .select("*")
        .single();
      if (error) throw new ResponseError("Não foi possível salvar o modelo. Confira os dados informados.", 400);
      return jsonResponse(req, { data, error: null });
    }

    // ── Envio manual / teste ────────────────────────────────────────────────
    if (action === "comm-send") {
      assertCan(ctx.access, "charges", "edit");
      const channel = String(body["channel"] ?? "email") as CommChannel;
      if (!VALID_CHANNELS.has(channel)) throw new ResponseError("Canal inválido.", 400);
      const chargeId = String(body["charge_id"] ?? "").trim();
      const templateKey = String(body["template_key"] ?? "due_reminder");
      const fallback = Array.isArray(body["fallback_channels"])
        ? (body["fallback_channels"] as string[]).filter((c): c is CommChannel => VALID_CHANNELS.has(c))
        : [];
      if (!chargeId) throw new ResponseError("Selecione uma cobrança.", 400);
      const result = await sendChargeMessage({
        admin,
        workspaceId,
        chargeId,
        templateKey,
        channel,
        fallbackChannels: fallback,
        eventType: "manual_send",
        origin: ctx.origin,
        dedupeKey: body["force"] === true ? undefined : `manual:${chargeId}:${templateKey}:${channel}:${new Date().toISOString().slice(0, 13)}`,
      });
      return jsonResponse(req, { data: result, error: null });
    }

    // ── Histórico de mensagens ──────────────────────────────────────────────
    if (action === "comm-messages") {
      assertCan(ctx.access, "charges", "view");
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 60) || 60));
      let query = admin
        .from("cf_comm_messages")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(limit);
      const channel = url.searchParams.get("channel");
      const status = url.searchParams.get("status");
      const clientId = url.searchParams.get("client_id");
      const chargeId = url.searchParams.get("charge_id");
      if (channel) query = query.eq("channel", channel);
      if (status) query = query.eq("status", status);
      if (clientId) query = query.eq("client_id", clientId);
      if (chargeId) query = query.eq("charge_id", chargeId);
      const { data } = await query;
      return jsonResponse(req, { data: data ?? [], error: null });
    }

    // ── Estatísticas / painel de resultados ─────────────────────────────────
    if (action === "comm-stats") {
      assertCan(ctx.access, "charges", "view");
      const stats = await buildCommStats(admin, workspaceId, {
        from: url.searchParams.get("from") ?? undefined,
        to: url.searchParams.get("to") ?? undefined,
      });
      return jsonResponse(req, { data: stats, error: null });
    }

    // ── Consentimento / opt-out ─────────────────────────────────────────────
    if (action === "comm-consents") {
      assertCan(ctx.access, "charges", "view");
      if (req.method === "GET") {
        const { data } = await admin
          .from("cf_comm_consents")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("updated_at", { ascending: false })
          .limit(200);
        return jsonResponse(req, { data: data ?? [], error: null });
      }
      assertCan(ctx.access, "charges", "edit");
      const channel = String(body["channel"] ?? "email") as CommChannel;
      const recipient = String(body["recipient"] ?? "").trim();
      const status = body["status"] === "subscribed" ? "subscribed" : "opted_out";
      if (!VALID_CHANNELS.has(channel) || !recipient) throw new ResponseError("Informe canal e destinatário.", 400);
      await setConsent({
        admin,
        workspaceId,
        channel,
        recipient,
        status,
        clientId: body["client_id"] ? String(body["client_id"]) : undefined,
        source: "panel",
        reason: String(body["reason"] ?? ""),
      });
      return jsonResponse(req, { data: { saved: true }, error: null });
    }

    // ── Régua inteligente (passos configuráveis) ────────────────────────────
    if (action === "dunning-steps") {
      assertCan(ctx.access, "charges", "view");
      if (req.method === "GET") {
        const { data } = await admin
          .from("cf_dunning_steps")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("sort_order", { ascending: true });
        return jsonResponse(req, { data: data ?? [], error: null });
      }
      assertAdminRole(auth);
      const id = String(body["id"] ?? "").trim();
      const payload = {
        workspace_id: workspaceId,
        name: String(body["name"] ?? "Passo da régua"),
        offset_days: Number(body["offset_days"] ?? 0),
        send_time: String(body["send_time"] ?? "09:00"),
        template_key: String(body["template_key"] ?? "due_reminder"),
        channel: VALID_CHANNELS.has(String(body["channel"])) ? String(body["channel"]) : "whatsapp",
        fallback_channels: Array.isArray(body["fallback_channels"])
          ? (body["fallback_channels"] as string[]).filter((c) => VALID_CHANNELS.has(c))
          : [],
        max_attempts: Math.min(5, Math.max(1, Number(body["max_attempts"] ?? 2) || 2)),
        priority: Number(body["priority"] ?? 100),
        condition_kind: ["always", "min_amount", "max_amount", "overdue_only", "before_due_only"].includes(String(body["condition_kind"] ?? "always")) ? String(body["condition_kind"] ?? "always") : "always",
        condition_amount_cents: Number(body["condition_amount_cents"] ?? 0),
        is_active: body["is_active"] !== false,
        sort_order: Number(body["sort_order"] ?? 0),
        updated_at: new Date().toISOString(),
      };
      if (id) {
        const { data, error } = await admin
          .from("cf_dunning_steps")
          .update(payload)
          .eq("id", id)
          .eq("workspace_id", workspaceId)
          .select("*")
          .single();
        if (error) throw new ResponseError("Não foi possível salvar. Confira os dados informados.", 400);
        return jsonResponse(req, { data, error: null });
      }
      const { data, error } = await admin.from("cf_dunning_steps").insert(payload).select("*").single();
      if (error) throw new ResponseError("Não foi possível salvar. Confira os dados informados.", 400);
      return jsonResponse(req, { data, error: null });
    }

    if (action === "dunning-step-delete") {
      assertAdminRole(auth);
      const id = String(body["id"] ?? "").trim();
      if (!id) throw new ResponseError("Informe o passo.", 400);
      await admin.from("cf_dunning_steps").delete().eq("id", id).eq("workspace_id", workspaceId);
      return jsonResponse(req, { data: { deleted: true }, error: null });
    }

    // ── Campanhas de recuperação ────────────────────────────────────────────
    if (action === "recovery-campaigns") {
      assertCan(ctx.access, "charges", "view");
      if (req.method === "GET") {
        const { data } = await admin
          .from("cf_recovery_campaigns")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(100);
        return jsonResponse(req, { data: data ?? [], error: null });
      }
      assertCan(ctx.access, "charges", "edit");
      const name = String(body["name"] ?? "").trim();
      if (!name) throw new ResponseError("Informe o nome da campanha.", 400);
      const channel = VALID_CHANNELS.has(String(body["channel"])) ? String(body["channel"]) : "whatsapp";
      const { data, error } = await admin
        .from("cf_recovery_campaigns")
        .insert({
          workspace_id: workspaceId,
          name,
          channel,
          fallback_channels: Array.isArray(body["fallback_channels"])
            ? (body["fallback_channels"] as string[]).filter((c) => VALID_CHANNELS.has(c))
            : [],
          template_key: String(body["template_key"] ?? "recovery"),
          segment_min_amount_cents: Number(body["segment_min_amount_cents"] ?? 0),
          segment_max_amount_cents: Number(body["segment_max_amount_cents"] ?? 0),
          segment_min_days_overdue: Number(body["segment_min_days_overdue"] ?? 0),
          segment_max_days_overdue: Number(body["segment_max_days_overdue"] ?? 0),
          scheduled_for: body["scheduled_for"] ? String(body["scheduled_for"]) : null,
          status: "draft",
          created_by: auth.userId,
        })
        .select("*")
        .single();
      if (error) throw new ResponseError("Não foi possível salvar. Confira os dados informados.", 400);
      return jsonResponse(req, { data, error: null });
    }

    if (action === "recovery-campaign-preview") {
      assertCan(ctx.access, "charges", "view");
      const campaignId = String(body["campaign_id"] ?? url.searchParams.get("campaign_id") ?? "").trim();
      const { data: campaign } = await admin
        .from("cf_recovery_campaigns")
        .select("*")
        .eq("id", campaignId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (!campaign) throw new ResponseError("Campanha não encontrada.", 404);
      const today = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
      const { data: overdue } = await admin
        .from("cf_charges")
        .select("id, title, amount_cents, due_date, client_id, cf_clients(name, email, phone_sanitized)")
        .eq("workspace_id", workspaceId)
        .in("status", ["pending", "overdue"])
        .lt("due_date", today)
        .limit(1000);
      const minAmt = Number(campaign.segment_min_amount_cents ?? 0);
      const maxAmt = Number(campaign.segment_max_amount_cents ?? 0);
      const minDays = Number(campaign.segment_min_days_overdue ?? 0);
      const maxDays = Number(campaign.segment_max_days_overdue ?? 0);
      const targets = (overdue ?? []).filter((c) => {
        const amount = Number(c.amount_cents ?? 0);
        const days = Math.round(
          (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${String(c.due_date).slice(0, 10)}T12:00:00Z`).getTime()) / 86400000,
        );
        if (minAmt > 0 && amount < minAmt) return false;
        if (maxAmt > 0 && amount > maxAmt) return false;
        if (minDays > 0 && days < minDays) return false;
        if (maxDays > 0 && days > maxDays) return false;
        return true;
      });
      return jsonResponse(req, {
        data: {
          campaign,
          total: targets.length,
          total_cents: targets.reduce((s, c) => s + Number(c.amount_cents ?? 0), 0),
          sample: targets.slice(0, 20),
        },
        error: null,
      });
    }

    if (action === "recovery-campaign-approve") {
      assertAdminRole(auth);
      const campaignId = String(body["campaign_id"] ?? "").trim();
      const { data: campaign } = await admin
        .from("cf_recovery_campaigns")
        .select("*")
        .eq("id", campaignId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (!campaign) throw new ResponseError("Campanha não encontrada.", 404);
      const today = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
      const { data: overdue } = await admin
        .from("cf_charges")
        .select("id, amount_cents, due_date, client_id")
        .eq("workspace_id", workspaceId)
        .in("status", ["pending", "overdue"])
        .lt("due_date", today)
        .limit(1000);
      const minAmt = Number(campaign.segment_min_amount_cents ?? 0);
      const maxAmt = Number(campaign.segment_max_amount_cents ?? 0);
      const minDays = Number(campaign.segment_min_days_overdue ?? 0);
      const maxDays = Number(campaign.segment_max_days_overdue ?? 0);
      const targets = (overdue ?? []).filter((c) => {
        const amount = Number(c.amount_cents ?? 0);
        const days = Math.round(
          (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${String(c.due_date).slice(0, 10)}T12:00:00Z`).getTime()) / 86400000,
        );
        if (minAmt > 0 && amount < minAmt) return false;
        if (maxAmt > 0 && amount > maxAmt) return false;
        if (minDays > 0 && days < minDays) return false;
        if (maxDays > 0 && days > maxDays) return false;
        return true;
      });
      if (targets.length === 0) throw new ResponseError("Nenhuma cobrança atende ao segmento da campanha.", 400);
      await admin.from("cf_recovery_campaign_items").upsert(
        targets.map((c) => ({
          workspace_id: workspaceId,
          campaign_id: campaignId,
          charge_id: c.id,
          client_id: c.client_id,
          amount_cents: c.amount_cents,
          days_overdue: Math.round(
            (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${String(c.due_date).slice(0, 10)}T12:00:00Z`).getTime()) / 86400000,
          ),
          status: "pending",
        })),
        { onConflict: "campaign_id,charge_id", ignoreDuplicates: true },
      );
      const { data: updated } = await admin
        .from("cf_recovery_campaigns")
        .update({
          status: "approved",
          reviewed_by: auth.userId,
          reviewed_at: new Date().toISOString(),
          review_note: String(body["review_note"] ?? "Revisão aprovada pelo administrador."),
          total_targets: targets.length,
          updated_at: new Date().toISOString(),
        })
        .eq("id", campaignId)
        .eq("workspace_id", workspaceId)
        .select("*")
        .single();
      return jsonResponse(req, { data: updated, error: null });
    }

    if (action === "recovery-campaign-run") {
      assertCan(ctx.access, "charges", "edit");
      const campaignId = String(body["campaign_id"] ?? "").trim();
      const { data: campaign } = await admin
        .from("cf_recovery_campaigns")
        .select("*")
        .eq("id", campaignId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (!campaign) throw new ResponseError("Campanha não encontrada.", 404);
      if (campaign.status !== "approved" && campaign.status !== "running") {
        throw new ResponseError("A campanha precisa ser revisada e aprovada antes do envio.", 400);
      }
      const { data: claimed } = await admin.rpc("cf_recovery_campaign_claim", {
        p_workspace_id: workspaceId,
        p_campaign_id: campaignId,
        p_limit: 50,
      });
      const items = (claimed ?? []) as Array<Record<string, unknown>>;
      let sent = 0;
      let failed = 0;
      for (const item of items) {
        const result = await sendChargeMessage({
          admin,
          workspaceId,
          chargeId: String(item["charge_id"]),
          templateKey: String(campaign.template_key ?? "recovery"),
          channel: campaign.channel as CommChannel,
          fallbackChannels: (campaign.fallback_channels ?? []) as CommChannel[],
          eventType: "recovery_campaign",
          origin: ctx.origin,
          campaignId,
          dedupeKey: `campaign:${campaignId}:${item["charge_id"]}`,
        });
        if (result.ok) {
          sent += 1;
          await admin
            .from("cf_recovery_campaign_items")
            .update({ status: "sent", message_id: result.messageId || null, updated_at: new Date().toISOString() })
            .eq("id", String(item["id"]));
        } else {
          failed += 1;
          await admin
            .from("cf_recovery_campaign_items")
            .update({
              status: result.skipped ? "skipped" : "failed",
              error_detail: (result.error ?? result.skipReason ?? "").slice(0, 300),
              updated_at: new Date().toISOString(),
            })
            .eq("id", String(item["id"]));
        }
      }
      const { data: updated } = await admin
        .from("cf_recovery_campaigns")
        .update({
          status: "running",
          sent_count: Number(campaign.sent_count ?? 0) + sent,
          failed_count: Number(campaign.failed_count ?? 0) + failed,
          updated_at: new Date().toISOString(),
        })
        .eq("id", campaignId)
        .eq("workspace_id", workspaceId)
        .select("*")
        .single();
      return jsonResponse(req, { data: { campaign: updated, processed: items.length, sent, failed }, error: null });
    }

    if (action === "recovery-campaign-cancel") {
      assertAdminRole(auth);
      const campaignId = String(body["campaign_id"] ?? "").trim();
      const { data } = await admin
        .from("cf_recovery_campaigns")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("id", campaignId)
        .eq("workspace_id", workspaceId)
        .select("*")
        .single();
      return jsonResponse(req, { data, error: null });
    }

    return jsonResponse(req, { data: null, error: "Ação da central de comunicação não encontrada." }, 404);
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    return jsonResponse(
      req,
      { data: null, error: "Não foi possível concluir a operação de comunicação." },
      500,
    );
  }
}

export async function loadProviderForWebhook(
  admin: SupabaseClient,
  workspaceId: string,
  providerKey: string,
): Promise<Record<string, unknown> | null> {
  const row = await loadProviderRow(admin, workspaceId, providerKey);
  return row ? (row as unknown as Record<string, unknown>) : null;
}
