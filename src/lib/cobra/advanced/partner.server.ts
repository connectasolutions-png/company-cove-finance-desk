import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { sha256Hex } from "../crypto.server";
import { createAdminClient, requireAuthenticatedUser, ResponseError } from "../supabase.server";
import { sendSupportEmail } from "../support.server";
import { OFFICIAL_PLANS } from "@/lib/plans";
import { canAddSubReseller } from "./partner-commerce";
import {
  canCreateSubReseller,
  canManagePartner,
  computeCommissionCents,
  isDomainLive,
  isPartnerActive,
  isValidDomain,
  sanitizeColor,
  sanitizeDomain,
  sanitizeHttpsUrl,
  sanitizeSlug,
  summarizeCommissions,
  summarizePortfolio,
  validateOffer,
  withinCompanyLimit,
  type PartnerKind,
} from "./partner-rules";

export interface PartnerRow {
  id: string;
  parent_partner_id: string | null;
  kind: PartnerKind;
  legal_name: string;
  commercial_name: string;
  slug: string;
  contact_email: string;
  status: string;
  license_cost_cents: number;
  commission_pct: number;
  max_discount_pct: number;
  can_set_prices: boolean;
  can_create_offers: boolean;
  can_create_sub_resellers: boolean;
  allowed_plan_slugs: string[];
  max_client_companies: number;
  min_payout_cents?: number;
  logo_url: string;
  favicon_url: string;
  primary_color: string;
  accent_color: string;
  surface_color: string;
  institutional_headline: string;
  institutional_text: string;
  plans_headline: string;
  email_sender_name: string;
  email_footer: string;
  portal_title: string;
  portal_welcome: string;
  portal_logo_url: string;
  created_at: string;
  updated_at: string;
}

export interface PartnerSession {
  userId: string;
  email: string;
  admin: SupabaseClient;
  partner: PartnerRow;
  role: string;
}

function randomToken(bytes = 16): string {
  const arr = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Carrega o parceiro do usuário autenticado (preferindo vínculo owner). */
export async function requirePartnerSession(req: Request): Promise<PartnerSession> {
  const { userId, email, admin } = await requireAuthenticatedUser(req);
  const { data: memberships, error } = await admin
    .from("cf_partner_members")
    .select("partner_id, role, status")
    .eq("user_id", userId)
    .eq("status", "active");
  if (error) throw new ResponseError("Não foi possível validar o acesso de parceiro.", 500);
  const list = memberships ?? [];
  if (!list.length) throw new ResponseError("Acesso restrito a parceiros e revendedores.", 403);
  const ordered = [...list].sort((a, b) => (a.role === "owner" ? -1 : b.role === "owner" ? 1 : 0));
  const chosen = ordered[0];
  const { data: partner } = await admin
    .from("cf_partners")
    .select("*")
    .eq("id", chosen.partner_id)
    .maybeSingle();
  if (!partner) throw new ResponseError("Parceiro não encontrado.", 404);
  if (!isPartnerActive(String(partner.status))) {
    throw new ResponseError("Parceiro suspenso ou cancelado. Fale com o administrador da plataforma.", 403);
  }
  // Etapa 22 — parceiro criado pelo administrador global só opera depois de aprovado.
  const approval = String((partner as Record<string, unknown>)["approval_status"] ?? "approved");
  if (approval !== "approved") {
    throw new ResponseError(
      approval === "rejected"
        ? "Cadastro de parceiro recusado pelo administrador da plataforma."
        : "Cadastro de parceiro aguardando aprovação do administrador da plataforma.",
      403,
    );
  }
  return { userId, email, admin, partner: partner as PartnerRow, role: String(chosen.role) };
}

/**
 * Etapa 43 — o painel de parceiros também respeita a matriz central de recursos.
 * A autorização é sempre verificada no servidor, usando a empresa do usuário autenticado
 * (plano + liberações do administrador geral + permissões individuais). Sem empresa ativa
 * ou sem o recurso habilitado, o acesso é negado — nunca liberado por suposição.
 */
export async function assertPartnerFeature(
  admin: SupabaseClient,
  userId: string,
  featureKeys: string[],
  partner?: PartnerRow,
): Promise<void> {
  const { data: membership } = await admin
    .from("cf_workspace_members")
    .select("workspace_id, status")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!membership?.workspace_id) {
    // Contexto duplo do administrador geral: sem empresa própria vinculada, o global_admin
    // continua podendo operar o painel de parceiros (a autorização administrativa é validada
    // em requireGlobalAdmin nos endpoints administrativos).
    const { data: isAdmin } = await admin.rpc("has_role", {
      _user_id: userId,
      _role: "global_admin",
    });
    if (isAdmin === true) return;
    // Parceiro aprovado pelo administrador geral sem empresa própria: mantém o acesso ao
    // painel, mas White Label/domínio só com autorização expressa (white_label_approved).
    const partnerRow = partner as unknown as Record<string, unknown> | undefined;
    const approved = String(partnerRow?.["approval_status"] ?? "approved") === "approved";
    const needsWhiteLabel = featureKeys.some((k) => k.startsWith("wl_"));
    const whiteLabelOk = !needsWhiteLabel || partnerRow?.["white_label_approved"] === true;
    if (approved && whiteLabelOk) return;
    throw new ResponseError(
      "Seu usuário não está vinculado a uma empresa ativa com o recurso de parceiros habilitado.",
      403,
    );
  }
  const { assertAnyFeature } = await import("../feature-access.server");
  await assertAnyFeature(admin, String(membership.workspace_id), featureKeys, userId);
}

/** IDs do parceiro + sub-revendedores descendentes (escopo de leitura). */
export async function partnerScopeIds(admin: SupabaseClient, rootId: string): Promise<string[]> {
  const { data } = await admin.from("cf_partners").select("id, parent_partner_id");
  const rows = (data ?? []) as Array<{ id: string; parent_partner_id: string | null }>;
  const scope = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of rows) {
      if (row.parent_partner_id && scope.has(row.parent_partner_id) && !scope.has(row.id)) {
        scope.add(row.id);
        changed = true;
      }
    }
  }
  return Array.from(scope);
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

async function loadPortfolio(admin: SupabaseClient, partnerIds: string[]) {
  const { data: links } = await admin
    .from("cf_partner_workspaces")
    .select("id, partner_id, workspace_id, status, notes, created_at, updated_at")
    .in("partner_id", partnerIds)
    .order("created_at", { ascending: false });
  const rows = links ?? [];
  const wsIds = rows.map((r) => String(r.workspace_id));
  if (!wsIds.length) return { links: [], companies: [], summary: summarizePortfolio([]) };
  const [wsRes, subsRes] = await Promise.all([
    admin.from("cf_workspaces").select("id, name, slug, email, created_at").in("id", wsIds),
    admin
      .from("cf_workspace_subscriptions")
      .select("workspace_id, status, price_cents, billing_type, next_due_at, cf_platform_plans(name, slug)")
      .in("workspace_id", wsIds),
  ]);
  const wsMap = new Map((wsRes.data ?? []).map((w) => [String(w.id), w]));
  const subMap = new Map((subsRes.data ?? []).map((s) => [String(s.workspace_id), s]));
  const companies = rows.map((link) => {
    const ws = wsMap.get(String(link.workspace_id));
    const sub = subMap.get(String(link.workspace_id));
    const plan = (sub?.cf_platform_plans ?? null) as { name?: string; slug?: string } | null;
    return {
      link_id: link.id,
      partner_id: link.partner_id,
      workspace_id: link.workspace_id,
      status: link.status,
      notes: link.notes,
      created_at: link.created_at,
      company_name: String(ws?.name ?? "Empresa"),
      company_slug: String(ws?.slug ?? ""),
      company_email: String(ws?.email ?? ""),
      subscription_status: sub?.status ?? null,
      price_cents: Number(sub?.price_cents ?? 0),
      billing_type: sub?.billing_type ?? null,
      next_due_at: sub?.next_due_at ?? null,
      plan_name: String(plan?.name ?? ""),
      plan_slug: String(plan?.slug ?? ""),
    };
  });
  const summary = summarizePortfolio(
    companies.map((c) => ({
      workspace_id: String(c.workspace_id),
      status: String(c.status),
      subscription_status: c.subscription_status,
      price_cents: c.price_cents,
    })),
  );
  return { links: rows, companies, summary };
}

async function loadDomains(admin: SupabaseClient, partnerIds: string[]) {
  const { data } = await admin
    .from("cf_partner_domains")
    .select("id, partner_id, domain, verification_token, status, ssl_status, ownership_verified, is_primary, last_checked_at, last_error, created_at")
    .in("partner_id", partnerIds)
    .order("created_at", { ascending: false });
  return data ?? [];
}

async function loadOffers(admin: SupabaseClient, partnerIds: string[]) {
  const { data } = await admin
    .from("cf_partner_offers")
    .select("id, partner_id, name, plan_slug, billing_type, price_cents, benefits, active, offer_code, expires_at, max_redemptions, redemptions_count, created_at, updated_at")
    .in("partner_id", partnerIds)
    .order("created_at", { ascending: false });
  return data ?? [];
}

async function loadCommissions(admin: SupabaseClient, partnerIds: string[]) {
  const { data } = await admin
    .from("cf_partner_commissions")
    .select("id, partner_id, workspace_id, reference_type, reference_id, base_cents, pct, amount_cents, status, note, created_at")
    .in("partner_id", partnerIds)
    .order("created_at", { ascending: false })
    .limit(200);
  return data ?? [];
}

async function loadInvites(admin: SupabaseClient, partnerIds: string[]) {
  const { data } = await admin
    .from("cf_partner_company_invites")
    .select("id, partner_id, company_name, email, plan_slug, status, workspace_id, expires_at, accepted_at, created_at")
    .in("partner_id", partnerIds)
    .order("created_at", { ascending: false })
    .limit(100);
  return data ?? [];
}

async function loadSubResellers(admin: SupabaseClient, partnerIds: string[]) {
  const { data } = await admin
    .from("cf_partners")
    .select("id, parent_partner_id, kind, commercial_name, slug, contact_email, status, approval_status, commission_pct, created_at")
    .in("parent_partner_id", partnerIds)
    .order("created_at", { ascending: false });
  return data ?? [];
}

function officialPrice(slug: string): number | null {
  const plan = OFFICIAL_PLANS.find((p) => p.slug === slug);
  return plan ? plan.priceCents : null;
}

export async function handlePartner(req: Request): Promise<Response> {
  const session = await requirePartnerSession(req);
  const { admin, partner, role, userId, email } = session;
  const url = new URL(req.url);
  const section = url.searchParams.get("section") ?? "overview";
  const action = url.searchParams.get("action") ?? "";
  const body =
    req.method === "GET" || req.method === "DELETE"
      ? {}
      : ((await req.json().catch(() => ({}))) as Record<string, unknown>);
  const scopeIds = await partnerScopeIds(admin, partner.id);

  // Etapa 43 — cada área do painel de parceiros exige o recurso correspondente na matriz central.
  // Nenhum recurso especial (White Label, revenda, sub-revenda, comissões, repasses) é liberado por suposição.
  const PARTNER_SECTION_FEATURES: Record<string, string[]> = {
    access: ["pt_panel", "pt_program"],
    overview: ["pt_panel", "pt_program"],
    payouts: ["pt_payouts"],
    branding: ["wl_logo", "wl_colors", "wl_white_label"],
    domains: ["wl_custom_domain"],
    offers: ["pt_reseller", "pt_program"],
    companies: ["pt_managed_companies", "pt_program"],
    "sub-resellers": ["pt_sub_reseller"],
    evolution: ["pt_panel", "pt_program"],
  };
  const sectionFeatures = PARTNER_SECTION_FEATURES[section];
  if (sectionFeatures) {
    await assertPartnerFeature(admin, userId, sectionFeatures, partner);
  }

  if (req.method === "GET" && section === "access") {
    return jsonResponse(req, {
      data: {
        partner: {
          id: partner.id,
          commercial_name: partner.commercial_name,
          kind: partner.kind,
          status: partner.status,
        },
        role,
      },
      error: null,
    });
  }

  if (req.method === "GET" && section === "overview") {
    const { loadPartnerWallet } = await import("./partner-commerce.server");
    const [portfolio, domains, offers, commissions, invites, subResellers, wallet] = await Promise.all([
      loadPortfolio(admin, scopeIds),
      loadDomains(admin, scopeIds),
      loadOffers(admin, scopeIds),
      loadCommissions(admin, scopeIds),
      loadInvites(admin, scopeIds),
      loadSubResellers(admin, scopeIds),
      loadPartnerWallet(admin, scopeIds),
    ]);
    // Etapa 22 — carteira de repasse é sempre do próprio parceiro autenticado; comissões de
    // sub-revendedores aparecem na listagem, mas não entram no saldo sacável do parceiro principal.
    const ownWallet = scopeIds.length > 1 ? await loadPartnerWallet(admin, [partner.id]) : wallet;
    return jsonResponse(req, {
      data: {
        partner,
        role,
        can_manage: canManagePartner(role),
        can_create_sub_resellers: canCreateSubReseller({
          kind: partner.kind,
          status: partner.status,
          can_create_sub_resellers: partner.can_create_sub_resellers,
          role,
        }),
        scope_partner_ids: scopeIds,
        official_plans: OFFICIAL_PLANS.map((p) => ({
          slug: p.slug,
          name: p.name,
          price_cents: p.priceCents,
          billing_type: p.billingType,
        })),
        companies: portfolio.companies,
        portfolio_summary: portfolio.summary,
        domains,
        offers,
        commissions,
        commission_summary: summarizeCommissions(
          commissions.map((c) => ({ status: String(c.status), amount_cents: Number(c.amount_cents ?? 0) })),
        ),
        invites,
        sub_resellers: subResellers,
        hierarchy: {
          parent_partner_id: partner.parent_partner_id ?? null,
          parent_commission_pct: Number((partner as unknown as Record<string, unknown>)["parent_commission_pct"] ?? 0),
          max_sub_resellers: Number((partner as unknown as Record<string, unknown>)["max_sub_resellers"] ?? 0),
          white_label_approved: Boolean((partner as unknown as Record<string, unknown>)["white_label_approved"]),
          sub_resellers_count: subResellers.length,
        },
        attributions: wallet.attributions,
        payouts: ownWallet.payouts,
        payout_requests: ownWallet.payout_requests,
        wallet_summary: ownWallet.wallet_summary,
      },
      error: null,
    });
  }

  // Etapa 19 — solicitação de repasse: apenas registro administrativo, sem transferência real.
  if (req.method === "POST" && section === "payouts") {
    if (!canManagePartner(role)) throw new ResponseError("Sem permissão para solicitar repasse.", 403);
    if (action === "cancel") {
      const requestId = String(body.request_id ?? "").trim();
      const { data: row } = await admin
        .from("cf_partner_payout_requests")
        .select("id, partner_id, status")
        .eq("id", requestId)
        .eq("partner_id", partner.id)
        .maybeSingle();
      if (!row) throw new ResponseError("Solicitação não encontrada.", 404);
      if (row.status !== "requested") {
        throw new ResponseError("Somente solicitações ainda em análise podem ser canceladas.", 409);
      }
      const { data: updated, error } = await admin
        .from("cf_partner_payout_requests")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("id", row.id)
        .select("*")
        .single();
      if (error || !updated) throw new ResponseError("Não foi possível cancelar a solicitação.", 500);
      await audit(admin, userId, "partner.payout_request_cancelled", { partner_id: partner.id, request_id: row.id });
      return jsonResponse(req, { data: updated, error: null });
    }
    const amountCents = Math.round(Number(body.amount_cents) || 0);
    if (amountCents <= 0) throw new ResponseError("Informe o valor do repasse.", 400);
    const { loadPartnerWallet } = await import("./partner-commerce.server");
    // Saldo de repasse é sempre do próprio parceiro autenticado (nunca do escopo de sub-revendedores).
    const wallet = await loadPartnerWallet(admin, [partner.id]);
    const pendingRequests = wallet.payout_requests
      .filter((r) => r.status === "requested" || r.status === "approved")
      .reduce((acc, r) => acc + Number(r.amount_cents ?? 0), 0);
    const available = Math.max(0, wallet.wallet_summary.available_cents - pendingRequests);
    const minPayout = Number(partner.min_payout_cents ?? 0);
    if (minPayout > 0 && amountCents < minPayout) {
      throw new ResponseError(`O valor mínimo para repasse é ${(minPayout / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`, 400);
    }
    if (amountCents > available) {
      throw new ResponseError("Valor acima do saldo disponível para repasse.", 409);
    }
    const { data, error } = await admin
      .from("cf_partner_payout_requests")
      .insert({
        partner_id: partner.id,
        requested_by: userId,
        amount_cents: amountCents,
        status: "requested",
        method: ["manual", "pix", "transferencia", "credito"].includes(String(body.method))
          ? String(body.method)
          : "manual",
        note: String(body.note ?? "").trim().slice(0, 300),
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível registrar a solicitação de repasse.", 500);
    await audit(admin, userId, "partner.payout_requested", {
      partner_id: partner.id,
      request_id: data.id,
      amount_cents: amountCents,
    });
    return jsonResponse(req, { data, error: null }, 201);
  }

  if (req.method === "POST" && section === "branding") {
    if (!canManagePartner(role)) throw new ResponseError("Sem permissão para alterar a identidade.", 403);
    const patch = {
      commercial_name: String(body.commercial_name ?? partner.commercial_name).trim().slice(0, 120),
      legal_name: String(body.legal_name ?? partner.legal_name).trim().slice(0, 160),
      logo_url: sanitizeHttpsUrl(body.logo_url ?? partner.logo_url),
      favicon_url: sanitizeHttpsUrl(body.favicon_url ?? partner.favicon_url),
      primary_color: sanitizeColor(body.primary_color, partner.primary_color),
      accent_color: sanitizeColor(body.accent_color, partner.accent_color),
      surface_color: sanitizeColor(body.surface_color, partner.surface_color),
      institutional_headline: String(body.institutional_headline ?? partner.institutional_headline).trim().slice(0, 160),
      institutional_text: String(body.institutional_text ?? partner.institutional_text).trim().slice(0, 2000),
      plans_headline: String(body.plans_headline ?? partner.plans_headline).trim().slice(0, 160),
      email_sender_name: String(body.email_sender_name ?? partner.email_sender_name).trim().slice(0, 120),
      email_footer: String(body.email_footer ?? partner.email_footer).trim().slice(0, 500),
      portal_title: String(body.portal_title ?? partner.portal_title).trim().slice(0, 120),
      portal_welcome: String(body.portal_welcome ?? partner.portal_welcome).trim().slice(0, 500),
      portal_logo_url: sanitizeHttpsUrl(body.portal_logo_url ?? partner.portal_logo_url),
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await admin
      .from("cf_partners")
      .update(patch)
      .eq("id", partner.id)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível salvar a identidade do parceiro.", 500);
    await audit(admin, userId, "partner.branding_updated", { partner_id: partner.id });
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "POST" && section === "domains") {
    if (!canManagePartner(role)) throw new ResponseError("Sem permissão para gerenciar domínios.", 403);
    if (action === "verify") {
      const domainId = String(body.domain_id ?? "").trim();
      const { data: row } = await admin
        .from("cf_partner_domains")
        .select("id, partner_id, domain, verification_token")
        .eq("id", domainId)
        .in("partner_id", scopeIds)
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
        .from("cf_partner_domains")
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
        scope: "partner",
        domain: String(row.domain),
        partner_id: row.partner_id,
        check_type: "dns_txt",
        success: verified,
        detail: errorText || "Registro TXT confirmado.",
        checked_by: userId,
      });
      await audit(admin, userId, "partner.domain_verified", {
        partner_id: row.partner_id,
        domain: row.domain,
        verified,
      });
      return jsonResponse(req, { data: updated, error: null });
    }
    if (action === "primary") {
      const domainId = String(body.domain_id ?? "").trim();
      const { data: row } = await admin
        .from("cf_partner_domains")
        .select("id, partner_id, status, ownership_verified, ssl_status")
        .eq("id", domainId)
        .in("partner_id", scopeIds)
        .maybeSingle();
      if (!row) throw new ResponseError("Domínio não encontrado.", 404);
      if (!isDomainLive(row as { status: string; ownership_verified: boolean; ssl_status: string })) {
        throw new ResponseError("Só é possível definir como principal um domínio verificado com SSL emitido.", 409);
      }
      await admin
        .from("cf_partner_domains")
        .update({ is_primary: false, updated_at: new Date().toISOString() })
        .eq("partner_id", row.partner_id)
        .eq("is_primary", true);
      const { data: updated } = await admin
        .from("cf_partner_domains")
        .update({ is_primary: true, updated_at: new Date().toISOString() })
        .eq("id", row.id)
        .select("*")
        .single();
      await audit(admin, userId, "partner.domain_primary", { partner_id: row.partner_id, domain_id: row.id });
      return jsonResponse(req, { data: updated, error: null });
    }
    if (action === "remove") {
      const domainId = String(body.domain_id ?? "").trim();
      const { data: row } = await admin
        .from("cf_partner_domains")
        .select("id, partner_id, domain")
        .eq("id", domainId)
        .in("partner_id", scopeIds)
        .maybeSingle();
      if (!row) throw new ResponseError("Domínio não encontrado.", 404);
      await admin.from("cf_partner_domains").delete().eq("id", row.id);
      await audit(admin, userId, "partner.domain_removed", { partner_id: row.partner_id, domain: row.domain });
      return jsonResponse(req, { data: { deleted: true }, error: null });
    }
    const domain = sanitizeDomain(body.domain);
    if (!isValidDomain(domain)) {
      throw new ResponseError("Informe um domínio válido, como app.suamarca.com.br.", 400);
    }
    const token = `cf-partner-verify-${randomToken()}`;
    const { data, error } = await admin
      .from("cf_partner_domains")
      .insert({
        partner_id: partner.id,
        domain,
        verification_token: token,
        status: "pending",
        ssl_status: "not_configured",
      })
      .select("*")
      .single();
    if (error || !data) {
      throw new ResponseError("Não foi possível cadastrar o domínio. Ele pode já estar em uso.", 409);
    }
    await audit(admin, userId, "partner.domain_added", { partner_id: partner.id, domain });
    return jsonResponse(req, { data, error: null }, 201);
  }

  if (req.method === "POST" && section === "offers") {
    if (!canManagePartner(role)) throw new ResponseError("Sem permissão para gerenciar ofertas.", 403);
    if (action === "remove") {
      const offerId = String(body.offer_id ?? "").trim();
      await admin.from("cf_partner_offers").delete().eq("id", offerId).eq("partner_id", partner.id);
      return jsonResponse(req, { data: { deleted: true }, error: null });
    }
    const planSlug = String(body.plan_slug ?? "").trim();
    const priceCents = Math.round(Number(body.price_cents) || 0);
    const check = validateOffer({
      planSlug,
      priceCents,
      officialPriceCents: officialPrice(planSlug),
      allowedPlanSlugs: partner.allowed_plan_slugs ?? [],
      licenseCostCents: Number(partner.license_cost_cents ?? 0),
      maxDiscountPct: Number(partner.max_discount_pct ?? 0),
      canSetPrices: Boolean(partner.can_set_prices),
      canCreateOffers: Boolean(partner.can_create_offers),
    });
    if (!check.ok) throw new ResponseError(check.error ?? "Oferta inválida.", 400);
    const plan = OFFICIAL_PLANS.find((p) => p.slug === planSlug);
    // Etapa 19 — código público da oferta (link de venda) e vigência. Comissão nunca é definida pelo parceiro.
    const rawOfferCode = String(body.offer_code ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, 40);
    const offerCode = rawOfferCode || `of-${randomToken(4)}`;
    const expiresRaw = String(body.expires_at ?? "").trim();
    const expiresAt = expiresRaw && !Number.isNaN(new Date(expiresRaw).getTime()) ? new Date(expiresRaw).toISOString() : null;
    const maxRedemptions = Math.max(0, Math.round(Number(body.max_redemptions) || 0));
    const patch = {
      partner_id: partner.id,
      name: String(body.name ?? "").trim().slice(0, 120) || `Oferta ${plan?.name ?? planSlug}`,
      plan_slug: planSlug,
      billing_type: plan?.billingType ?? "monthly",
      price_cents: priceCents,
      benefits: String(body.benefits ?? "").trim().slice(0, 1000),
      active: body.active === undefined ? true : Boolean(body.active),
      offer_code: offerCode,
      expires_at: expiresAt,
      max_redemptions: maxRedemptions,
      updated_at: new Date().toISOString(),
    };
    const offerId = String(body.offer_id ?? "").trim();
    const query = offerId
      ? admin.from("cf_partner_offers").update(patch).eq("id", offerId).eq("partner_id", partner.id)
      : admin.from("cf_partner_offers").insert(patch);
    const { data, error } = await query.select("*").single();
    if (error || !data) throw new ResponseError("Não foi possível salvar a oferta.", 500);
    await audit(admin, userId, "partner.offer_saved", { partner_id: partner.id, offer_id: data.id });
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "POST" && section === "companies") {
    if (!canManagePartner(role)) throw new ResponseError("Sem permissão para gerenciar a carteira.", 403);
    if (action === "invite") {
      const companyName = String(body.company_name ?? "").trim().slice(0, 120);
      const inviteEmail = String(body.email ?? "").trim().toLowerCase().slice(0, 160);
      const planSlug = String(body.plan_slug ?? "").trim();
      if (companyName.length < 2) throw new ResponseError("Informe o nome da empresa cliente.", 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail)) throw new ResponseError("Informe um e-mail válido.", 400);
      if (planSlug && !(partner.allowed_plan_slugs ?? []).includes(planSlug)) {
        throw new ResponseError("Este plano não está liberado para o parceiro.", 400);
      }
      const { count } = await admin
        .from("cf_partner_workspaces")
        .select("id", { count: "exact", head: true })
        .eq("partner_id", partner.id);
      if (!withinCompanyLimit(count ?? 0, Number(partner.max_client_companies ?? 0))) {
        throw new ResponseError("Limite de empresas clientes do parceiro atingido.", 409);
      }
      const token = randomToken(24);
      const tokenHash = await sha256Hex(token);
      const { data: invite, error } = await admin
        .from("cf_partner_company_invites")
        .insert({
          partner_id: partner.id,
          company_name: companyName,
          email: inviteEmail,
          plan_slug: planSlug,
          token_hash: tokenHash,
          status: "pending",
          invited_by: userId,
          expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
        })
        .select("id, company_name, email, plan_slug, status, expires_at, created_at")
        .single();
      if (error || !invite) throw new ResponseError("Não foi possível criar o convite.", 500);
      const origin = new URL(req.url).origin;
      const link = `${origin}/convite-parceiro?token=${token}`;
      const brand = partner.commercial_name || "Connect Finance";
      const emailResult = await sendSupportEmail({
        to: inviteEmail,
        subject: `${brand}: convite para ativar sua empresa`,
        text: [
          `Olá! ${brand} convidou ${companyName} para usar a plataforma de gestão financeira.`,
          "",
          "Crie sua conta ou entre com seu e-mail e acesse o link para vincular sua empresa automaticamente:",
          link,
          "",
          "O convite expira em 7 dias.",
        ].join("\n"),
      });
      await audit(admin, userId, "partner.company_invited", {
        partner_id: partner.id,
        invite_id: invite.id,
        email: inviteEmail,
      });
      return jsonResponse(
        req,
        { data: { invite, email_sent: emailResult.sent, invite_link: link }, error: null },
        201,
      );
    }
    if (action === "revoke-invite") {
      const inviteId = String(body.invite_id ?? "").trim();
      const { data } = await admin
        .from("cf_partner_company_invites")
        .update({ status: "revoked" })
        .eq("id", inviteId)
        .eq("partner_id", partner.id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();
      if (!data) throw new ResponseError("Convite não encontrado.", 404);
      return jsonResponse(req, { data: { revoked: true }, error: null });
    }
    if (action === "suspend" || action === "activate") {
      const linkId = String(body.link_id ?? "").trim();
      const nextStatus = action === "suspend" ? "suspended" : "active";
      const { data: link } = await admin
        .from("cf_partner_workspaces")
        .select("id, partner_id, workspace_id")
        .eq("id", linkId)
        .eq("partner_id", partner.id)
        .maybeSingle();
      if (!link) throw new ResponseError("Empresa não encontrada na sua carteira.", 404);
      const { data: updated, error } = await admin
        .from("cf_partner_workspaces")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq("id", link.id)
        .select("*")
        .single();
      if (error || !updated) throw new ResponseError("Não foi possível atualizar a empresa.", 500);
      await audit(admin, userId, `partner.company_${nextStatus}`, {
        partner_id: partner.id,
        workspace_id: link.workspace_id,
      });
      return jsonResponse(req, { data: updated, error: null });
    }
    if (action === "commission") {
      const linkId = String(body.link_id ?? "").trim();
      const baseCents = Math.max(0, Math.round(Number(body.base_cents) || 0));
      const { data: link } = await admin
        .from("cf_partner_workspaces")
        .select("id, workspace_id")
        .eq("id", linkId)
        .eq("partner_id", partner.id)
        .maybeSingle();
      if (!link) throw new ResponseError("Empresa não encontrada na sua carteira.", 404);
      if (baseCents <= 0) throw new ResponseError("Informe o valor base da comissão.", 400);
      const pct = Number(partner.commission_pct ?? 0);
      const { data, error } = await admin
        .from("cf_partner_commissions")
        .insert({
          partner_id: partner.id,
          workspace_id: link.workspace_id,
          reference_type: "manual",
          base_cents: baseCents,
          pct,
          amount_cents: computeCommissionCents(baseCents, pct),
          status: "pending",
          note: String(body.note ?? "").trim().slice(0, 300),
          created_by: userId,
        })
        .select("*")
        .single();
      if (error || !data) throw new ResponseError("Não foi possível registrar a comissão.", 500);
      await audit(admin, userId, "partner.commission_created", { partner_id: partner.id, commission_id: data.id });
      return jsonResponse(req, { data, error: null }, 201);
    }
    throw new ResponseError("Ação de carteira inválida.", 400);
  }

  if (req.method === "POST" && section === "sub-resellers") {
    if (
      !canCreateSubReseller({
        kind: partner.kind,
        status: partner.status,
        can_create_sub_resellers: Boolean(partner.can_create_sub_resellers),
        role,
      })
    ) {
      throw new ResponseError("Você não está autorizado a criar sub-revendedores.", 403);
    }
    const name = String(body.commercial_name ?? "").trim().slice(0, 120);
    if (name.length < 2) throw new ResponseError("Informe o nome comercial do sub-revendedor.", 400);
    // Etapa 37 — limite de hierarquia definido pelo administrador global.
    const { count: subCount } = await admin
      .from("cf_partners")
      .select("id", { count: "exact", head: true })
      .eq("parent_partner_id", partner.id);
    const limitCheck = canAddSubReseller({
      currentCount: subCount ?? 0,
      maxSubResellers: Number((partner as unknown as Record<string, unknown>)["max_sub_resellers"] ?? 0),
    });
    if (!limitCheck.ok) throw new ResponseError(limitCheck.error ?? "Limite de sub-revendedores atingido.", 409);
    const slugBase = sanitizeSlug(body.slug || name) || "sub";
    const slug = `${slugBase}-${randomToken(3)}`;
    const { data, error } = await admin
      .from("cf_partners")
      .insert({
        parent_partner_id: partner.id,
        kind: "sub_reseller",
        partner_model: "sub_reseller",
        // Etapa 37 — sub-revendedor criado pelo parceiro depende de aprovação administrativa
        // antes de vender, atribuir comissões ou acessar dados financeiros.
        approval_status: "pending",
        commercial_name: name,
        legal_name: String(body.legal_name ?? "").trim().slice(0, 160),
        slug,
        contact_email: String(body.contact_email ?? "").trim().toLowerCase().slice(0, 160),
        status: "active",
        license_cost_cents: Number(partner.license_cost_cents ?? 0),
        commission_pct: Math.min(Number(partner.commission_pct ?? 0), 100),
        max_discount_pct: Math.min(Number(partner.max_discount_pct ?? 0), 100),
        can_set_prices: false,
        can_create_offers: false,
        can_create_sub_resellers: false,
        allowed_plan_slugs: partner.allowed_plan_slugs ?? [],
        max_client_companies: 0,
        created_by: userId,
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível criar o sub-revendedor.", 500);
    await audit(admin, userId, "partner.sub_reseller_created", {
      partner_id: partner.id,
      sub_reseller_id: data.id,
    });
    return jsonResponse(req, { data, error: null }, 201);
  }

  // Etapa 67 — Evolution API própria do comprador White Label (WhatsApp por empresa cliente).
  if (section === "evolution") {
    const evo = await import("./partner-evolution.server");
    if (req.method === "GET") {
      const [config, instances, eventsRes] = await Promise.all([
        evo.loadPartnerEvolutionConfig(admin, partner.id),
        evo.listPartnerInstances(admin, partner.id),
        admin
          .from("cf_evolution_connection_events")
          .select("id, workspace_id, instance_name, event_type, status, detail, created_at")
          .eq("partner_id", partner.id)
          .order("created_at", { ascending: false })
          .limit(30),
      ]);
      return jsonResponse(req, {
        data: {
          config,
          instances,
          events: eventsRes.data ?? [],
          can_manage: canManagePartner(role),
          companies: (await loadPortfolio(admin, [partner.id])).companies.map((c) => ({
            workspace_id: c.workspace_id,
            company_name: c.company_name,
          })),
        },
        error: null,
      });
    }
    if (req.method === "POST") {
      if (!canManagePartner(role)) {
        throw new ResponseError("Sem permissão para gerenciar a Evolution API do parceiro.", 403);
      }
      const workspaceId = String(body["workspace_id"] ?? "").trim();
      if (action === "save") {
        const saved = await evo.savePartnerEvolutionConfig(admin, partner.id, userId, body);
        await audit(admin, userId, "partner.evolution_config_saved", {
          partner_id: partner.id,
          mode: saved.mode,
        });
        return jsonResponse(req, { data: saved, error: null });
      }
      if (action === "test") {
        const result = await evo.testPartnerEvolutionConnection(admin, partner.id);
        await audit(admin, userId, "partner.evolution_connection_tested", {
          partner_id: partner.id,
          ok: result.ok,
        });
        return jsonResponse(req, { data: result, error: null });
      }
      if (action === "qr") {
        const result = await evo.generateInstanceQr(admin, partner.id, workspaceId, userId);
        return jsonResponse(req, { data: result, error: null });
      }
      if (action === "status") {
        const instance = await evo.refreshInstanceStatus(admin, partner.id, workspaceId, userId);
        return jsonResponse(req, { data: { instance }, error: null });
      }
      if (action === "disconnect") {
        const instance = await evo.disconnectInstance(admin, partner.id, workspaceId, userId);
        return jsonResponse(req, { data: { instance }, error: null });
      }
      if (action === "reconnect") {
        const result = await evo.reconnectInstance(admin, partner.id, workspaceId, userId);
        return jsonResponse(req, { data: result, error: null });
      }
      if (action === "delete") {
        const result = await evo.deleteInstance(admin, partner.id, workspaceId, userId);
        return jsonResponse(req, { data: result, error: null });
      }
      throw new ResponseError("Ação de Evolution API inválida.", 400);
    }
  }

  if (req.method === "POST" && action === "accept-invite") {
    const token = String(body.token ?? "").trim();
    if (!token) throw new ResponseError("Convite inválido.", 400);
    const tokenHash = await sha256Hex(token);
    const { data: invite } = await admin
      .from("cf_partner_company_invites")
      .select("id, partner_id, company_name, email, plan_slug, status, expires_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();
    if (!invite) throw new ResponseError("Convite não encontrado.", 404);
    if (invite.status !== "pending") throw new ResponseError("Este convite já foi utilizado ou revogado.", 409);
    if (new Date(String(invite.expires_at)).getTime() < Date.now()) {
      throw new ResponseError("Convite expirado. Solicite um novo convite ao parceiro.", 410);
    }
    if (String(invite.email).toLowerCase() !== email.toLowerCase()) {
      throw new ResponseError("Este convite pertence a outro e-mail.", 403);
    }
    const { data: membership } = await admin
      .from("cf_workspace_members")
      .select("workspace_id, role")
      .eq("user_id", userId)
    .in("role", ["owner", "admin"])
    .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!membership) throw new ResponseError("Crie sua empresa antes de aceitar o convite.", 409);
    const { data: existingLink } = await admin
      .from("cf_partner_workspaces")
      .select("id, partner_id")
      .eq("workspace_id", membership.workspace_id)
      .maybeSingle();
    if (existingLink && existingLink.partner_id !== invite.partner_id) {
      throw new ResponseError("Sua empresa já está vinculada a outro parceiro.", 409);
    }
    if (!existingLink) {
      const { error } = await admin.from("cf_partner_workspaces").insert({
        partner_id: invite.partner_id,
        workspace_id: membership.workspace_id,
        status: "active",
        assigned_by: userId,
      });
      if (error) throw new ResponseError("Não foi possível vincular sua empresa ao parceiro.", 500);
    }
    await admin
      .from("cf_partner_company_invites")
      .update({
        status: "accepted",
        workspace_id: membership.workspace_id,
        accepted_at: new Date().toISOString(),
      })
      .eq("id", invite.id);
    await audit(admin, userId, "partner.invite_accepted", {
      partner_id: invite.partner_id,
      workspace_id: membership.workspace_id,
    });
    return jsonResponse(req, { data: { accepted: true, partner_id: invite.partner_id }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Recurso de parceiro não encontrado." }, 404);
}

/**
 * Resolve a marca white label pelo domínio validado (Host da requisição, nunca query string).
 * Etapa 29 — resolução unificada: parceiro/revendedor aprovado e ativo primeiro; se não houver,
 * marca da empresa cliente ativa. Em ambos os casos exige domínio verificado, propriedade
 * confirmada e SSL emitido. Mantém fallback para a função da Etapa 14/19.
 */
export async function resolveBrandForHost(host: string): Promise<Record<string, unknown> | null> {
  const cleanHost = sanitizeDomain(host.split(":")[0] ?? "");
  if (!cleanHost) return null;
  const admin = await createAdminClient();
  const unified = await admin.rpc("cf_resolve_brand_for_host", { p_domain: cleanHost });
  if (!unified.error && unified.data) {
    const payload = unified.data as Record<string, unknown>;
    return payload;
  }
  // Etapa 37 — marca de parceiro só é servida com autorização administrativa de White Label,
  // domínio verificado, propriedade confirmada e SSL emitido.
  // Etapa 43 — removido o fallback não estrito (cf_resolve_partner_domain): nenhuma marca de
  // parceiro é servida sem a autorização expressa do administrador geral (white_label_approved).
  const strict = await admin.rpc("cf_resolve_partner_domain_strict", { p_domain: cleanHost });
  if (!strict.error && strict.data) {
    const strictRow = Array.isArray(strict.data) ? strict.data[0] : strict.data;
    if (strictRow) return { ...(strictRow as Record<string, unknown>), scope: "partner" };
  }
  return null;
}
