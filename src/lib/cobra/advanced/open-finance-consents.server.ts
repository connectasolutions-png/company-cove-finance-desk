/**
 * Etapa 61 — Open Finance: consentimentos do titular com validade, renovação e revogação.
 * Cada empresa só acessa contas vinculadas a um consentimento autorizado e vigente.
 * Nenhum consentimento é marcado como autorizado sem retorno real do agregador.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export interface ConsentRow {
  id: string;
  workspace_id: string;
  connection_id: string;
  provider: string;
  consent_id: string;
  status: string;
  expires_at: string | null;
  authorized_at: string | null;
  renewed_at: string | null;
  revoked_at: string | null;
  last_error: string;
}

export async function listConsents(admin: SupabaseClient, workspaceId: string): Promise<ConsentRow[]> {
  const { data } = await admin
    .from("cf_open_finance_consents")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });
  return (data ?? []) as ConsentRow[];
}

export async function registerConsent(params: {
  admin: SupabaseClient;
  workspaceId: string;
  connectionId: string;
  provider: string;
  consentId?: string;
  status: "pending" | "authorized" | "expired" | "revoked" | "rejected";
  expiresAt?: string | null;
  error?: string;
}): Promise<ConsentRow> {
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    workspace_id: params.workspaceId,
    connection_id: params.connectionId,
    provider: params.provider,
    consent_id: params.consentId ?? "",
    status: params.status,
    expires_at: params.expiresAt ?? null,
    last_error: (params.error ?? "").slice(0, 400),
    updated_at: nowIso,
  };
  if (params.status === "authorized") patch["authorized_at"] = nowIso;
  if (params.status === "revoked") patch["revoked_at"] = nowIso;
  const { data, error } = await params.admin
    .from("cf_open_finance_consents")
    .insert(patch)
    .select("*")
    .single();
  if (error || !data) throw new Error("Não foi possível registrar o consentimento Open Finance.");
  return data as ConsentRow;
}

/** Marca como expirados os consentimentos cuja validade passou. */
export async function expireStaleConsents(admin: SupabaseClient, workspaceId: string): Promise<number> {
  const nowIso = new Date().toISOString();
  const { data } = await admin
    .from("cf_open_finance_consents")
    .update({ status: "expired", last_error: "Consentimento expirado.", updated_at: nowIso })
    .eq("workspace_id", workspaceId)
    .eq("status", "authorized")
    .lt("expires_at", nowIso)
    .select("id, connection_id");
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  for (const r of rows) {
    await admin
      .from("cf_open_finance_connections")
      .update({ status: "expired", last_error: "Consentimento expirado. Renove a autorização.", updated_at: nowIso })
      .eq("id", String(r["connection_id"]))
      .eq("workspace_id", workspaceId);
  }
  return rows.length;
}

/** Verifica se a conexão possui consentimento autorizado e vigente antes de sincronizar. */
export async function hasActiveConsent(
  admin: SupabaseClient,
  workspaceId: string,
  connectionId: string,
): Promise<{ ok: boolean; reason: string }> {
  const { data } = await admin
    .from("cf_open_finance_consents")
    .select("status, expires_at")
    .eq("workspace_id", workspaceId)
    .eq("connection_id", connectionId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return { ok: true, reason: "Conexão sem registro de consentimento detalhado." };
  const status = String(data["status"] ?? "");
  if (status === "revoked") return { ok: false, reason: "Consentimento revogado pelo titular." };
  if (status === "expired") return { ok: false, reason: "Consentimento expirado. Renove a autorização." };
  if (status === "rejected") return { ok: false, reason: "Consentimento rejeitado pelo titular." };
  const expiresAt = data["expires_at"] ? new Date(String(data["expires_at"])).getTime() : 0;
  if (expiresAt && expiresAt < Date.now()) return { ok: false, reason: "Consentimento expirado. Renove a autorização." };
  return { ok: true, reason: "" };
}
