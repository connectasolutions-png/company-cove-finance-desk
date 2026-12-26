import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Etapa 60 — Marca cobranças pendentes vencidas como "overdue" e dispara os eventos
 * de saída (webhooks assinados da empresa + integrações conectadas) uma única vez por cobrança.
 * Idempotente: só atualiza registros que ainda estão com status "pending".
 */
export async function markOverdueCharges(params: {
  admin: SupabaseClient;
  workspaceId: string;
  today?: string;
  limit?: number;
}): Promise<{ marked: number; notified: number }> {
  const { admin, workspaceId } = params;
  const today = params.today ?? new Date().toISOString().slice(0, 10);
  const { data } = await admin
    .from("cf_charges")
    .select("id, charge_code, client_id, amount_cents, due_date, status")
    .eq("workspace_id", workspaceId)
    .eq("status", "pending")
    .lt("due_date", today)
    .limit(params.limit ?? 200);

  let marked = 0;
  let notified = 0;
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    const chargeId = String(row["id"] ?? "");
    if (!chargeId) continue;
    const { data: updated } = await admin
      .from("cf_charges")
      .update({ status: "overdue", updated_at: new Date().toISOString() })
      .eq("id", chargeId)
      .eq("workspace_id", workspaceId)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (!updated) continue;
    marked += 1;
    const payload = {
      id: chargeId,
      charge_id: chargeId,
      charge_code: String(row["charge_code"] ?? ""),
      client_id: row["client_id"] ?? null,
      amount_cents: Number(row["amount_cents"] ?? 0),
      due_date: String(row["due_date"] ?? ""),
    };
    try {
      const { dispatchWorkspaceWebhook } = await import("./webhooks.server");
      await dispatchWorkspaceWebhook({
        admin,
        workspaceId,
        event: "charge.overdue",
        dedupeKey: `charge.overdue:${chargeId}`,
        data: payload,
      });
    } catch {
      // best-effort
    }
    try {
      const { dispatchIntegrationEvent } = await import("./integrations/dispatch.server");
      await dispatchIntegrationEvent(admin, workspaceId, "payment.overdue", payload);
    } catch {
      // best-effort
    }
    notified += 1;
  }
  return { marked, notified };
}
