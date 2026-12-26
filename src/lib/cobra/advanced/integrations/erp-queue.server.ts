import type { SupabaseClient } from "@supabase/supabase-js";
import { openIntegration } from "../../integration-secrets.server";
import { sha256Hex } from "../../crypto.server";
import { erpRequest } from "./server";

/**
 * Etapa 59 — Fila de sincronização ERP com tentativas automáticas e backoff progressivo.
 * Idempotente: itens já vinculados em cf_erp_entity_links não são reenviados.
 */

const BACKOFF_SECONDS = [60, 300, 900, 3600, 14400];

async function credsOf(sealed: unknown): Promise<Record<string, string>> {
  const raw = String(sealed ?? "");
  if (!raw) return {};
  try {
    return JSON.parse(await openIntegration(raw)) as Record<string, string>;
  } catch {
    return {};
  }
}

export async function processErpQueue(params: {
  admin: SupabaseClient;
  workspaceId: string;
  limit?: number;
}): Promise<{ processed: number; done: number; failed: number; retried: number }> {
  const { admin, workspaceId } = params;
  const limit = Math.min(50, Math.max(1, params.limit ?? 20));
  const nowIso = new Date().toISOString();
  const { data: due } = await admin
    .from("cf_erp_sync_queue")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("status", "pending")
    .lte("next_attempt_at", nowIso)
    .order("next_attempt_at", { ascending: true })
    .limit(limit);

  let processed = 0;
  let done = 0;
  let failed = 0;
  let retried = 0;

  for (const item of (due ?? []) as Array<Record<string, unknown>>) {
    const id = String(item["id"]);
    const connectionId = String(item["connection_id"]);
    const entity = String(item["entity"] ?? "clients");
    const localId = String(item["local_id"] ?? "");
    const attempts = Number(item["attempts"] ?? 0);
    const maxAttempts = Number(item["max_attempts"] ?? 5);
    processed += 1;

    await admin.from("cf_erp_sync_queue").update({ status: "processing", updated_at: new Date().toISOString() }).eq("id", id);

    const { data: conn } = await admin
      .from("cf_erp_connections")
      .select("id, provider, credentials_ciphertext")
      .eq("id", connectionId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!conn) {
      await admin.from("cf_erp_sync_queue").update({ status: "cancelled", last_error: "Conexão ERP removida.", updated_at: new Date().toISOString() }).eq("id", id);
      failed += 1;
      continue;
    }

    // Idempotência: se já existe vínculo local↔externo, o item é concluído sem reenvio.
    const { data: link } = await admin
      .from("cf_erp_entity_links")
      .select("id")
      .eq("connection_id", connectionId)
      .eq("entity", entity)
      .eq("local_id", localId)
      .maybeSingle();
    if (link) {
      await admin.from("cf_erp_sync_queue").update({ status: "done", updated_at: new Date().toISOString() }).eq("id", id);
      done += 1;
      continue;
    }

    const creds = await credsOf(conn["credentials_ciphertext"]);
    const payload = (item["payload"] ?? {}) as Record<string, unknown>;
    const path = entity === "clients" ? "/geral/clientes/" : entity === "charges" ? "/financas/contareceber/" : "/financas/contapagar/";
    const r = await erpRequest(String(conn["provider"]), creds, path, "POST", payload);

    if (r.ok) {
      await admin.from("cf_erp_entity_links").upsert(
        {
          workspace_id: workspaceId,
          connection_id: connectionId,
          entity,
          local_id: localId,
          external_id: String(r.body["codigo"] ?? r.body["id"] ?? r.body["uuid"] ?? localId),
          payload_hash: await sha256Hex(JSON.stringify(payload)),
        },
        { onConflict: "connection_id,entity,local_id" },
      );
      await admin.from("cf_erp_sync_queue").update({ status: "done", attempts: attempts + 1, last_error: "", updated_at: new Date().toISOString() }).eq("id", id);
      done += 1;
      continue;
    }

    const nextAttempts = attempts + 1;
    if (nextAttempts >= maxAttempts) {
      await admin
        .from("cf_erp_sync_queue")
        .update({ status: "failed", attempts: nextAttempts, last_error: r.error.slice(0, 400), updated_at: new Date().toISOString() })
        .eq("id", id);
      failed += 1;
    } else {
      const delay = BACKOFF_SECONDS[Math.min(BACKOFF_SECONDS.length - 1, nextAttempts - 1)] ?? 3600;
      await admin
        .from("cf_erp_sync_queue")
        .update({
          status: "pending",
          attempts: nextAttempts,
          next_attempt_at: new Date(Date.now() + delay * 1000).toISOString(),
          last_error: r.error.slice(0, 400),
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      retried += 1;
    }
  }

  return { processed, done, failed, retried };
}
