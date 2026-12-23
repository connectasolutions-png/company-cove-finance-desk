import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret, sha256Hex } from "./crypto.server";

const PORTAL_TOKEN_TTL_DAYS = 180;

function generateRawToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function normalizeBaseUrl(raw: string): string {
  return (raw ?? "").trim().replace(/\/+$/, "");
}

export function buildPortalUrl(baseUrl: string, rawToken: string): string {
  const clean = normalizeBaseUrl(baseUrl);
  if (!clean) return "";
  return `${clean}/portal/${rawToken}`;
}

export async function ensurePortalLink(
  admin: SupabaseClient,
  workspaceId: string,
  clientId: string,
  origin?: string,
): Promise<{ url: string; tokenId: string; expiresAt: string; created: boolean; baseUrl: string }> {
  const cleanOrigin = normalizeBaseUrl(origin ?? "");
  if (cleanOrigin) {
    await admin.from("cf_workspaces").update({ portal_base_url: cleanOrigin }).eq("id", workspaceId);
  }
  const { data: ws } = await admin
    .from("cf_workspaces")
    .select("portal_base_url")
    .eq("id", workspaceId)
    .maybeSingle();
  const baseUrl = normalizeBaseUrl(
    String(ws?.portal_base_url || cleanOrigin || process.env["PUBLIC_APP_URL"] || ""),
  );
  // Auditoria Etapa 5: sem URL base pública não é possível montar um link de portal válido.
  if (!baseUrl) {
    throw new Error("Endereço público do portal não configurado para esta empresa.");
  }

  const nowIso = new Date().toISOString();
  const { data: existing } = await admin
    .from("cf_client_portal_tokens")
    .select("id, token_ciphertext, expires_at")
    .eq("workspace_id", workspaceId)
    .eq("client_id", clientId)
    .is("revoked_at", null)
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing) {
    const token = await decryptSecret(String(existing.token_ciphertext), "portal_token").catch(
      () => "",
    );
    if (token) {
      return {
        url: buildPortalUrl(baseUrl, token),
        tokenId: String(existing.id),
        expiresAt: String(existing.expires_at),
        created: false,
        baseUrl,
      };
    }
  }

  const raw = generateRawToken();
  const hash = await sha256Hex(raw);
  const cipher = await encryptSecret(raw, "portal_token");
  const expiresAt = new Date(Date.now() + PORTAL_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data: inserted, error } = await admin
    .from("cf_client_portal_tokens")
    .insert({
      workspace_id: workspaceId,
      client_id: clientId,
      token_hash: hash,
      token_ciphertext: cipher,
      token_prefix: raw.slice(0, 6),
      expires_at: expiresAt,
    })
    .select("id, expires_at")
    .single();
  if (error || !inserted) throw new Error("Não foi possível gerar o link individual do portal.");
  return {
    url: buildPortalUrl(baseUrl, raw),
    tokenId: String(inserted.id),
    expiresAt: String(inserted.expires_at),
    created: true,
    baseUrl,
  };
}

export async function revokePortalLinks(
  admin: SupabaseClient,
  workspaceId: string,
  clientId: string,
  actorUserId?: string,
): Promise<number> {
  const { data } = await admin
    .from("cf_client_portal_tokens")
    .update({ revoked_at: new Date().toISOString(), revoked_by: actorUserId ?? null })
    .eq("workspace_id", workspaceId)
    .eq("client_id", clientId)
    .is("revoked_at", null)
    .select("id");
  return (data ?? []).length;
}

export interface ResolvedPortal {
  tokenId: string;
  workspaceId: string;
  clientId: string;
  workspace: Record<string, unknown>;
  client: Record<string, unknown>;
}

export async function resolvePortalToken(
  admin: SupabaseClient,
  rawToken: string,
  action = "view",
): Promise<ResolvedPortal | null> {
  const token = (rawToken ?? "").trim();
  if (!token || token.length < 20) return null;
  const hash = await sha256Hex(token);
  const { data: row } = await admin
    .from("cf_client_portal_tokens")
    .select("id, workspace_id, client_id, expires_at, revoked_at, use_count")
    .eq("token_hash", hash)
    .maybeSingle();
  if (!row) return null;
  if (row.revoked_at) return null;
  if (new Date(String(row.expires_at)).getTime() <= Date.now()) return null;

  const [{ data: client }, { data: ws }] = await Promise.all([
    admin
      .from("cf_clients")
      .select(
        "id, workspace_id, name, email, phone_sanitized, cpf_masked, company_name, person_type, status",
      )
      .eq("id", row.client_id)
      .eq("workspace_id", row.workspace_id)
      .maybeSingle(),
    admin
      .from("cf_workspaces")
      .select("id, name, phone, email, pix_key_label, portal_base_url, admin_status")
      .eq("id", row.workspace_id)
      .maybeSingle(),
  ]);
  if (!client || !ws) return null;
  // Etapa 22 — empresa suspensa administrativamente não mantém o portal público ativo.
  if (String((ws as Record<string, unknown>)["admin_status"] ?? "active") === "suspended") {
    return null;
  }

  await admin
    .from("cf_client_portal_tokens")
    .update({ last_used_at: new Date().toISOString(), use_count: Number(row.use_count ?? 0) + 1 })
    .eq("id", row.id);
  await admin.from("cf_client_portal_access_logs").insert({
    workspace_id: row.workspace_id,
    client_id: row.client_id,
    token_id: row.id,
    action: action.slice(0, 40),
  });

  return {
    tokenId: String(row.id),
    workspaceId: String(row.workspace_id),
    clientId: String(row.client_id),
    workspace: ws as Record<string, unknown>,
    client: client as Record<string, unknown>,
  };
}
