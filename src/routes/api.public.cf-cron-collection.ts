import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

async function handle({ request }: { request: Request }) {
  const unauthorized = await authenticateCronRequest(request);
  if (unauthorized) return unauthorized;
  try {
    const { createAdminClient } = await import("@/lib/cobra/supabase.server");
    const { processDueScheduledMessages } = await import("@/lib/cobra/collection.server");
    const { generateDueContractCharges } = await import("@/lib/cobra/advanced/contract-billing.server");
    const { retryDueWebhookDeliveries } = await import("@/lib/cobra/advanced/webhooks.server");
    const admin = await createAdminClient();
    const { data: workspaces } = await admin
      .from("cf_workspaces")
      .select("id, auto_send_enabled")
      .limit(200);
    const origin = new URL(request.url).origin;
    const { recordOpsEvent } = await import("@/lib/cobra/advanced/ops.server");
    const results: Array<Record<string, unknown>> = [];
    for (const ws of workspaces ?? []) {
      const startedAt = Date.now();
      // Etapa 20 — a régua só é processada em empresas com envio automático habilitado;
      // recorrência de contratos e retentativa de webhooks valem para todas.
      const res = ws.auto_send_enabled
        ? await processDueScheduledMessages({
            admin,
            workspaceId: String(ws.id),
            origin,
            force: true,
          }).catch((err) => ({ error: err instanceof Error ? err.message : "erro" }))
        : { skipped: true, reason: "auto_send_disabled" };
      const durationMs = Date.now() - startedAt;
      if ("error" in res) {
        await recordOpsEvent(admin, {
          workspaceId: String(ws.id),
          category: "schedule",
          severity: "error",
          source: "cron.collection",
          message: `Falha ao processar a régua: ${String((res as { error?: unknown }).error ?? "erro")}`,
          durationMs,
          dedupeKey: `cron_fail_${ws.id}_${new Date().toISOString().slice(0, 13)}`,
        });
      } else if (durationMs >= 1500) {
        await recordOpsEvent(admin, {
          workspaceId: String(ws.id),
          category: "performance",
          severity: "warn",
          source: "cron.collection",
          message: "Processamento da régua acima de 1,5s.",
          durationMs,
          dedupeKey: `cron_slow_${ws.id}_${new Date().toISOString().slice(0, 13)}`,
        });
      }
      // Etapa 20 — gera cobranças recorrentes dos contratos ativos (idempotente, não envia mensagens).
      const billing = await generateDueContractCharges({
        admin,
        workspaceId: String(ws.id),
      }).catch((err) => ({ error: err instanceof Error ? err.message : "erro" }));
      // Etapa 20 — retenta entregas de webhook pendentes cujo prazo de nova tentativa venceu.
      const webhookRetry = await retryDueWebhookDeliveries({
        admin,
        workspaceId: String(ws.id),
      }).catch((err) => ({ error: err instanceof Error ? err.message : "erro" }));
      results.push({ workspace_id: ws.id, ...res, contract_billing: billing, webhook_retry: webhookRetry });
    }
    return new Response(
      JSON.stringify({ data: { processed_workspaces: results.length, results }, error: null }),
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
