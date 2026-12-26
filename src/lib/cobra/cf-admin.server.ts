import { z } from "zod";
import { resolveAdminAccess } from "./admin-access.server";
import {
  BASIC_ADMIN_SECTIONS,
  FULL_ACCESS_REQUIRED_MESSAGE,
  canRunAdminAction,
} from "@/lib/adminTiers";
import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { ResponseError } from "./supabase.server";
import { evolutionForm, safeEvolutionConfig } from "./evolution-control.server";
import { EMAIL_TEMPLATE_DEFS } from "./comm/templates";
import { DEFAULT_TEMPLATES, validateTemplateContent } from "./templates.server";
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
    const access = await resolveAdminAccess(req);
    const { client, admin, userId, tier } = access;
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "overview";
    if (action === "access" && req.method === "GET")
      return jsonResponse(req, {
        data: {
          global_admin: access.isGlobalAdmin,
          admin_tier: tier,
          white_label_active: access.whiteLabelActive,
          allowed_sections: tier === "full" ? "all" : BASIC_ADMIN_SECTIONS,
        },
        error: null,
      });
    if (["companies", "settings", "ops-alert"].includes(action) && !access.isGlobalAdmin) {
      throw new ResponseError("Acesso exclusivo do administrador global.", 403);
    }
    // Etapa 77 — contas sem White Label ativo ficam restritas à configuração básica da plataforma.
    if (!canRunAdminAction(tier, action)) {
      throw new ResponseError(FULL_ACCESS_REQUIRED_MESSAGE, 403);
    }
    if (action === "overview" && req.method === "GET") {
      // Etapa 77 — o nível de acesso já foi validado acima; o cliente de serviço garante leitura
      // dos indicadores também para contas de acesso básico.
      const { data, error } = await admin.rpc("cf_admin_overview");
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
        const { data, error } = await admin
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
        const { error } = await admin
          .from("cf_platform_settings")
          .upsert({ id: "general", ...body, updated_at: new Date().toISOString() });
        check(error);
        return jsonResponse(req, { data: { saved: true }, error: null });
      }
    }
    if (action === "commercial" && req.method === "GET") {
      const { loadCommercialSettings } = await import("./commercial.server");
      const [settings, coupons, campaigns, redemptions, referrals, benefits, subs, purchases, payments] =
        await Promise.all([
          loadCommercialSettings(admin),
          admin.from("cf_coupons").select("*").order("created_at", { ascending: false }).limit(200),
          admin.from("cf_coupon_campaigns").select("*").order("created_at", { ascending: false }).limit(100),
          admin
            .from("cf_coupon_redemptions")
            .select("id, coupon_code, workspace_id, payer_email, original_amount_cents, discount_cents, final_amount_cents, status, created_at")
            .order("created_at", { ascending: false })
            .limit(200),
          admin
            .from("cf_referrals")
            .select("id, referrer_workspace_id, referral_code, referred_email, status, fraud_flag, converted_at, created_at")
            .order("created_at", { ascending: false })
            .limit(200),
          admin
            .from("cf_referral_benefits")
            .select("id, workspace_id, kind, amount_cents, days, status, note, created_at")
            .order("created_at", { ascending: false })
            .limit(200),
          admin.from("cf_workspace_subscriptions").select("status, plan_id, price_cents, billing_type, cf_platform_plans(slug, name)"),
          admin.from("cf_plan_purchases").select("status, amount_cents, discount_cents, created_at"),
          admin.from("cf_subscription_payments").select("status, amount_cents, discount_cents, created_at"),
        ]);
      check(coupons.error);
      check(campaigns.error);
      check(redemptions.error);
      check(referrals.error);
      check(benefits.error);
      check(subs.error);
      check(purchases.error);
      check(payments.error);
      const { count: companies } = await admin
        .from("cf_workspaces")
        .select("id", { count: "exact", head: true });
      const subRows = (subs.data ?? []) as Array<Record<string, unknown>>;
      const distribution: Record<string, number> = {};
      for (const row of subRows) {
        const plan = row.cf_platform_plans as { slug?: string; name?: string } | null;
        const key = String(plan?.name ?? plan?.slug ?? "Sem plano");
        distribution[key] = (distribution[key] ?? 0) + 1;
      }
      const approvedPayments = (payments.data ?? []).filter((p) => p.status === "approved");
      const approvedPurchases = (purchases.data ?? []).filter((p) => p.status === "approved");
      const platformRevenueCents =
        approvedPayments.reduce((acc, p) => acc + Number(p.amount_cents ?? 0), 0) +
        approvedPurchases.reduce((acc, p) => acc + Number(p.amount_cents ?? 0), 0);
      const failedPayments =
        (payments.data ?? []).filter((p) => p.status === "rejected").length +
        (purchases.data ?? []).filter((p) => p.status === "rejected").length;
      const referralRows = (referrals.data ?? []) as Array<Record<string, unknown>>;
      const convertedReferrals = referralRows.filter((r) => r.status === "converted").length;
      const redemptionRows = (redemptions.data ?? []) as Array<Record<string, unknown>>;
      return jsonResponse(req, {
        data: {
          settings,
          coupons: coupons.data ?? [],
          campaigns: campaigns.data ?? [],
          redemptions: redemptionRows,
          referrals: referralRows,
          benefits: benefits.data ?? [],
          metrics: {
            companies: companies ?? 0,
            active_subscriptions: subRows.filter((r) => r.status === "active").length,
            trial_subscriptions: subRows.filter((r) => r.status === "trial").length,
            cancelled_subscriptions: subRows.filter((r) => r.status === "cancelled").length,
            plan_distribution: distribution,
            platform_revenue_cents: platformRevenueCents,
            failed_payments: failedPayments,
            referrals_total: referralRows.length,
            referrals_converted: convertedReferrals,
            referral_conversion_pct: referralRows.length
              ? Math.round((convertedReferrals / referralRows.length) * 100)
              : 0,
            coupons_total: (coupons.data ?? []).length,
            coupon_redemptions: redemptionRows.filter((r) => r.status !== "cancelled").length,
            coupon_discount_cents: redemptionRows
              .filter((r) => r.status !== "cancelled")
              .reduce((acc, r) => acc + Number(r.discount_cents ?? 0), 0),
          },
          note: "Receita da plataforma (assinaturas do Connect Finance) — separada da receita operacional das empresas clientes.",
        },
        error: null,
      });
    }
    if (action === "commercial-settings" && req.method === "PUT") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const { error } = await admin.from("cf_platform_commercial_settings").upsert({
        id: "commercial",
        referral_program_enabled: Boolean(body.referral_program_enabled),
        referral_commission_pct: Math.max(0, Math.min(100, Number(body.referral_commission_pct) || 0)),
        referral_benefit_days: Math.max(0, Math.floor(Number(body.referral_benefit_days) || 0)),
        referral_benefit_cents: Math.max(0, Math.floor(Number(body.referral_benefit_cents) || 0)),
        referral_rules: String(body.referral_rules ?? "").slice(0, 2000),
        coupons_enabled: Boolean(body.coupons_enabled),
        updated_by: userId,
        updated_at: new Date().toISOString(),
      });
      check(error);
      await admin.from("cf_platform_audit_logs").insert({
        actor_user_id: userId,
        action: "commercial.settings_updated",
        details: {
          referral_program_enabled: Boolean(body.referral_program_enabled),
          coupons_enabled: Boolean(body.coupons_enabled),
        },
      });
      return jsonResponse(req, { data: { saved: true }, error: null });
    }
    if (action === "coupons" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const { normalizeCode } = await import("./commercial.server");
      const code = normalizeCode(body.code);
      if (code.length < 3) throw new ResponseError("Informe um código de cupom com pelo menos 3 caracteres.", 400);
      const discountType = body.discount_type === "fixed" ? "fixed" : "percent";
      const discountValue = Math.max(0, Math.floor(Number(body.discount_value) || 0));
      if (discountType === "percent" && discountValue > 100) {
        throw new ResponseError("O desconto percentual não pode passar de 100%.", 400);
      }
      const { error } = await admin.from("cf_coupons").insert({
        code,
        description: String(body.description ?? "").slice(0, 300),
        discount_type: discountType,
        discount_value: discountValue,
        plan_slugs: Array.isArray(body.plan_slugs) ? body.plan_slugs.map(String) : [],
        billing_types: Array.isArray(body.billing_types) ? body.billing_types.map(String) : [],
        max_uses: Math.max(0, Math.floor(Number(body.max_uses) || 0)),
        max_uses_per_workspace: Math.max(1, Math.floor(Number(body.max_uses_per_workspace) || 1)),
        valid_from: body.valid_from ? String(body.valid_from) : null,
        valid_until: body.valid_until ? String(body.valid_until) : null,
        campaign_id: body.campaign_id ? String(body.campaign_id) : null,
        is_active: body.is_active !== false,
        created_by: userId,
      });
      check(error);
      return jsonResponse(req, { data: { saved: true, code }, error: null });
    }
    if (action === "coupons-toggle" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const couponId = idSchema.parse(String(body.coupon_id ?? ""));
      const { error } = await admin
        .from("cf_coupons")
        .update({ is_active: Boolean(body.is_active), updated_at: new Date().toISOString() })
        .eq("id", couponId);
      check(error);
      return jsonResponse(req, { data: { saved: true }, error: null });
    }
    if (action === "campaigns" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const name = String(body.name ?? "").trim().slice(0, 120);
      if (name.length < 2) throw new ResponseError("Informe o nome da campanha.", 400);
      const { error } = await admin.from("cf_coupon_campaigns").insert({
        name,
        description: String(body.description ?? "").slice(0, 500),
        starts_at: body.starts_at ? String(body.starts_at) : null,
        ends_at: body.ends_at ? String(body.ends_at) : null,
        is_active: body.is_active !== false,
        created_by: userId,
      });
      check(error);
      return jsonResponse(req, { data: { saved: true }, error: null });
    }
    if (action === "referral-benefit" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const benefitId = idSchema.parse(String(body.benefit_id ?? ""));
      const status = ["approved", "applied", "cancelled"].includes(String(body.status))
        ? String(body.status)
        : "approved";
      const { error } = await admin
        .from("cf_referral_benefits")
        .update({
          status,
          applied_at: status === "applied" ? new Date().toISOString() : null,
        })
        .eq("id", benefitId);
      check(error);
      await admin.from("cf_platform_audit_logs").insert({
        actor_user_id: userId,
        action: "referral.benefit_" + status,
        details: { benefit_id: benefitId },
      });
      return jsonResponse(req, { data: { saved: true }, error: null });
    }
    if (action === "ops" || action === "ops-alert") {
      const { handleAdminOps } = await import("./advanced/admin-ops.server");
      return await handleAdminOps(admin, req, url, userId);
    }
    // Etapa 49 — Central de campanhas, descontos e programa de indicação (somente administrador global).
    if (
      action.startsWith("campaigns-") ||
      action.startsWith("referral-") ||
      action.startsWith("promo-notices-")
    ) {
      const { handleAdminCampaigns } = await import("./advanced/admin-campaigns.server");
      return await handleAdminCampaigns(admin, req, url, userId);
    }
    // Etapa 41 — Consumo centralizado de Inteligência Artificial (somente administrador global).
    if (action.startsWith("central-ai-usage")) {
      const { handleAdminAi } = await import("./advanced/admin-ai.server");
      return await handleAdminAi(admin, req, url, userId);
    }
    // Etapa 45 — Backup, integridade e recuperação (somente administrador global).
    if (action.startsWith("central-backup")) {
      const { handleAdminBackup } = await import("./advanced/backup-recovery.server");
      return await handleAdminBackup(admin, req, url, userId);
    }
    // Etapa 36 — Central de saúde das integrações (visão global da plataforma).
    if (action.startsWith("central-health")) {
      const { handleAdminHealth } = await import("./advanced/admin-health.server");
      return await handleAdminHealth(admin, req, url, userId);
    }
    if (action === "seo" && req.method === "GET") {
      const { handleAdminSeo } = await import("./advanced/admin-seo.server");
      return await handleAdminSeo(admin, req);
    }
    // Etapa 46 — Testes funcionais completos (somente administrador global).
    if (action.startsWith("central-functional")) {
      const { handleAdminFunctional } = await import("./advanced/functional-tests.server");
      return await handleAdminFunctional(admin, req, url, userId);
    }
    // Etapa 39 — Validação de produção e testes controlados.
    if (action.startsWith("central-validation")) {
      const { handleAdminValidation } = await import("./advanced/admin-validation.server");
      return await handleAdminValidation(admin, req, url, userId);
    }
    // Etapa 40 — Diagnóstico da versão publicada (somente leitura).
    if (action === "central-diagnostics" || action === "central-diagnostics-history") {
      const { handleAdminDiagnostics } = await import("./advanced/admin-diagnostics.server");
      return await handleAdminDiagnostics(admin, req, url, userId);
    }
    // Etapa 31 — Prontidão para publicação (checklist de go-live e verificações automáticas).
    if (action === "central-launch" || action === "central-launch-check") {
      const { handleAdminLaunch } = await import("./advanced/admin-launch.server");
      return await handleAdminLaunch(admin, req, url, userId);
    }
    // Etapa 60 — Relatório objetivo de prontidão para produção (evidências reais).
    if (action === "central-readiness" || action === "central-readiness-run") {
      const { handleAdminReadiness } = await import("./advanced/production-readiness.server");
      return await handleAdminReadiness(admin, req, url, userId);
    }
    // Etapa 71 — Auditoria final consolidada (evidências reais do banco + prontidão + validação).
    if (action.startsWith("central-final-audit")) {
      const { handleAdminFinalAudit } = await import("./advanced/final-audit.server");
      return await handleAdminFinalAudit(admin, req, url, userId);
    }
    // Etapa 70 — Gestão de usuários e planos pelo administrador global.
    if (
      action === "central-users-list" ||
      action === "central-create-user" ||
      action === "central-user-update"
    ) {
      const { handleAdminUsers } = await import("./advanced/admin-users.server");
      return await handleAdminUsers(admin, req, url, userId);
    }
    // Etapa 33 — Matriz de planos, recursos e permissões (Central de Planos e Permissões).
    if (action.startsWith("central-features")) {
      const { handleAdminFeatures } = await import("./advanced/admin-features.server");
      return await handleAdminFeatures(admin, req, url, userId);
    }
    // Fase 16 — Central Administrativa avançada (dashboard global, empresas, assinaturas, financeiro, white label, operações).
    if (action.startsWith("central-")) {
      const { handleAdminCentral } = await import("./advanced/admin-central.server");
      return await handleAdminCentral(admin, req, url, userId);
    }
    // Fase 14 — parceiros, revendedores, carteira, domínios e comissões (visão global).
    if (action.startsWith("partner")) {
      const { handleAdminPartners } = await import("./advanced/admin-partners.server");
      return await handleAdminPartners(admin, req, url, userId);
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
    // ── Fase 55 — Modelos de mensagens de envio (visão e edição pela administração) ──
    if (action === "message-templates" && req.method === "GET") {
      const { data: platformRows, error: platformErr } = await admin
        .from("cf_platform_message_templates")
        .select("scope, template_key, channel, name, subject, body, is_active, updated_at");
      check(platformErr);
      const overrides = new Map<string, Record<string, unknown>>();
      for (const row of (platformRows ?? []) as Array<Record<string, unknown>>) {
        overrides.set(`${row["scope"]}:${row["template_key"]}:${row["channel"]}`, row);
      }
      const collection = DEFAULT_TEMPLATES.map((def) => {
        const ov = overrides.get(`collection:${def.key}:whatsapp`);
        return {
          scope: "collection",
          template_key: def.key,
          channel: "whatsapp",
          name: def.name,
          event_type: def.eventType,
          is_collection: def.isCollection,
          subject: "",
          body: String(ov?.["body"] ?? def.content),
          default_body: def.content,
          is_active: ov ? ov["is_active"] !== false : true,
          customized: Boolean(ov),
          updated_at: ov?.["updated_at"] ?? null,
        };
      });
      const comm = EMAIL_TEMPLATE_DEFS.map((def) => {
        const ov = overrides.get(`comm:${def.key}:email`);
        return {
          scope: "comm",
          template_key: def.key,
          channel: "email",
          name: def.name,
          subject: String(ov?.["subject"] ?? def.subject),
          default_subject: def.subject,
          body: String(ov?.["body"] ?? def.text),
          default_body: def.text,
          is_active: ov ? ov["is_active"] !== false : true,
          customized: Boolean(ov),
          updated_at: ov?.["updated_at"] ?? null,
        };
      });
      return jsonResponse(req, { data: { collection, comm }, error: null });
    }
    if (action === "message-templates" && req.method === "PUT") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const scope = String(body["scope"] ?? "comm");
      const templateKey = String(body["template_key"] ?? "").trim();
      const channel = String(body["channel"] ?? (scope === "collection" ? "whatsapp" : "email"));
      const text = String(body["body"] ?? "");
      const subject = String(body["subject"] ?? "");
      const isActive = body["is_active"] !== false;
      if (scope === "collection") {
        const def = DEFAULT_TEMPLATES.find((t) => t.key === templateKey);
        if (!def) throw new ResponseError("Modelo inválido.", 400);
        const validation = validateTemplateContent(text, def.isCollection);
        if (validation) throw new ResponseError(validation, 400);
      } else if (scope === "comm") {
        if (!EMAIL_TEMPLATE_DEFS.some((t) => t.key === templateKey)) {
          throw new ResponseError("Modelo inválido.", 400);
        }
        if (text.trim().length < 10) throw new ResponseError("O conteúdo do modelo é muito curto.", 400);
      } else {
        throw new ResponseError("Escopo inválido.", 400);
      }
      const { error } = await admin.from("cf_platform_message_templates").upsert(
        {
          scope,
          template_key: templateKey,
          channel,
          name: String(body["name"] ?? templateKey),
          subject,
          body: text,
          is_active: isActive,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "scope,template_key,channel" },
      );
      check(error);
      await admin.from("cf_platform_audit_logs").insert({
        actor_user_id: userId,
        action: "message_template.updated",
        details: { scope, template_key: templateKey, channel, is_active: isActive },
      });
      return jsonResponse(req, { data: { saved: true }, error: null });
    }
    if (action === "message-templates-reset" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const scope = String(body["scope"] ?? "comm");
      const templateKey = String(body["template_key"] ?? "").trim();
      const channel = String(body["channel"] ?? (scope === "collection" ? "whatsapp" : "email"));
      const { error } = await admin
        .from("cf_platform_message_templates")
        .delete()
        .eq("scope", scope)
        .eq("template_key", templateKey)
        .eq("channel", channel);
      check(error);
      await admin.from("cf_platform_audit_logs").insert({
        actor_user_id: userId,
        action: "message_template.reset",
        details: { scope, template_key: templateKey, channel },
      });
      return jsonResponse(req, { data: { restored: true }, error: null });
    }
    if (action === "company-templates" && req.method === "GET") {
      if (!workspaceId) throw new ResponseError("Selecione uma empresa.", 400);
      const { data: colRows, error: colErr } = await admin
        .from("cf_message_templates")
        .select("template_key, name, content, is_active, updated_at")
        .eq("workspace_id", workspaceId);
      check(colErr);
      const { data: commRows, error: commErr } = await admin
        .from("cf_comm_templates")
        .select("template_key, channel, name, subject, body, is_active, updated_at")
        .eq("workspace_id", workspaceId);
      check(commErr);
      return jsonResponse(req, {
        data: { collection: colRows ?? [], comm: commRows ?? [] },
        error: null,
      });
    }
    if (action === "company-templates" && req.method === "PUT") {
      if (!workspaceId) throw new ResponseError("Selecione uma empresa.", 400);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const scope = String(body["scope"] ?? "comm");
      const templateKey = String(body["template_key"] ?? "").trim();
      const text = String(body["body"] ?? "");
      const isActive = body["is_active"] !== false;
      if (scope === "collection") {
        const def = DEFAULT_TEMPLATES.find((t) => t.key === templateKey);
        if (!def) throw new ResponseError("Modelo inválido.", 400);
        const validation = validateTemplateContent(text, def.isCollection);
        if (validation) throw new ResponseError(validation, 400);
        const { error } = await admin.from("cf_message_templates").upsert(
          {
            workspace_id: workspaceId,
            template_key: templateKey,
            name: def.name,
            event_type: def.eventType,
            content: text,
            is_active: isActive,
            is_default: false,
            updated_by: userId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "workspace_id,template_key" },
        );
        check(error);
      } else if (scope === "comm") {
        const def = EMAIL_TEMPLATE_DEFS.find((t) => t.key === templateKey);
        if (!def) throw new ResponseError("Modelo inválido.", 400);
        const channel = String(body["channel"] ?? "email");
        if (!["email", "sms", "whatsapp"].includes(channel)) {
          throw new ResponseError("Canal inválido.", 400);
        }
        const { error } = await admin.from("cf_comm_templates").upsert(
          {
            workspace_id: workspaceId,
            template_key: templateKey,
            channel,
            name: def.name,
            subject: String(body["subject"] ?? ""),
            body: text,
            is_active: isActive,
            updated_by: userId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "workspace_id,template_key,channel" },
        );
        check(error);
      } else {
        throw new ResponseError("Escopo inválido.", 400);
      }
      await admin.from("cf_platform_audit_logs").insert({
        actor_user_id: userId,
        action: "company_message_template.updated",
        details: { workspace_id: workspaceId, scope, template_key: templateKey },
      });
      return jsonResponse(req, { data: { saved: true }, error: null });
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
      const data = await installEvolutionWebhook(admin, workspaceId, new URL(req.url).origin);
      const log = await admin.from("cf_platform_audit_logs").insert({
        actor_user_id: userId,
        action: "evolution.webhook_configured",
        details: { workspace_id: workspaceId },
      });
      check(log.error);
      return jsonResponse(req, { data, error: null });
    }
    // Etapa 67 — administrador principal: visão das Evolution APIs dos compradores White Label,
    // limites comerciais e suspensão de conexões. Nunca expõe API Key nem QR Code.
    if (action === "partner-evolution-list" && req.method === "GET") {
      const [partnersRes, configsRes, instancesRes] = await Promise.all([
        admin.from("cf_partners").select("id, commercial_name, slug, status").order("commercial_name").limit(500),
        admin
          .from("cf_partner_evolution_config")
          .select("partner_id, mode, base_url, connection_status, last_checked_at, last_error, max_instances, max_messages_month, active, revision"),
        admin
          .from("cf_evolution_instances")
          .select("id, partner_id, workspace_id, instance_name, status, phone_number, suspended, last_seen_at, last_error"),
      ]);
      check(partnersRes.error);
      check(configsRes.error);
      check(instancesRes.error);
      const cfgMap = new Map(((configsRes.data ?? []) as Array<Record<string, unknown>>).map((c) => [String(c["partner_id"]), c]));
      const instByPartner = new Map<string, Array<Record<string, unknown>>>();
      for (const inst of (instancesRes.data ?? []) as Array<Record<string, unknown>>) {
        const key = String(inst["partner_id"] ?? "");
        if (!key) continue;
        const list = instByPartner.get(key) ?? [];
        list.push(inst);
        instByPartner.set(key, list);
      }
      const items = ((partnersRes.data ?? []) as Array<Record<string, unknown>>).map((p) => {
        const cfg = cfgMap.get(String(p["id"])) ?? null;
        const insts = instByPartner.get(String(p["id"])) ?? [];
        return {
          partner_id: String(p["id"]),
          commercial_name: String(p["commercial_name"] ?? ""),
          partner_status: String(p["status"] ?? ""),
          mode: String(cfg?.["mode"] ?? "platform"),
          base_url: String(cfg?.["base_url"] ?? ""),
          connection_status: String(cfg?.["connection_status"] ?? "not_configured"),
          last_checked_at: cfg?.["last_checked_at"] ?? null,
          last_error: String(cfg?.["last_error"] ?? ""),
          max_instances: Number(cfg?.["max_instances"] ?? 0),
          max_messages_month: Number(cfg?.["max_messages_month"] ?? 0),
          active: cfg ? cfg["active"] !== false : true,
          instances_total: insts.length,
          instances_connected: insts.filter((i) => i["status"] === "connected").length,
          instances_suspended: insts.filter((i) => i["suspended"] === true).length,
        };
      });
      return jsonResponse(req, { data: { items }, error: null });
    }
    if (action === "partner-evolution-limits" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const partnerId = String(body["partner_id"] ?? "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(partnerId)) throw new ResponseError("Parceiro inválido.", 400);
      const maxInstances = Math.max(0, Math.round(Number(body["max_instances"] ?? 0)));
      const maxMessages = Math.max(0, Math.round(Number(body["max_messages_month"] ?? 0)));
      const active = body["active"] !== false;
      const { error } = await admin
        .from("cf_partner_evolution_config")
        .update({
          max_instances: maxInstances,
          max_messages_month: maxMessages,
          active,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        })
        .eq("partner_id", partnerId);
      check(error);
      await admin.from("cf_platform_audit_logs").insert({
        actor_user_id: userId,
        action: "partner.evolution_limits_updated",
        details: { partner_id: partnerId, max_instances: maxInstances, max_messages_month: maxMessages, active },
      });
      return jsonResponse(req, { data: { saved: true }, error: null });
    }
    if (action === "partner-evolution-suspend" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const instanceId = String(body["instance_id"] ?? "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(instanceId)) throw new ResponseError("Instância inválida.", 400);
      const suspended = body["suspended"] === true;
      const { error } = await admin
        .from("cf_evolution_instances")
        .update({ suspended, updated_at: new Date().toISOString() })
        .eq("id", instanceId);
      check(error);
      await admin.from("cf_platform_audit_logs").insert({
        actor_user_id: userId,
        action: suspended ? "partner.evolution_instance_suspended" : "partner.evolution_instance_resumed",
        details: { instance_id: instanceId },
      });
      return jsonResponse(req, { data: { saved: true }, error: null });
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
      if (req.method === "GET" && action === "evolution") {
        let view = existing;
        if (!workspaceId) {
          // Infraestrutura central pré-cadastrada: exibe URL e credencial fixas sem expor a API Key.
          const { fixedCentralEvolution } = await import("./evolution-central.server");
          const fixed = fixedCentralEvolution();
          if (fixed) {
            view = {
              ...(existing ?? {}),
              base_url: String(existing?.base_url ?? "").trim() || fixed.baseUrl,
              selected_instance: String(existing?.selected_instance ?? "").trim() || "platform",
              api_key_ciphertext: existing?.api_key_ciphertext || "fixed-central",
            };
          }
        }
        return jsonResponse(req, { data: safeEvolutionConfig(view), error: null });
      }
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
