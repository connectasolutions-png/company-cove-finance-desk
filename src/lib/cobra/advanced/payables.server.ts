import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import { addMonthsIso, isIsoDate, todayIso, toInt, type AdvCtx } from "./context";

const RECURRENCE_MONTHS: Record<string, number> = {
  none: 0,
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
};

async function logPayableHistory(
  ctx: AdvCtx,
  payableId: string,
  action: string,
  changes: Record<string, unknown>,
) {
  await ctx.admin.from("cf_payable_history").insert({
    workspace_id: ctx.auth.workspaceId,
    payable_id: payableId,
    actor_user_id: ctx.auth.userId,
    action,
    changes,
  });
}

async function generateRecurrences(ctx: AdvCtx, payable: Record<string, unknown>) {
  const months = RECURRENCE_MONTHS[String(payable.recurrence ?? "none")] ?? 0;
  if (months <= 0) return 0;
  const endDate = payable.recurrence_end_date ? String(payable.recurrence_end_date) : "";
  let cursor = String(payable.due_date).slice(0, 10);
  let created = 0;
  for (let i = 1; i <= 12; i++) {
    cursor = addMonthsIso(cursor, months);
    if (endDate && cursor > endDate) break;
    const { error } = await ctx.admin.from("cf_payables").insert({
      workspace_id: ctx.auth.workspaceId,
      supplier_id: payable.supplier_id ?? null,
      cost_center_id: payable.cost_center_id ?? null,
      description: payable.description,
      category: payable.category,
      amount_cents: payable.amount_cents,
      due_date: cursor,
      status: "pending",
      recurrence: "none",
      notes: `Gerada automaticamente da recorrência ${String(payable.id)}`,
      parent_payable_id: payable.id,
      created_by: ctx.auth.userId,
    });
    if (!error) created += 1;
  }
  return created;
}

export async function handlePayables(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, action, body } = ctx;

  // ── Fornecedores ──────────────────────────────────────────────────────────
  if (url.searchParams.get("section") === "suppliers") {
    assertCan(ctx.access, "finance", req.method === "GET" ? "view" : "edit");
    if (req.method === "GET") {
      const { data } = await admin
        .from("cf_suppliers")
        .select("*")
        .eq("workspace_id", auth.workspaceId)
        .order("name", { ascending: true })
        .limit(300);
      return jsonResponse(req, { data: data ?? [], error: null });
    }
    if (req.method === "POST") {
      const name = String(body.name ?? "").trim().slice(0, 140);
      if (name.length < 2) throw new ResponseError("Informe o nome do fornecedor.", 400);
      const { data, error } = await admin
        .from("cf_suppliers")
        .insert({
          workspace_id: auth.workspaceId,
          name,
          document: String(body.document ?? "").slice(0, 32),
          email: String(body.email ?? "").slice(0, 140),
          phone: String(body.phone ?? "").slice(0, 32),
          notes: String(body.notes ?? "").slice(0, 400),
          status: body.status === "inactive" ? "inactive" : "active",
        })
        .select("*")
        .single();
      if (error || !data) throw new ResponseError("Erro ao cadastrar fornecedor.", 500);
      return jsonResponse(req, { data, error: null }, 201);
    }
    if (req.method === "PATCH" && id) {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.name === "string" && body.name.trim().length >= 2)
        patch.name = body.name.trim().slice(0, 140);
      if (typeof body.document === "string") patch.document = body.document.slice(0, 32);
      if (typeof body.email === "string") patch.email = body.email.slice(0, 140);
      if (typeof body.phone === "string") patch.phone = body.phone.slice(0, 32);
      if (typeof body.notes === "string") patch.notes = body.notes.slice(0, 400);
      if (body.status === "active" || body.status === "inactive") patch.status = body.status;
      const { data, error } = await admin
        .from("cf_suppliers")
        .update(patch)
        .eq("id", id)
        .eq("workspace_id", auth.workspaceId)
        .select("*")
        .maybeSingle();
      if (error || !data) throw new ResponseError("Fornecedor não encontrado.", 404);
      return jsonResponse(req, { data, error: null });
    }
    if (req.method === "DELETE" && id) {
      const { error } = await admin
        .from("cf_suppliers")
        .delete()
        .eq("id", id)
        .eq("workspace_id", auth.workspaceId);
      if (error) throw new ResponseError("Erro ao excluir fornecedor.", 500);
      return jsonResponse(req, { data: { deleted: true }, error: null });
    }
  }

  // ── Centros de custo ──────────────────────────────────────────────────────
  if (url.searchParams.get("section") === "cost-centers") {
    assertCan(ctx.access, "finance", req.method === "GET" ? "view" : "edit");
    if (req.method === "GET") {
      const { data } = await admin
        .from("cf_cost_centers")
        .select("*")
        .eq("workspace_id", auth.workspaceId)
        .order("name", { ascending: true })
        .limit(200);
      return jsonResponse(req, { data: data ?? [], error: null });
    }
    if (req.method === "POST") {
      const name = String(body.name ?? "").trim().slice(0, 120);
      if (name.length < 2) throw new ResponseError("Informe o nome do centro de custo.", 400);
      const { data, error } = await admin
        .from("cf_cost_centers")
        .insert({
          workspace_id: auth.workspaceId,
          name,
          code: String(body.code ?? "").slice(0, 40),
          notes: String(body.notes ?? "").slice(0, 300),
          is_active: body.is_active !== false,
        })
        .select("*")
        .single();
      if (error || !data) throw new ResponseError("Erro ao cadastrar centro de custo.", 500);
      return jsonResponse(req, { data, error: null }, 201);
    }
    if (req.method === "PATCH" && id) {
      const patch: Record<string, unknown> = {};
      if (typeof body.name === "string" && body.name.trim().length >= 2)
        patch.name = body.name.trim().slice(0, 120);
      if (typeof body.code === "string") patch.code = body.code.slice(0, 40);
      if (typeof body.notes === "string") patch.notes = body.notes.slice(0, 300);
      if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
      const { data, error } = await admin
        .from("cf_cost_centers")
        .update(patch)
        .eq("id", id)
        .eq("workspace_id", auth.workspaceId)
        .select("*")
        .maybeSingle();
      if (error || !data) throw new ResponseError("Centro de custo não encontrado.", 404);
      return jsonResponse(req, { data, error: null });
    }
    if (req.method === "DELETE" && id) {
      const { error } = await admin
        .from("cf_cost_centers")
        .delete()
        .eq("id", id)
        .eq("workspace_id", auth.workspaceId);
      if (error) throw new ResponseError("Erro ao excluir centro de custo.", 500);
      return jsonResponse(req, { data: { deleted: true }, error: null });
    }
  }

  // ── Histórico de uma conta ────────────────────────────────────────────────
  if (req.method === "GET" && action === "history") {
    assertCan(ctx.access, "finance", "view");
    const payableId = String(url.searchParams.get("payable_id") ?? id ?? "").trim();
    const { data } = await admin
      .from("cf_payable_history")
      .select("*")
      .eq("payable_id", payableId)
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(80);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  // ── Listagem ──────────────────────────────────────────────────────────────
  if (req.method === "GET") {
    assertCan(ctx.access, "finance", "view");
    const status = url.searchParams.get("status") ?? "";
    const today = todayIso();
    const [payablesRes, suppliersRes, centersRes] = await Promise.all([
      admin
        .from("cf_payables")
        .select("*, cf_suppliers(name), cf_cost_centers(name)")
        .eq("workspace_id", auth.workspaceId)
        .order("due_date", { ascending: true })
        .limit(500),
      admin
        .from("cf_suppliers")
        .select("*")
        .eq("workspace_id", auth.workspaceId)
        .order("name", { ascending: true })
        .limit(300),
      admin
        .from("cf_cost_centers")
        .select("*")
        .eq("workspace_id", auth.workspaceId)
        .order("name", { ascending: true })
        .limit(200),
    ]);
    const all = (payablesRes.data ?? []) as Array<Record<string, unknown>>;
    const enriched = all.map((p): Record<string, unknown> & { effective_status: string } => {
      const due = String(p.due_date ?? "").slice(0, 10);
      const effective =
        p.status === "pending" && due < today ? "overdue" : String(p.status ?? "pending");
      return { ...p, effective_status: effective };
    });
    const filtered = status ? enriched.filter((p) => p.effective_status === status) : enriched;
    const totals = {
      pending_cents: enriched
        .filter((p) => p.effective_status === "pending")
        .reduce((s, p) => s + Number(p.amount_cents ?? 0), 0),
      overdue_cents: enriched
        .filter((p) => p.effective_status === "overdue")
        .reduce((s, p) => s + Number(p.amount_cents ?? 0), 0),
      paid_cents: enriched
        .filter((p) => p.effective_status === "paid")
        .reduce((s, p) => s + Number(p.amount_cents ?? 0), 0),
      count: enriched.length,
    };
    return jsonResponse(req, {
      data: {
        payables: filtered,
        suppliers: suppliersRes.data ?? [],
        cost_centers: centersRes.data ?? [],
        totals,
      },
      error: null,
    });
  }

  // ── Criação ───────────────────────────────────────────────────────────────
  if (
    req.method === "POST" &&
    action !== "pay" &&
    action !== "cancel" &&
    action !== "generate-recurrences"
  ) {
    assertCan(ctx.access, "finance", "create");
    const description = String(body.description ?? "").trim().slice(0, 200);
    const amountCents = toInt(body.amount_cents, 0);
    const dueDate = isIsoDate(body.due_date) ? body.due_date : "";
    if (description.length < 2 || amountCents <= 0 || !dueDate)
      throw new ResponseError("Informe descrição, valor e vencimento válidos.", 400);
    const recurrence = RECURRENCE_MONTHS[String(body.recurrence)] !== undefined
      ? String(body.recurrence)
      : "none";
    const { data: created, error } = await admin
      .from("cf_payables")
      .insert({
        workspace_id: auth.workspaceId,
        supplier_id: body.supplier_id ? String(body.supplier_id) : null,
        cost_center_id: body.cost_center_id ? String(body.cost_center_id) : null,
        description,
        category: String(body.category ?? "Operacional").slice(0, 80),
        amount_cents: amountCents,
        due_date: dueDate,
        status: "pending",
        recurrence,
        recurrence_end_date: isIsoDate(body.recurrence_end_date) ? body.recurrence_end_date : null,
        notes: String(body.notes ?? "").slice(0, 500),
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !created) throw new ResponseError("Erro ao cadastrar conta a pagar.", 500);
    await logPayableHistory(ctx, String(created.id), "created", {
      description,
      amount_cents: amountCents,
      due_date: dueDate,
      recurrence,
    });
    const generated = body.generate_recurrences === true ? await generateRecurrences(ctx, created) : 0;
    return jsonResponse(req, { data: { payable: created, generated }, error: null }, 201);
  }

  // ── Edição ────────────────────────────────────────────────────────────────
  if (req.method === "PATCH" && id) {
    assertCan(ctx.access, "finance", "edit");
    const { data: existing } = await admin
      .from("cf_payables")
      .select("*")
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!existing) throw new ResponseError("Conta a pagar não encontrada.", 404);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    const changes: Record<string, unknown> = {};
    if (typeof body.description === "string" && body.description.trim().length >= 2) {
      patch.description = body.description.trim().slice(0, 200);
      changes.description = { from: existing.description, to: patch.description };
    }
    if (body.amount_cents !== undefined && toInt(body.amount_cents, 0) > 0) {
      patch.amount_cents = toInt(body.amount_cents, 0);
      changes.amount_cents = { from: existing.amount_cents, to: patch.amount_cents };
    }
    if (isIsoDate(body.due_date)) {
      patch.due_date = body.due_date;
      changes.due_date = { from: existing.due_date, to: body.due_date };
    }
    if (typeof body.category === "string") patch.category = body.category.slice(0, 80);
    if (typeof body.notes === "string") patch.notes = body.notes.slice(0, 500);
    if (body.supplier_id !== undefined)
      patch.supplier_id = body.supplier_id ? String(body.supplier_id) : null;
    if (body.cost_center_id !== undefined)
      patch.cost_center_id = body.cost_center_id ? String(body.cost_center_id) : null;
    if (RECURRENCE_MONTHS[String(body.recurrence)] !== undefined)
      patch.recurrence = String(body.recurrence);
    if (body.recurrence_end_date === null || body.recurrence_end_date === "")
      patch.recurrence_end_date = null;
    else if (isIsoDate(body.recurrence_end_date)) patch.recurrence_end_date = body.recurrence_end_date;
    if (["pending", "paid", "overdue", "cancelled"].includes(String(body.status)))
      patch.status = String(body.status);
    const { data, error } = await admin
      .from("cf_payables")
      .update(patch)
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Erro ao atualizar conta a pagar.", 500);
    await logPayableHistory(ctx, id, "updated", changes);
    return jsonResponse(req, { data, error: null });
  }

  // ── Registrar pagamento ───────────────────────────────────────────────────
  if (req.method === "POST" && action === "pay") {
    assertCan(ctx.access, "finance", "edit");
    const payableId = String(body.payable_id ?? id ?? "").trim();
    const { data: payable } = await admin
      .from("cf_payables")
      .select("*")
      .eq("id", payableId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!payable) throw new ResponseError("Conta a pagar não encontrada.", 404);
    if (payable.status === "paid") throw new ResponseError("Esta conta já está paga.", 409);
    const paidAt = isIsoDate(body.paid_at) ? body.paid_at : todayIso();
    const method = ["pix", "boleto", "cartao", "dinheiro", "transferencia"].includes(
      String(body.payment_method),
    )
      ? String(body.payment_method)
      : "pix";
    const { data: updated, error } = await admin
      .from("cf_payables")
      .update({
        status: "paid",
        paid_at: paidAt,
        payment_method: method,
        receipt_url: String(body.receipt_url ?? payable.receipt_url ?? "").slice(0, 500),
        receipt_path: String(body.receipt_path ?? payable.receipt_path ?? "").slice(0, 500),
        updated_at: new Date().toISOString(),
      })
      .eq("id", payableId)
      .eq("workspace_id", auth.workspaceId)
      .select("*")
      .single();
    if (error || !updated) throw new ResponseError("Erro ao registrar pagamento.", 500);

    // Espelha a saída no fluxo de caixa (idempotente por payable_id)
    const { data: existingTx } = await admin
      .from("cf_transactions")
      .select("id")
      .eq("workspace_id", auth.workspaceId)
      .eq("payable_id", payableId)
      .maybeSingle();
    if (!existingTx) {
      await admin.from("cf_transactions").insert({
        workspace_id: auth.workspaceId,
        type: "expense",
        category: payable.category || "Operacional",
        description: `Conta a pagar: ${payable.description}`,
        amount_cents: payable.amount_cents,
        status: "confirmed",
        occurred_at: paidAt,
        payment_method: method,
        attachment_url: String(body.receipt_url ?? payable.receipt_url ?? "").slice(0, 500),
        notes: `Baixa automática da conta a pagar ${payableId}`,
        payable_id: payableId,
        source: "payable",
      });
    }
    await logPayableHistory(ctx, payableId, "paid", { paid_at: paidAt, method });
    return jsonResponse(req, { data: updated, error: null });
  }

  // ── Cancelar ──────────────────────────────────────────────────────────────
  if (req.method === "POST" && action === "cancel") {
    assertCan(ctx.access, "finance", "edit");
    const payableId = String(body.payable_id ?? id ?? "").trim();
    const { data: updated, error } = await admin
      .from("cf_payables")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", payableId)
      .eq("workspace_id", auth.workspaceId)
      .neq("status", "paid")
      .select("*")
      .maybeSingle();
    if (error || !updated) throw new ResponseError("Conta não encontrada ou já paga.", 404);
    await logPayableHistory(ctx, payableId, "cancelled", {});
    return jsonResponse(req, { data: updated, error: null });
  }

  // ── Gerar recorrências manualmente ────────────────────────────────────────
  if (req.method === "POST" && action === "generate-recurrences") {
    assertCan(ctx.access, "finance", "edit");
    const payableId = String(body.payable_id ?? id ?? "").trim();
    const { data: payable } = await admin
      .from("cf_payables")
      .select("*")
      .eq("id", payableId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!payable) throw new ResponseError("Conta a pagar não encontrada.", 404);
    const generated = await generateRecurrences(ctx, payable);
    await logPayableHistory(ctx, payableId, "recurrences_generated", { generated });
    return jsonResponse(req, { data: { generated }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de contas a pagar não encontrada." }, 404);
}
