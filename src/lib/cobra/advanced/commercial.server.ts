import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { loadWorkspacePlanLimits } from "../plan-limits.server";
import { ResponseError } from "../supabase.server";
import { loadCommercialSettings, logSubscriptionEvent, normalizeCode } from "../commercial.server";
import { loadReferralSettings } from "./campaigns.server";
import type { AdvCtx } from "./context";

function randomCode(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `${prefix}${hex}`;
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function sanitizeColor(raw: unknown, fallback: string): string {
  const value = String(raw ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function sanitizeDomain(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/[^a-z0-9.-]/g, "")
    .slice(0, 120);
}

async function ensureReferralCode(admin: AdvCtx["admin"], workspaceId: string): Promise<string> {
  const { data: existing } = await admin
    .from("cf_referral_codes")
    .select("code")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (existing?.code) return String(existing.code);
  const { data: ws } = await admin.from("cf_workspaces").select("slug").eq("id", workspaceId).maybeSingle();
  const base = normalizeCode(ws?.slug ?? "").slice(0, 8) || "CF";
  let code = `${base}-${randomCode("")}`.slice(0, 20);
  for (let i = 0; i < 4; i++) {
    const { error } = await admin.from("cf_referral_codes").insert({ workspace_id: workspaceId, code });
    if (!error) return code;
    code = `${base}-${randomCode("")}`.slice(0, 20);
  }
  throw new ResponseError("Não foi possível gerar o código de indicação.", 500);
}

async function loadUsageWarnings(admin: AdvCtx["admin"], workspaceId: string) {
  const limits = await loadWorkspacePlanLimits(admin, workspaceId);
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [clients, charges, messages, members] = await Promise.all([
    admin.from("cf_clients").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
    admin
      .from("cf_charges")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .gte("created_at", monthStart.toISOString()),
    admin
      .from("cf_messages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("direction", "outbound")
      .eq("status", "sent")
      .gte("created_at", monthStart.toISOString()),
    admin
      .from("cf_workspace_members")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("status", "active"),
  ]);
  const rows = [
    { key: "clients", label: "Clientes", used: clients.count ?? 0, limit: limits.clientLimit },
    { key: "charges", label: "Cobranças no mês", used: charges.count ?? 0, limit: limits.chargeLimit },
    { key: "messages", label: "Mensagens no mês", used: messages.count ?? 0, limit: limits.messageLimit },
    { key: "members", label: "Usuários", used: members.count ?? 0, limit: limits.memberLimit },
  ];
  return rows.map((r) => {
    const pct = r.limit === null ? null : Math.round((r.used / Math.max(1, r.limit)) * 100);
    return { ...r, pct, warning: pct !== null && pct >= 80 };
  });
}

export async function handleCommercial(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action, body } = ctx;
  const section = url.searchParams.get("section") ?? "overview";
  const workspaceId = auth.workspaceId;

  if (req.method === "GET" && section === "overview") {
    assertCan(ctx.access, "finance", "view");
    const [settings, codeRes, referralsRes, benefitsRes, brandingRes, domainsRes, eventsRes, purchasesRes, warnings, program, rewardsRes] =
      await Promise.all([
        loadCommercialSettings(admin),
        admin.from("cf_referral_codes").select("code, is_active, created_at").eq("workspace_id", workspaceId).maybeSingle(),
        admin
          .from("cf_referrals")
          .select("id, referral_code, referred_email, status, fraud_flag, fraud_reason, converted_at, created_at, lifecycle_status, referred_plan_slug, approved_at, reward_released_at")
          .eq("referrer_workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(100),
        admin
          .from("cf_referral_benefits")
          .select("id, kind, amount_cents, days, status, note, created_at, applied_at")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(100),
        admin.from("cf_workspace_branding").select("*").eq("workspace_id", workspaceId).maybeSingle(),
        admin
          .from("cf_workspace_domains")
          .select("id, domain, verification_token, status, ssl_status, ownership_verified, last_checked_at, last_error, created_at")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false }),
        admin
          .from("cf_subscription_events")
          .select("id, event_type, from_plan_slug, to_plan_slug, amount_cents, metadata, created_at")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(80),
        admin
          .from("cf_plan_purchases")
          .select("id, plan_slug, plan_name, amount_cents, status, payer_email, created_at, updated_at")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(60),
        loadUsageWarnings(admin, workspaceId),
        loadReferralSettings(admin),
        admin
          .from("cf_referral_rewards")
          .select("id, referral_id, kind, percent, amount_cents, duration_days, status, note, expires_at, applied_at, created_at, uses_total, uses_remaining, period_ends_at, last_applied_at, applications_count")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
    // Etapa 51 — histórico de aplicações das recompensas em cada mensalidade (tela do cliente).
    const { listRewardApplications } = await import("./reward-apply.server");
    const rewardApplications = await listRewardApplications(admin, workspaceId).catch(() => []);

    const referrals = referralsRes.data ?? [];
    const converted = referrals.filter((r) => r.status === "converted").length;
    const abandoned = (purchasesRes.data ?? []).filter(
      (p) => p.status === "pending" && Date.now() - new Date(String(p.created_at)).getTime() > 30 * 60_000,
    );
    return jsonResponse(req, {
      data: {
        settings,
        referral_code: codeRes.data?.code ?? null,
        referral_active: Boolean(codeRes.data?.is_active ?? false),
        referrals,
        referral_stats: {
          total: referrals.length,
          converted,
          conversion_pct: referrals.length ? Math.round((converted / referrals.length) * 100) : 0,
          blocked: referrals.filter((r) => r.fraud_flag).length,
        },
        program,
        rewards: rewardsRes.data ?? [],
        reward_applications: rewardApplications,
        benefits: benefitsRes.data ?? [],
        branding: brandingRes.data ?? null,
        domains: domainsRes.data ?? [],
        subscription_events: eventsRes.data ?? [],
        purchases: purchasesRes.data ?? [],
        abandoned_checkouts: abandoned,
        usage_warnings: warnings,
      },
      error: null,
    });
  }

  // Etapa 49 — avisos promocionais exibidos na área autenticada (público autenticado/ambos).
  if (req.method === "GET" && section === "promo-notices") {
    const { data } = await admin
      .from("cf_promo_notices")
      .select("id, title, body, image_url, accent_color, button_label, button_url, audience, pages, campaign_id, referral_program, is_active, starts_at, ends_at")
      .eq("is_active", true)
      .in("audience", ["authenticated", "both"])
      .order("created_at", { ascending: false })
      .limit(20);
    const nowMs = Date.now();
    const notices = ((data ?? []) as Array<Record<string, unknown>>).filter((n) => {
      const start = n["starts_at"] ? new Date(String(n["starts_at"])).getTime() : null;
      const end = n["ends_at"] ? new Date(String(n["ends_at"])).getTime() : null;
      if (start !== null && Number.isFinite(start) && nowMs < start) return false;
      if (end !== null && Number.isFinite(end) && nowMs > end) return false;
      return true;
    });
    return jsonResponse(req, { data: { notices }, error: null });
  }

  if (req.method === "POST" && section === "referral-code") {
    assertCan(ctx.access, "finance", "edit");
    const code = await ensureReferralCode(admin, workspaceId);
    if (typeof body.is_active === "boolean") {
      await admin.from("cf_referral_codes").update({ is_active: body.is_active }).eq("workspace_id", workspaceId);
    }
    return jsonResponse(req, { data: { code }, error: null });
  }

  if (req.method === "POST" && section === "branding") {
    assertCan(ctx.access, "finance", "edit");
    // Etapa 33 — personalização de marca exige recurso habilitado pelo administrador geral.
    // A empresa cliente nunca pode liberar White Label para si própria.
    const { assertAnyFeature } = await import("../feature-access.server");
    await assertAnyFeature(
      admin,
      workspaceId,
      ["wl_logo", "wl_colors", "portal_customization"],
      auth.userId,
    );
    const patch = {
      workspace_id: workspaceId,
      commercial_name: String(body.commercial_name ?? "").trim().slice(0, 120),
      logo_url: String(body.logo_url ?? "").trim().slice(0, 500),
      primary_color: sanitizeColor(body.primary_color, "#111827"),
      accent_color: sanitizeColor(body.accent_color, "#2563eb"),
      surface_color: sanitizeColor(body.surface_color, "#ffffff"),
      portal_title: String(body.portal_title ?? "").trim().slice(0, 120),
      portal_welcome: String(body.portal_welcome ?? "").trim().slice(0, 500),
      document_footer: String(body.document_footer ?? "").trim().slice(0, 500),
      message_signature: String(body.message_signature ?? "").trim().slice(0, 300),
      receipt_header: String(body.receipt_header ?? "").trim().slice(0, 300),
      updated_by: auth.userId,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await admin
      .from("cf_workspace_branding")
      .upsert(patch, { onConflict: "workspace_id" })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível salvar a identidade visual.", 500);
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "POST" && section === "domains") {
    assertCan(ctx.access, "finance", "edit");
    // Etapa 33 — domínio próprio exige o recurso wl_custom_domain habilitado para a empresa.
    const { assertFeature } = await import("../feature-access.server");
    await assertFeature(admin, workspaceId, "wl_custom_domain", auth.userId);
    if (action === "verify") {
      const domainId = String(body.domain_id ?? "").trim();
      const { data: row } = await admin
        .from("cf_workspace_domains")
        .select("id, domain, verification_token")
        .eq("id", domainId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (!row) throw new ResponseError("Domínio não encontrado.", 404);
      const host = `_cf-verify.${row.domain}`;
      let verified = false;
      let errorText = "";
      try {
        const resp = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=TXT`, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(8000),
        });
        const json = (await resp.json().catch(() => ({}))) as { Answer?: Array<{ data?: string }> };
        const answers = (json.Answer ?? []).map((a) => String(a.data ?? "").replace(/"/g, ""));
        verified = answers.some((txt) => txt.includes(String(row.verification_token)));
        if (!verified) errorText = `Registro TXT ${host} não encontrado com o token informado.`;
      } catch (err) {
        errorText = err instanceof Error ? err.message : "Falha ao consultar DNS.";
      }
      const { data: updated } = await admin
        .from("cf_workspace_domains")
        .update({
          status: verified ? "verified" : "pending",
          ownership_verified: verified,
          ssl_status: verified ? "pending" : "not_configured",
          last_checked_at: new Date().toISOString(),
          last_error: errorText,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id)
        .select("*")
        .single();
      await admin.from("cf_domain_verification_logs").insert({
        scope: "workspace",
        domain: String(row.domain),
        workspace_id: workspaceId,
        check_type: "dns_txt",
        success: verified,
        detail: errorText || "Registro TXT confirmado.",
        checked_by: auth.userId,
      });
      return jsonResponse(req, { data: updated, error: null });
    }
    const domain = sanitizeDomain(body.domain);
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) {
      throw new ResponseError("Informe um domínio válido, como portal.suaempresa.com.br.", 400);
    }
    const token = `cf-verify-${randomToken()}`;
    const { data, error } = await admin
      .from("cf_workspace_domains")
      .insert({
        workspace_id: workspaceId,
        domain,
        verification_token: token,
        status: "pending",
        ssl_status: "not_configured",
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível cadastrar o domínio. Verifique se já está em uso.", 409);
    return jsonResponse(req, { data, error: null }, 201);
  }

  if (req.method === "POST" && section === "domains" && action === "remove") {
    assertCan(ctx.access, "finance", "delete");
    const domainId = String(body.domain_id ?? "").trim();
    await admin.from("cf_workspace_domains").delete().eq("id", domainId).eq("workspace_id", workspaceId);
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }

  if (req.method === "POST" && section === "recover-checkout") {
    assertCan(ctx.access, "finance", "edit");
    const purchaseId = String(body.purchase_id ?? "").trim();
    const { data: purchase } = await admin
      .from("cf_plan_purchases")
      .select("id, plan_slug, plan_name, amount_cents, status")
      .eq("id", purchaseId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!purchase) throw new ResponseError("Compra não encontrada.", 404);
    if (purchase.status !== "pending") throw new ResponseError("Esta compra não está pendente.", 409);
    await logSubscriptionEvent(admin, {
      workspaceId,
      eventType: "checkout_recovered",
      toPlanSlug: String(purchase.plan_slug ?? ""),
      amountCents: Number(purchase.amount_cents ?? 0),
      metadata: { purchase_id: purchase.id, origin: "workspace_panel" },
      actorUserId: auth.userId,
    });
    return jsonResponse(req, {
      data: { recovered: true, plan_slug: purchase.plan_slug, checkout_url: `/?plano=${purchase.plan_slug}` },
      error: null,
    });
  }

  return jsonResponse(req, { data: null, error: "Recurso comercial não encontrado." }, 404);
}
