import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import { summarizeOpsEvents } from "./ops-summary";

const WINDOW_HOURS = 24;

/**
 * Observabilidade global da plataforma (somente administradores globais).
 * Consolida eventos operacionais, falhas de webhook, filas e consumo de IA
 * de TODAS as empresas, sem expor dados financeiros operacionais.
 */
export async function handleAdminOps(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "ops";
  const since = new Date(Date.now() - WINDOW_HOURS * 3600_000).toISOString();

  if (action === "ops" && req.method === "GET") {
    const [eventsRes, alertsRes, hooksRes, overdueRes, aiRes, aiErrRes, privacyRes] =
      await Promise.all([
        admin
          .from("cf_ops_events")
          .select("id, workspace_id, category, severity, source, message, duration_ms, created_at")
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .limit(200),
        admin
          .from("cf_admin_alerts")
          .select("id, kind, severity, title, detail, status, created_at, acknowledged_at")
          .order("created_at", { ascending: false })
          .limit(100),
        admin
          .from("cf_webhook_deliveries")
          .select("id", { count: "exact", head: true })
          .eq("status", "failed")
          .gte("created_at", since),
        admin
          .from("cf_scheduled_messages")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
          .lt("scheduled_for", new Date().toISOString()),
        admin
          .from("cf_ai_usage_logs")
          .select("id", { count: "exact", head: true })
          .in("status", ["ok", "cached"])
          .gte("created_at", since),
        admin
          .from("cf_ai_usage_logs")
          .select("id", { count: "exact", head: true })
          .eq("status", "error")
          .gte("created_at", since),
        admin
          .from("cf_privacy_requests")
          .select("id", { count: "exact", head: true })
          .in("status", ["received", "in_review"]),
      ]);

    const events = (eventsRes.data ?? []) as Array<Record<string, unknown>>;
    const webhookFailures = hooksRes.count ?? 0;
    const overdue = overdueRes.count ?? 0;
    const summary = summarizeOpsEvents(events, {
      webhookFailures,
      overdueMessages: overdue,
    });
    const byCategory = summary.counts_by_category;
    const bySeverity = summary.counts_by_severity;
    const critical = bySeverity["critical"] ?? 0;
    const status = summary.availability.status;

    // Alertas administrativos derivados automaticamente (idempotentes por dedupe_key).
    const derived: Array<{ key: string; severity: string; title: string; detail: string }> = [];
    if (webhookFailures > 0) {
      derived.push({
        key: `webhook_failures_${new Date().toISOString().slice(0, 10)}`,
        severity: "error",
        title: `${webhookFailures} entrega(s) de webhook com falha nas últimas ${WINDOW_HOURS}h`,
        detail: "Verifique os endpoints cadastrados pelas empresas e reenvie as entregas pendentes.",
      });
    }
    if (overdue > 0) {
      derived.push({
        key: `overdue_messages_${new Date().toISOString().slice(0, 10)}`,
        severity: "warn",
        title: `${overdue} mensagem(ns) agendada(s) vencida(s) sem processamento`,
        detail: "Confirme se o cron de processamento está ativo e se a automação não está pausada.",
      });
    }
    if (critical > 0) {
      derived.push({
        key: `critical_events_${new Date().toISOString().slice(0, 10)}`,
        severity: "critical",
        title: `${critical} evento(s) crítico(s) registrado(s) nas últimas ${WINDOW_HOURS}h`,
        detail: "Analise os eventos críticos na lista de observabilidade.",
      });
    }
    for (const d of derived) {
      const { data: existing } = await admin
        .from("cf_admin_alerts")
        .select("id")
        .eq("dedupe_key", d.key)
        .maybeSingle();
      if (!existing) {
        await admin.from("cf_admin_alerts").insert({
          kind: "operational",
          severity: d.severity,
          title: d.title,
          detail: d.detail,
          dedupe_key: d.key,
          status: "open",
        });
      }
    }

    return jsonResponse(req, {
      data: {
        generated_at: new Date().toISOString(),
        window_hours: WINDOW_HOURS,
        events,
        alerts: alertsRes.data ?? [],
        counts_by_category: byCategory,
        counts_by_severity: bySeverity,
        webhook_failures: webhookFailures,
        pending_messages_overdue: overdue,
        ai_usage_window: aiRes.count ?? 0,
        ai_errors_window: aiErrRes.count ?? 0,
        privacy_pending: privacyRes.count ?? 0,
        availability: {
          status,
          reason:
            status === "ok"
              ? "Nenhum incidente relevante na janela analisada."
              : status === "critical"
                ? "Eventos críticos registrados na janela."
                : "Há falhas de webhook, mensagens vencidas ou erros registrados.",
        },
      },
      error: null,
    });
  }

  if (action === "ops-alert" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const alertId = String(body.alert_id ?? "").trim();
    const status = ["acknowledged", "resolved", "open"].includes(String(body.status))
      ? String(body.status)
      : "acknowledged";
    if (!alertId) throw new ResponseError("Informe o alerta.", 400);
    const { error } = await admin
      .from("cf_admin_alerts")
      .update({
        status,
        acknowledged_by: status === "open" ? null : userId,
        acknowledged_at: status === "open" ? null : new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", alertId);
    if (error) throw new ResponseError("Não foi possível atualizar o alerta.", 500);
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: userId,
      action: "ops.alert_" + status,
      details: { alert_id: alertId },
    });
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Recurso operacional não encontrado." }, 404);
}
