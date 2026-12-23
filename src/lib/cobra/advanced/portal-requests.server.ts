import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import { formatCurrencyBRL, formatDateBR } from "../validators.server";
import { addMonthsIso, todayIso, type AdvCtx } from "./context";
import {
  DEFAULT_PORTAL_SETTINGS,
  PORTAL_REQUEST_KIND_LABEL,
  PORTAL_REQUEST_STATUS_LABEL,
  loadPortalSettings,
  logPortalRequestHistory,
  normalizePortalSettings,
  notifyPortalClient,
  type PortalRequestKind,
  type PortalRequestStatus,
} from "../portal-requests.server";

const OPEN_STATUSES: PortalRequestStatus[] = ["received", "in_review", "needs_info"];

function toInt(value: unknown, fallback = 0): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

async function signedAttachment(
  ctx: AdvCtx,
  path: string,
): Promise<string> {
  if (!path) return "";
  // Etapa 23 — só assina anexos dentro da pasta da própria empresa.
  if (!path.startsWith(`${ctx.auth.workspaceId}/`) || path.includes("..") || path.startsWith("/")) {
    return "";
  }
  const { data } = await ctx.admin.storage.from("cf-media").createSignedUrl(path, 3600);
  return data?.signedUrl ?? "";
}

async function loadRequest(ctx: AdvCtx, requestId: string) {
  const { data } = await ctx.admin
    .from("cf_portal_requests")
    .select("*")
    .eq("id", requestId)
    .eq("workspace_id", ctx.auth.workspaceId)
    .maybeSingle();
  if (!data) throw new ResponseError("Solicitação não encontrada.", 404);
  return data as Record<string, unknown>;
}

async function loadCharge(ctx: AdvCtx, chargeId: string) {
  const { data } = await ctx.admin
    .from("cf_charges")
    .select("id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, client_id, approved_discount_cents")
    .eq("id", chargeId)
    .eq("workspace_id", ctx.auth.workspaceId)
    .maybeSingle();
  if (!data) throw new ResponseError("Cobrança não encontrada.", 404);
  return data as Record<string, unknown>;
}

async function chargeHistory(
  ctx: AdvCtx,
  chargeId: string,
  action: string,
  changes: Record<string, unknown>,
) {
  await ctx.admin.from("cf_charge_history").insert({
    workspace_id: ctx.auth.workspaceId,
    charge_id: chargeId,
    actor_user_id: ctx.auth.userId,
    action,
    changes,
  });
}

export async function handlePortalRequests(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, access, url, action, body } = ctx;

  // ── Configurações de autoatendimento ───────────────────────────────────────
  if (action === "settings") {
    if (req.method === "GET") {
      assertCan(access, "charges", "view");
      const settings = await loadPortalSettings(admin, auth.workspaceId);
      return jsonResponse(req, { data: settings, error: null });
    }
    if (req.method === "POST") {
      assertCan(access, "charges", "edit");
      const next = normalizePortalSettings({
        allow_discount_requests: body["allow_discount_requests"],
        max_discount_pct: body["max_discount_pct"],
        allow_installments: body["allow_installments"],
        max_installments: body["max_installments"],
        allow_due_date_change: body["allow_due_date_change"],
        allow_agreement: body["allow_agreement"],
        allow_attachment: body["allow_attachment"],
      });
      const { data, error } = await admin
        .from("cf_portal_settings")
        .upsert(
          {
            workspace_id: auth.workspaceId,
            ...next,
            updated_by: auth.userId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "workspace_id" },
        )
        .select("*")
        .single();
      if (error || !data) throw new ResponseError("Erro ao salvar as regras do portal.", 500);
      return jsonResponse(req, { data: normalizePortalSettings(data), error: null });
    }
  }

  // ── Listagem ───────────────────────────────────────────────────────────────
  if (req.method === "GET" && (action === "" || action === "list")) {
    assertCan(access, "charges", "view");
    const status = url.searchParams.get("status") ?? "";
    const kind = url.searchParams.get("kind") ?? "";
    const chargeId = url.searchParams.get("charge_id") ?? "";
    let query = admin
      .from("cf_portal_requests")
      .select(
        "id, workspace_id, client_id, charge_id, kind, status, original_amount_cents, open_amount_cents, requested_discount_cents, requested_installments, requested_due_date, requested_total_cents, justification, payment_proposal, attachment_name, decided_discount_cents, decided_final_cents, decided_installments, decided_first_due_date, decision_reason, info_request, decided_by, decided_at, created_at, updated_at",
      )
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (status) query = query.eq("status", status);
    if (kind) query = query.eq("kind", kind);
    if (chargeId) query = query.eq("charge_id", chargeId);
    const { data: rows } = await query;
    const list = (rows ?? []) as Array<Record<string, unknown>>;
    const clientIds = Array.from(new Set(list.map((r) => String(r["client_id"]))));
    const chargeIds = Array.from(new Set(list.map((r) => String(r["charge_id"]))));
    const [clientsRes, chargesRes] = await Promise.all([
      clientIds.length
        ? admin
            .from("cf_clients")
            .select("id, name, email, phone_sanitized, company_name")
            .eq("workspace_id", auth.workspaceId)
            .in("id", clientIds)
        : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
      chargeIds.length
        ? admin
            .from("cf_charges")
            .select("id, charge_code, title, amount_cents, paid_amount_cents, due_date, status")
            .eq("workspace_id", auth.workspaceId)
            .in("id", chargeIds)
        : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    ]);
    const clientMap = new Map(
      ((clientsRes.data ?? []) as Array<Record<string, unknown>>).map((c) => [String(c["id"]), c]),
    );
    const chargeMap = new Map(
      ((chargesRes.data ?? []) as Array<Record<string, unknown>>).map((c) => [String(c["id"]), c]),
    );
    const settings = await loadPortalSettings(admin, auth.workspaceId);
    return jsonResponse(req, {
      data: {
        requests: list.map((r) => ({
          ...r,
          client: clientMap.get(String(r["client_id"])) ?? null,
          charge: chargeMap.get(String(r["charge_id"])) ?? null,
        })),
        settings,
      },
      error: null,
    });
  }

  // ── Detalhe + histórico ────────────────────────────────────────────────────
  if (req.method === "GET" && action === "detail") {
    assertCan(access, "charges", "view");
    const requestId = url.searchParams.get("request_id") ?? ctx.id;
    const request = await loadRequest(ctx, requestId);
    const [historyRes, clientRes, chargeRes] = await Promise.all([
      admin
        .from("cf_portal_request_history")
        .select("id, actor_type, actor_name, action, details, created_at")
        .eq("workspace_id", auth.workspaceId)
        .eq("request_id", requestId)
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("cf_clients")
        .select("id, name, email, phone_sanitized, company_name, cpf_masked")
        .eq("workspace_id", auth.workspaceId)
        .eq("id", String(request["client_id"]))
        .maybeSingle(),
      admin
        .from("cf_charges")
        .select("id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, approved_discount_cents")
        .eq("workspace_id", auth.workspaceId)
        .eq("id", String(request["charge_id"]))
        .maybeSingle(),
    ]);
    const attachmentUrl = await signedAttachment(ctx, String(request["attachment_path"] ?? ""));
    return jsonResponse(req, {
      data: {
        request,
        history: historyRes.data ?? [],
        client: clientRes.data ?? null,
        charge: chargeRes.data ?? null,
        attachment_url: attachmentUrl,
      },
      error: null,
    });
  }

  // ── Iniciar análise ────────────────────────────────────────────────────────
  if (req.method === "POST" && action === "start-review") {
    assertCan(access, "charges", "edit");
    const requestId = String(body["request_id"] ?? ctx.id ?? "").trim();
    const request = await loadRequest(ctx, requestId);
    if (String(request["status"]) !== "received")
      throw new ResponseError("Somente solicitações recebidas podem entrar em análise.", 409);
    const { data: updated, error } = await admin
      .from("cf_portal_requests")
      .update({ status: "in_review", updated_at: new Date().toISOString() })
      .eq("id", requestId)
      .eq("workspace_id", auth.workspaceId)
      .eq("status", "received")
      .select("*")
      .single();
    if (error || !updated) throw new ResponseError("Não foi possível atualizar a solicitação.", 409);
    await logPortalRequestHistory(admin, {
      workspaceId: auth.workspaceId,
      requestId,
      actorType: "company",
      actorId: auth.userId,
      actorName: String(auth.email ?? ""),
      action: "in_review",
      details: {},
    });
    await notifyPortalClient(admin, {
      workspaceId: auth.workspaceId,
      requestId,
      clientId: String(request["client_id"]),
      event: "in_review",
      message: `Sua solicitação de ${PORTAL_REQUEST_KIND_LABEL[String(request["kind"]) as PortalRequestKind]?.toLowerCase() ?? "atendimento"} está em análise pela empresa.`,
    });
    return jsonResponse(req, { data: { request: updated }, error: null });
  }

  // ── Solicitar informações adicionais ───────────────────────────────────────
  if (req.method === "POST" && action === "request-info") {
    assertCan(access, "charges", "edit");
    const requestId = String(body["request_id"] ?? ctx.id ?? "").trim();
    const message = String(body["message"] ?? "").trim().slice(0, 1000);
    if (message.length < 5) throw new ResponseError("Descreva a informação necessária.", 400);
    const request = await loadRequest(ctx, requestId);
    if (!OPEN_STATUSES.includes(String(request["status"]) as PortalRequestStatus))
      throw new ResponseError("Esta solicitação já foi decidida.", 409);
    const { data: updated, error } = await admin
      .from("cf_portal_requests")
      .update({
        status: "needs_info",
        info_request: message,
        updated_at: new Date().toISOString(),
      })
      .eq("id", requestId)
      .eq("workspace_id", auth.workspaceId)
      .select("*")
      .single();
    if (error || !updated) throw new ResponseError("Não foi possível atualizar a solicitação.", 500);
    await logPortalRequestHistory(admin, {
      workspaceId: auth.workspaceId,
      requestId,
      actorType: "company",
      actorId: auth.userId,
      actorName: String(auth.email ?? ""),
      action: "needs_info",
      details: { message },
    });
    await notifyPortalClient(admin, {
      workspaceId: auth.workspaceId,
      requestId,
      clientId: String(request["client_id"]),
      event: "needs_info",
      message: `A empresa precisa de uma informação para analisar sua solicitação: ${message}`,
    });
    return jsonResponse(req, { data: { request: updated }, error: null });
  }

  // ── Recusar ────────────────────────────────────────────────────────────────
  if (req.method === "POST" && action === "reject") {
    assertCan(access, "charges", "approve");
    const requestId = String(body["request_id"] ?? ctx.id ?? "").trim();
    const reason = String(body["reason"] ?? "").trim().slice(0, 1000);
    if (reason.length < 5) throw new ResponseError("Informe o motivo da recusa.", 400);
    const request = await loadRequest(ctx, requestId);
    if (!OPEN_STATUSES.includes(String(request["status"]) as PortalRequestStatus))
      throw new ResponseError("Esta solicitação já foi decidida.", 409);
    const { data: updated, error } = await admin
      .from("cf_portal_requests")
      .update({
        status: "rejected",
        decision_reason: reason,
        decided_by: auth.userId,
        decided_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", requestId)
      .eq("workspace_id", auth.workspaceId)
      .in("status", OPEN_STATUSES)
      .select("*")
      .single();
    if (error || !updated) throw new ResponseError("Não foi possível recusar a solicitação.", 409);
    await logPortalRequestHistory(admin, {
      workspaceId: auth.workspaceId,
      requestId,
      actorType: "company",
      actorId: auth.userId,
      actorName: String(auth.email ?? ""),
      action: "rejected",
      details: { reason },
    });
    await notifyPortalClient(admin, {
      workspaceId: auth.workspaceId,
      requestId,
      clientId: String(request["client_id"]),
      event: "rejected",
      message: `Sua solicitação foi recusada pela empresa. Motivo: ${reason}`,
    });
    return jsonResponse(req, { data: { request: updated }, error: null });
  }

  // ── Aprovar ────────────────────────────────────────────────────────────────
  if (req.method === "POST" && action === "approve") {
    assertCan(access, "charges", "approve");
    const requestId = String(body["request_id"] ?? ctx.id ?? "").trim();
    const request = await loadRequest(ctx, requestId);
    const status = String(request["status"]) as PortalRequestStatus;
    if (!OPEN_STATUSES.includes(status))
      throw new ResponseError("Esta solicitação já foi decidida.", 409);

    const charge = await loadCharge(ctx, String(request["charge_id"]));
    const chargeStatus = String(charge["status"] ?? "pending");
    if (chargeStatus === "paid")
      throw new ResponseError("A fatura já foi paga. A solicitação não pode ser aprovada.", 409);
    if (chargeStatus === "cancelled" || chargeStatus === "refunded")
      throw new ResponseError("A fatura foi cancelada. A solicitação não pode ser aprovada.", 409);

    const originalCents = Number(charge["amount_cents"] ?? 0);
    const paidCents = Number(charge["paid_amount_cents"] ?? 0);
    const openCents = Math.max(0, originalCents - paidCents);
    if (openCents <= 0) throw new ResponseError("A fatura não possui saldo em aberto.", 409);

    const kind = String(request["kind"]) as PortalRequestKind;
    const settings = await loadPortalSettings(admin, auth.workspaceId);

    let discountCents = toInt(body["discount_cents"], toInt(request["requested_discount_cents"], 0));
    if (discountCents < 0) throw new ResponseError("O desconto aprovado não pode ser negativo.", 400);
    if (discountCents > openCents)
      throw new ResponseError("O desconto aprovado não pode ultrapassar o saldo em aberto.", 400);
    if (kind === "installment" || kind === "due_date_change") discountCents = 0;

    let installments = toInt(body["installments"], toInt(request["requested_installments"], 1));
    if (kind === "discount" || kind === "due_date_change") installments = 1;
    if (installments < 1 || installments > 24)
      throw new ResponseError("O número de parcelas deve ficar entre 1 e 24.", 400);
    if (installments > 1 && !settings.allow_installments)
      throw new ResponseError("O parcelamento está desabilitado nas regras do portal.", 400);

    const rawFirstDue = String(body["first_due_date"] ?? request["requested_due_date"] ?? "").trim();
    const firstDue = isIsoDate(rawFirstDue) ? rawFirstDue : todayIso();
    if (firstDue < todayIso())
      throw new ResponseError("A data da primeira parcela não pode estar no passado.", 400);

    const finalCents = Math.max(0, openCents - discountCents);
    if (finalCents < 100)
      throw new ResponseError("O valor final da cobrança precisa ser de pelo menos R$ 1,00.", 400);
    if (installments > 1 && Math.floor(finalCents / installments) < 100)
      throw new ResponseError(
        "Cada parcela precisa ser de pelo menos R$ 1,00. Reduza o número de parcelas.",
        400,
      );

    const reason = String(body["reason"] ?? "").trim().slice(0, 1000);
    // Etapa 23 — aprovação exige justificativa registrada no histórico (Etapa 21).
    if (reason.length < 5)
      throw new ResponseError("Informe a justificativa da aprovação (mínimo 5 caracteres).", 400);

    // 1) Registra a decisão (histórico imutável)
    const { data: updated, error } = await admin
      .from("cf_portal_requests")
      .update({
        status: "approved",
        decided_discount_cents: discountCents,
        decided_final_cents: finalCents,
        decided_installments: installments,
        decided_first_due_date: firstDue,
        decision_reason: reason,
        decided_by: auth.userId,
        decided_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", requestId)
      .eq("workspace_id", auth.workspaceId)
      .in("status", OPEN_STATUSES)
      .select("*")
      .single();
    if (error || !updated)
      throw new ResponseError("A solicitação foi alterada por outro usuário. Recarregue e tente novamente.", 409);

    // 2) Aplica a condição aprovada na cobrança (sem duplicar dívida nem apagar a original)
    const base = Math.floor(finalCents / installments);
    const remainder = finalCents - base * installments;
    const schedule: Array<{ number: number; due_date: string; amount_cents: number }> = [];
    for (let i = 0; i < installments; i++) {
      schedule.push({
        number: i + 1,
        due_date: addMonthsIso(firstDue, i),
        amount_cents: base + (i === 0 ? remainder : 0),
      });
    }
    const first = schedule[0]!;
    const clearPix = discountCents > 0 || installments > 1 || firstDue !== String(charge["due_date"] ?? "");
    const nextStatus = chargeStatus === "overdue" && firstDue >= todayIso() ? "pending" : chargeStatus;
    const chargePatch: Record<string, unknown> = {
      // Etapa 22 — o valor já pago é preservado: o saldo em aberto passa a ser exatamente
      // a primeira parcela aprovada (amount_cents - paid_amount_cents = first.amount_cents).
      amount_cents: first.amount_cents + paidCents,
      due_date: first.due_date,
      approved_discount_cents: discountCents,
      portal_request_id: requestId,
      status: nextStatus,
      updated_at: new Date().toISOString(),
    };
    if (clearPix) {
      chargePatch["pix_qr_code"] = "";
      chargePatch["pix_qr_code_base64"] = "";
      chargePatch["pix_ticket_url"] = "";
      chargePatch["pix_expires_at"] = null;
      chargePatch["mp_payment_id"] = null;
      chargePatch["mp_external_reference"] = null;
      chargePatch["mp_status_detail"] = null;
    }
    const { error: chargeErr } = await admin
      .from("cf_charges")
      .update(chargePatch)
      .eq("id", String(charge["id"]))
      .eq("workspace_id", auth.workspaceId);
    if (chargeErr) throw new ResponseError("Erro ao aplicar a condição aprovada na cobrança.", 500);

    await chargeHistory(ctx, String(charge["id"]), "portal_request_approved", {
      request_id: requestId,
      kind,
      original_amount_cents: originalCents,
      open_amount_cents: openCents,
      approved_discount_cents: discountCents,
      final_amount_cents: finalCents,
      installments,
      first_due_date: firstDue,
      schedule,
      decided_by: auth.userId,
      reason,
    });

    // 3) Parcelas seguintes viram cobranças próprias (a original permanece como parcela 1)
    // Etapa 21 — idempotência: não recria parcelas já geradas para esta solicitação.
    const { data: existingInstallments } = await admin
      .from("cf_charges")
      .select("charge_code")
      .eq("workspace_id", auth.workspaceId)
      .eq("portal_request_id", requestId);
    const existingCodes = new Set(
      ((existingInstallments ?? []) as Array<Record<string, unknown>>).map((c) => String(c["charge_code"] ?? "")),
    );
    let createdCharges = 0;
    for (const inst of schedule.slice(1)) {
      if (inst.amount_cents < 100) continue;
      const code = `${String(charge["charge_code"] ?? "CF")}-P${inst.number}`;
      if (existingCodes.has(code)) continue;
      const { error: insErr } = await admin.from("cf_charges").insert({
        workspace_id: auth.workspaceId,
        client_id: String(charge["client_id"]),
        charge_code: code,
        title: `${String(charge["title"] ?? "Cobrança")} · parcela ${inst.number}/${installments}`,
        description: `Parcela aprovada pelo portal do cliente (solicitação ${requestId}).`,
        amount_cents: inst.amount_cents,
        due_date: inst.due_date,
        status: "pending",
        payment_method: "pix",
        notes: `Solicitação do portal ${requestId}`,
        portal_request_id: requestId,
      });
      if (!insErr) createdCharges += 1;
    }

    // 4) Etapa 21 — régua de cobrança acompanha a nova condição (sem disparar mensagens).
    try {
      const { rescheduleChargeMessages } = await import("../collection.server");
      await rescheduleChargeMessages(admin, auth.workspaceId, String(charge["id"]));
    } catch {
      // falha ao reagendar nunca desfaz a aprovação
    }

    await logPortalRequestHistory(admin, {
      workspaceId: auth.workspaceId,
      requestId,
      actorType: "company",
      actorId: auth.userId,
      actorName: String(auth.email ?? ""),
      action: "approved",
      details: {
        original_amount_cents: originalCents,
        open_amount_cents: openCents,
        approved_discount_cents: discountCents,
        final_amount_cents: finalCents,
        installments,
        first_due_date: firstDue,
        schedule,
        created_charges: createdCharges,
        reason,
      },
    });

    await notifyPortalClient(admin, {
      workspaceId: auth.workspaceId,
      requestId,
      clientId: String(request["client_id"]),
      event: "approved",
      message: `Boa notícia! Sua solicitação foi aprovada. Valor final: ${formatCurrencyBRL(finalCents)}${discountCents > 0 ? ` (desconto de ${formatCurrencyBRL(discountCents)})` : ""}${installments > 1 ? ` em ${installments}x, primeira parcela em ${formatDateBR(firstDue)}` : `, vencimento em ${formatDateBR(firstDue)}`}. A condição atualizada já está disponível no portal.`,
    });

    return jsonResponse(req, {
      data: { request: updated, created_charges: createdCharges, schedule },
      error: null,
    });
  }

  if (req.method === "GET" && action === "defaults") {
    return jsonResponse(req, { data: DEFAULT_PORTAL_SETTINGS, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação inválida." }, 400);
}
