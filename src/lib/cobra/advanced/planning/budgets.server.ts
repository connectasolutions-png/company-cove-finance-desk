import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { addMonthsIso, isIsoDate, toInt, todayIso, type AdvCtx } from "../context";
import { compareBudget, type PlanBudget, type PlanBudgetLine } from "./calc";
import { costCenterNameMap, loadPlanningData } from "./data.server";

async function logBudgetHistory(
  ctx: AdvCtx,
  budgetId: string,
  action: string,
  changes: Record<string, unknown>,
) {
  await ctx.admin.from("cf_budget_history").insert({
    workspace_id: ctx.auth.workspaceId,
    budget_id: budgetId,
    actor_user_id: ctx.auth.userId,
    action,
    changes,
  });
}

function parseLines(raw: unknown): Array<{
  kind: string;
  category: string;
  cost_center_id: string | null;
  planned_cents: number;
  alert_pct: number;
}> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const r = (item ?? {}) as Record<string, unknown>;
      return {
        kind: r.kind === "income" ? "income" : "expense",
        category: String(r.category ?? "").trim().slice(0, 80),
        cost_center_id: r.cost_center_id ? String(r.cost_center_id) : null,
        planned_cents: Math.max(0, toInt(r.planned_cents, 0)),
        alert_pct: Math.max(1, Math.min(200, toInt(r.alert_pct, 90) || 90)),
      };
    })
    .filter((l) => l.category.length > 0);
}

async function insertLines(
  ctx: AdvCtx,
  budgetId: string,
  lines: ReturnType<typeof parseLines>,
) {
  if (lines.length === 0) return;
  await ctx.admin.from("cf_budget_lines").insert(
    lines.map((l) => ({
      workspace_id: ctx.auth.workspaceId,
      budget_id: budgetId,
      kind: l.kind,
      category: l.category,
      cost_center_id: l.cost_center_id,
      planned_cents: l.planned_cents,
      alert_pct: l.alert_pct,
    })),
  );
}

export async function handleBudgets(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, action, body } = ctx;

  if (req.method === "GET") {
    assertCan(ctx.access, "finance", "view");
    const data = await loadPlanningData(ctx);
    const budgetId = url.searchParams.get("budget_id") ?? "";
    const selected =
      data.budgets.find((b) => b.id === budgetId) ??
      data.budgets.find((b) => b.status === "active") ??
      data.budgets[0] ??
      null;
    const lines = selected ? data.budgetLines.filter((l) => l.budget_id === selected.id) : [];
    const comparison = selected
      ? compareBudget({
          budget: selected,
          lines,
          transactions: data.transactions,
          allocations: data.allocations,
          costCenterNames: costCenterNameMap(data),
        })
      : null;
    return jsonResponse(req, {
      data: {
        budgets: data.budgets,
        selected_budget_id: selected?.id ?? null,
        lines,
        comparison,
        cost_centers: data.costCenters,
        categories: data.categories,
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "duplicate") {
    assertCan(ctx.access, "finance", "create");
    const sourceId = String(body.budget_id ?? id ?? "").trim();
    const { data: source } = await admin
      .from("cf_budgets")
      .select("*")
      .eq("id", sourceId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!source) throw new ResponseError("Orçamento não encontrado.", 404);
    const { data: sourceLines } = await admin
      .from("cf_budget_lines")
      .select("*")
      .eq("budget_id", sourceId)
      .eq("workspace_id", auth.workspaceId);
    const shift = source.period_type === "annual" ? 12 : 1;
    const start = isIsoDate(body.period_start)
      ? body.period_start
      : addMonthsIso(String(source.period_start).slice(0, 10), shift);
    const end = isIsoDate(body.period_end)
      ? body.period_end
      : addMonthsIso(String(source.period_end).slice(0, 10), shift);
    const { data: created, error } = await admin
      .from("cf_budgets")
      .insert({
        workspace_id: auth.workspaceId,
        name: String(body.name ?? `${source.name} (cópia)`).trim().slice(0, 140),
        period_type: source.period_type,
        period_start: start,
        period_end: end,
        status: "draft",
        version: Number(source.version ?? 1) + 1,
        parent_budget_id: source.id,
        notes: String(source.notes ?? "").slice(0, 500),
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !created) throw new ResponseError("Erro ao duplicar orçamento.", 500);
    const copied = ((sourceLines ?? []) as Array<Record<string, unknown>>).map((l) => ({
      workspace_id: auth.workspaceId,
      budget_id: created.id,
      kind: String(l.kind ?? "expense"),
      category: String(l.category ?? ""),
      cost_center_id: l.cost_center_id ?? null,
      planned_cents: toInt(l.planned_cents, 0),
      alert_pct: toInt(l.alert_pct, 90) || 90,
    }));
    if (copied.length > 0) await admin.from("cf_budget_lines").insert(copied);
    await logBudgetHistory(ctx, String(created.id), "duplicated", { from: sourceId });
    return jsonResponse(req, { data: created, error: null }, 201);
  }

  if (req.method === "POST" && action === "close") {
    assertCan(ctx.access, "finance", "edit");
    const budgetId = String(body.budget_id ?? id ?? "").trim();
    const { data, error } = await admin
      .from("cf_budgets")
      .update({ status: "closed", closed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", budgetId)
      .eq("workspace_id", auth.workspaceId)
      .select("*")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Orçamento não encontrado.", 404);
    await logBudgetHistory(ctx, budgetId, "closed", {});
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "POST") {
    assertCan(ctx.access, "finance", "create");
    const name = String(body.name ?? "").trim().slice(0, 140);
    const periodType = body.period_type === "annual" ? "annual" : "monthly";
    const start = isIsoDate(body.period_start) ? body.period_start : `${todayIso().slice(0, 7)}-01`;
    const end = isIsoDate(body.period_end)
      ? body.period_end
      : periodType === "annual"
        ? addMonthsIso(start, 11)
        : addMonthsIso(start, 1);
    if (name.length < 2) throw new ResponseError("Informe o nome do orçamento.", 400);
    if (end < start) throw new ResponseError("Período final deve ser posterior ao inicial.", 400);
    const { data: created, error } = await admin
      .from("cf_budgets")
      .insert({
        workspace_id: auth.workspaceId,
        name,
        period_type: periodType,
        period_start: start,
        period_end: end,
        status: body.status === "draft" ? "draft" : "active",
        version: 1,
        notes: String(body.notes ?? "").slice(0, 500),
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !created) throw new ResponseError("Erro ao criar orçamento.", 500);
    await insertLines(ctx, String(created.id), parseLines(body.lines));
    await logBudgetHistory(ctx, String(created.id), "created", { name, period_start: start, period_end: end });
    return jsonResponse(req, { data: created, error: null }, 201);
  }

  if (req.method === "PATCH" && id) {
    assertCan(ctx.access, "finance", "edit");
    const { data: existing } = await admin
      .from("cf_budgets")
      .select("*")
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!existing) throw new ResponseError("Orçamento não encontrado.", 404);
    if (existing.status === "closed") throw new ResponseError("Orçamento encerrado não pode ser editado.", 409);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.name === "string" && body.name.trim().length >= 2) patch.name = body.name.trim().slice(0, 140);
    if (isIsoDate(body.period_start)) patch.period_start = body.period_start;
    if (isIsoDate(body.period_end)) patch.period_end = body.period_end;
    if (["draft", "active"].includes(String(body.status))) patch.status = String(body.status);
    if (typeof body.notes === "string") patch.notes = body.notes.slice(0, 500);
    const { data, error } = await admin
      .from("cf_budgets")
      .update(patch)
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId)
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Erro ao atualizar orçamento.", 500);
    if (body.lines !== undefined) {
      await admin.from("cf_budget_lines").delete().eq("budget_id", id).eq("workspace_id", auth.workspaceId);
      await insertLines(ctx, id, parseLines(body.lines));
    }
    await logBudgetHistory(ctx, id, "updated", patch);
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "DELETE" && id) {
    assertCan(ctx.access, "finance", "delete");
    const { error } = await admin
      .from("cf_budgets")
      .delete()
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId);
    if (error) throw new ResponseError("Erro ao excluir orçamento.", 500);
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de orçamento não encontrada." }, 404);
}

export type { PlanBudget, PlanBudgetLine };
