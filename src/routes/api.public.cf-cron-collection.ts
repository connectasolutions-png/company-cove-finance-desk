import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Etapa 27 — trava por empresa: tempo máximo de uma execução antes de expirar sozinha.
const LOCK_TTL_SECONDS = 300;

async function handle({ request }: { request: Request }) {
  const unauthorized = await authenticateCronRequest(request);
  if (unauthorized) return unauthorized;
  try {
    const { createAdminClient } = await import("@/lib/cobra/supabase.server");
    const { processDueScheduledMessages } = await import("@/lib/cobra/collection.server");
    const { generateDueContractCharges } = await import("@/lib/cobra/advanced/contract-billing.server");
    const { retryDueWebhookDeliveries } = await import("@/lib/cobra/advanced/webhooks.server");
    const { recordOpsEvent } = await import("@/lib/cobra/advanced/ops.server");
    const { recordAutomationRun } = await import("@/lib/cobra/advanced/automation/guard.server");
    const admin = await createAdminClient();
    const { data: workspaces } = await admin
      .from("cf_workspaces")
      .select("id, auto_send_enabled")
      .order("id", { ascending: true })
      .limit(200);
    const origin = new URL(request.url).origin;
    const runOwner = `cron:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
    const results: Array<Record<string, unknown>> = [];
    // Etapa 50 — manutenção promocional global: expira recompensas vencidas, devolve recompensas
    // de checkouts abandonados e encerra campanhas expiradas.
    const { runPromoMaintenance } = await import("@/lib/cobra/advanced/reward-apply.server");
    const promoMaintenance = await runPromoMaintenance(admin).catch(() => ({
      rewards_expired: 0,
      rewards_released: 0,
      campaigns_closed: 0,
      rewards_notified: 0,
    }));
    // Etapa 64 — relatórios automáticos agendados (envio pelos provedores de comunicação existentes).
    const reportSchedules = await import("@/lib/cobra/advanced/reports.server")
      .then((m) => m.runDueReportSchedules(admin, origin))
      .catch((err) => ({ processed: 0, failed: 0, error: err instanceof Error ? err.message : "erro" }));
    // Etapa 65 — avaliação de metas e geração de alertas de desempenho.
    const goalAlerts = await import("@/lib/cobra/advanced/goals-intel.server")
      .then((m) => m.evaluateAllWorkspaceGoals(admin))
      .catch((err) => ({ evaluated: 0, alerts: 0, error: err instanceof Error ? err.message : "erro" }));
    for (const ws of workspaces ?? []) {
      const workspaceId = String(ws.id);
      const startedAt = Date.now();
      // Etapa 27 — evita execuções concorrentes do mesmo workspace (duplicidade de envios).
      const lock = await admin
        .rpc("cf_cron_try_lock", {
          p_workspace_id: workspaceId,
          p_owner: runOwner,
          p_ttl_seconds: LOCK_TTL_SECONDS,
        })
        .then(
          (r) => ({
            available: !r.error,
            locked: r.error ? true : r.data === true,
            error: r.error?.message ?? "",
          }),
          (err: unknown) => ({
            available: false,
            locked: true,
            error: err instanceof Error ? err.message : "erro",
          }),
        );
      if (!lock.available) {
        // Etapa 32 — sem confirmação da trava, a empresa é ignorada nesta rodada (nunca processa às cegas).
        await recordOpsEvent(admin, {
          workspaceId,
          category: "schedule",
          severity: "warn",
          source: "cron.lock",
          message: `Trava de execução indisponível: ${lock.error || "erro desconhecido"}`,
          dedupeKey: `cron_lock_err_${workspaceId}_${new Date().toISOString().slice(0, 13)}`,
        });
        results.push({ workspace_id: workspaceId, skipped: true, reason: "lock_unavailable" });
        continue;
      }
      if (!lock.locked) {
        results.push({ workspace_id: workspaceId, skipped: true, reason: "lock_busy" });
        continue;
      }
      try {
        // Etapa 20/27 — recorrência de contratos e retentativa de webhooks valem para todas as empresas.
        const billing = await generateDueContractCharges({ admin, workspaceId }).catch((err) => ({
          error: err instanceof Error ? err.message : "erro",
        }));
        const webhookRetry = await retryDueWebhookDeliveries({ admin, workspaceId }).catch((err) => ({
          error: err instanceof Error ? err.message : "erro",
        }));
        // Etapa 60 — marca cobranças vencidas e dispara eventos de saída (charge.overdue / payment.overdue).
        const overdue = await import("@/lib/cobra/advanced/overdue.server")
          .then((m) => m.markOverdueCharges({ admin, workspaceId }))
          .catch((err) => ({ error: err instanceof Error ? err.message : "erro" }));
        // Etapa 59 — fila de sincronização ERP com backoff progressivo.
        const erpQueue = await import("@/lib/cobra/advanced/integrations/erp-queue.server")
          .then((m) => m.processErpQueue({ admin, workspaceId, limit: 20 }))
          .catch((err) => ({ error: err instanceof Error ? err.message : "erro" }));
        // Etapa 61 — renovação automática de tokens OAuth (antecipada, com trava e backoff).
        const oauthRefresh = await import("@/lib/cobra/advanced/integrations/oauth-tokens.server")
          .then((m) => m.processDueOAuthRefreshes({ admin, workspaceId, limit: 20 }))
          .catch((err) => ({ error: err instanceof Error ? err.message : "erro" }));
        // Etapa 61 — geração de cobranças recorrentes do PIX Automático (idempotente).
        const pixAuto = await import("@/lib/cobra/advanced/pix-auto.server")
          .then((m) => m.generateDuePixAutomaticCharges({ admin, workspaceId }))
          .catch((err) => ({ error: err instanceof Error ? err.message : "erro" }));
        // Fase 52 — conciliação automática PIX independente do webhook (backoff + claim atômico).
        const { runPixReconciliation } = await import("@/lib/cobra/advanced/pix-robustez.server");
        const pixReconciliation = await runPixReconciliation({
          admin,
          workspaceId,
          owner: runOwner,
          limit: 25,
        }).catch((err) => ({ error: err instanceof Error ? err.message : "erro" }));
        // Fase 53 — régua inteligente multicanal (passos configuráveis com fallback entre canais).
        const { runSmartDunning } = await import("@/lib/cobra/comm/dunning.server");
        const smartDunning = await runSmartDunning({
          admin,
          workspaceId,
          origin,
          limit: 40,
        }).catch((err) => ({ error: err instanceof Error ? err.message : "erro" }));
        // Etapa 69 — Web Push: envia notificações novas para os dispositivos inscritos da empresa.
        const pushDispatch = await import("@/lib/cobra/push.server")
          .then((m) => m.dispatchNotificationPushes(admin, workspaceId))
          .catch((err) => ({ sent: 0, failed: 0, skipped: 0, configured: false, error: err instanceof Error ? err.message : "erro" }));
        let res: Record<string, unknown>;
        if (ws.auto_send_enabled === true) {
          // A régua só é processada em empresas com envio automático habilitado.
          res = {
            ...(await processDueScheduledMessages({
              admin,
              workspaceId,
              origin,
              force: true,
              runDetails: { contract_billing: billing, webhook_retry: webhookRetry, pix_reconciliation: pixReconciliation, smart_dunning: smartDunning, erp_queue: erpQueue, oauth_refresh: oauthRefresh, pix_auto: pixAuto },
            }).catch((err) => ({ error: err instanceof Error ? err.message : "erro" }))),
          };
        } else {
          res = { skipped: true, reason: "auto_send_disabled" };
          // Registra a execução mesmo quando a empresa está com o envio automático desligado.
          await recordAutomationRun(admin, {
            workspaceId,
            trigger: "cron",
            processed: 0,
            sent: 0,
            failed: 0,
            skipped: 0,
            durationMs: Date.now() - startedAt,
            details: {
              skipped: true,
              reason: "auto_send_disabled",
              contract_billing: billing,
              webhook_retry: webhookRetry,
              overdue,
              pix_reconciliation: pixReconciliation,
              smart_dunning: smartDunning,
              erp_queue: erpQueue,
              oauth_refresh: oauthRefresh,
              pix_auto: pixAuto,
              push_dispatch: pushDispatch,
            },
          });
        }
        const durationMs = Date.now() - startedAt;
        if ("error" in res) {
          await recordOpsEvent(admin, {
            workspaceId,
            category: "schedule",
            severity: "error",
            source: "cron.collection",
            message: `Falha ao processar a régua: ${String(res["error"] ?? "erro")}`,
            durationMs,
            dedupeKey: `cron_fail_${workspaceId}_${new Date().toISOString().slice(0, 13)}`,
          });
        } else if (durationMs >= 1500) {
          await recordOpsEvent(admin, {
            workspaceId,
            category: "performance",
            severity: "warn",
            source: "cron.collection",
            message: "Processamento da régua acima de 1,5s.",
            durationMs,
            dedupeKey: `cron_slow_${workspaceId}_${new Date().toISOString().slice(0, 13)}`,
          });
        }
        results.push({
          workspace_id: workspaceId,
          ...res,
          contract_billing: billing,
          webhook_retry: webhookRetry,
          overdue,
          pix_reconciliation: pixReconciliation,
          smart_dunning: smartDunning,
          erp_queue: erpQueue,
          oauth_refresh: oauthRefresh,
          pix_auto: pixAuto,
          push_dispatch: pushDispatch,
          duration_ms: durationMs,
        });
      } finally {
        await admin
          .rpc("cf_cron_unlock", { p_workspace_id: workspaceId, p_owner: runOwner })
          .then(
            () => undefined,
            () => undefined,
          );
      }
    }
    return new Response(
      JSON.stringify({
        data: {
          processed_workspaces: results.length,
          executed_at: new Date().toISOString(),
          promo_maintenance: promoMaintenance,
          report_schedules: reportSchedules,
          goal_alerts: goalAlerts,
          results,
        },
        error: null,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    // Falha inesperada (ex.: banco indisponível) responde 500 sem expor detalhes internos.
    console.error("[cron.collection] falha inesperada", err instanceof Error ? err.message : err);
    return new Response(
      JSON.stringify({ data: null, error: "Falha ao executar o processamento agendado." }),
      {
        status: 500,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      },
    );
  }
}

export const Route = createFileRoute("/api/public/cf-cron-collection")({
  server: { handlers: { GET: handle, POST: handle } },
});
