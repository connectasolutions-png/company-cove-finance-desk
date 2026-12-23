import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { addMonthsIso, isIsoDate, toInt, todayIso, type AdvCtx } from "../context";
import { inPeriod, monthKeysBetween } from "./calc";
import { loadPlanningData, type PlanningData } from "./data.server";

const GOAL_KINDS = [
  "revenue",
  "receipts",
  "delinquency_reduction",
  "expense_reduction",
  "operating_result",
  "reserve",
] as const;

export const GOAL_LABELS: Record<string, string> = {
  revenue: "Faturamento",
  receipts: "Recebimentos",
  delinquency_reduction: "Redução da inadimplência",
  expense_reduction: "Redução de despesas",
  operating_result: "Resultado operacional gerencial",
  reserve: "Reserva financeira",
};

interface GoalRow {
  id: string;
  kind: string;
  title: string;
  target_cents: number;
  target_pct: number;
  period_start: string;
  period_end: string;
  status: string;
  notes: string;
}

function computeProgress(data: PlanningData, goal: GoalRow, today: string) {
  const active = data.transactions.filter(
    (t) => t.status !== "cancelled" && inPeriod(t.occurred_at, goal.period_start, goal.period_end),
  );
  const income = active.filter((t) => t.type === "income").reduce((s, t) => s + t.amount_cents, 0);
  const expense = active.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount_cents, 0);
  const chargesInPeriod = data.charges.filter((c) => inPeriod(c.due_date, goal.period_start, goal.period_end));
  const overdue = chargesInPeriod.filter(
    (c) => (c.status === "overdue" || c.status === "pending") && c.due_date < today,
  );
  const overdueCents = overdue.reduce(
    (s, c) => s + Math.max(0, c.amount_cents - c.paid_amount_cents),
    0,
  );
  const billed = chargesInPeriod.reduce((s, c) => s + c.amount_cents, 0);
  const delinquencyPct = billed > 0 ? Math.round((overdueCents / billed) * 1000) / 10 : 0;

  let current = 0;
  let target = goal.target_cents;
  let unit: "cents" | "pct" = "cents";
  let higherIsBetter = true;
  if (goal.kind === "revenue") current = income;
  else if (goal.kind === "receipts")
    current = chargesInPeriod
      .filter((c) => c.status === "paid")
      .reduce((s, c) => s + (c.paid_amount_cents || c.amount_cents), 0);
  else if (goal.kind === "expense_reduction") {
    current = expense;
    higherIsBetter = false;
  } else if (goal.kind === "operating_result") current = income - expense;
  else if (goal.kind === "reserve") current = income - expense;
  else if (goal.kind === "delinquency_reduction") {
    current = delinquencyPct;
    target = goal.target_pct;
    unit = "pct";
    higherIsBetter = false;
  }

  const progressPct =
    target > 0
      ? Math.round((higherIsBetter ? current / target : target > 0 ? Math.min(1, target / Math.max(current, 0.01)) : 0) * 1000) / 10
      : 0;
  const remaining = higherIsBetter ? Math.max(0, target - current) : Math.max(0, current - target);
  const daysLeft = Math.max(
    0,
    Math.round(
      (new Date(`${goal.period_end}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) /
        86400000,
    ),
  );
  return {
    current_value: current,
    target_value: target,
    unit,
    higher_is_better: higherIsBetter,
    progress_pct: Math.max(0, Math.min(200, progressPct)),
    remaining,
    days_left: daysLeft,
    achieved: higherIsBetter ? current >= target && target > 0 : current <= target && target > 0,
  };
}

export async function handleGoals(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, body } = ctx;
  assertCan(ctx.access, "finance", req.method === "GET" ? "view" : "edit");

  if (req.method === "GET") {
    const data = await loadPlanningData(ctx);
    const { data: goalsRes } = await admin
      .from("cf_financial_goals")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .order("period_end", { ascending: false })
      .limit(120);
    const today = todayIso();
    const goals = ((goalsRes ?? []) as Array<Record<string, unknown>>).map((g) => {
      const row: GoalRow = {
        id: String(g.id),
        kind: String(g.kind),
        title: String(g.title ?? ""),
        target_cents: toInt(g.target_cents, 0),
        target_pct: Number(g.target_pct ?? 0),
        period_start: String(g.period_start).slice(0, 10),
        period_end: String(g.period_end).slice(0, 10),
        status: String(g.status ?? "active"),
        notes: String(g.notes ?? ""),
      };
      return { ...row, label: GOAL_LABELS[row.kind] ?? row.kind, ...computeProgress(data, row, today) };
    });
    const history = monthKeysBetween(
      addMonthsIso(today, -5).slice(0, 7) + "-01",
      today,
    ).map((mk) => {
      const income = data.transactions
        .filter((t) => t.status !== "cancelled" && t.type === "income" && t.occurred_at.slice(0, 7) === mk)
        .reduce((s, t) => s + t.amount_cents, 0);
      const expense = data.transactions
        .filter((t) => t.status !== "cancelled" && t.type === "expense" && t.occurred_at.slice(0, 7) === mk)
        .reduce((s, t) => s + t.amount_cents, 0);
      return { month: mk, income_cents: income, expense_cents: expense, result_cents: income - expense };
    });
    return jsonResponse(req, {
      data: { goals, kinds: GOAL_KINDS.map((k) => ({ key: k, label: GOAL_LABELS[k] })), history },
      error: null,
    });
  }

  if (req.method === "POST") {
    const kind = GOAL_KINDS.includes(String(body.kind) as (typeof GOAL_KINDS)[number])
      ? String(body.kind)
      : "";
    if (!kind) throw new ResponseError("Tipo de meta inválido.", 400);
    const start = isIsoDate(body.period_start) ? body.period_start : `${todayIso().slice(0, 7)}-01`;
    const end = isIsoDate(body.period_end) ? body.period_end : addMonthsIso(start, 1);
    if (end < start) throw new ResponseError("Prazo final deve ser posterior ao inicial.", 400);
    const { data, error } = await admin
      .from("cf_financial_goals")
      .insert({
        workspace_id: auth.workspaceId,
        kind,
        title: String(body.title ?? GOAL_LABELS[kind]).trim().slice(0, 140),
        target_cents: Math.max(0, toInt(body.target_cents, 0)),
        target_pct: Math.max(0, Math.min(100, Number(body.target_pct ?? 0) || 0)),
        period_start: start,
        period_end: end,
        status: "active",
        notes: String(body.notes ?? "").slice(0, 400),
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !data) throw new ResponseError("Erro ao criar meta.", 500);
    return jsonResponse(req, { data, error: null }, 201);
  }

  if (req.method === "PATCH" && id) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.title === "string" && body.title.trim().length >= 2)
      patch.title = body.title.trim().slice(0, 140);
    if (body.target_cents !== undefined) patch.target_cents = Math.max(0, toInt(body.target_cents, 0));
    if (body.target_pct !== undefined)
      patch.target_pct = Math.max(0, Math.min(100, Number(body.target_pct) || 0));
    if (isIsoDate(body.period_start)) patch.period_start = body.period_start;
    if (isIsoDate(body.period_end)) patch.period_end = body.period_end;
    if (["active", "achieved", "cancelled"].includes(String(body.status)))
      patch.status = String(body.status);
    if (typeof body.notes === "string") patch.notes = body.notes.slice(0, 400);
    const { data, error } = await admin
      .from("cf_financial_goals")
      .update(patch)
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId)
      .select("*")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Meta não encontrada.", 404);
    return jsonResponse(req, { data, error: null });
  }

  if (req.method === "DELETE" && id) {
    const { error } = await admin
      .from("cf_financial_goals")
      .delete()
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId);
    if (error) throw new ResponseError("Erro ao excluir meta.", 500);
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de metas não encontrada." }, 404);
}
