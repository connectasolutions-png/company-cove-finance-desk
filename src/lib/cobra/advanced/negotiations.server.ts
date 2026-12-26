import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import { addDaysIso, addMonthsIso, clamp, isIsoDate, todayIso, toInt, type AdvCtx } from "./context";

interface ChargeLite {
  id: string;
  charge_code: string;
  title: string;
  amount_cents: number;
  paid_amount_cents: number;
  due_date: string;
  status: string;
  client_id: string;
  cf_clients?: { name?: string; phone_sanitized?: string } | null;
}

function openAmount(charge: ChargeLite): number {
  return Math.max(0, Number(charge.amount_cents) - Number(charge.paid_amount_cents ?? 0));
}

function simulate(params: {
  openCents: number;
  discountPct: number;
  installments: number;
  firstDueDate: string;
}) {
  const pct = clamp(params.discountPct, 0, 100);
  const discountCents = Math.round((params.openCents * pct) / 100);
  const total = Math.max(0, params.openCents - discountCents);
  const n = clamp(Math.round(params.installments), 1, 24);
  const base = Math.floor(total / n);
  const remainder = total - base * n;
  const schedule: Array<{ number: number; due_date: string; amount_cents: number }> = [];
  for (let i = 0; i < n; i++) {
    schedule.push({
      number: i + 1,
      due_date: addMonthsIso(params.firstDueDate, i),
      amount_cents: base + (i === 0 ? remainder : 0),
    });
  }
  return {
    discount_pct: pct,
    discount_cents: discountCents,
    negotiated_total_cents: total,
    installments: n,
    installment_cents: base,
    first_due_date: params.firstDueDate,
    last_due_date: schedule[schedule.length - 1]?.due_date ?? params.firstDueDate,
    schedule,
  };
}

async function logHistory(
  ctx: AdvCtx,
  negotiationId: string,
  action: string,
  details: Record<string, unknown>,
) {
  await ctx.admin.from("cf_negotiation_history").insert({
    workspace_id: ctx.auth.workspaceId,
    negotiation_id: negotiationId,
    actor_user_id: ctx.auth.userId,
    action,
    details,
  });
}

export async function handleNegotiations(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, action, body } = ctx;

  if (req.method === "GET" && action === "history") {
    assertCan(ctx.access, "charges", "view");
    const negotiationId = String(url.searchParams.get("negotiation_id") ?? id ?? "").trim();
    if (!negotiationId) throw new ResponseError("Informe a negociação.", 400);
    const { data } = await admin
      .from("cf_negotiation_history")
      .select("*")
      .eq("negotiation_id", negotiationId)
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(80);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "GET" && action === "overdue") {
    assertCan(ctx.access, "charges", "view");
    const today = todayIso();
    const { data } = await admin
      .from("cf_charges")
      .select(
        "id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, client_id, cf_clients(name, phone_sanitized)",
      )
      .eq("workspace_id", auth.workspaceId)
      .in("status", ["pending", "overdue"])
      .lt("due_date", today)
      .order("due_date", { ascending: true })
      .limit(300);
    const charges = (data ?? []) as unknown as ChargeLite[];
    const { data: negotiations } = await admin
      .from("cf_negotiations")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(200);
    return jsonResponse(req, {
      data: {
        overdue: charges.map((c) => ({
          ...c,
          open_amount_cents: openAmount(c),
          days_overdue: Math.max(
            0,
            Math.round(
              (new Date(`${today}T12:00:00Z`).getTime() -
                new Date(`${c.due_date.slice(0, 10)}T12:00:00Z`).getTime()) /
                86400000,
            ),
          ),
        })),
        negotiations: negotiations ?? [],
      },
      error: null,
    });
  }

  if (req.method === "GET") {
    assertCan(ctx.access, "charges", "view");
    const status = url.searchParams.get("status") ?? "";
    let query = admin
      .from("cf_negotiations")
      .select("*, cf_charges(charge_code, title, due_date, status, cf_clients(name))")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) throw new ResponseError("Erro ao listar negociações.", 500);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "POST" && action === "simulate") {
    assertCan(ctx.access, "charges", "view");
    const chargeId = String(body.charge_id ?? "").trim();
    const { data: charge } = await admin
      .from("cf_charges")
      .select("id, amount_cents, paid_amount_cents, due_date, status")
      .eq("id", chargeId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!charge) throw new ResponseError("Cobrança não encontrada.", 404);
    const open = Math.max(
      0,
      Number(charge.amount_cents) - Number(charge.paid_amount_cents ?? 0),
    );
    const firstDue = isIsoDate(body.first_due_date)
      ? body.first_due_date
      : addDaysIso(todayIso(), 3);
    const sim = simulate({
      openCents: open,
      discountPct: Number(body.discount_pct ?? 0),
      installments: toInt(body.installments, 1),
      firstDueDate: firstDue,
    });
    return jsonResponse(req, {
      data: { charge_id: chargeId, open_amount_cents: open, ...sim },
      error: null,
    });
  }

  if (req.method === "POST" && action === "create") {
    assertCan(ctx.access, "charges", "edit");
    const chargeId = String(body.charge_id ?? "").trim();
    const { data: chargeRaw } = await admin
      .from("cf_charges")
      .select(
        "id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, client_id, cf_clients(name, phone_sanitized)",
      )
      .eq("id", chargeId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!chargeRaw) throw new ResponseError("Cobrança não encontrada.", 404);
    const charge = chargeRaw as unknown as ChargeLite;
    if (charge.status === "paid" || charge.status === "cancelled")
      throw new ResponseError("Cobrança paga ou cancelada não pode entrar em negociação.", 400);
    const open = openAmount(charge);
    if (open <= 0) throw new ResponseError("Cobrança sem saldo em aberto.", 400);

    const discountPct = clamp(Number(body.discount_pct ?? 0), 0, 100);
    const installments = clamp(toInt(body.installments, 1), 1, 24);
    // Etapa 62 — limites de desconto e parcelamento definidos pelo proprietário White Label.
    const { loadCollectionSettings } = await import("./smart-collection.server");
    const negSettings = await loadCollectionSettings(admin, auth.workspaceId);
    if (discountPct > negSettings.negotiation.max_discount_pct) {
      throw new ResponseError(
        `Desconto de ${discountPct}% excede o limite autorizado de ${negSettings.negotiation.max_discount_pct}%.`,
        403,
      );
    }
    if (installments > negSettings.negotiation.max_installments) {
      throw new ResponseError(
        `Parcelamento em ${installments}x excede o máximo autorizado de ${negSettings.negotiation.max_installments}x.`,
        403,
      );
    }
    const firstDue = isIsoDate(body.first_due_date)
      ? body.first_due_date
      : addDaysIso(todayIso(), 3);
    const sim = simulate({
      openCents: open,
      discountPct,
      installments,
      firstDueDate: firstDue,
    });
    const kind =
      discountPct > 0 && installments > 1
        ? "discount_installment"
        : discountPct > 0
          ? "discount"
          : "installment";

    const { data: created, error } = await admin
      .from("cf_negotiations")
      .insert({
        workspace_id: auth.workspaceId,
        charge_id: charge.id,
        client_id: charge.client_id,
        kind,
        original_amount_cents: Number(charge.amount_cents),
        open_amount_cents: open,
        discount_pct: sim.discount_pct,
        discount_cents: sim.discount_cents,
        negotiated_total_cents: sim.negotiated_total_cents,
        installments: sim.installments,
        installment_cents: sim.installment_cents,
        first_due_date: sim.first_due_date,
        last_due_date: sim.last_due_date,
        status: "pending_approval",
        notes: String(body.notes ?? "").slice(0, 600),
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !created) throw new ResponseError("Erro ao registrar proposta de acordo.", 500);
    await admin.from("cf_collection_intel_events").insert({
      workspace_id: auth.workspaceId,
      charge_id: charge.id,
      client_id: charge.client_id,
      negotiation_id: String(created.id),
      event_type: "agreement",
      channel: "manual",
      outcome: "created",
      amount_cents: sim.negotiated_total_cents,
      metadata: { discount_pct: sim.discount_pct, installments: sim.installments },
      actor_user_id: auth.userId,
    });
    await logHistory(ctx, String(created.id), "created", {
      kind,
      discount_pct: sim.discount_pct,
      installments: sim.installments,
      negotiated_total_cents: sim.negotiated_total_cents,
      schedule: sim.schedule,
    });
    // Fase 8: histórico versionado de propostas (desconto sempre sujeito à aprovação).
    await admin.from("cf_negotiation_proposals").insert({
      workspace_id: auth.workspaceId,
      negotiation_id: String(created.id),
      version: 1,
      discount_pct: sim.discount_pct,
      discount_cents: sim.discount_cents,
      installments: sim.installments,
      installment_cents: sim.installment_cents,
      negotiated_total_cents: sim.negotiated_total_cents,
      first_due_date: sim.first_due_date,
      last_due_date: sim.last_due_date,
      status: "pending",
      requires_approval: sim.discount_pct > 0 || sim.installments > 1,
      created_by: auth.userId,
    });
    return jsonResponse(req, { data: { negotiation: created, schedule: sim.schedule }, error: null }, 201);
  }

  if (req.method === "POST" && action === "approve") {
    assertCan(ctx.access, "charges", "approve");
    const negotiationId = String(body.negotiation_id ?? id ?? "").trim();
    const { data: neg } = await admin
      .from("cf_negotiations")
      .select("*")
      .eq("id", negotiationId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!neg) throw new ResponseError("Negociação não encontrada.", 404);
    if (neg.status !== "pending_approval")
      throw new ResponseError("Somente propostas pendentes podem ser aprovadas.", 409);

    const { data: updated, error } = await admin
      .from("cf_negotiations")
      .update({
        status: "approved",
        approved_by: auth.userId,
        approved_at: new Date().toISOString(),
        approved_role: ctx.access.jobRole,
        updated_at: new Date().toISOString(),
      })
      .eq("id", negotiationId)
      .eq("workspace_id", auth.workspaceId)
      .select("*")
      .single();
    if (error || !updated) throw new ResponseError("Erro ao aprovar acordo.", 500);
    await admin
      .from("cf_negotiation_proposals")
      .update({
        status: "approved",
        decided_by: auth.userId,
        decided_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("negotiation_id", negotiationId)
      .eq("workspace_id", auth.workspaceId)
      .eq("status", "pending");

    // Gera as parcelas como cobranças pendentes (não confirma pagamento nem envia mensagens)
    const schedule: Array<{ number: number; due_date: string; amount_cents: number }> = [];
    const total = Number(neg.negotiated_total_cents);
    const n = Number(neg.installments);
    const base = Math.floor(total / n);
    const remainder = total - base * n;
    for (let i = 0; i < n; i++) {
      schedule.push({
        number: i + 1,
        due_date: addMonthsIso(String(neg.first_due_date), i),
        amount_cents: base + (i === 0 ? remainder : 0),
      });
    }
    const { data: charge } = await admin
      .from("cf_charges")
      .select("id, client_id, charge_code, title")
      .eq("id", neg.charge_id)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    let createdCharges = 0;
    if (charge) {
      for (const inst of schedule) {
        if (inst.amount_cents < 100) continue;
        const code = `${charge.charge_code}-AC${inst.number}`;
        // Etapa 20 — evita parcelas duplicadas em caso de reprocessamento da aprovação.
        const { data: existingParcel } = await admin
          .from("cf_charges")
          .select("id")
          .eq("workspace_id", auth.workspaceId)
          .eq("charge_code", code)
          .maybeSingle();
        if (existingParcel) continue;
        const { error: insErr } = await admin.from("cf_charges").insert({
          workspace_id: auth.workspaceId,
          client_id: charge.client_id,
          charge_code: code,
          title: `Acordo ${charge.charge_code} · parcela ${inst.number}/${n}`,
          description: `Parcela de acordo aprovado (negociação ${negotiationId}).`,
          amount_cents: inst.amount_cents,
          due_date: inst.due_date,
          status: "pending",
          payment_method: "pix",
          notes: `Negociação ${negotiationId}`,
        });
        if (!insErr) createdCharges += 1;
      }
    }
    await logHistory(ctx, negotiationId, "approved", {
      approved_by: auth.userId,
      created_charges: createdCharges,
      schedule,
    });
    return jsonResponse(req, { data: { negotiation: updated, created_charges: createdCharges }, error: null });
  }

  if (req.method === "POST" && action === "reject") {
    assertCan(ctx.access, "charges", "approve");
    const negotiationId = String(body.negotiation_id ?? id ?? "").trim();
    const reason = String(body.reason ?? "").slice(0, 400);
    const { data: neg } = await admin
      .from("cf_negotiations")
      .select("id, status")
      .eq("id", negotiationId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!neg) throw new ResponseError("Negociação não encontrada.", 404);
    if (neg.status !== "pending_approval")
      throw new ResponseError("Somente propostas pendentes podem ser rejeitadas.", 409);
    const { data: updated, error } = await admin
      .from("cf_negotiations")
      .update({
        status: "rejected",
        rejected_by: auth.userId,
        rejected_at: new Date().toISOString(),
        rejection_reason: reason,
        updated_at: new Date().toISOString(),
      })
      .eq("id", negotiationId)
      .eq("workspace_id", auth.workspaceId)
      .select("*")
      .single();
    if (error || !updated) throw new ResponseError("Erro ao rejeitar acordo.", 500);
    await logHistory(ctx, negotiationId, "rejected", { reason });
    return jsonResponse(req, { data: updated, error: null });
  }

  if (req.method === "POST" && action === "cancel") {
    assertCan(ctx.access, "charges", "edit");
    const negotiationId = String(body.negotiation_id ?? id ?? "").trim();
    const { data: updated, error } = await admin
      .from("cf_negotiations")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", negotiationId)
      .eq("workspace_id", auth.workspaceId)
      .in("status", ["pending_approval", "approved"])
      .select("*")
      .maybeSingle();
    if (error || !updated) throw new ResponseError("Negociação não encontrada ou já finalizada.", 404);
    await logHistory(ctx, negotiationId, "cancelled", {});
    return jsonResponse(req, { data: updated, error: null });
  }

  // ── Fase 8: histórico de propostas, nova versão, decisão e registro de aceite ──
  if (req.method === "GET" && action === "proposals") {
    assertCan(ctx.access, "charges", "view");
    const negotiationId = String(url.searchParams.get("negotiation_id") ?? id ?? "").trim();
    if (!negotiationId) throw new ResponseError("Informe a negociação.", 400);
    const { data } = await admin
      .from("cf_negotiation_proposals")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .eq("negotiation_id", negotiationId)
      .order("version", { ascending: false })
      .limit(50);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "POST" && action === "propose") {
    assertCan(ctx.access, "charges", "edit");
    const negotiationId = String(body.negotiation_id ?? id ?? "").trim();
    const { data: neg } = await admin
      .from("cf_negotiations")
      .select("*")
      .eq("id", negotiationId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!neg) throw new ResponseError("Negociação não encontrada.", 404);
    if (neg.status !== "pending_approval" && neg.status !== "approved") {
      throw new ResponseError("Negociação finalizada não aceita nova proposta.", 409);
    }
    const openCents = Number(neg.open_amount_cents ?? 0);
    const discountPct = clamp(Number(body.discount_pct ?? neg.discount_pct ?? 0), 0, 100);
    const installments = clamp(toInt(body.installments, Number(neg.installments ?? 1)), 1, 24);
    const firstDue = isIsoDate(body.first_due_date)
      ? body.first_due_date
      : String(neg.first_due_date ?? todayIso()).slice(0, 10);
    const sim = simulate({ openCents, discountPct, installments, firstDueDate: firstDue });
    const { data: last } = await admin
      .from("cf_negotiation_proposals")
      .select("version")
      .eq("workspace_id", auth.workspaceId)
      .eq("negotiation_id", negotiationId)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    const version = Number(last?.version ?? 0) + 1;
    await admin
      .from("cf_negotiation_proposals")
      .update({ status: "superseded", updated_at: new Date().toISOString() })
      .eq("workspace_id", auth.workspaceId)
      .eq("negotiation_id", negotiationId)
      .eq("status", "pending");
    const { data: proposal, error } = await admin
      .from("cf_negotiation_proposals")
      .insert({
        workspace_id: auth.workspaceId,
        negotiation_id: negotiationId,
        version,
        discount_pct: sim.discount_pct,
        discount_cents: sim.discount_cents,
        installments: sim.installments,
        installment_cents: sim.installment_cents,
        negotiated_total_cents: sim.negotiated_total_cents,
        first_due_date: sim.first_due_date,
        last_due_date: sim.last_due_date,
        status: "pending",
        requires_approval: sim.discount_pct > 0 || sim.installments > 1,
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !proposal) throw new ResponseError("Erro ao registrar nova proposta.", 500);
    // A proposta nova volta a negociação para análise: valores originais nunca são alterados.
    await admin
      .from("cf_negotiations")
      .update({
        status: "pending_approval",
        discount_pct: sim.discount_pct,
        discount_cents: sim.discount_cents,
        negotiated_total_cents: sim.negotiated_total_cents,
        installments: sim.installments,
        installment_cents: sim.installment_cents,
        first_due_date: sim.first_due_date,
        last_due_date: sim.last_due_date,
        updated_at: new Date().toISOString(),
      })
      .eq("id", negotiationId)
      .eq("workspace_id", auth.workspaceId);
    await logHistory(ctx, negotiationId, "proposal_created", {
      version,
      discount_pct: sim.discount_pct,
      installments: sim.installments,
      negotiated_total_cents: sim.negotiated_total_cents,
    });
    return jsonResponse(req, { data: { proposal, schedule: sim.schedule }, error: null }, 201);
  }

  if (req.method === "POST" && action === "decide-proposal") {
    assertCan(ctx.access, "charges", "approve");
    const proposalId = String(body.proposal_id ?? "").trim();
    const decision = body.decision === "reject" ? "rejected" : "approved";
    const note = String(body.note ?? "").slice(0, 400);
    const { data: proposal } = await admin
      .from("cf_negotiation_proposals")
      .select("*")
      .eq("id", proposalId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!proposal) throw new ResponseError("Proposta não encontrada.", 404);
    if (proposal.status !== "pending") throw new ResponseError("Proposta já decidida.", 409);
    const nowIso = new Date().toISOString();
    const { data: updated } = await admin
      .from("cf_negotiation_proposals")
      .update({
        status: decision,
        decided_by: auth.userId,
        decided_at: nowIso,
        decision_note: note,
        updated_at: nowIso,
      })
      .eq("id", proposalId)
      .eq("workspace_id", auth.workspaceId)
      .select("*")
      .single();
    await logHistory(ctx, String(proposal.negotiation_id), `proposal_${decision}`, {
      proposal_id: proposalId,
      version: proposal.version,
      decided_by: auth.userId,
      role: ctx.access.jobRole,
      note,
    });
    return jsonResponse(req, { data: { proposal: updated }, error: null });
  }

  if (req.method === "POST" && action === "accept") {
    assertCan(ctx.access, "charges", "edit");
    const negotiationId = String(body.negotiation_id ?? id ?? "").trim();
    const { data: neg } = await admin
      .from("cf_negotiations")
      .select("*")
      .eq("id", negotiationId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!neg) throw new ResponseError("Negociação não encontrada.", 404);
    if (neg.status !== "approved") {
      throw new ResponseError("Somente acordo aprovado pode registrar aceite.", 409);
    }
    const nowIso = new Date().toISOString();
    const { data: updated, error } = await admin
      .from("cf_negotiations")
      .update({
        accepted_at: nowIso,
        accepted_by_name: String(body.accepted_by_name ?? "").slice(0, 120),
        acceptance_channel: String(body.channel ?? "whatsapp").slice(0, 40),
        acceptance_note: String(body.note ?? "").slice(0, 400),
        updated_at: nowIso,
      })
      .eq("id", negotiationId)
      .eq("workspace_id", auth.workspaceId)
      .select("*")
      .single();
    if (error || !updated) throw new ResponseError("Erro ao registrar aceite.", 500);
    await admin
      .from("cf_negotiation_proposals")
      .update({ status: "accepted", updated_at: nowIso })
      .eq("workspace_id", auth.workspaceId)
      .eq("negotiation_id", negotiationId)
      .eq("status", "approved");
    await logHistory(ctx, negotiationId, "accepted", {
      accepted_by_name: String(body.accepted_by_name ?? "").slice(0, 120),
      channel: String(body.channel ?? "whatsapp").slice(0, 40),
      note: String(body.note ?? "").slice(0, 400),
    });
    return jsonResponse(req, { data: { negotiation: updated }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de negociação não encontrada." }, 404);
}
