import { z } from "zod";
import { requireGlobalAdmin } from "./admin-access.server";
import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { ResponseError } from "./supabase.server";
import {
  evolutionForm,
  evolutionControl,
  safeEvolutionConfig,
  safeEvolutionUrl,
} from "./evolution-control.server";
import { sealIntegration, openIntegration } from "./integration-secrets.server";
const idSchema = z.string().uuid();
const planSchema = z.object({
  name: z.string().trim().min(2).max(80),
  monthly_price_cents: z.number().int().nonnegative(),
  member_limit: z.number().int().nonnegative().nullable(),
  client_limit: z.number().int().nonnegative().nullable(),
  monthly_message_limit: z.number().int().nonnegative().nullable(),
});
const subscriptionSchema = z.object({
  workspace_id: idSchema,
  plan_id: idSchema,
  status: z.enum(["active", "trial", "paused", "cancelled"]),
});
const settingsSchema = z.object({
  support_email: z.union([z.email(), z.literal("")]),
  platform_notice: z.string().max(1000),
});
function check(error: unknown) {
  if (error) throw new ResponseError("Não foi possível salvar ou consultar os dados.", 500);
}
export async function handleRequest(req: Request) {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  try {
    const { client, admin, userId } = await requireGlobalAdmin(req);
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "overview";
    if (action === "access" && req.method === "GET")
      return jsonResponse(req, { data: { global_admin: true }, error: null });
    if (action === "overview" && req.method === "GET") {
      const { data, error } = await client.rpc("cf_admin_overview");
      check(error);
      return jsonResponse(req, { data, error: null });
    }
    const page = Math.max(1, Math.min(100000, Number(url.searchParams.get("page")) || 1));
    if (
      req.method === "GET" &&
      ["companies", "users", "plans", "subscriptions", "audit"].includes(action)
    ) {
      const tables: Record<string, string> = {
        companies: "cf_workspaces",
        users: "profiles",
        plans: "cf_platform_plans",
        subscriptions: "cf_workspace_subscriptions",
        audit: "cf_platform_audit_logs",
      };
      const columns: Record<string, string> = {
        companies: "id,name,slug,email,created_at",
        users: "id,display_name,created_at,cf_workspace_members(workspace_id,role)",
        plans:
          "id,name,monthly_price_cents,member_limit,client_limit,monthly_message_limit,active,created_at",
        subscriptions: "id,workspace_id,plan_id,status,starts_at,ends_at,updated_at",
        audit: "id,actor_user_id,action,details,created_at",
      };
      const { data, error, count } = await client
        .from(tables[action])
        .select(columns[action], { count: "exact" })
        .order("id")
        .range((page - 1) * 25, page * 25 - 1);
      check(error);
      let items = (data ?? []) as unknown as Record<string, unknown>[];
      if (action === "users" && items.length) {
        const roles = await client
          .from("user_roles")
          .select("user_id,role")
          .in(
            "user_id",
            items.map((row: Record<string, unknown>) => row.id),
          );
        check(roles.error);
        items = items.map((row: Record<string, unknown>) => ({
          ...row,
          global_role: roles.data?.some((r) => r.user_id === row.id && r.role === "global_admin")
            ? "Administrador global"
            : "Sem privilégios globais",
        }));
      }
      return jsonResponse(req, { data: { items, total: count ?? 0, page }, error: null });
    }
    if (req.method === "POST" && action === "plans") {
      const body = planSchema.parse(await req.json());
      const { error } = await client.from("cf_platform_plans").insert(body);
      check(error);
      return jsonResponse(req, { data: { saved: true }, error: null });
    }
    if (req.method === "PUT" && action === "subscriptions") {
      const body = subscriptionSchema.parse(await req.json());
      const { error } = await client
        .from("cf_workspace_subscriptions")
        .upsert({ ...body, updated_at: new Date().toISOString() }, { onConflict: "workspace_id" });
      check(error);
      return jsonResponse(req, { data: { saved: true }, error: null });
    }
    if (action === "settings") {
      if (req.method === "GET") {
        const { data, error } = await client
          .from("cf_platform_settings")
          .select("support_email,platform_notice")
          .eq("id", "general")
          .maybeSingle();
        check(error);
        return jsonResponse(req, {
          data: data ?? { support_email: "", platform_notice: "" },
          error: null,
        });
      }
      if (req.method === "PUT") {
        const body = settingsSchema.parse(await req.json());
        const { error } = await client
          .from("cf_platform_settings")
          .upsert({ id: "general", ...body, updated_at: new Date().toISOString() });
        check(error);
        return jsonResponse(req, { data: { saved: true }, error: null });
      }
    }
    const workspaceId = url.searchParams.get("workspace_id");
    if (workspaceId) {
      idSchema.parse(workspaceId);
      const { data, error } = await client
        .from("cf_workspaces")
        .select("id")
        .eq("id", workspaceId)
        .maybeSingle();
      check(error);
      if (!data) throw new ResponseError("Empresa não encontrada.", 404);
    }
    if (action === "usage" && req.method === "GET") {
      if (!workspaceId) throw new ResponseError("Selecione uma empresa.", 400);
      const { data, error } = await client.rpc("cf_admin_company_usage", { company: workspaceId });
      check(error);
      const subscription = await client
        .from("cf_workspace_subscriptions")
        .select(
          "status,ends_at,cf_platform_plans(name,member_limit,client_limit,monthly_message_limit)",
        )
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      check(subscription.error);
      return jsonResponse(req, { data: { ...data, subscription: subscription.data }, error: null });
    }
    if (action === "configure_webhook" && req.method === "POST") {
      if (!workspaceId)
        throw new ResponseError("O webhook pertence a uma empresa. Selecione a empresa.", 400);
      const { installEvolutionWebhook } = await import("./evolution-webhook-setup.server");
      const data = await installEvolutionWebhook(admin, workspaceId);
      const log = await admin
        .from("cf_platform_audit_logs")
        .insert({
          actor_user_id: userId,
          action: "evolution.webhook_configured",
          details: { workspace_id: workspaceId },
        });
      check(log.error);
      return jsonResponse(req, { data, error: null });
    }
    if (["evolution", "verify", "status", "disconnect", "qr"].includes(action)) {
      const table = workspaceId ? "cf_evolution_config" : "cf_platform_evolution_config";
      const field = workspaceId ? "workspace_id" : "id";
      const target = workspaceId ?? "global";
      const { data: existing, error } = await admin
        .from(table)
        .select("*")
        .eq(field, target)
        .maybeSingle();
      check(error);
      if (req.method === "GET" && action === "evolution")
        return jsonResponse(req, { data: safeEvolutionConfig(existing), error: null });
      if (req.method === "PUT" && action === "evolution") {
        const body = evolutionForm.parse(await req.json());
        const base = body.base_url ? safeEvolutionUrl(body.base_url) : "";
        if (body.webhook_url) safeEvolutionUrl(body.webhook_url);
        if (body.revision !== Number(existing?.revision ?? 0))
          throw new ResponseError("A configuração mudou. Atualize a página antes de salvar.", 409);
        const values = {
          [field]: target,
          base_url: base,
          selected_instance: body.selected_instance,
          webhook_url: body.webhook_url,
          api_key_ciphertext: body.api_key
            ? await sealIntegration(body.api_key)
            : (existing?.api_key_ciphertext ?? ""),
          auth_token_ciphertext: body.auth_token
            ? await sealIntegration(body.auth_token)
            : (existing?.auth_token_ciphertext ?? ""),
          connection_status: base && body.selected_instance ? "not_verified" : "not_configured",
          last_checked_at: null,
          last_error: null,
          revision: body.revision + 1,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        };
        if (existing) {
          const result = await admin
            .from(table)
            .update(values)
            .eq(field, target)
            .eq("revision", body.revision)
            .select("id");
          check(result.error);
          if (!result.data?.length)
            throw new ResponseError("A configuração mudou. Atualize antes de salvar.", 409);
        } else {
          const result = await admin.from(table).insert(values);
          check(result.error);
        }
        return jsonResponse(req, { data: safeEvolutionConfig(values), error: null });
      }
      if (req.method === "POST" && action !== "evolution") {
        if (!existing) throw new ResponseError("Salve a configuração antes de verificar.", 400);
        const version = existing.api_version;
        if (version !== "2")
          throw new ResponseError("Versão não suportada. Confirme a Evolution API 2.x.", 400);
        const revision = Number(existing.revision ?? 0);
        let outcome: { state: string; qr_code: string | null };
        let failure: ResponseError | null = null;
        try {
          const credential = await openIntegration(
            String(existing.auth_token_ciphertext || existing.api_key_ciphertext || ""),
          );
          outcome = await evolutionControl(
            existing.base_url,
            existing.selected_instance,
            credential,
            action,
          );
        } catch (err) {
          failure =
            err instanceof ResponseError
              ? err
              : new ResponseError(
                  "Não foi possível conectar à Evolution API. Verifique o servidor e as credenciais.",
                  502,
                );
          outcome = { state: "error", qr_code: null };
        }
        const result = await admin
          .from(table)
          .update({
            connection_status: outcome.state,
            last_error: failure?.message ?? null,
            last_checked_at: new Date().toISOString(),
            updated_by: userId,
            revision: revision + 1,
            updated_at: new Date().toISOString(),
          })
          .eq(field, target)
          .eq("revision", revision)
          .select("id");
        check(result.error);
        if (!result.data?.length)
          throw new ResponseError(
            "A configuração mudou durante a verificação. Atualize o status.",
            409,
          );
        if (failure) throw failure;
        return jsonResponse(req, { data: outcome, error: null });
      }
    }
    throw new ResponseError("Operação administrativa inválida.", 400);
  } catch (err) {
    const status =
      err instanceof ResponseError ? err.status : err instanceof z.ZodError ? 400 : 500;
    return jsonResponse(
      req,
      {
        data: null,
        error:
          err instanceof ResponseError
            ? err.message
            : err instanceof z.ZodError
              ? "Confira os campos informados."
              : "Não foi possível concluir a operação administrativa.",
      },
      status,
    );
  }
}
