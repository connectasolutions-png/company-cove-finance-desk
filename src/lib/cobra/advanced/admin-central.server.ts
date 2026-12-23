import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";

/**
 * Fase 16 — Central Administrativa Avançada (somente administrador global).
 * Toda ação é validada no servidor (requireGlobalAdmin em cf-admin.server.ts) e registrada
 * em cf_platform_audit_logs / cf_admin_company_actions / cf_admin_access_logs.
 * Receita da plataforma = assinaturas e compras de planos oficiais.
 * A movimentação financeira das empresas clientes (cf_charges) NUNCA entra nesses totais.
 */

const DAY = 86400_000;

function iso(d: Date): string {
  return d.toISOString();
}

function monthStart(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

async function audit(
  admin: SupabaseClient,
  userId: string,
  action: string,
  details: Record<string, unknown>,
) {
  await admin.from("cf_platform_audit_logs").insert({
    actor_user_id: userId,
    action,
    details,
  });
}

async function loadDashboard(admin: SupabaseClient) {
  const now = new Date();
  const since30 = iso(new Date(now.getTime() - 30 * DAY));
  const curMonth = monthStart(now);
  const prevMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const [wsRes, subRes, planRes, partnerRes, payRes, purchaseRes, eventRes] = await Promise.all([
    admin.from("cf_workspaces").select("id, name, slug, email, created_at, admin_status").limit(5000),
    admin
      .from("cf_workspace_subscriptions")
      .select("id, workspace_id, plan_id, status, billing_type, price_cents, next_due_at, cancelled_at, starts_at")
      .limit(5000),
    admin.from("cf_platform_plans").select("id, name, slug, monthly_price_cents, billing_type").limit(200),
    admin.from("cf_partners").select("id, kind, status, approval_status").limit(2000),
    admin
      .from("cf_subscription_payments")
      .select("amount_cents, status, paid_at, plan_slug, plan_name, workspace_id, created_at")
      .limit(5000),
    admin
      .from("cf_plan_purchases")
      .select("amount_cents, status, paid_at, plan_slug, plan_name, workspace_id, created_at")
      .limit(5000),
    admin
      .from("cf_subscription_events")
      .select("event_type, created_at, workspace_id")
      .in("event_type", ["cancellation", "purchase", "renewal"])
      .limit(3000),
  ]);

  const workspaces = (wsRes.data ?? []) as Array<Record<string, unknown>>;
  const subs = (subRes.data ?? []) as Array<Record<string, unknown>>;
  const plans = (planRes.data ?? []) as Array<Record<string, unknown>>;
  const partners = (partnerRes.data ?? []) as Array<Record<string, unknown>>;
  const payments = (payRes.data ?? []) as Array<Record<string, unknown>>;
  const purchases = (purchaseRes.data ?? []) as Array<Record<string, unknown>>;
  const events = (eventRes.data ?? []) as Array<Record<string, unknown>>;

  const planById = new Map(plans.map((p) => [String(p["id"]), p]));
  const nowIso = iso(now);

  const activeSubs = subs.filter((s) => s["status"] === "active");
  const trialSubs = subs.filter((s) => s["status"] === "trial");
  const overdueSubs = subs.filter(
    (s) =>
      (s["status"] === "active" || s["status"] === "trial") &&
      typeof s["next_due_at"] === "string" &&
      String(s["next_due_at"]) < nowIso,
  );
  const cancelledSubs = subs.filter((s) => s["status"] === "cancelled");

  const mrrCents = activeSubs
    .filter((s) => s["billing_type"] !== "lifetime")
    .reduce((acc, s) => acc + num(s["price_cents"]), 0);

  const byPlan = new Map<string, { plan: string; active: number; mrr_cents: number }>();
  for (const s of activeSubs) {
    const plan = planById.get(String(s["plan_id"]));
    const name = String(plan?.["name"] ?? "Sem plano");
    const row = byPlan.get(name) ?? { plan: name, active: 0, mrr_cents: 0 };
    row.active += 1;
    if (s["billing_type"] !== "lifetime") row.mrr_cents += num(s["price_cents"]);
    byPlan.set(name, row);
  }

  const new30 = workspaces.filter((w) => String(w["created_at"] ?? "") >= since30).length;
  const newCur = workspaces.filter((w) => String(w["created_at"] ?? "") >= iso(curMonth)).length;
  const newPrev = workspaces.filter(
    (w) => String(w["created_at"] ?? "") >= iso(prevMonth) && String(w["created_at"] ?? "") < iso(curMonth),
  ).length;
  const growthPct = newPrev > 0 ? Math.round(((newCur - newPrev) / newPrev) * 1000) / 10 : newCur > 0 ? 100 : 0;

  const approvedPayments = payments.filter((p) => p["status"] === "approved");
  const approvedPurchases = purchases.filter((p) => p["status"] === "approved");
  const revenueAll =
    approvedPayments.reduce((a, p) => a + num(p["amount_cents"]), 0) +
    approvedPurchases.reduce((a, p) => a + num(p["amount_cents"]), 0);
  const revenue30 =
    approvedPayments
      .filter((p) => String(p["paid_at"] ?? p["created_at"] ?? "") >= since30)
      .reduce((a, p) => a + num(p["amount_cents"]), 0) +
    approvedPurchases
      .filter((p) => String(p["paid_at"] ?? p["created_at"] ?? "") >= since30)
      .reduce((a, p) => a + num(p["amount_cents"]), 0);

  const cancellations30 =
    events.filter((e) => e["event_type"] === "cancellation" && String(e["created_at"] ?? "") >= since30).length +
    cancelledSubs.filter((s) => String(s["cancelled_at"] ?? "") >= since30).length;

  const companiesWithSub = new Set(subs.filter((s) => s["status"] === "active" || s["status"] === "trial").map((s) => String(s["workspace_id"])));
  const conversionRate = workspaces.length > 0 ? companiesWithSub.size / workspaces.length : 0;

  return {
    generated_at: nowIso,
    total_companies: workspaces.length,
    active_companies: workspaces.filter((w) => (w["admin_status"] ?? "active") === "active").length,
    suspended_companies: workspaces.filter((w) => w["admin_status"] === "suspended").length,
    partners_active: partners.filter((p) => p["status"] === "active" && p["approval_status"] === "approved").length,
    partners_pending: partners.filter((p) => p["approval_status"] === "pending").length,
    active_subscriptions: activeSubs.length,
    trial_subscriptions: trialSubs.length,
    overdue_subscriptions: overdueSubs.length,
    cancelled_subscriptions: cancelledSubs.length,
    mrr_cents: mrrCents,
    revenue_by_plan: Array.from(byPlan.values()).sort((a, b) => b.mrr_cents - a.mrr_cents),
    new_companies_30d: new30,
    new_companies_month: newCur,
    new_companies_prev_month: newPrev,
    monthly_growth_pct: growthPct,
    cancellations_30d: cancellations30,
    conversion_rate: conversionRate,
    platform_revenue_cents: revenueAll,
    platform_revenue_30d_cents: revenue30,
    note: "Receita da plataforma = assinaturas e compras de planos oficiais. A movimentação financeira das empresas clientes não é somada aqui.",
  };
}

async function loadCompanies(admin: SupabaseClient, q: string) {
  const [wsRes, subRes, planRes, linkRes, partnerRes] = await Promise.all([
    admin
      .from("cf_workspaces")
      .select("id, name, slug, email, phone, document_cnpj, created_at, admin_status, suspended_at, suspended_reason")
      .order("created_at", { ascending: false })
      .limit(1000),
    admin
      .from("cf_workspace_subscriptions")
      .select("workspace_id, plan_id, status, billing_type, price_cents, next_due_at, cancelled_at")
      .limit(5000),
    admin.from("cf_platform_plans").select("id, name, slug").limit(200),
    admin.from("cf_partner_workspaces").select("workspace_id, partner_id, status").limit(5000),
    admin.from("cf_partners").select("id, commercial_name, kind, status").limit(2000),
  ]);
  const planById = new Map(((planRes.data ?? []) as Array<Record<string, unknown>>).map((p) => [String(p["id"]), p]));
  const partnerById = new Map(((partnerRes.data ?? []) as Array<Record<string, unknown>>).map((p) => [String(p["id"]), p]));
  const subByWs = new Map(((subRes.data ?? []) as Array<Record<string, unknown>>).map((s) => [String(s["workspace_id"]), s]));
  const linkByWs = new Map(((linkRes.data ?? []) as Array<Record<string, unknown>>).map((l) => [String(l["workspace_id"]), l]));
  const term = q.trim().toLowerCase();
  const rows = ((wsRes.data ?? []) as Array<Record<string, unknown>>)
    .map((w) => {
      const sub = subByWs.get(String(w["id"]));
      const plan = sub ? planById.get(String(sub["plan_id"])) : undefined;
      const link = linkByWs.get(String(w["id"]));
      const partner = link ? partnerById.get(String(link["partner_id"])) : undefined;
      return {
        id: String(w["id"]),
        name: String(w["name"] ?? ""),
        slug: String(w["slug"] ?? ""),
        email: String(w["email"] ?? ""),
        phone: String(w["phone"] ?? ""),
        document_cnpj: String(w["document_cnpj"] ?? ""),
        created_at: String(w["created_at"] ?? ""),
        admin_status: String(w["admin_status"] ?? "active"),
        suspended_reason: String(w["suspended_reason"] ?? ""),
        subscription_status: sub ? String(sub["status"]) : null,
        plan_name: plan ? String(plan["name"]) : "",
        price_cents: sub ? num(sub["price_cents"]) : 0,
        next_due_at: sub ? (sub["next_due_at"] as string | null) : null,
        partner_id: partner ? String(partner["id"]) : null,
        partner_name: partner ? String(partner["commercial_name"]) : "",
      };
    })
    .filter((row) => {
      if (!term) return true;
      return [row.name, row.slug, row.email, row.partner_name, row.id]
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  return { items: rows.slice(0, 200), total: rows.length };
}

async function loadCompanyDetail(admin: SupabaseClient, workspaceId: string) {
  const [wsRes, memberRes, subRes, planRes, linkRes, partnerRes, supportRes, actionsRes, clientCount, chargeRes] =
    await Promise.all([
      admin.from("cf_workspaces").select("*").eq("id", workspaceId).maybeSingle(),
      admin.from("cf_workspace_members").select("user_id, role, display_name, email, created_at").eq("workspace_id", workspaceId),
      admin.from("cf_workspace_subscriptions").select("*").eq("workspace_id", workspaceId).maybeSingle(),
      admin.from("cf_platform_plans").select("id, name, slug, monthly_price_cents, billing_type").limit(200),
      admin.from("cf_partner_workspaces").select("partner_id, status, created_at").eq("workspace_id", workspaceId).maybeSingle(),
      admin.from("cf_partners").select("id, commercial_name, kind, status").limit(2000),
      admin
        .from("cf_support_requests")
        .select("id, protocol, request_type, subject, status, created_at")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(10),
      admin
        .from("cf_admin_company_actions")
        .select("id, actor_user_id, action, reason, context, created_at")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(20),
      admin.from("cf_clients").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
      admin.from("cf_charges").select("amount_cents, status, due_date").eq("workspace_id", workspaceId).limit(5000),
    ]);
  if (!wsRes.data) throw new ResponseError("Empresa não encontrada.", 404);
  const sub = subRes.data as Record<string, unknown> | null;
  const plan = sub
    ? ((planRes.data ?? []) as Array<Record<string, unknown>>).find((p) => p["id"] === sub["plan_id"])
    : undefined;
  const link = linkRes.data as Record<string, unknown> | null;
  const partner = link
    ? ((partnerRes.data ?? []) as Array<Record<string, unknown>>).find((p) => p["id"] === link["partner_id"])
    : undefined;
  const charges = (chargeRes.data ?? []) as Array<Record<string, unknown>>;
  const openCents = charges
    .filter((c) => c["status"] === "pending" || c["status"] === "overdue")
    .reduce((a, c) => a + num(c["amount_cents"]), 0);
  const paidCents = charges
    .filter((c) => c["status"] === "paid")
    .reduce((a, c) => a + num(c["amount_cents"]), 0);
  return {
    workspace: wsRes.data,
    members: memberRes.data ?? [],
    subscription: sub,
    plan: plan ?? null,
    partner: partner ? { id: partner["id"], commercial_name: partner["commercial_name"], kind: partner["kind"], status: partner["status"] } : null,
    support_history: supportRes.data ?? [],
    admin_actions: actionsRes.data ?? [],
    usage: {
      members: (memberRes.data ?? []).length,
      clients: clientCount.count ?? 0,
      charges_total: charges.length,
    },
    financial: {
      open_cents: openCents,
      paid_cents: paidCents,
      charges_count: charges.length,
      note: "Dados financeiros da empresa cliente exibidos apenas com justificativa registrada.",
    },
  };
}

async function loadFinance(admin: SupabaseClient) {
  const [payRes, purchaseRes, commRes, payoutRes, partnerRes, linkRes, subRes] = await Promise.all([
    admin.from("cf_subscription_payments").select("amount_cents, status, paid_at, plan_slug, plan_name, workspace_id, created_at").limit(5000),
    admin.from("cf_plan_purchases").select("amount_cents, status, paid_at, plan_slug, plan_name, workspace_id, created_at").limit(5000),
    admin.from("cf_partner_commissions").select("id, partner_id, workspace_id, base_cents, pct, amount_cents, status, created_at, paid_at").limit(5000),
    admin.from("cf_partner_payouts").select("id, partner_id, amount_cents, commissions_count, method, reference, note, status, paid_at").order("paid_at", { ascending: false }).limit(500),
    admin.from("cf_partners").select("id, commercial_name, kind, status").limit(2000),
    admin.from("cf_partner_workspaces").select("workspace_id, partner_id").limit(5000),
    admin.from("cf_workspace_subscriptions").select("workspace_id, status, next_due_at, price_cents, billing_type").limit(5000),
  ]);
  const payments = (payRes.data ?? []) as Array<Record<string, unknown>>;
  const purchases = (purchaseRes.data ?? []) as Array<Record<string, unknown>>;
  const commissions = (commRes.data ?? []) as Array<Record<string, unknown>>;
  const payouts = (payoutRes.data ?? []) as Array<Record<string, unknown>>;
  const partners = (partnerRes.data ?? []) as Array<Record<string, unknown>>;
  const links = (linkRes.data ?? []) as Array<Record<string, unknown>>;
  const subs = (subRes.data ?? []) as Array<Record<string, unknown>>;

  const partnerByWs = new Map(links.map((l) => [String(l["workspace_id"]), String(l["partner_id"])]));
  const partnerName = new Map(partners.map((p) => [String(p["id"]), String(p["commercial_name"])]));

  const revenueByPartner = new Map<string, { partner_id: string; partner_name: string; revenue_cents: number; commissions_pending_cents: number; commissions_paid_cents: number }>();
  const ensure = (id: string) => {
    const row = revenueByPartner.get(id) ?? {
      partner_id: id,
      partner_name: partnerName.get(id) ?? "Parceiro",
      revenue_cents: 0,
      commissions_pending_cents: 0,
      commissions_paid_cents: 0,
    };
    revenueByPartner.set(id, row);
    return row;
  };
  for (const p of [...payments, ...purchases]) {
    if (p["status"] !== "approved") continue;
    const pid = partnerByWs.get(String(p["workspace_id"] ?? ""));
    if (!pid) continue;
    ensure(pid).revenue_cents += num(p["amount_cents"]);
  }
  for (const c of commissions) {
    const row = ensure(String(c["partner_id"]));
    if (c["status"] === "pending" || c["status"] === "approved") row.commissions_pending_cents += num(c["amount_cents"]);
    if (c["status"] === "paid") row.commissions_paid_cents += num(c["amount_cents"]);
  }

  const approved = [...payments, ...purchases].filter((p) => p["status"] === "approved");
  const nowIso = iso(new Date());
  const overdueSubs = subs.filter(
    (s) => (s["status"] === "active" || s["status"] === "trial") && typeof s["next_due_at"] === "string" && String(s["next_due_at"]) < nowIso,
  );
  const cancelled = subs.filter((s) => s["status"] === "cancelled");

  return {
    subscription_revenue_cents: approved.reduce((a, p) => a + num(p["amount_cents"]), 0),
    subscription_revenue_count: approved.length,
    revenue_by_partner: Array.from(revenueByPartner.values()).sort((a, b) => b.revenue_cents - a.revenue_cents),
    commissions_pending_cents: commissions
      .filter((c) => c["status"] === "pending" || c["status"] === "approved")
      .reduce((a, c) => a + num(c["amount_cents"]), 0),
    commissions_paid_cents: commissions
      .filter((c) => c["status"] === "paid")
      .reduce((a, c) => a + num(c["amount_cents"]), 0),
    payouts: payouts.map((p) => ({ ...p, partner_name: partnerName.get(String(p["partner_id"])) ?? "Parceiro" })),
    cancellations_count: cancelled.length,
    platform_delinquency_count: overdueSubs.length,
    platform_delinquency_cents: overdueSubs.reduce((a, s) => a + num(s["price_cents"]), 0),
    note: "Somente receitas de assinaturas e compras de planos oficiais. Valores recebidos pelas empresas clientes não entram neste relatório.",
  };
}

async function loadWhiteLabel(admin: SupabaseClient) {
  const [brandRes, wsDomRes, partnerDomRes, partnerRes, healthRes, logsRes] = await Promise.all([
    admin
      .from("cf_workspace_branding")
      .select("workspace_id, commercial_name, logo_url, primary_color, accent_color, portal_title, updated_at, cf_workspaces(name)")
      .limit(500),
    admin
      .from("cf_workspace_domains")
      .select("id, workspace_id, domain, status, ssl_status, ownership_verified, last_checked_at, cf_workspaces(name)")
      .order("created_at", { ascending: false })
      .limit(500),
    admin
      .from("cf_partner_domains")
      .select("id, partner_id, domain, status, ssl_status, ownership_verified, is_primary, last_checked_at, cf_partners(commercial_name)")
      .order("created_at", { ascending: false })
      .limit(500),
    admin.from("cf_partners").select("id, commercial_name, kind, status, approval_status, logo_url, primary_color, accent_color").limit(2000),
    admin.rpc("cf_domain_health"),
    admin
      .from("cf_domain_verification_logs")
      .select("id, scope, domain, check_type, success, detail, created_at")
      .order("created_at", { ascending: false })
      .limit(40),
  ]);
  return {
    workspace_brands: brandRes.data ?? [],
    workspace_domains: wsDomRes.data ?? [],
    partner_domains: partnerDomRes.data ?? [],
    partners: partnerRes.data ?? [],
    domain_health: healthRes.error ? null : (healthRes.data ?? null),
    verification_logs: logsRes.error ? [] : (logsRes.data ?? []),
  };
}

async function loadOpsHub(admin: SupabaseClient) {
  const since = iso(new Date(Date.now() - DAY));
  const [supportRes, privacyRes, hooksRes, overdueRes, alertsRes, aiErrRes, evoRes, mpRes, portalReqRes, webhookRes] =
    await Promise.all([
      admin.from("cf_support_requests").select("id", { count: "exact", head: true }).in("status", ["received", "in_review"]),
      admin.from("cf_privacy_requests").select("id", { count: "exact", head: true }).in("status", ["received", "in_review"]),
      admin.from("cf_webhook_deliveries").select("id", { count: "exact", head: true }).eq("status", "failed").gte("created_at", since),
      admin.from("cf_scheduled_messages").select("id", { count: "exact", head: true }).eq("status", "pending").lt("scheduled_for", iso(new Date())),
      admin.from("cf_admin_alerts").select("id", { count: "exact", head: true }).eq("status", "open"),
      admin.from("cf_ai_usage_logs").select("id", { count: "exact", head: true }).eq("status", "error").gte("created_at", since),
      admin.from("cf_evolution_config").select("id", { count: "exact", head: true }).neq("selected_instance", ""),
      admin.from("cf_platform_mp_credentials").select("id, access_token_last4, environment").eq("id", "global").maybeSingle(),
      admin.from("cf_portal_requests").select("id", { count: "exact", head: true }).in("status", ["received", "in_review", "needs_info"]),
      admin.from("cf_webhooks").select("id", { count: "exact", head: true }).eq("is_active", true),
    ]);
  return {
    support_open: supportRes.count ?? 0,
    privacy_open: privacyRes.count ?? 0,
    webhook_failures_24h: hooksRes.count ?? 0,
    scheduled_overdue: overdueRes.count ?? 0,
    alerts_open: alertsRes.count ?? 0,
    ai_errors_24h: aiErrRes.count ?? 0,
    evolution_configured: evoRes.count ?? 0,
    mercadopago_configured: Boolean(mpRes.data && String(mpRes.data["access_token_last4"] ?? "").length > 0),
    mercadopago_environment: mpRes.data ? String(mpRes.data["environment"] ?? "") : "",
    portal_requests_open: portalReqRes.count ?? 0,
    active_webhooks: webhookRes.count ?? 0,
  };
}

export async function handleAdminCentral(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "";
  const body =
    req.method === "GET" || req.method === "DELETE"
      ? {}
      : ((await req.json().catch(() => ({}))) as Record<string, unknown>);

  if (req.method === "GET" && action === "central-dashboard") {
    return jsonResponse(req, { data: await loadDashboard(admin), error: null });
  }

  if (req.method === "GET" && action === "central-companies") {
    const q = url.searchParams.get("q") ?? "";
    return jsonResponse(req, { data: await loadCompanies(admin, q), error: null });
  }

  if (req.method === "GET" && action === "central-company-detail") {
    const workspaceId = String(url.searchParams.get("workspace_id") ?? "").trim();
    const justification = String(url.searchParams.get("justification") ?? "").trim().slice(0, 500);
    if (!workspaceId) throw new ResponseError("Informe a empresa.", 400);
    if (justification.length < 10) {
      throw new ResponseError("Informe uma justificativa (mínimo 10 caracteres) para acessar os dados financeiros da empresa.", 400);
    }
    const detail = await loadCompanyDetail(admin, workspaceId);
    await admin.from("cf_admin_access_logs").insert({
      actor_user_id: userId,
      workspace_id: workspaceId,
      scope: "company_detail",
      justification,
    });
    await audit(admin, userId, "admin.company_detail_accessed", { workspace_id: workspaceId, justification });
    return jsonResponse(req, { data: detail, error: null });
  }

  if (req.method === "POST" && action === "central-company-status") {
    const workspaceId = String(body.workspace_id ?? "").trim();
    const nextStatus = String(body.status ?? "");
    const reason = String(body.reason ?? "").trim().slice(0, 500);
    if (!workspaceId) throw new ResponseError("Informe a empresa.", 400);
    if (nextStatus !== "active" && nextStatus !== "suspended") throw new ResponseError("Situação inválida.", 400);
    if (nextStatus === "suspended" && reason.length < 5) {
      throw new ResponseError("Informe o motivo da suspensão.", 400);
    }
    const { data: ws } = await admin.from("cf_workspaces").select("id, name, owner_user_id").eq("id", workspaceId).maybeSingle();
    if (!ws) throw new ResponseError("Empresa não encontrada.", 404);
    // Preserva o acesso da conta administradora: empresa com administrador global não pode ser suspensa.
    const { data: members } = await admin.from("cf_workspace_members").select("user_id").eq("workspace_id", workspaceId);
    const memberIds = (members ?? []).map((m) => String((m as Record<string, unknown>)["user_id"]));
    if (memberIds.length > 0) {
      const { data: adminRoles } = await admin
        .from("user_roles")
        .select("user_id")
        .eq("role", "global_admin")
        .in("user_id", memberIds)
        .limit(1);
      if ((adminRoles ?? []).length > 0 && nextStatus === "suspended") {
        throw new ResponseError("Não é possível suspender a empresa de um administrador global.", 409);
      }
    }
    const patch =
      nextStatus === "suspended"
        ? { admin_status: "suspended", suspended_at: iso(new Date()), suspended_reason: reason, suspended_by: userId, updated_at: iso(new Date()) }
        : { admin_status: "active", suspended_at: null, suspended_reason: "", suspended_by: null, updated_at: iso(new Date()) };
    const { error } = await admin.from("cf_workspaces").update(patch).eq("id", workspaceId);
    if (error) throw new ResponseError("Não foi possível atualizar a situação da empresa.", 500);
    await admin.from("cf_admin_company_actions").insert({
      workspace_id: workspaceId,
      actor_user_id: userId,
      action: nextStatus === "suspended" ? "company.suspended" : "company.reactivated",
      reason,
      context: { company_name: String(ws["name"] ?? "") },
    });
    await audit(admin, userId, nextStatus === "suspended" ? "admin.company_suspended" : "admin.company_reactivated", {
      workspace_id: workspaceId,
      reason,
    });
    return jsonResponse(req, { data: { workspace_id: workspaceId, admin_status: nextStatus }, error: null });
  }

  if (req.method === "GET" && action === "central-subscriptions") {
    const [subRes, wsRes, planRes, payRes] = await Promise.all([
      admin
        .from("cf_workspace_subscriptions")
        .select("id, workspace_id, plan_id, status, billing_type, price_cents, starts_at, ends_at, next_due_at, cancelled_at, updated_at")
        .order("updated_at", { ascending: false })
        .limit(500),
      admin.from("cf_workspaces").select("id, name, slug, email, admin_status").limit(5000),
      admin.from("cf_platform_plans").select("id, name, slug, monthly_price_cents, billing_type").limit(200),
      admin
        .from("cf_subscription_payments")
        .select("id, workspace_id, plan_name, amount_cents, status, created_at, paid_at, mp_status_detail")
        .order("created_at", { ascending: false })
        .limit(1000),
    ]);
    const wsById = new Map(((wsRes.data ?? []) as Array<Record<string, unknown>>).map((w) => [String(w["id"]), w]));
    const planById = new Map(((planRes.data ?? []) as Array<Record<string, unknown>>).map((p) => [String(p["id"]), p]));
    const lastPayByWs = new Map<string, Record<string, unknown>>();
    for (const p of (payRes.data ?? []) as Array<Record<string, unknown>>) {
      const key = String(p["workspace_id"]);
      if (!lastPayByWs.has(key)) lastPayByWs.set(key, p);
    }
    const nowIso = iso(new Date());
    const items = ((subRes.data ?? []) as Array<Record<string, unknown>>).map((s) => {
      const ws = wsById.get(String(s["workspace_id"]));
      const plan = planById.get(String(s["plan_id"]));
      const lastPay = lastPayByWs.get(String(s["workspace_id"]));
      const overdue =
        (s["status"] === "active" || s["status"] === "trial") &&
        typeof s["next_due_at"] === "string" &&
        String(s["next_due_at"]) < nowIso;
      return {
        ...s,
        workspace_name: ws ? String(ws["name"]) : "",
        workspace_email: ws ? String(ws["email"]) : "",
        workspace_admin_status: ws ? String(ws["admin_status"] ?? "active") : "active",
        plan_name: plan ? String(plan["name"]) : "",
        overdue,
        last_payment: lastPay ?? null,
      };
    });
    return jsonResponse(req, { data: { items, plans: planRes.data ?? [] }, error: null });
  }

  if (req.method === "POST" && action === "central-subscription-update") {
    const workspaceId = String(body.workspace_id ?? "").trim();
    const planId = String(body.plan_id ?? "").trim();
    const status = String(body.status ?? "");
    const reason = String(body.reason ?? "").trim().slice(0, 500);
    if (!workspaceId || !planId) throw new ResponseError("Informe a empresa e o plano.", 400);
    if (!["active", "trial", "paused", "cancelled"].includes(status)) throw new ResponseError("Situação inválida.", 400);
    if (reason.length < 5) throw new ResponseError("Informe a justificativa da alteração.", 400);
    const [{ data: plan }, { data: current }] = await Promise.all([
      admin.from("cf_platform_plans").select("id, name, monthly_price_cents, billing_type").eq("id", planId).maybeSingle(),
      admin.from("cf_workspace_subscriptions").select("id, plan_id, status, price_cents").eq("workspace_id", workspaceId).maybeSingle(),
    ]);
    if (!plan) throw new ResponseError("Plano não encontrado.", 404);
    const patch: Record<string, unknown> = {
      workspace_id: workspaceId,
      plan_id: planId,
      status,
      billing_type: String(plan["billing_type"] ?? "monthly"),
      price_cents: num(plan["monthly_price_cents"]),
      updated_at: iso(new Date()),
    };
    if (status === "cancelled") patch["cancelled_at"] = iso(new Date());
    const { error } = await admin.from("cf_workspace_subscriptions").upsert(patch, { onConflict: "workspace_id" });
    if (error) throw new ResponseError("Não foi possível atualizar a assinatura.", 500);
    await admin.from("cf_subscription_events").insert({
      workspace_id: workspaceId,
      event_type: status === "cancelled" ? "cancellation" : current ? "upgrade" : "purchase",
      from_plan_slug: "",
      to_plan_slug: "",
      amount_cents: num(plan["monthly_price_cents"]),
      metadata: { source: "admin_central", reason, previous_status: current?.["status"] ?? null },
      actor_user_id: userId,
    });
    await admin.from("cf_admin_company_actions").insert({
      workspace_id: workspaceId,
      actor_user_id: userId,
      action: "subscription.updated",
      reason,
      context: { plan_id: planId, status, previous_status: current?.["status"] ?? null },
    });
    await audit(admin, userId, "admin.subscription_updated", { workspace_id: workspaceId, plan_id: planId, status, reason });
    return jsonResponse(req, { data: { saved: true }, error: null });
  }

  if (req.method === "GET" && action === "central-finance") {
    return jsonResponse(req, { data: await loadFinance(admin), error: null });
  }

  if (req.method === "GET" && action === "central-whitelabel") {
    return jsonResponse(req, { data: await loadWhiteLabel(admin), error: null });
  }

  // Etapa 29 — situação de SSL de domínio próprio de empresa cliente (somente administrador global).
  if (req.method === "POST" && action === "central-workspace-domain-ssl") {
    const domainId = String(body.domain_id ?? "").trim();
    const sslStatus = String(body.ssl_status ?? "");
    const allowed = ["not_configured", "pending", "issued", "failed"];
    if (!allowed.includes(sslStatus)) throw new ResponseError("Situação de SSL inválida.", 400);
    const { data: row } = await admin
      .from("cf_workspace_domains")
      .select("id, workspace_id, domain, ownership_verified")
      .eq("id", domainId)
      .maybeSingle();
    if (!row) throw new ResponseError("Domínio não encontrado.", 404);
    if (sslStatus === "issued" && !row["ownership_verified"]) {
      throw new ResponseError("Emita o SSL somente após a verificação de propriedade do domínio.", 409);
    }
    const { data, error } = await admin
      .from("cf_workspace_domains")
      .update({
        ssl_status: sslStatus,
        status: sslStatus === "issued" ? "verified" : sslStatus === "failed" ? "failed" : "pending",
        last_checked_at: iso(new Date()),
        updated_at: iso(new Date()),
      })
      .eq("id", domainId)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível atualizar o SSL do domínio.", 500);
    await admin.from("cf_domain_verification_logs").insert({
      scope: "workspace",
      domain: String(row["domain"]),
      workspace_id: String(row["workspace_id"]),
      check_type: "ssl",
      success: sslStatus === "issued",
      detail: `SSL marcado como ${sslStatus}.`,
      checked_by: userId,
    });
    await audit(admin, userId, "admin.workspace_domain_ssl", {
      workspace_id: row["workspace_id"],
      domain: row["domain"],
      ssl_status: sslStatus,
    });
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "GET" && action === "central-ops-hub") {
    return jsonResponse(req, { data: await loadOpsHub(admin), error: null });
  }

  if (req.method === "GET" && action === "central-access-logs") {
    const { data } = await admin
      .from("cf_admin_access_logs")
      .select("id, actor_user_id, workspace_id, scope, justification, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  throw new ResponseError("Operação da Central Administrativa inválida.", 400);
}
