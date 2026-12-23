import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";

/**
 * Etapa 35 — Histórico de atividades da empresa.
 * Registra autor, data, ação e entidade relacionada. Nunca grava segredos, tokens,
 * documentos completos ou credenciais: apenas metadados operacionais.
 */

export type ActivityAction =
  | "client_created"
  | "client_updated"
  | "client_deleted"
  | "charge_created"
  | "charge_updated"
  | "charge_cancelled"
  | "charge_deleted"
  | "payment_confirmed"
  | "contract_created"
  | "contract_updated"
  | "contract_approved"
  | "permission_changed"
  | "member_invited"
  | "member_removed"
  | "onboarding_updated"
  | "integration_updated";

const ACTION_LABEL: Record<string, string> = {
  client_created: "Cliente criado",
  client_updated: "Cliente editado",
  client_deleted: "Cliente excluído",
  charge_created: "Cobrança criada",
  charge_updated: "Cobrança alterada",
  charge_cancelled: "Cobrança cancelada",
  charge_deleted: "Cobrança excluída",
  payment_confirmed: "Pagamento confirmado",
  contract_created: "Contrato criado",
  contract_updated: "Contrato alterado",
  contract_approved: "Contrato aprovado",
  permission_changed: "Permissões alteradas",
  member_invited: "Convite enviado",
  member_removed: "Membro removido",
  onboarding_updated: "Configuração inicial atualizada",
  integration_updated: "Integração atualizada",
};

export function activityActionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action;
}

/** Remove qualquer chave potencialmente sensível antes de persistir metadados. */
function sanitizeMetadata(input: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!input) return {};
  const blocked = /(token|secret|password|senha|key|cipher|cpf|cnpj|authorization|bearer)/i;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (blocked.test(k)) continue;
    if (v === null || ["string", "number", "boolean"].includes(typeof v)) {
      out[k] = typeof v === "string" ? v.slice(0, 200) : v;
    }
  }
  return out;
}

/** Registro resiliente: falha ao gravar histórico nunca interrompe a operação principal. */
export async function recordActivity(
  admin: SupabaseClient,
  input: {
    workspaceId: string;
    actorUserId?: string | null;
    actorName?: string;
    actorEmail?: string;
    action: ActivityAction | string;
    entityType?: string;
    entityId?: string;
    entityLabel?: string;
    summary?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await admin.from("cf_activity_log").insert({
      workspace_id: input.workspaceId,
      actor_user_id: input.actorUserId ?? null,
      actor_name: String(input.actorName ?? "").slice(0, 120),
      actor_email: String(input.actorEmail ?? "").slice(0, 160),
      action: String(input.action).slice(0, 80),
      entity_type: String(input.entityType ?? "").slice(0, 60),
      entity_id: String(input.entityId ?? "").slice(0, 120),
      entity_label: String(input.entityLabel ?? "").slice(0, 160),
      summary: String(input.summary ?? "").slice(0, 400),
      metadata: sanitizeMetadata(input.metadata),
    });
  } catch {
    // Histórico best-effort.
  }
}

export async function handleActivity(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url } = ctx;
  if (req.method !== "GET") throw new ResponseError("Método não permitido.", 405);

  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 60) || 60));
  const entityType = (url.searchParams.get("entity_type") ?? "").trim().slice(0, 60);
  const actionFilter = (url.searchParams.get("action") ?? "").trim().slice(0, 80);
  const search = (url.searchParams.get("search") ?? "").trim().replace(/[,%()]/g, " ").slice(0, 80);

  let query = admin
    .from("cf_activity_log")
    .select("id, actor_name, actor_email, action, entity_type, entity_id, entity_label, summary, metadata, created_at")
    .eq("workspace_id", auth.workspaceId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (entityType) query = query.eq("entity_type", entityType);
  if (actionFilter) query = query.eq("action", actionFilter);
  if (search) {
    query = query.or(
      `summary.ilike.%${search}%,entity_label.ilike.%${search}%,actor_name.ilike.%${search}%`,
    );
  }

  const { data, error } = await query;
  if (error) throw new ResponseError("Não foi possível carregar o histórico de atividades.", 500);

  const items = ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    ...row,
    action_label: activityActionLabel(String(row["action"] ?? "")),
  }));
  return jsonResponse(req, { data: { items }, error: null });
}
