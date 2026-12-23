import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { isIsoDate, todayIso, type AdvCtx } from "../context";
import { loadAutomationSnapshot } from "./data.server";
import { nextAllowedMoment, type StrategyConfig } from "./strategies";
import { SEGMENT_KEYS, type SegmentKey } from "./segments";

const SEGMENT_SET = new Set<string>(SEGMENT_KEYS);

async function logCampaign(
  ctx: AdvCtx,
  campaignId: string,
  action: string,
  details: Record<string, unknown>,
) {
  await ctx.admin.from("cf_audit_logs").insert({
    workspace_id: ctx.auth.workspaceId,
    actor_user_id: ctx.auth.userId,
    action: `campaign.${action}`,
    entity_type: "cf_collection_campaigns",
    entity_id: campaignId,
    metadata: details,
  });
}

async function campaignMetrics(ctx: AdvCtx, campaignIds: string[]) {
  if (campaignIds.length === 0) return new Map<string, Record<string, number>>();
  const { data } = await ctx.admin
    .from("cf_collection_campaign_items")
    .select("campaign_id, status")
    .eq("workspace_id", ctx.auth.workspaceId)
    .in("campaign_id", campaignIds);
  const map = new Map<string, Record<string, number>>();
  for (const id of campaignIds) {
    map.set(id, { total: 0, queued: 0, sent: 0, skipped: 0, failed: 0, cancelled: 0 });
  }
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    const entry = map.get(String(row.campaign_id));
    if (!entry) continue;
    entry.total = (entry.total ?? 0) + 1;
    const st = String(row.status ?? "queued");
    entry[st] = (entry[st] ?? 0) + 1;
  }
  return map;
}

export async function handleCampaigns(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, action, body } = ctx;
  const ws = auth.workspaceId;

  if (req.method === "GET") {
    assertCan(ctx.access, "charges", "view");
    const { data, error } = await admin
      .from("cf_collection_campaigns")
      .select("*")
      .eq("workspace_id", ws)
      .order("created_at", { ascending: false })
      .limit(120);
    if (error) throw new ResponseError("Erro ao listar campanhas.", 500);
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const metrics = await campaignMetrics(
      ctx,
      rows.map((r) => String(r.id)),
    );
    return jsonResponse(req, {
      data: {
        campaigns: rows.map((r) => ({ ...r, metrics: metrics.get(String(r.id)) ?? null })),
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "create") {
    assertCan(ctx.access, "charges", "edit");
    const name = String(body.name ?? "").trim().slice(0, 120);
    if (name.length < 2) throw new ResponseError("Informe o nome da campanha.", 400);
    const segment = String(body.segment_key ?? "recorrentes");
    if (!SEGMENT_SET.has(segment)) throw new ResponseError("Segmento inválido.", 400);
    const today = todayIso();
    const periodStart = isIsoDate(body.period_start) ? body.period_start : today;
    const periodEnd = isIsoDate(body.period_end) ? body.period_end : today;
    if (periodEnd < periodStart) throw new ResponseError("Período inválido.", 400);
    const { data, error } = await admin
      .from("cf_collection_campaigns")
      .insert({
        workspace_id: ws,
        name,
        objective: String(body.objective ?? "").slice(0, 600),
        segment_key: segment,
        strategy_id: body.strategy_id ? String(body.strategy_id) : null,
        template_key: String(body.template_key ?? "after_due").slice(0, 60),
        channel: "whatsapp",
        period_start: periodStart,
        period_end: periodEnd,
        max_contacts: Math.max(0, Math.min(5000, Math.round(Number(body.max_contacts ?? 50)) || 0)),
        status: "draft",
        notes: String(body.notes ?? "").slice(0, 600),
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível criar a campanha.", 500);
    await logCampaign(ctx, String(data.id), "created", { name, segment_key: segment });
    return jsonResponse(req, { data: { campaign: data }, error: null }, 201);
  }

  if (req.method === "POST" && action === "submit") {
    assertCan(ctx.access, "charges", "edit");
    const campaignId = String(body.campaign_id ?? id ?? "").trim();
    const { data, error } = await admin
      .from("cf_collection_campaigns")
      .update({
        status: "pending_review",
        submitted_by: auth.userId,
        submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", campaignId)
      .eq("workspace_id", ws)
      .eq("status", "draft")
      .select("*")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Campanha não encontrada ou já enviada para revisão.", 409);
    await logCampaign(ctx, campaignId, "submitted", {});
    return jsonResponse(req, { data: { campaign: data }, error: null });
  }

  if (req.method === "POST" && action === "approve") {
    assertCan(ctx.access, "charges", "approve");
    const campaignId = String(body.campaign_id ?? id ?? "").trim();
    const { data, error } = await admin
      .from("cf_collection_campaigns")
      .update({
        status: "approved",
        approved_by: auth.userId,
        approved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", campaignId)
      .eq("workspace_id", ws)
      .eq("status", "pending_review")
      .select("*")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Campanha não está pendente de revisão.", 409);
    await logCampaign(ctx, campaignId, "approved", { approved_by: auth.userId });
    return jsonResponse(req, { data: { campaign: data }, error: null });
  }

  if (req.method === "POST" && action === "activate") {
    assertCan(ctx.access, "charges", "approve");
    const campaignId = String(body.campaign_id ?? id ?? "").trim();
    const { data: campaign } = await admin
      .from("cf_collection_campaigns")
      .select("*")
      .eq("id", campaignId)
      .eq("workspace_id", ws)
      .maybeSingle();
    if (!campaign) throw new ResponseError("Campanha não encontrada.", 404);
    if (campaign.status !== "approved") {
      throw new ResponseError("A campanha precisa ser revisada e aprovada antes de ser ativada.", 409);
    }
    const snapshot = await loadAutomationSnapshot(ctx);
    const strategy =
      snapshot.strategies.find((s) => s.segment_key === (campaign.segment_key as SegmentKey)) ?? null;
    const segmentClients = snapshot.segments.filter(
      (s) => s.segment === campaign.segment_key && s.overdue_cents > 0,
    );
    const limit = Math.max(0, Number(campaign.max_contacts ?? 0));
    const selected = limit > 0 ? segmentClients.slice(0, limit) : segmentClients;
    const now = new Date();
    const scheduledFor = nextAllowedMoment(strategy ?? fallbackStrategy(), now);
    let queued = 0;
    let skipped = 0;
    for (const client of selected) {
      const dedupeKey = `${campaignId}:${client.client_id}`;
      const skipReason =
        strategy?.requires_human_review === true
          ? "Estratégia do segmento exige análise humana antes do contato."
          : client.risk_level === "high" && client.overdue_cents >= 100000
            ? "Dívida elevada: priorizar análise humana."
            : "";
      const { error } = await admin.from("cf_collection_campaign_items").upsert(
        {
          workspace_id: ws,
          campaign_id: campaignId,
          client_id: client.client_id,
          status: skipReason ? "skipped" : "queued",
          scheduled_for: skipReason ? null : scheduledFor,
          skip_reason: skipReason,
          dedupe_key: dedupeKey,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "campaign_id,dedupe_key", ignoreDuplicates: true },
      );
      if (error) continue;
      if (skipReason) skipped += 1;
      else queued += 1;
    }
    const { data: updated, error } = await admin
      .from("cf_collection_campaigns")
      .update({
        status: "active",
        activated_by: auth.userId,
        activated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", campaignId)
      .eq("workspace_id", ws)
      .select("*")
      .single();
    if (error || !updated) throw new ResponseError("Não foi possível ativar a campanha.", 500);
    await logCampaign(ctx, campaignId, "activated", {
      queued,
      skipped,
      scheduled_for: scheduledFor,
      note: "Itens apenas enfileirados; nenhum envio é disparado pela ativação.",
    });
    return jsonResponse(req, {
      data: {
        campaign: updated,
        queued,
        skipped,
        scheduled_for: scheduledFor,
        note: "Campanha ativada e itens enfileirados. Nenhuma mensagem é enviada pela ativação.",
      },
      error: null,
    });
  }

  if (req.method === "POST" && (action === "pause" || action === "cancel" || action === "complete")) {
    assertCan(ctx.access, "charges", "edit");
    const campaignId = String(body.campaign_id ?? id ?? "").trim();
    const nextStatus = action === "pause" ? "paused" : action === "cancel" ? "cancelled" : "completed";
    const patch: Record<string, unknown> = { status: nextStatus, updated_at: new Date().toISOString() };
    if (action === "pause") {
      patch.paused_by = auth.userId;
      patch.paused_at = new Date().toISOString();
    }
    const { data, error } = await admin
      .from("cf_collection_campaigns")
      .update(patch)
      .eq("id", campaignId)
      .eq("workspace_id", ws)
      .select("*")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Campanha não encontrada.", 404);
    if (action === "cancel") {
      await admin
        .from("cf_collection_campaign_items")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("campaign_id", campaignId)
        .eq("workspace_id", ws)
        .eq("status", "queued");
    }
    await logCampaign(ctx, campaignId, action, { by: auth.userId });
    return jsonResponse(req, { data: { campaign: data }, error: null });
  }

  if (req.method === "DELETE") {
    assertCan(ctx.access, "charges", "edit");
    const campaignId = String(id ?? url.searchParams.get("id") ?? "").trim();
    const { data: existing } = await admin
      .from("cf_collection_campaigns")
      .select("id, status")
      .eq("id", campaignId)
      .eq("workspace_id", ws)
      .maybeSingle();
    if (!existing) throw new ResponseError("Campanha não encontrada.", 404);
    if (existing.status !== "draft" && existing.status !== "cancelled") {
      throw new ResponseError("Somente campanhas em rascunho ou canceladas podem ser excluídas.", 409);
    }
    await admin.from("cf_collection_campaigns").delete().eq("id", campaignId).eq("workspace_id", ws);
    await logCampaign(ctx, campaignId, "deleted", {});
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de campanha não encontrada." }, 404);
}

function fallbackStrategy(): StrategyConfig {
  return {
    segment_key: "ocasionais",
    name: "Padrão",
    description: "",
    channels: ["whatsapp"],
    allowed_days: [1, 2, 3, 4, 5],
    allowed_start: "09:00",
    allowed_end: "18:00",
    min_interval_hours: 24,
    max_contacts_per_charge: 3,
    max_contacts_per_week: 2,
    template_sequence: ["before_due", "on_due", "after_due"],
    requires_human_review: false,
    is_active: true,
  };
}
