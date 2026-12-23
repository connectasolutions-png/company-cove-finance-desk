import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import { OFFICIAL_PLANS } from "@/lib/plans";
import {
  computeCommissionCents,
  isValidDomain,
  sanitizeColor,
  sanitizeDomain,
  sanitizeHttpsUrl,
  sanitizeSlug,
  summarizeCommissions,
  summarizePortfolio,
} from "./partner-rules";
import { PARTNER_MODELS, isPartnerModel, normalizeReversalKind, whiteLabelRequirements, wouldCreateCycle } from "./partner-commerce";

const PARTNER_KINDS = ["partner", "sub_reseller"];
const PARTNER_STATUSES = ["active", "suspended", "cancelled"];
const MEMBER_ROLES = ["owner", "manager", "viewer"];
const SSL_STATUSES = ["not_configured", "pending", "issued", "failed"];
const COMMISSION_STATUSES = ["pending", "approved", "paid", "cancelled"];

function randomToken(bytes = 12): string {
  const arr = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function pct(value: unknown, fallback = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
}

function cents(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function intOrZero(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function planSlugs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set(OFFICIAL_PLANS.map((p) => p.slug));
  return Array.from(new Set(raw.map((v) => String(v)).filter((v) => valid.has(v))));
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

async function loadAll(admin: SupabaseClient) {
  const [
    partnersRes,
    membersRes,
    linksRes,
    domainsRes,
    offersRes,
    commissionsRes,
    invitesRes,
    payoutRequestsRes,
    attributionsRes,
    payoutsRes,
  ] = await Promise.all([
      admin.from("cf_partners").select("*").order("created_at", { ascending: false }),
      admin
        .from("cf_partner_members")
        .select("id, partner_id, user_id, role, status, created_at, profiles(display_name)")
        .order("created_at", { ascending: true }),
      admin
        .from("cf_partner_workspaces")
        .select("id, partner_id, workspace_id, status, notes, created_at, cf_workspaces(name, slug, email)")
        .order("created_at", { ascending: false }),
      admin
        .from("cf_partner_domains")
        .select("id, partner_id, domain, verification_token, status, ssl_status, ownership_verified, is_primary, last_checked_at, last_error, created_at")
        .order("created_at", { ascending: false }),
      admin
        .from("cf_partner_offers")
        .select("id, partner_id, name, plan_slug, billing_type, price_cents, benefits, active, offer_code, expires_at, max_redemptions, redemptions_count, commission_pct_override, created_at")
        .order("created_at", { ascending: false }),
      admin
        .from("cf_partner_commissions")
        .select("id, partner_id, workspace_id, reference_type, reference_id, base_cents, gross_cents, pct, amount_cents, status, rule, transaction_ref, available_at, reversed_at, reversal_reason, reversal_kind, hierarchy_level, source_partner_id, note, created_at")
        .order("created_at", { ascending: false })
        .limit(300),
      admin
        .from("cf_partner_company_invites")
        .select("id, partner_id, company_name, email, plan_slug, status, workspace_id, expires_at, accepted_at, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      admin
        .from("cf_partner_payout_requests")
        .select("id, partner_id, requested_by, amount_cents, status, method, external_reference, receipt_url, note, review_note, reviewed_by, reviewed_at, paid_at, created_at, approved_at, receipt_confirmed_at, transfer_reference")
        .order("created_at", { ascending: false })
        .limit(200),
      admin
        .from("cf_partner_attributions")
        .select("id, partner_id, offer_id, code, source, purchase_id, workspace_id, converted, created_at, converted_at, plan_slug, amount_cents, offer_code, partner_code, status, reversed_at, reversal_reason")
        .order("created_at", { ascending: false })
        .limit(300),
      admin
        .from("cf_partner_payouts")
        .select("id, partner_id, amount_cents, commissions_count, method, reference, note, status, paid_at, created_at")
        .order("paid_at", { ascending: false })
        .limit(200),
    ]);
  const partners = partnersRes.data ?? [];
  const links = linksRes.data ?? [];
  const commissions = commissionsRes.data ?? [];
  const byPartner = new Map<string, Array<Record<string, unknown>>>();
  for (const link of links) {
    const key = String(link.partner_id);
    const list = byPartner.get(key) ?? [];
    list.push(link as Record<string, unknown>);
    byPartner.set(key, list);
  }
  const enriched = partners.map((p) => {
    const own = byPartner.get(String(p.id)) ?? [];
    const summary = summarizePortfolio(
      own.map((l) => ({
        workspace_id: String(l.workspace_id),
        status: String(l.status),
        subscription_status: null,
        price_cents: 0,
      })),
    );
    const ownCommissions = commissions.filter((c) => c.partner_id === p.id);
    return {
      ...p,
      companies_count: summary.total,
      active_companies: summary.active,
      suspended_companies: summary.suspended,
      commission_summary: summarizeCommissions(
        ownCommissions.map((c) => ({ status: String(c.status), amount_cents: Number(c.amount_cents ?? 0) })),
      ),
    };
  });
  const { data: wlApprovals } = await admin
    .from("cf_partner_white_label_approvals")
    .select("id, partner_id, status, requirements, note, reviewed_by, reviewed_at, updated_at");
  return {
    partners: enriched,
    members: membersRes.data ?? [],
    links,
    domains: domainsRes.data ?? [],
    offers: offersRes.data ?? [],
    commissions,
    invites: invitesRes.data ?? [],
    payout_requests: payoutRequestsRes.data ?? [],
    attributions: attributionsRes.data ?? [],
    payouts: payoutsRes.data ?? [],
    white_label_approvals: wlApprovals ?? [],
    partner_models: Object.values(PARTNER_MODELS).map((m) => ({
      key: m.key,
      label: m.label,
      summary: m.summary,
      default_commission_pct: m.defaultCommissionPct,
      default_max_discount_pct: m.defaultMaxDiscountPct,
      can_set_prices: m.canSetPrices,
      can_create_offers: m.canCreateOffers,
      can_create_sub_resellers: m.canCreateSubResellers,
      can_use_own_domain: m.canUseOwnDomain,
    })),
    official_plans: OFFICIAL_PLANS.map((p) => ({ slug: p.slug, name: p.name, price_cents: p.priceCents })),
  };
}

export async function handleAdminPartners(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "partners";
  const body =
    req.method === "GET" || req.method === "DELETE"
      ? {}
      : ((await req.json().catch(() => ({}))) as Record<string, unknown>);

  if (req.method === "GET" && action === "partners") {
    return jsonResponse(req, { data: await loadAll(admin), error: null });
  }

  if (req.method === "POST" && action === "partners") {
    const commercialName = String(body.commercial_name ?? "").trim().slice(0, 120);
    if (commercialName.length < 2) throw new ResponseError("Informe o nome comercial do parceiro.", 400);
    const kind = PARTNER_KINDS.includes(String(body.kind)) ? String(body.kind) : "partner";
    const parentId = String(body.parent_partner_id ?? "").trim() || null;
    if (kind === "sub_reseller") {
      if (!parentId) throw new ResponseError("Selecione o parceiro principal do sub-revendedor.", 400);
      const { data: parent } = await admin
        .from("cf_partners")
        .select("id, kind, can_create_sub_resellers")
        .eq("id", parentId)
        .maybeSingle();
      if (!parent || parent.kind !== "partner") {
        throw new ResponseError("Parceiro principal inválido.", 400);
      }
    }
    const slugBase = sanitizeSlug(body.slug || commercialName) || "parceiro";
    const slug = `${slugBase}-${randomToken(3)}`;
    // Etapa 19 — modelo comercial definido exclusivamente pelo administrador global.
    const modelInput = String(body.partner_model ?? "");
    const partnerModel = isPartnerModel(modelInput)
      ? modelInput
      : kind === "sub_reseller"
        ? "sub_reseller"
        : "referral";
    const modelRule = PARTNER_MODELS[partnerModel];
    const { data, error } = await admin
      .from("cf_partners")
      .insert({
        parent_partner_id: kind === "sub_reseller" ? parentId : null,
        kind,
        partner_model: partnerModel,
        legal_name: String(body.legal_name ?? "").trim().slice(0, 160),
        commercial_name: commercialName,
        slug,
        contact_email: String(body.contact_email ?? "").trim().toLowerCase().slice(0, 160),
        status: "active",
        approval_status: "pending",
        license_cost_cents: cents(body.license_cost_cents),
        commission_pct: body.commission_pct !== undefined ? pct(body.commission_pct) : modelRule.defaultCommissionPct,
        max_discount_pct:
          body.max_discount_pct !== undefined ? pct(body.max_discount_pct) : modelRule.defaultMaxDiscountPct,
        can_set_prices: body.can_set_prices !== undefined ? Boolean(body.can_set_prices) : modelRule.canSetPrices,
        can_create_offers:
          body.can_create_offers !== undefined ? Boolean(body.can_create_offers) : modelRule.canCreateOffers,
        can_create_sub_resellers:
          body.can_create_sub_resellers !== undefined
            ? Boolean(body.can_create_sub_resellers)
            : modelRule.canCreateSubResellers,
        allowed_plan_slugs: planSlugs(body.allowed_plan_slugs),
        max_client_companies: intOrZero(body.max_client_companies),
        min_payout_cents: cents(body.min_payout_cents),
        payout_hold_days: Math.max(0, Math.min(180, Math.round(Number(body.payout_hold_days) || 0))),
        created_by: userId,
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível criar o parceiro.", 500);
    await audit(admin, userId, "admin.partner_created", { partner_id: data.id, kind, partner_model: partnerModel });
    return jsonResponse(req, { data, error: null }, 201);
  }

  if (req.method === "PUT" && action === "partners") {
    const partnerId = String(body.partner_id ?? "").trim();
    if (!partnerId) throw new ResponseError("Parceiro não informado.", 400);
    const { data: current } = await admin.from("cf_partners").select("*").eq("id", partnerId).maybeSingle();
    if (!current) throw new ResponseError("Parceiro não encontrado.", 404);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.commercial_name !== undefined) {
      const name = String(body.commercial_name).trim().slice(0, 120);
      if (name.length < 2) throw new ResponseError("Nome comercial inválido.", 400);
      patch.commercial_name = name;
    }
    if (body.legal_name !== undefined) patch.legal_name = String(body.legal_name).trim().slice(0, 160);
    if (body.contact_email !== undefined) {
      patch.contact_email = String(body.contact_email).trim().toLowerCase().slice(0, 160);
    }
    if (body.status !== undefined) {
      if (!PARTNER_STATUSES.includes(String(body.status))) throw new ResponseError("Situação inválida.", 400);
      patch.status = String(body.status);
    }
    // Etapa 19 — modelo comercial, piso de repasse e janela de liquidação (somente admin global).
    if (body.partner_model !== undefined) {
      if (!isPartnerModel(body.partner_model)) throw new ResponseError("Modelo comercial inválido.", 400);
      patch.partner_model = body.partner_model;
    }
    if (body.min_payout_cents !== undefined) patch.min_payout_cents = cents(body.min_payout_cents);
    if (body.payout_hold_days !== undefined) {
      patch.payout_hold_days = Math.max(0, Math.min(180, Math.round(Number(body.payout_hold_days) || 0)));
    }
    if (body.parent_partner_id !== undefined) {
      const nextParent = String(body.parent_partner_id ?? "").trim() || null;
      if (nextParent) {
        const { data: allRows } = await admin.from("cf_partners").select("id, parent_partner_id");
        const rows = (allRows ?? []) as Array<{ id: string; parent_partner_id: string | null }>;
        if (wouldCreateCycle(rows, partnerId, nextParent)) {
          throw new ResponseError("Hierarquia inválida: o vínculo criaria um ciclo entre parceiros.", 409);
        }
      }
      patch.parent_partner_id = nextParent;
    }
    if (body.license_cost_cents !== undefined) patch.license_cost_cents = cents(body.license_cost_cents);
    if (body.commission_pct !== undefined) patch.commission_pct = pct(body.commission_pct);
    if (body.max_discount_pct !== undefined) patch.max_discount_pct = pct(body.max_discount_pct);
    if (body.can_set_prices !== undefined) patch.can_set_prices = Boolean(body.can_set_prices);
    if (body.can_create_offers !== undefined) patch.can_create_offers = Boolean(body.can_create_offers);
    if (body.can_create_sub_resellers !== undefined) {
      patch.can_create_sub_resellers = Boolean(body.can_create_sub_resellers);
    }
    if (body.allowed_plan_slugs !== undefined) patch.allowed_plan_slugs = planSlugs(body.allowed_plan_slugs);
    if (body.max_client_companies !== undefined) {
      patch.max_client_companies = intOrZero(body.max_client_companies);
    }
    if (body.primary_color !== undefined) patch.primary_color = sanitizeColor(body.primary_color, "#111827");
    if (body.accent_color !== undefined) patch.accent_color = sanitizeColor(body.accent_color, "#2563eb");
    if (body.surface_color !== undefined) patch.surface_color = sanitizeColor(body.surface_color, "#ffffff");
    if (body.logo_url !== undefined) patch.logo_url = sanitizeHttpsUrl(body.logo_url);
    if (body.favicon_url !== undefined) patch.favicon_url = sanitizeHttpsUrl(body.favicon_url);
    const { data, error } = await admin
      .from("cf_partners")
      .update(patch)
      .eq("id", partnerId)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível atualizar o parceiro.", 500);
    await audit(admin, userId, "admin.partner_updated", { partner_id: partnerId, fields: Object.keys(patch) });
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "POST" && action === "partner-member") {
    const partnerId = String(body.partner_id ?? "").trim();
    const memberEmail = String(body.email ?? "").trim().toLowerCase();
    const role = MEMBER_ROLES.includes(String(body.role)) ? String(body.role) : "viewer";
    if (!partnerId || !memberEmail) throw new ResponseError("Informe o parceiro e o e-mail do usuário.", 400);
    const { data: partner } = await admin.from("cf_partners").select("id").eq("id", partnerId).maybeSingle();
    if (!partner) throw new ResponseError("Parceiro não encontrado.", 404);
    // Busca o usuário pelo e-mail via tabela de membros de empresa (fonte confiável de e-mail).
    const { data: member } = await admin
      .from("cf_workspace_members")
      .select("user_id, email")
      .ilike("email", memberEmail)
      .limit(1)
      .maybeSingle();
    const targetUserId = String(member?.user_id ?? "").trim();
    if (!targetUserId) {
      throw new ResponseError(
        "Usuário não encontrado. Peça para a pessoa criar uma conta na plataforma antes de vinculá-la ao parceiro.",
        404,
      );
    }
    const { data, error } = await admin
      .from("cf_partner_members")
      .upsert(
        { partner_id: partnerId, user_id: targetUserId, role, status: "active" },
        { onConflict: "partner_id,user_id" },
      )
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível vincular o usuário ao parceiro.", 500);
    await audit(admin, userId, "admin.partner_member_linked", {
      partner_id: partnerId,
      user_id: targetUserId,
      role,
    });
    return jsonResponse(req, { data, error: null }, 201);
  }

  if (req.method === "DELETE" && action === "partner-member") {
    const memberId = String(url.searchParams.get("id") ?? "").trim();
    if (!memberId) throw new ResponseError("Vínculo não informado.", 400);
    const { data } = await admin
      .from("cf_partner_members")
      .update({ status: "inactive" })
      .eq("id", memberId)
      .select("id, partner_id, user_id")
      .maybeSingle();
    if (!data) throw new ResponseError("Vínculo não encontrado.", 404);
    await audit(admin, userId, "admin.partner_member_removed", {
      partner_id: data.partner_id,
      user_id: data.user_id,
    });
    return jsonResponse(req, { data: { removed: true }, error: null });
  }

  if (req.method === "POST" && action === "partner-assign-company") {
    const partnerId = String(body.partner_id ?? "").trim();
    const workspaceId = String(body.workspace_id ?? "").trim();
    if (!partnerId || !workspaceId) throw new ResponseError("Informe o parceiro e a empresa.", 400);
    const [{ data: partner }, { data: workspace }, { data: existing }] = await Promise.all([
      admin.from("cf_partners").select("id, status").eq("id", partnerId).maybeSingle(),
      admin.from("cf_workspaces").select("id, name").eq("id", workspaceId).maybeSingle(),
      admin.from("cf_partner_workspaces").select("id, partner_id").eq("workspace_id", workspaceId).maybeSingle(),
    ]);
    if (!partner) throw new ResponseError("Parceiro não encontrado.", 404);
    if (!workspace) throw new ResponseError("Empresa não encontrada.", 404);
    if (existing && existing.partner_id !== partnerId) {
      throw new ResponseError("Esta empresa já pertence a outro parceiro. Use a transferência de carteira.", 409);
    }
    const { data, error } = await admin
      .from("cf_partner_workspaces")
      .upsert(
        {
          partner_id: partnerId,
          workspace_id: workspaceId,
          status: "active",
          assigned_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id" },
      )
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível vincular a empresa ao parceiro.", 500);
    await audit(admin, userId, "admin.partner_company_assigned", {
      partner_id: partnerId,
      workspace_id: workspaceId,
    });
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "POST" && action === "partner-transfer-company") {
    const linkId = String(body.link_id ?? "").trim();
    const targetPartnerId = String(body.target_partner_id ?? "").trim();
    if (!linkId || !targetPartnerId) throw new ResponseError("Informe o vínculo e o parceiro de destino.", 400);
    const { data: link } = await admin
      .from("cf_partner_workspaces")
      .select("id, partner_id, workspace_id")
      .eq("id", linkId)
      .maybeSingle();
    if (!link) throw new ResponseError("Vínculo não encontrado.", 404);
    const { data: target } = await admin
      .from("cf_partners")
      .select("id, status")
      .eq("id", targetPartnerId)
      .maybeSingle();
    if (!target) throw new ResponseError("Parceiro de destino não encontrado.", 404);
    if (target.status !== "active") throw new ResponseError("O parceiro de destino não está ativo.", 409);
    const { data, error } = await admin
      .from("cf_partner_workspaces")
      .update({ partner_id: targetPartnerId, assigned_by: userId, updated_at: new Date().toISOString() })
      .eq("id", linkId)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível transferir a empresa.", 500);
    await audit(admin, userId, "admin.partner_company_transferred", {
      workspace_id: link.workspace_id,
      from_partner_id: link.partner_id,
      to_partner_id: targetPartnerId,
    });
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "POST" && action === "partner-unassign-company") {
    const linkId = String(body.link_id ?? "").trim();
    if (!linkId) throw new ResponseError("Vínculo não informado.", 400);
    const { data: link } = await admin
      .from("cf_partner_workspaces")
      .select("id, partner_id, workspace_id")
      .eq("id", linkId)
      .maybeSingle();
    if (!link) throw new ResponseError("Vínculo não encontrado.", 404);
    await admin.from("cf_partner_workspaces").delete().eq("id", linkId);
    await audit(admin, userId, "admin.partner_company_unassigned", {
      workspace_id: link.workspace_id,
      partner_id: link.partner_id,
    });
    return jsonResponse(req, { data: { removed: true }, error: null });
  }

  if (req.method === "POST" && action === "partner-domain-ssl") {
    const domainId = String(body.domain_id ?? "").trim();
    const sslStatus = String(body.ssl_status ?? "");
    if (!SSL_STATUSES.includes(sslStatus)) throw new ResponseError("Situação de SSL inválida.", 400);
    const { data: row } = await admin
      .from("cf_partner_domains")
      .select("id, partner_id, domain, ownership_verified")
      .eq("id", domainId)
      .maybeSingle();
    if (!row) throw new ResponseError("Domínio não encontrado.", 404);
    if (sslStatus === "issued" && !row.ownership_verified) {
      throw new ResponseError("Emita o SSL somente após a verificação de propriedade do domínio.", 409);
    }
    const { data, error } = await admin
      .from("cf_partner_domains")
      .update({
        ssl_status: sslStatus,
        status: sslStatus === "issued" ? "verified" : sslStatus === "failed" ? "failed" : "pending",
        last_checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", domainId)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível atualizar o SSL.", 500);
    await admin.from("cf_domain_verification_logs").insert({
      scope: "partner",
      domain: String(row.domain),
      partner_id: row.partner_id,
      check_type: "ssl",
      success: sslStatus === "issued",
      detail: `SSL marcado como ${sslStatus}.`,
      checked_by: userId,
    });
    await audit(admin, userId, "admin.partner_domain_ssl", {
      partner_id: row.partner_id,
      domain: row.domain,
      ssl_status: sslStatus,
    });
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "POST" && action === "partner-domain-add") {
    const partnerId = String(body.partner_id ?? "").trim();
    const domain = sanitizeDomain(body.domain);
    if (!partnerId || !isValidDomain(domain)) throw new ResponseError("Informe o parceiro e um domínio válido.", 400);
    const { data, error } = await admin
      .from("cf_partner_domains")
      .insert({
        partner_id: partnerId,
        domain,
        verification_token: `cf-partner-verify-${randomToken()}`,
        status: "pending",
        ssl_status: "not_configured",
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Domínio já cadastrado ou inválido.", 409);
    await audit(admin, userId, "admin.partner_domain_added", { partner_id: partnerId, domain });
    return jsonResponse(req, { data, error: null }, 201);
  }

  if (req.method === "POST" && action === "partner-commission-status") {
    const commissionId = String(body.commission_id ?? "").trim();
    const status = String(body.status ?? "");
    if (!COMMISSION_STATUSES.includes(status)) throw new ResponseError("Situação inválida.", 400);
    const { data: before } = await admin
      .from("cf_partner_commissions")
      .select("id, partner_id, status, amount_cents")
      .eq("id", commissionId)
      .maybeSingle();
    if (!before) throw new ResponseError("Comissão não encontrada.", 404);
    if (before.status === "reversed" && status !== "reversed") {
      throw new ResponseError("Comissão estornada não pode voltar a ficar disponível.", 409);
    }
    const { data, error } = await admin
      .from("cf_partner_commissions")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", commissionId)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Comissão não encontrada.", 404);
    await admin
      .from("cf_partner_commission_audit")
      .insert({
        commission_id: commissionId,
        partner_id: String(before.partner_id),
        action: "status_changed",
        actor_user_id: userId,
        details: { from: before.status, to: status, amount_cents: before.amount_cents },
      })
      .then(() => undefined, () => undefined);
    await audit(admin, userId, "admin.partner_commission_status", {
      commission_id: commissionId,
      status,
    });
    return jsonResponse(req, { data, error: null });
  }

  // Etapa 19 — conferência administrativa das solicitações de repasse (sem transferência real).
  if (req.method === "POST" && action === "partner-payout-request-review") {
    const requestId = String(body.request_id ?? "").trim();
    const decision = String(body.decision ?? "");
    if (!requestId) throw new ResponseError("Informe a solicitação de repasse.", 400);
    if (!["approved", "rejected", "paid"].includes(decision)) {
      throw new ResponseError("Decisão inválida.", 400);
    }
    const { data: request } = await admin
      .from("cf_partner_payout_requests")
      .select("*")
      .eq("id", requestId)
      .maybeSingle();
    if (!request) throw new ResponseError("Solicitação não encontrada.", 404);
    if (request.status === "cancelled" || request.status === "rejected" || request.status === "paid") {
      throw new ResponseError("Esta solicitação já foi encerrada.", 409);
    }
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status: decision,
      reviewed_by: userId,
      reviewed_at: nowIso,
      review_note: String(body.note ?? "").trim().slice(0, 500),
      updated_at: nowIso,
    };
    let chosen: string[] = [];
    if (decision === "paid") {
      const externalReference = String(body.external_reference ?? "").trim().slice(0, 200);
      if (!externalReference) {
        throw new ResponseError("Informe o identificador da operação externa para marcar como pago.", 400);
      }
      patch.external_reference = externalReference;
      patch.receipt_url = sanitizeHttpsUrl(body.receipt_url);
      patch.paid_at = nowIso;
      patch.method = ["manual", "pix", "transferencia", "credito"].includes(String(body.method))
        ? String(body.method)
        : request.method;

      // Etapa 22 — valida as comissões liberadas ANTES de encerrar a solicitação como paga.
      const { data: commissions } = await admin
        .from("cf_partner_commissions")
        .select("id, amount_cents, available_at")
        .eq("partner_id", String(request.partner_id))
        .eq("status", "approved")
        .is("payout_request_id", null)
        .order("created_at", { ascending: true });
      const eligible = (commissions ?? []).filter(
        (c) => !c.available_at || new Date(String(c.available_at)).getTime() <= Date.now(),
      );
      const eligibleTotal = eligible.reduce((acc, c) => acc + cents(c.amount_cents), 0);
      if (eligibleTotal < Number(request.amount_cents ?? 0)) {
        throw new ResponseError(
          "As comissões liberadas deste parceiro não cobrem o valor solicitado. Ajuste a solicitação antes de marcar como paga.",
          409,
        );
      }
      let remaining = Number(request.amount_cents ?? 0);
      for (const c of eligible) {
        if (remaining <= 0) break;
        chosen.push(String(c.id));
        remaining -= Number(c.amount_cents ?? 0);
      }
    }
    const { data: updated, error } = await admin
      .from("cf_partner_payout_requests")
      .update(patch)
      .eq("id", requestId)
      .select("*")
      .single();
    if (error || !updated) throw new ResponseError("Não foi possível atualizar a solicitação.", 500);

    if (decision === "paid") {
      // Registra o repasse no histórico existente e liquida as comissões liberadas até o valor solicitado.
      const { data: payout } = await admin
        .from("cf_partner_payouts")
        .insert({
          partner_id: String(request.partner_id),
          amount_cents: Number(request.amount_cents ?? 0),
          commissions_count: chosen.length,
          method: String(patch.method ?? request.method ?? "manual"),
          reference: String(patch.external_reference ?? ""),
          note: String(patch.review_note ?? ""),
          status: "confirmed",
          paid_by: userId,
          paid_at: nowIso,
        })
        .select("id")
        .single();
      if (chosen.length) {
        await admin
          .from("cf_partner_commissions")
          .update({
            status: "paid",
            payout_id: payout?.id ?? null,
            payout_request_id: requestId,
            paid_at: nowIso,
            updated_at: nowIso,
          })
          .in("id", chosen);
        await admin
          .from("cf_partner_commission_audit")
          .insert(
            chosen.map((id) => ({
              commission_id: id,
              partner_id: String(request.partner_id),
              action: "paid_via_payout_request",
              actor_user_id: userId,
              details: { payout_request_id: requestId, external_reference: patch.external_reference },
            })),
          )
          .then(() => undefined, () => undefined);
      }
    }

    await audit(admin, userId, "admin.partner_payout_request_reviewed", {
      request_id: requestId,
      partner_id: request.partner_id,
      decision,
      amount_cents: request.amount_cents,
    });
    return jsonResponse(req, { data: updated, error: null });
  }

  if (req.method === "POST" && action === "partner-commission-create") {
    const partnerId = String(body.partner_id ?? "").trim();
    const baseCents = cents(body.base_cents);
    if (!partnerId || baseCents <= 0) throw new ResponseError("Informe o parceiro e o valor base.", 400);
    const { data: partner } = await admin
      .from("cf_partners")
      .select("id, commission_pct")
      .eq("id", partnerId)
      .maybeSingle();
    if (!partner) throw new ResponseError("Parceiro não encontrado.", 404);
    const pctValue = body.pct !== undefined ? pct(body.pct) : Number(partner.commission_pct ?? 0);
    const { data, error } = await admin
      .from("cf_partner_commissions")
      .insert({
        partner_id: partnerId,
        workspace_id: String(body.workspace_id ?? "").trim() || null,
        reference_type: "manual",
        base_cents: baseCents,
        pct: pctValue,
        amount_cents: computeCommissionCents(baseCents, pctValue),
        status: "pending",
        note: String(body.note ?? "").trim().slice(0, 300),
        created_by: userId,
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível registrar a comissão.", 500);
    await audit(admin, userId, "admin.partner_commission_created", {
      partner_id: partnerId,
      commission_id: data.id,
    });
    return jsonResponse(req, { data, error: null }, 201);
  }

  // Fase 16 — aprovação de parceiro e repasse de comissões (registro administrativo, sem pagamento real).
  if (req.method === "POST" && action === "partner-approval") {
    const partnerId = String(body.partner_id ?? "").trim();
    const decision = String(body.decision ?? "");
    const note = String(body.note ?? "").trim().slice(0, 500);
    if (!partnerId) throw new ResponseError("Informe o parceiro.", 400);
    if (!["approved", "rejected", "pending"].includes(decision)) {
      throw new ResponseError("Decisão inválida.", 400);
    }
    const { data: beforePartner } = await admin
      .from("cf_partners")
      .select("id, approval_status, status")
      .eq("id", partnerId)
      .maybeSingle();
    if (!beforePartner) throw new ResponseError("Parceiro não encontrado.", 404);
    const patch: Record<string, unknown> = {
      approval_status: decision,
      approval_note: note,
      updated_at: new Date().toISOString(),
    };
    if (decision === "approved") {
      patch["approved_at"] = new Date().toISOString();
      patch["approved_by"] = userId;
      // Etapa 22 — reativar parceiro que havia sido suspenso pela própria recusa anterior.
      if (beforePartner.approval_status === "rejected" && beforePartner.status === "suspended") {
        patch["status"] = "active";
      }
    }
    if (decision === "rejected") patch["status"] = "suspended";
    const { data, error } = await admin
      .from("cf_partners")
      .update(patch)
      .eq("id", partnerId)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Parceiro não encontrado.", 404);
    await audit(admin, userId, "admin.partner_approval", { partner_id: partnerId, decision, note });
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "POST" && action === "partner-payout") {
    const partnerId = String(body.partner_id ?? "").trim();
    const method = ["manual", "pix", "transferencia", "credito"].includes(String(body.method))
      ? String(body.method)
      : "manual";
    const reference = String(body.reference ?? "").trim().slice(0, 200);
    const note = String(body.note ?? "").trim().slice(0, 500);
    if (!partnerId) throw new ResponseError("Informe o parceiro.", 400);
    const { data: pending } = await admin
      .from("cf_partner_commissions")
      .select("id, amount_cents, status, available_at, payout_request_id")
      .eq("partner_id", partnerId)
      .in("status", ["pending", "approved"]);
    // Etapa 22 — repasse manual só liquida comissões liberadas e ainda não reservadas por solicitação.
    const rows = ((pending ?? []) as Array<{
      id: string;
      amount_cents: number;
      status: string;
      available_at: string | null;
      payout_request_id: string | null;
    }>).filter(
      (r) =>
        r.status === "approved" &&
        !r.payout_request_id &&
        (!r.available_at || new Date(String(r.available_at)).getTime() <= Date.now()),
    );
    const total = rows.reduce((acc, r) => acc + cents(r.amount_cents), 0);
    if (rows.length === 0 || total <= 0) {
      throw new ResponseError("Não há comissões pendentes para este parceiro.", 400);
    }
    const nowIso = new Date().toISOString();
    const { data: payout, error: payoutError } = await admin
      .from("cf_partner_payouts")
      .insert({
        partner_id: partnerId,
        amount_cents: total,
        commissions_count: rows.length,
        method,
        reference,
        note,
        status: "registered",
        paid_by: userId,
        paid_at: nowIso,
      })
      .select("*")
      .single();
    if (payoutError || !payout) throw new ResponseError("Não foi possível registrar o repasse.", 500);
    const { error: updError } = await admin
      .from("cf_partner_commissions")
      .update({ status: "paid", payout_id: payout.id, paid_at: nowIso, updated_at: nowIso })
      .in(
        "id",
        rows.map((r) => r.id),
      );
    if (updError) throw new ResponseError("Não foi possível marcar as comissões como pagas.", 500);
    await audit(admin, userId, "admin.partner_payout_registered", {
      partner_id: partnerId,
      payout_id: payout.id,
      amount_cents: total,
      commissions_count: rows.length,
      method,
    });
    return jsonResponse(req, { data: payout, error: null }, 201);
  }

  // Etapa 37 — hierarquia comercial: comissão do ascendente e limite de sub-revendedores.
  if (req.method === "POST" && action === "partner-hierarchy") {
    const partnerId = String(body.partner_id ?? "").trim();
    if (!partnerId) throw new ResponseError("Informe o parceiro.", 400);
    const { data: partner } = await admin
      .from("cf_partners")
      .select("id, kind, parent_partner_id")
      .eq("id", partnerId)
      .maybeSingle();
    if (!partner) throw new ResponseError("Parceiro não encontrado.", 404);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.parent_commission_pct !== undefined) {
      patch["parent_commission_pct"] = pct(body.parent_commission_pct, 0);
    }
    if (body.max_sub_resellers !== undefined) {
      patch["max_sub_resellers"] = Math.min(500, intOrZero(body.max_sub_resellers));
    }
    if (body.parent_partner_id !== undefined) {
      const parentId = String(body.parent_partner_id ?? "").trim() || null;
      if (parentId) {
        if (parentId === partnerId) throw new ResponseError("Um parceiro não pode ser ascendente de si mesmo.", 400);
        const { data: parent } = await admin
          .from("cf_partners")
          .select("id, kind")
          .eq("id", parentId)
          .maybeSingle();
        if (!parent || parent.kind !== "partner") {
          throw new ResponseError("Parceiro ascendente inválido.", 400);
        }
        const { data: all } = await admin.from("cf_partners").select("id, parent_partner_id");
        const rows = (all ?? []) as Array<{ id: string; parent_partner_id: string | null }>;
        if (wouldCreateCycle(rows, partnerId, parentId)) {
          throw new ResponseError("Vínculo hierárquico criaria um ciclo.", 409);
        }
      }
      patch["parent_partner_id"] = parentId;
      patch["kind"] = parentId ? "sub_reseller" : "partner";
    }
    const { data, error } = await admin
      .from("cf_partners")
      .update(patch)
      .eq("id", partnerId)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível atualizar a hierarquia.", 500);
    await audit(admin, userId, "admin.partner_hierarchy_updated", { partner_id: partnerId, patch });
    return jsonResponse(req, { data, error: null });
  }

  // Etapa 37 — estorno manual de comissão com motivo tipificado (nunca apaga o histórico).
  if (req.method === "POST" && action === "partner-commission-reverse") {
    const commissionId = String(body.commission_id ?? "").trim();
    const reason = String(body.reason ?? "").trim().slice(0, 300);
    if (!commissionId) throw new ResponseError("Informe a comissão.", 400);
    if (reason.length < 3) throw new ResponseError("Informe o motivo do estorno.", 400);
    const { data: before } = await admin
      .from("cf_partner_commissions")
      .select("id, partner_id, status, amount_cents, reference_type, reference_id")
      .eq("id", commissionId)
      .maybeSingle();
    if (!before) throw new ResponseError("Comissão não encontrada.", 404);
    if (before.status === "reversed" || before.status === "cancelled") {
      throw new ResponseError("Esta comissão já está estornada ou cancelada.", 409);
    }
    if (before.status === "paid") {
      throw new ResponseError("Comissão já repassada não pode ser estornada automaticamente.", 409);
    }
    const kind = normalizeReversalKind(body.kind);
    const nowIso = new Date().toISOString();
    const { data, error } = await admin
      .from("cf_partner_commissions")
      .update({
        status: "reversed",
        reversed_at: nowIso,
        reversal_reason: reason,
        reversal_kind: kind,
        reversed_by: userId,
        updated_at: nowIso,
      })
      .eq("id", commissionId)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível estornar a comissão.", 500);
    await admin
      .from("cf_partner_commission_audit")
      .insert({
        commission_id: commissionId,
        partner_id: String(before.partner_id),
        action: "reversed",
        actor_user_id: userId,
        details: { reason, kind, previous_status: before.status, amount_cents: before.amount_cents },
      })
      .then(() => undefined, () => undefined);
    await audit(admin, userId, "admin.partner_commission_reversed", {
      commission_id: commissionId,
      kind,
      reason,
    });
    return jsonResponse(req, { data, error: null });
  }

  // Etapa 37 — White Label: autorização administrativa com requisitos reais de DNS e SSL.
  if (req.method === "POST" && action === "partner-white-label-review") {
    const partnerId = String(body.partner_id ?? "").trim();
    const decision = String(body.decision ?? "");
    const note = String(body.note ?? "").trim().slice(0, 500);
    if (!partnerId) throw new ResponseError("Informe o parceiro.", 400);
    if (!["approved", "rejected", "revoked"].includes(decision)) {
      throw new ResponseError("Decisão inválida.", 400);
    }
    const { data: partner } = await admin
      .from("cf_partners")
      .select("id, status, approval_status, partner_model")
      .eq("id", partnerId)
      .maybeSingle();
    if (!partner) throw new ResponseError("Parceiro não encontrado.", 404);
    const { data: domains } = await admin
      .from("cf_partner_domains")
      .select("status, ownership_verified, ssl_status")
      .eq("partner_id", partnerId);
    const reqs = whiteLabelRequirements({
      partnerApproved: String(partner.approval_status ?? "") === "approved",
      partnerActive: String(partner.status ?? "") === "active",
      domains: (domains ?? []) as Array<{ status?: string; ownership_verified?: boolean; ssl_status?: string }>,
    });
    if (decision === "approved" && !reqs.ok) {
      throw new ResponseError(
        `White Label não pode ser autorizado. Pendências: ${reqs.missing.join("; ")}.`,
        409,
      );
    }
    const nowIso = new Date().toISOString();
    const { error: upsertError } = await admin
      .from("cf_partner_white_label_approvals")
      .upsert(
        {
          partner_id: partnerId,
          status: decision,
          requirements: {
            partner_approved: String(partner.approval_status ?? "") === "approved",
            partner_active: String(partner.status ?? "") === "active",
            verified_domain: reqs.ok,
            missing: reqs.missing,
          },
          note,
          reviewed_by: userId,
          reviewed_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: "partner_id" },
      );
    if (upsertError) throw new ResponseError("Não foi possível registrar a análise de White Label.", 500);
    const { error: partnerError } = await admin
      .from("cf_partners")
      .update({
        white_label_approved: decision === "approved",
        white_label_approved_at: decision === "approved" ? nowIso : null,
        white_label_approved_by: decision === "approved" ? userId : null,
        updated_at: nowIso,
      })
      .eq("id", partnerId);
    if (partnerError) throw new ResponseError("Não foi possível atualizar o parceiro.", 500);
    await audit(admin, userId, "admin.partner_white_label_review", {
      partner_id: partnerId,
      decision,
      note,
      missing: reqs.missing,
    });
    return jsonResponse(req, { data: { partner_id: partnerId, status: decision, requirements: reqs }, error: null });
  }

  // Etapa 37 — confirmação de transferência externa e comprovante (sem simular transferência).
  if (req.method === "POST" && action === "partner-payout-receipt") {
    const requestId = String(body.request_id ?? "").trim();
    if (!requestId) throw new ResponseError("Informe a solicitação de repasse.", 400);
    const { data: request } = await admin
      .from("cf_partner_payout_requests")
      .select("id, partner_id, status, amount_cents")
      .eq("id", requestId)
      .maybeSingle();
    if (!request) throw new ResponseError("Solicitação não encontrada.", 404);
    if (request.status !== "paid") {
      throw new ResponseError("Só é possível confirmar o comprovante de uma solicitação já marcada como paga.", 409);
    }
    const transferReference = String(body.transfer_reference ?? "").trim().slice(0, 200);
    if (transferReference.length < 3) {
      throw new ResponseError("Informe o identificador da transferência externa.", 400);
    }
    const receiptUrl = sanitizeHttpsUrl(body.receipt_url);
    const nowIso = new Date().toISOString();
    const { data, error } = await admin
      .from("cf_partner_payout_requests")
      .update({
        transfer_reference: transferReference,
        receipt_url: receiptUrl || undefined,
        receipt_confirmed_by: userId,
        receipt_confirmed_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", requestId)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível registrar o comprovante.", 500);
    await audit(admin, userId, "admin.partner_payout_receipt_confirmed", {
      request_id: requestId,
      partner_id: request.partner_id,
      transfer_reference: transferReference,
    });
    return jsonResponse(req, { data, error: null });
  }

  throw new ResponseError("Operação de parceiros inválida.", 400);
}
