import { z } from "zod";
import { requireGlobalAdmin } from "./admin-access.server";
import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { ResponseError } from "./supabase.server";
import { evolutionForm, safeEvolutionConfig } from "./evolution-control.server";
import {
  saveEvolutionConfiguration,
  controlEvolutionConfiguration,
} from "./evolution-config.server";
const idSchema = z.string().uuid();
const planSchema = z.object({
  name: z.string().trim().min(2).max(80),
  monthly_price_cents: z.number().int().nonnegative(),
  member_limit: z.number().int().nonnegative().nullable(),
  client_limit: z.number().int().nonnegative().nullable(),
  monthly_message_limit: z.number().int().nonnegative().nullable(),
  charge_limit: z.number().int().nonnegative().nullable().optional(),
  billing_type: z.enum(["trial", "monthly", "lifetime"]).optional(),
  trial_days: z.number().int().nonnegative().optional(),
  is_unlimited: z.boolean().optional(),
  active: z.boolean().optional(),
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
      ["companies", "users", "plans", "subscriptions", "payments", "audit"].includes(action)
    ) {
      const tables: Record<string, string> = {
        companies: "cf_workspaces",
        users: "profiles",
        plans: "cf_platform_plans",
        subscriptions: "cf_workspace_subscriptions",
        payments: "cf_subscription_payments",
        audit: "cf_platform_audit_logs",
      };
      const columns: Record<string, string> = {
        companies: "id,name,slug,email,created_at",
        users: "id,display_name,created_at,cf_workspace_members(workspace_id,role)",
        plans:
          "id,name,slug,monthly_price_cents,billing_type,member_limit,client_limit,charge_limit,monthly_message_limit,trial_days,is_unlimited,active,created_at",
        subscriptions:
          "id,workspace_id,plan_id,status,billing_type,price_cents,starts_at,ends_at,next_due_at,updated_at",
        payments:
          "id,workspace_id,plan_slug,plan_name,billing_type,amount_cents,status,mp_payment_id,mp_status_detail,payer_email,created_at,paid_at",
        audit: "id,actor_user_id,action,details,created_at",
      };
      // Auditoria Etapa 5: listagens globais usam o cliente de serviço após validação de global_admin,
      // pois as policies de RLS de cf_workspaces/profiles restringem o usuário à própria empresa.
      const { data, error, count } = await admin
        .from(tables[action])
        .select(columns[action], { count: "exact" })
        .order("id")
        .range((page - 1) * 25, page * 25 - 1);
      check(error);
      let items = (data ?? []) as unknown as Record<string, unknown>[];
      if (action === "users" && items.length) {
        const roles = await admin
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
    if (req.method === "PUT" && action === "plans") {
      const planId = idSchema.parse(url.searchParams.get("id") ?? "");
      const body = planSchema.partial().parse(await req.json());
      const { error } = await client.from("cf_platform_plans").update(body).eq("id", planId);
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
    if (action === "support" && req.method === "GET") {
      // Auditoria Etapa 5: a Central Administrativa precisa ver solicitações de TODAS as empresas.
      // A RLS de cf_support_requests restringe o usuário à própria empresa, então usamos o cliente
      // de serviço após a validação de global_admin feita em requireGlobalAdmin.
      const { data, error } = await admin
        .from("cf_support_requests")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      check(error);
      const ids = (data ?? []).map((r) => String(r.id));
      let replies: Record<string, unknown>[] = [];
      if (ids.length) {
        const res = await admin
          .from("cf_support_replies")
          .select("*")
          .in("request_id", ids)
          .order("created_at", { ascending: true });
        check(res.error);
        replies = (res.data ?? []) as Record<string, unknown>[];
      }
      return jsonResponse(req, { data: { requests: data ?? [], replies }, error: null });
    }
    if (action === "support-reply" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const requestId = idSchema.parse(String(body.request_id ?? ""));
      const message = String(body.message ?? "")
        .trim()
        .slice(0, 4000);
      const statusAfter = ["received", "in_review", "answered", "completed"].includes(
        String(body.status),
      )
        ? String(body.status)
        : "answered";
      if (message.length < 2) throw new ResponseError("Informe a resposta.", 400);
      const { data: request, error: reqErr } = await client
        .from("cf_support_requests")
        .select("id, workspace_id, requester_email, protocol, subject")
        .eq("id", requestId)
        .maybeSingle();
      check(reqErr);
      if (!request) throw new ResponseError("Solicitação não encontrada.", 404);
      const { error: replyErr } = await client.from("cf_support_replies").insert({
        request_id: requestId,
        workspace_id: request.workspace_id,
        author_user_id: userId,
        author_name: "Equipe Connect Finance",
        message,
        status_after: statusAfter,
      });
      check(replyErr);
      const { error: updErr } = await client
        .from("cf_support_requests")
        .update({ status: statusAfter, updated_at: new Date().toISOString() })
        .eq("id", requestId);
      check(updErr);
      let emailNotified = false;
      let emailError = "";
      if (request.requester_email) {
        const { sendSupportEmail } = await import("./support.server");
        const result = await sendSupportEmail({
          to: String(request.requester_email),
          subject: `[${request.protocol}] Resposta à sua solicitação — ${request.subject}`,
          text: message,
        });
        emailNotified = result.sent;
        emailError = result.sent ? "" : result.error ?? "Falha no envio.";
      }
      return jsonResponse(req, { data: { saved: true, email_notified: emailNotified, email_error: emailError }, error: null });
    }
    const workspaceId = url.searchParams.get("workspace_id");
    if (workspaceId) {
      idSchema.parse(workspaceId);
      // Auditoria Etapa 5: validação da empresa com cliente de serviço (RLS restringe o usuário à própria empresa).
      const { data, error } = await admin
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
          "status,ends_at,billing_type,price_cents,next_due_at,cf_platform_plans(name,slug,member_limit,client_limit,charge_limit,monthly_message_limit,billing_type)",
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
      const log = await admin.from("cf_platform_audit_logs").insert({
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
        const saved = await saveEvolutionConfiguration(admin, workspaceId, userId, existing, body);
        return jsonResponse(req, { data: safeEvolutionConfig(saved), error: null });
      }
      if (req.method === "POST" && action !== "evolution") {
        const outcome = await controlEvolutionConfiguration(
          admin,
          workspaceId,
          userId,
          existing,
          action,
        );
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
