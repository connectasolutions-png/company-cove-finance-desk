import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";
import { summarizeOpsEvents } from "./ops-summary";

export type OpsCategory =
  | "system"
  | "integration"
  | "webhook"
  | "queue"
  | "schedule"
  | "ai"
  | "performance"
  | "availability"
  | "security";

export type OpsSeverity = "info" | "warn" | "error" | "critical";

/**
 * Registra um evento operacional de forma resiliente: falha ao gravar
 * observabilidade nunca deve interromper a operação principal.
 */
export async function recordOpsEvent(
  admin: SupabaseClient,
  input: {
    workspaceId?: string | null;
    category: OpsCategory;
    severity?: OpsSeverity;
    source: string;
    message: string;
    context?: Record<string, unknown>;
    durationMs?: number;
    dedupeKey?: string;
  },
): Promise<void> {
  try {
    const dedupeKey = (input.dedupeKey ?? "").slice(0, 160);
    if (dedupeKey) {
      const baseQuery = admin
        .from("cf_ops_events")
        .select("id")
        .eq("dedupe_key", dedupeKey);
      const scoped = input.workspaceId
        ? baseQuery.eq("workspace_id", input.workspaceId)
        : baseQuery.is("workspace_id", null);
      const { data: existing } = await scoped.maybeSingle();
      if (existing) {
        await admin
          .from("cf_ops_events")
          .update({
            severity: input.severity ?? "info",
            message: input.message.slice(0, 1000),
            context: input.context ?? {},
            duration_ms: Math.max(0, Math.round(input.durationMs ?? 0)),
          })
          .eq("id", existing.id);
        return;
      }
    }
    await admin.from("cf_ops_events").insert({
      workspace_id: input.workspaceId ?? null,
      category: input.category,
      severity: input.severity ?? "info",
      source: input.source.slice(0, 120),
      message: input.message.slice(0, 1000),
      context: input.context ?? {},
      duration_ms: Math.max(0, Math.round(input.durationMs ?? 0)),
      dedupe_key: dedupeKey,
    });
  } catch {
    // Observabilidade best-effort.
  }
}

/** Trilha de auditoria de acessos sensíveis (portal, API, admin). */
export async function recordAccessAudit(
  admin: SupabaseClient,
  input: {
    workspaceId?: string | null;
    actorType: "user" | "portal" | "api" | "admin" | "system";
    actorId?: string;
    action: string;
    resource?: string;
    resourceId?: string;
    outcome?: "ok" | "denied" | "error";
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await admin.from("cf_access_audit_logs").insert({
      workspace_id: input.workspaceId ?? null,
      actor_type: input.actorType,
      actor_id: String(input.actorId ?? "").slice(0, 120),
      action: input.action.slice(0, 120),
      resource: String(input.resource ?? "").slice(0, 120),
      resource_id: String(input.resourceId ?? "").slice(0, 120),
      outcome: input.outcome ?? "ok",
      metadata: input.metadata ?? {},
    });
  } catch {
    // Auditoria best-effort.
  }
}

export interface OpsOverview {
  generated_at: string;
  window_hours: number;
  events: Array<Record<string, unknown>>;
  counts_by_category: Record<string, number>;
  counts_by_severity: Record<string, number>;
  webhook_failures: number;
  pending_messages_overdue: number;
  ai_usage_month: number;
  ai_errors_month: number;
  slow_requests: Array<Record<string, unknown>>;
  availability: { status: "ok" | "degraded" | "critical"; reason: string };
}

/** Consolida indicadores operacionais da empresa (somente leitura). */
export async function loadOpsOverview(ctx: AdvCtx, windowHours = 24): Promise<OpsOverview> {
  const ws = ctx.auth.workspaceId;
  const hours = Math.max(1, Math.min(720, Math.round(windowHours)));
  const since = new Date(Date.now() - hours * 3600_000).toISOString();
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const [eventsRes, hooksRes, overdueRes, aiRes, aiErrRes] = await Promise.all([
    ctx.admin
      .from("cf_ops_events")
      .select("id, category, severity, source, message, context, duration_ms, created_at")
      .eq("workspace_id", ws)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(200),
    ctx.admin
      .from("cf_webhook_deliveries")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", ws)
      .eq("status", "failed")
      .gte("created_at", since),
    ctx.admin
      .from("cf_scheduled_messages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", ws)
      .eq("status", "pending")
      .lt("scheduled_for", new Date().toISOString()),
    ctx.admin
      .from("cf_ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", ws)
      .in("status", ["ok", "cached"])
      .gte("created_at", monthStart.toISOString()),
    ctx.admin
      .from("cf_ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", ws)
      .eq("status", "error")
      .gte("created_at", monthStart.toISOString()),
  ]);

  const events = (eventsRes.data ?? []) as Array<Record<string, unknown>>;
  const webhookFailures = hooksRes.count ?? 0;
  const overdue = overdueRes.count ?? 0;
  const summary = summarizeOpsEvents(events, {
    webhookFailures,
    overdueMessages: overdue,
  });

  return {
    generated_at: new Date().toISOString(),
    window_hours: hours,
    events,
    counts_by_category: summary.counts_by_category,
    counts_by_severity: summary.counts_by_severity,
    webhook_failures: webhookFailures,
    pending_messages_overdue: overdue,
    ai_usage_month: aiRes.count ?? 0,
    ai_errors_month: aiErrRes.count ?? 0,
    slow_requests: summary.slow_events.map((e) => ({ ...e })),
    availability: summary.availability,
  };
}

/** Endpoint da seção "ops" (observabilidade da empresa). */
export async function handleOps(ctx: AdvCtx): Promise<Response> {
  const { req, url } = ctx;
  if (req.method !== "GET") throw new ResponseError("Método não permitido.", 405);
  assertCan(ctx.access, "reports", "view");
  const windowHours = Number(url.searchParams.get("hours") ?? 24) || 24;
  const overview = await loadOpsOverview(ctx, windowHours);
  return jsonResponse(req, { data: overview, error: null });
}
