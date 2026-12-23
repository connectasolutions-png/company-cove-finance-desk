import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { todayIso, type AdvCtx } from "../context";
import { loadControl } from "./data.server";

export async function handleMonitor(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action, body } = ctx;
  const ws = auth.workspaceId;

  if (req.method === "GET") {
    assertCan(ctx.access, "charges", "view");
    const today = todayIso();
    const [control, scheduledRes, runsRes, messagesRes, campaignsRes, itemsRes] = await Promise.all([
      loadControl(admin, ws),
      admin
        .from("cf_scheduled_messages")
        .select("id, charge_id, client_id, template_key, status, scheduled_for, sent_at, attempts, last_error, created_at")
        .eq("workspace_id", ws)
        .order("scheduled_for", { ascending: false })
        .limit(400),
      admin
        .from("cf_automation_runs")
        .select("*")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(30),
      admin
        .from("cf_messages")
        .select("id, status, event_type, created_at, charge_id")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(400),
      admin
        .from("cf_collection_campaigns")
        .select("id, name, status, segment_key, period_start, period_end, max_contacts, updated_at")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(60),
      admin
        .from("cf_collection_campaign_items")
        .select("id, campaign_id, status, scheduled_for, sent_at, skip_reason, last_error")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(400),
    ]);

    const scheduled = (scheduledRes.data ?? []) as Array<Record<string, unknown>>;
    const runs = (runsRes.data ?? []) as Array<Record<string, unknown>>;
    const messages = (messagesRes.data ?? []) as Array<Record<string, unknown>>;
    const campaigns = (campaignsRes.data ?? []) as Array<Record<string, unknown>>;
    const items = (itemsRes.data ?? []) as Array<Record<string, unknown>>;

    const nowMs = Date.now();
    const pending = scheduled.filter((s) => String(s.status) === "pending");
    const failedScheduled = scheduled.filter((s) => String(s.status) === "failed");
    const sentScheduled = scheduled.filter((s) => String(s.status) === "sent");
    const skippedScheduled = scheduled.filter((s) => String(s.status) === "skipped");
    const overduePending = pending.filter(
      (s) => s.scheduled_for && Date.parse(String(s.scheduled_for)) <= nowMs,
    );
    const nextPending = pending
      .filter((s) => s.scheduled_for && Date.parse(String(s.scheduled_for)) > nowMs)
      .sort((a, b) => Date.parse(String(a.scheduled_for)) - Date.parse(String(b.scheduled_for)))[0];

    // Eventos duplicados: mesma cobrança + mesmo modelo + mesmo dia de envio.
    const seen = new Map<string, number>();
    for (const s of scheduled) {
      const day = String(s.scheduled_for ?? "").slice(0, 10);
      const key = `${String(s.charge_id ?? "")}:${String(s.template_key ?? "")}:${day}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    const duplicates = Array.from(seen.entries())
      .filter(([, count]) => count > 1)
      .map(([key, count]) => ({ key, count }));

    const attemptsTotal = scheduled.reduce((sum, s) => sum + (Number(s.attempts ?? 0) || 0), 0);
    const messagesSent = messages.filter((m) => String(m.status) === "sent").length;
    const messagesFailed = messages.filter((m) => String(m.status) === "failed").length;
    const messagesQueued = messages.filter((m) => String(m.status) === "queued").length;

    const lastRun = runs[0] ?? null;
    const campaignMetrics = campaigns.map((c) => {
      const own = items.filter((i) => String(i.campaign_id) === String(c.id));
      return {
        campaign_id: String(c.id),
        name: String(c.name ?? ""),
        status: String(c.status ?? ""),
        total: own.length,
        queued: own.filter((i) => String(i.status) === "queued").length,
        sent: own.filter((i) => String(i.status) === "sent").length,
        skipped: own.filter((i) => String(i.status) === "skipped").length,
        failed: own.filter((i) => String(i.status) === "failed").length,
      };
    });

    return jsonResponse(req, {
      data: {
        today,
        control,
        summary: {
          scheduled_total: scheduled.length,
          pending: pending.length,
          overdue_pending: overduePending.length,
          sent: sentScheduled.length,
          failed: failedScheduled.length,
          skipped: skippedScheduled.length,
          attempts_total: attemptsTotal,
          messages_sent: messagesSent,
          messages_failed: messagesFailed,
          messages_queued: messagesQueued,
          duplicate_events: duplicates.length,
          last_run_at: lastRun ? String(lastRun.created_at) : null,
          next_run_at: nextPending ? String(nextPending.scheduled_for) : null,
        },
        duplicates: duplicates.slice(0, 20),
        scheduled: scheduled.slice(0, 120),
        runs,
        campaigns: campaignMetrics,
        failures: failedScheduled.slice(0, 40),
      },
      error: null,
    });
  }

  if (req.method === "POST" && (action === "pause" || action === "resume")) {
    assertCan(ctx.access, "charges", "edit");
    const nowIso = new Date().toISOString();
    const reason = String(body.reason ?? "").slice(0, 400);
    const paused = action === "pause";
    const { data: existing } = await admin
      .from("cf_automation_controls")
      .select("id")
      .eq("workspace_id", ws)
      .maybeSingle();
    const patch = paused
      ? {
          paused: true,
          reason,
          paused_by: auth.userId,
          paused_at: nowIso,
          updated_by: auth.userId,
          updated_at: nowIso,
        }
      : {
          paused: false,
          reason: "",
          resumed_by: auth.userId,
          resumed_at: nowIso,
          updated_by: auth.userId,
          updated_at: nowIso,
        };
    if (existing) {
      await admin.from("cf_automation_controls").update(patch).eq("id", existing.id).eq("workspace_id", ws);
    } else {
      await admin.from("cf_automation_controls").insert({ workspace_id: ws, ...patch });
    }
    await admin.from("cf_audit_logs").insert({
      workspace_id: ws,
      actor_user_id: auth.userId,
      action: paused ? "automation.paused" : "automation.resumed",
      entity_type: "cf_automation_controls",
      entity_id: ws,
      metadata: { reason, by: auth.userId },
    });
    const control = await loadControl(admin, ws);
    return jsonResponse(req, { data: { control }, error: null });
  }

  if (req.method === "POST" && action === "retry-failed") {
    assertCan(ctx.access, "charges", "edit");
    const { data: failedRows } = await admin
      .from("cf_scheduled_messages")
      .select("id")
      .eq("workspace_id", ws)
      .eq("status", "failed")
      .limit(100);
    const ids = ((failedRows ?? []) as Array<Record<string, unknown>>).map((r) => String(r.id));
    if (ids.length === 0) {
      return jsonResponse(req, { data: { requeued: 0 }, error: null });
    }
    const nowIso = new Date().toISOString();
    const { error } = await admin
      .from("cf_scheduled_messages")
      .update({ status: "pending", attempts: 0, last_error: null, scheduled_for: nowIso, updated_at: nowIso })
      .in("id", ids)
      .eq("workspace_id", ws)
      .eq("status", "failed");
    if (error) throw new ResponseError("Não foi possível reenfileirar as falhas.", 500);
    return jsonResponse(req, { data: { requeued: ids.length }, error: null });
  }

  if (req.method === "POST" && action === "cancel-pending") {
    assertCan(ctx.access, "charges", "edit");
    const chargeId = String(body.charge_id ?? url.searchParams.get("charge_id") ?? "").trim();
    if (!chargeId) throw new ResponseError("Informe a cobrança.", 400);
    const nowIso = new Date().toISOString();
    const { data } = await admin
      .from("cf_scheduled_messages")
      .update({ status: "cancelled", last_error: "Cancelado manualmente no monitoramento.", updated_at: nowIso })
      .eq("workspace_id", ws)
      .eq("charge_id", chargeId)
      .eq("status", "pending")
      .select("id");
    return jsonResponse(req, { data: { cancelled: (data ?? []).length }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de monitoramento não encontrada." }, 404);
}
