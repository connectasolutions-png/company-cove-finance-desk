/**
 * Etapa 65 — Indicadores de desempenho e metas empresariais.
 * Integrado ao Centro de Comando Financeiro e ao Planejamento: metas são calculadas
 * exclusivamente a partir dos dados reais (lançamentos, cobranças, contratos e contas a pagar)
 * e nunca alteram lançamentos financeiros.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";
import { addMonthsIso, isIsoDate, todayIso } from "./context";
import { inPeriod } from "./planning/calc";
import { loadPlanningData, type PlanningData } from "./planning/data.server";

export const GOAL_KIND_DEFS: Array<{ key: string; label: string; unit: "cents" | "pct"; higher_is_better: boolean; description: string }> = [
  { key: "revenue", label: "Faturamento", unit: "cents", higher_is_better: true, description: "Receita realizada (lançamentos de entrada) no período." },
  { key: "receipts", label: "Recebimentos", unit: "cents", higher_is_better: true, description: "Cobranças efetivamente pagas no período." },
  { key: "expense_reduction", label: "Redução de despesas", unit: "cents", higher_is_better: false, description: "Limite máximo de despesas realizadas no período." },
  { key: "delinquency_reduction", label: "Redução da inadimplência", unit: "pct", higher_is_better: false, description: "Percentual máximo de inadimplência sobre o total cobrado." },
  { key: "receivable_recovery", label: "Recuperação de recebíveis", unit: "cents", higher_is_better: true, description: "Valor recuperado de cobranças pagas após o vencimento." },
  { key: "recurring_revenue_growth", label: "Crescimento de receita recorrente", unit: "pct", higher_is_better: true, description: "Crescimento percentual do MRR em relação à linha de base." },
  { key: "profitability", label: "Rentabilidade", unit: "cents", higher_is_better: true, description: "Resultado gerencial (receitas realizadas menos despesas)." },
  { key: "cashflow", label: "Fluxo de caixa", unit: "cents", higher_is_better: true, description: "Saldo líquido realizado no período." },
  { key: "operating_result", label: "Resultado operacional gerencial", unit: "cents", higher_is_better: true, description: "Receitas menos despesas do período." },
  { key: "reserve", label: "Reserva financeira", unit: "cents", higher_is_better: true, description: "Saldo acumulado de receitas menos despesas." },
];

export const GOAL_KIND_KEYS = GOAL_KIND_DEFS.map((k) => k.key);

const PERIODICITY_MONTHS: Record<string, number> = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
};

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

export interface GoalRowFull {
  id: string;
  kind: string;
  title: string;
  target_cents: number;
  target_pct: number;
  period_start: string;
  period_end: string;
  status: string;
  notes: string;
  scope_type: string;
  scope_ref: string;
  responsible_user_id: string | null;
  alert_threshold_pct: number;
  alert_enabled: boolean;
  baseline_cents: number;
  last_alert_at: string | null;
}

export function computeGoalMetrics(data: PlanningData, goal: GoalRowFull, today: string) {
  const active = data.transactions.filter(
    (t) => t.status !== "cancelled" && inPeriod(t.occurred_at, goal.period_start, goal.period_end),
  );
  const income = active.filter((t) => t.type === "income").reduce((s, t) => s + t.amount_cents, 0);
  const expense = active.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount_cents, 0);
  const chargesInPeriod = data.charges.filter((c) => inPeriod(c.due_date, goal.period_start, goal.period_end));
  const overdue = chargesInPeriod.filter((c) => (c.status === "overdue" || c.status === "pending") && c.due_date < today);
  const overdueCents = overdue.reduce((s, c) => s + Math.max(0, c.amount_cents - c.paid_amount_cents), 0);
  const billed = chargesInPeriod.reduce((s, c) => s + c.amount_cents, 0);
  const delinquencyPct = billed > 0 ? Math.round((overdueCents / billed) * 1000) / 10 : 0;
  const recovered = data.charges
    .filter((c) => c.status === "paid" && c.paid_at && c.paid_at > c.due_date && inPeriod(c.paid_at, goal.period_start, goal.period_end))
    .reduce((s, c) => s + (c.paid_amount_cents || c.amount_cents), 0);
  const mrr = data.contracts
    .filter((c) => c.status === "active")
    .reduce((s, c) => s + Math.round(c.amount_cents / (PERIODICITY_MONTHS[c.periodicity] ?? 1)), 0);

  let current = 0;
  let target = goal.target_cents;
  let unit: "cents" | "pct" = "cents";
  let higherIsBetter = true;
  if (goal.kind === "revenue") current = income;
  else if (goal.kind === "receipts")
    current = chargesInPeriod.filter((c) => c.status === "paid").reduce((s, c) => s + (c.paid_amount_cents || c.amount_cents), 0);
  else if (goal.kind === "expense_reduction") {
    current = expense;
    higherIsBetter = false;
  } else if (goal.kind === "operating_result" || goal.kind === "profitability" || goal.kind === "cashflow" || goal.kind === "reserve") {
    current = income - expense;
  } else if (goal.kind === "delinquency_reduction") {
    current = delinquencyPct;
    target = goal.target_pct;
    unit = "pct";
    higherIsBetter = false;
  } else if (goal.kind === "receivable_recovery") current = recovered;
  else if (goal.kind === "recurring_revenue_growth") {
    const base = goal.baseline_cents > 0 ? goal.baseline_cents : mrr;
    current = base > 0 ? Math.round(((mrr - base) / base) * 1000) / 10 : 0;
    target = goal.target_pct;
    unit = "pct";
  }

  const progressPct =
    target > 0
      ? Math.round((higherIsBetter ? current / target : Math.min(1, target / Math.max(current, 0.01))) * 1000) / 10
      : 0;
  const remaining = higherIsBetter ? Math.max(0, target - current) : Math.max(0, current - target);
  const daysLeft = Math.max(
    0,
    Math.round((new Date(`${goal.period_end}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86400000),
  );
  const totalDays = Math.max(
    1,
    Math.round((new Date(`${goal.period_end}T12:00:00Z`).getTime() - new Date(`${goal.period_start}T12:00:00Z`).getTime()) / 86400000) + 1,
  );
  const elapsedDays = Math.max(0, Math.min(totalDays, totalDays - daysLeft));
  const expectedPct = Math.round((elapsedDays / totalDays) * 1000) / 10;
  const achieved = higherIsBetter ? current >= target && target > 0 : current <= target && target > 0;
  const atRisk = !achieved && goal.status === "active" && progressPct + 10 < expectedPct && daysLeft > 0;
  return {
    current_value: current,
    target_value: target,
    unit,
    higher_is_better: higherIsBetter,
    progress_pct: Math.max(0, Math.min(200, progressPct)),
    expected_pct: expectedPct,
    remaining,
    days_left: daysLeft,
    achieved,
    at_risk: atRisk,
    mrr_cents: mrr,
  };
}

function mapGoal(g: Record<string, unknown>): GoalRowFull {
  return {
    id: str(g["id"]),
    kind: str(g["kind"]),
    title: str(g["title"]),
    target_cents: num(g["target_cents"]),
    target_pct: num(g["target_pct"]),
    period_start: str(g["period_start"]).slice(0, 10),
    period_end: str(g["period_end"]).slice(0, 10),
    status: str(g["status"] || "active"),
    notes: str(g["notes"]),
    scope_type: str(g["scope_type"] || "company"),
    scope_ref: str(g["scope_ref"]),
    responsible_user_id: g["responsible_user_id"] ? str(g["responsible_user_id"]) : null,
    alert_threshold_pct: num(g["alert_threshold_pct"]) || 70,
    alert_enabled: g["alert_enabled"] !== false,
    baseline_cents: num(g["baseline_cents"]),
    last_alert_at: g["last_alert_at"] ? str(g["last_alert_at"]) : null,
  };
}

async function createAlert(
  admin: SupabaseClient,
  workspaceId: string,
  goalId: string,
  alertType: "at_risk" | "achieved" | "performance_drop" | "below_expected",
  severity: "info" | "warn" | "critical",
  message: string,
  metadata: Record<string, unknown>,
) {
  const since = new Date(Date.now() - 20 * 3600_000).toISOString();
  const { data: existing } = await admin
    .from("cf_goal_alerts")
    .select("id")
    .eq("goal_id", goalId)
    .eq("alert_type", alertType)
    .gte("created_at", since)
    .limit(1)
    .maybeSingle();
  if (existing) return false;
  await admin.from("cf_goal_alerts").insert({
    workspace_id: workspaceId,
    goal_id: goalId,
    alert_type: alertType,
    severity,
    message: message.slice(0, 400),
    metadata,
  });
  return true;
}

/** Avalia uma empresa: atualiza histórico, tendência e gera alertas de metas. */
export async function evaluateWorkspaceGoals(admin: SupabaseClient, workspaceId: string): Promise<{ evaluated: number; alerts: number }> {
  const ctx = {
    req: new Request("http://internal/goals"),
    admin,
    auth: { userId: "", workspaceId, role: "owner" },
    access: {},
    url: new URL("http://internal/goals"),
    id: "",
    action: "",
    body: {},
    origin: "http://internal",
  } as unknown as AdvCtx;
  const data = await loadPlanningData(ctx);
  const today = todayIso();
  const { data: goalsRes } = await admin
    .from("cf_financial_goals")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .limit(200);
  let alerts = 0;
  let evaluated = 0;
  for (const raw of (goalsRes ?? []) as Array<Record<string, unknown>>) {
    const goal = mapGoal(raw);
    const metrics = computeGoalMetrics(data, goal, today);
    evaluated++;
    await admin.from("cf_goal_history").upsert(
      {
        workspace_id: workspaceId,
        goal_id: goal.id,
        snapshot_date: today,
        current_value: metrics.current_value,
        target_value: metrics.target_value,
        progress_pct: metrics.progress_pct,
      },
      { onConflict: "goal_id,snapshot_date" },
    );
    if (!goal.alert_enabled) continue;
    const { data: prev } = await admin
      .from("cf_goal_history")
      .select("progress_pct, snapshot_date")
      .eq("goal_id", goal.id)
      .lt("snapshot_date", today)
      .order("snapshot_date", { ascending: false })
      .limit(1)
      .maybeSingle();
    const prevPct = prev ? num(prev.progress_pct) : null;
    if (metrics.achieved) {
      if (await createAlert(admin, workspaceId, goal.id, "achieved", "info", `Meta "${goal.title}" atingida (${metrics.progress_pct}%).`, { progress_pct: metrics.progress_pct })) alerts++;
    } else if (metrics.at_risk) {
      if (await createAlert(admin, workspaceId, goal.id, "at_risk", "warn", `Meta "${goal.title}" em risco: ${metrics.progress_pct}% alcançado contra ${metrics.expected_pct}% esperado no prazo.`, { progress_pct: metrics.progress_pct, expected_pct: metrics.expected_pct })) alerts++;
    }
    if (prevPct !== null && metrics.progress_pct + 5 < prevPct) {
      if (await createAlert(admin, workspaceId, goal.id, "performance_drop", "warn", `Queda de desempenho na meta "${goal.title}": de ${prevPct}% para ${metrics.progress_pct}%.`, { previous_pct: prevPct, progress_pct: metrics.progress_pct })) alerts++;
    }
    if (metrics.progress_pct < goal.alert_threshold_pct && metrics.expected_pct >= goal.alert_threshold_pct) {
      if (await createAlert(admin, workspaceId, goal.id, "below_expected", "critical", `Meta "${goal.title}" abaixo do esperado: ${metrics.progress_pct}% (limite de alerta ${goal.alert_threshold_pct}%).`, { progress_pct: metrics.progress_pct, threshold: goal.alert_threshold_pct })) alerts++;
    }
  }
  return { evaluated, alerts };
}

/** Executado pelo cron para todas as empresas com metas ativas. */
export async function evaluateAllWorkspaceGoals(admin: SupabaseClient): Promise<{ evaluated: number; alerts: number }> {
  const { data } = await admin
    .from("cf_financial_goals")
    .select("workspace_id")
    .eq("status", "active")
    .limit(500);
  const ids = Array.from(new Set(((data ?? []) as Array<Record<string, unknown>>).map((r) => str(r["workspace_id"])))).filter(Boolean);
  let evaluated = 0;
  let alerts = 0;
  for (const ws of ids.slice(0, 60)) {
    try {
      const res = await evaluateWorkspaceGoals(admin, ws);
      evaluated += res.evaluated;
      alerts += res.alerts;
    } catch {
      // empresa sem dados suficientes ou erro isolado não interrompe as demais
    }
  }
  return { evaluated, alerts };
}

export async function handleGoalsIntel(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, action, body, id } = ctx;
  assertCan(ctx.access, "finance", req.method === "GET" ? "view" : "edit");
  const { assertModuleAccess } = await import("./white-label.server");
  await assertModuleAccess(admin, { workspaceId: auth.workspaceId, userId: auth.userId, moduleKey: "financial_command" });
  const ws = auth.workspaceId;
  const today = todayIso();

  if (req.method === "GET" && action === "overview") {
    const data = await loadPlanningData(ctx);
    const { data: goalsRes } = await admin
      .from("cf_financial_goals")
      .select("*")
      .eq("workspace_id", ws)
      .order("period_end", { ascending: false })
      .limit(200);
    const goals = ((goalsRes ?? []) as Array<Record<string, unknown>>).map((raw) => {
      const goal = mapGoal(raw);
      const def = GOAL_KIND_DEFS.find((k) => k.key === goal.kind);
      return { ...goal, label: def?.label ?? goal.kind, description: def?.description ?? "", ...computeGoalMetrics(data, goal, today) };
    });
    const { data: alertsRes } = await admin
      .from("cf_goal_alerts")
      .select("id, goal_id, alert_type, severity, message, metadata, acknowledged_at, created_at")
      .eq("workspace_id", ws)
      .order("created_at", { ascending: false })
      .limit(60);
    const { data: historyRes } = await admin
      .from("cf_goal_history")
      .select("goal_id, snapshot_date, current_value, target_value, progress_pct")
      .eq("workspace_id", ws)
      .order("snapshot_date", { ascending: false })
      .limit(400);
    const { data: membersRes } = await admin
      .from("cf_workspace_members")
      .select("user_id, display_name, role")
      .eq("workspace_id", ws)
      .limit(100);
    const { data: wsRes } = await admin.from("cf_workspaces").select("name").eq("id", ws).maybeSingle();
    const scopes = [
      { type: "company", ref: ws, label: str(wsRes?.name || "Empresa") },
      ...((membersRes ?? []) as Array<Record<string, unknown>>).map((m) => ({
        type: "department",
        ref: str(m["user_id"]),
        label: `${str(m["display_name"]) || "Membro"} (${str(m["role"])})`,
      })),
    ];
    return jsonResponse(req, {
      data: {
        goals,
        kinds: GOAL_KIND_DEFS,
        alerts: alertsRes ?? [],
        history: historyRes ?? [],
        scopes,
        members: ((membersRes ?? []) as Array<Record<string, unknown>>).map((m) => ({
          user_id: str(m["user_id"]),
          display_name: str(m["display_name"]) || "Membro",
          role: str(m["role"]),
        })),
        generated_at: new Date().toISOString(),
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "save") {
    const kind = GOAL_KIND_KEYS.includes(str(body["kind"])) ? str(body["kind"]) : "";
    if (!kind) throw new ResponseError("Tipo de meta inválido.", 400);
    const def = GOAL_KIND_DEFS.find((k) => k.key === kind)!;
    const start = isIsoDate(body["period_start"]) ? body["period_start"] : `${today.slice(0, 7)}-01`;
    const end = isIsoDate(body["period_end"]) ? body["period_end"] : addMonthsIso(start, 1);
    if (end < start) throw new ResponseError("Prazo final deve ser posterior ao inicial.", 400);
    const payload = {
      workspace_id: ws,
      kind,
      title: str(body["title"]).trim().slice(0, 140) || def.label,
      target_cents: def.unit === "cents" ? Math.max(0, Math.round(num(body["target_cents"]))) : 0,
      target_pct: def.unit === "pct" ? Math.max(0, Math.min(1000, num(body["target_pct"]))) : 0,
      period_start: start,
      period_end: end,
      status: ["active", "achieved", "cancelled"].includes(str(body["status"])) ? str(body["status"]) : "active",
      notes: str(body["notes"]).slice(0, 400),
      scope_type: ["company", "unit", "department", "period", "responsible"].includes(str(body["scope_type"])) ? str(body["scope_type"]) : "company",
      scope_ref: str(body["scope_ref"]).slice(0, 120),
      responsible_user_id: body["responsible_user_id"] ? str(body["responsible_user_id"]) : null,
      alert_threshold_pct: Math.max(0, Math.min(100, num(body["alert_threshold_pct"]) || 70)),
      alert_enabled: body["alert_enabled"] !== false,
      baseline_cents: Math.max(0, Math.round(num(body["baseline_cents"]))),
      updated_at: new Date().toISOString(),
    };
    const query = id
      ? admin.from("cf_financial_goals").update(payload).eq("id", id).eq("workspace_id", ws).select("id").maybeSingle()
      : admin.from("cf_financial_goals").insert({ ...payload, created_by: auth.userId }).select("id").single();
    const { data, error } = await query;
    if (error || !data) throw new ResponseError("Não foi possível salvar a meta.", 500);
    return jsonResponse(req, { data: { saved: true, id: str(data.id) }, error: null });
  }

  if (req.method === "POST" && action === "evaluate") {
    const res = await evaluateWorkspaceGoals(admin, ws);
    return jsonResponse(req, { data: res, error: null });
  }

  if (req.method === "POST" && action === "ack-alert") {
    const { error } = await admin
      .from("cf_goal_alerts")
      .update({ acknowledged_at: new Date().toISOString() })
      .eq("id", id)
      .eq("workspace_id", ws);
    if (error) throw new ResponseError("Não foi possível confirmar o alerta.", 500);
    return jsonResponse(req, { data: { acknowledged: true }, error: null });
  }

  if (req.method === "GET" && action === "history") {
    const { data } = await admin
      .from("cf_goal_history")
      .select("goal_id, snapshot_date, current_value, target_value, progress_pct")
      .eq("workspace_id", ws)
      .eq("goal_id", id)
      .order("snapshot_date", { ascending: true })
      .limit(180);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de metas não encontrada." }, 404);
}
