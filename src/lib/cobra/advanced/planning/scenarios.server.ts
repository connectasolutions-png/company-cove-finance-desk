import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { todayIso, type AdvCtx } from "../context";
import { loadPlanningData } from "./data.server";
import { normalizeScenarioParams, simulateScenario } from "./scenarios";

export async function handleScenarios(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, action, body } = ctx;
  assertCan(ctx.access, "finance", req.method === "GET" ? "view" : "edit");

  if (req.method === "GET" && action === "simulate") {
    const data = await loadPlanningData(ctx);
    const params = normalizeScenarioParams({
      revenue_change_pct: url.searchParams.get("revenue_change_pct"),
      expense_change_pct: url.searchParams.get("expense_change_pct"),
      new_hires: url.searchParams.get("new_hires"),
      hire_cost_cents: url.searchParams.get("hire_cost_cents"),
      new_contracts: url.searchParams.get("new_contracts"),
      new_contract_value_cents: url.searchParams.get("new_contract_value_cents"),
      delinquency_change_pct: url.searchParams.get("delinquency_change_pct"),
    });
    const horizon = Number(url.searchParams.get("horizon_months") ?? 6);
    return jsonResponse(req, {
      data: simulateScenario(data, params, horizon, todayIso()),
      error: null,
    });
  }

  if (req.method === "GET") {
    const { data } = await admin
      .from("cf_financial_scenarios")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(60);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "POST" && action === "simulate") {
    const data = await loadPlanningData(ctx);
    const params = normalizeScenarioParams(body.params);
    const horizon = Number(body.horizon_months ?? 6);
    const result = simulateScenario(data, params, horizon, todayIso());
    return jsonResponse(req, { data: result, error: null });
  }

  if (req.method === "POST") {
    const name = String(body.name ?? "").trim().slice(0, 120);
    if (name.length < 2) throw new ResponseError("Informe um nome para o cenário.", 400);
    const data = await loadPlanningData(ctx);
    const params = normalizeScenarioParams(body.params);
    const horizon = Number(body.horizon_months ?? 6);
    const result = simulateScenario(data, params, horizon, todayIso());
    const { data: created, error } = await admin
      .from("cf_financial_scenarios")
      .insert({
        workspace_id: auth.workspaceId,
        name,
        horizon_months: result.horizon_months,
        params,
        result,
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error || !created) throw new ResponseError("Erro ao salvar cenário.", 500);
    return jsonResponse(req, { data: created, error: null }, 201);
  }

  if (req.method === "DELETE" && id) {
    const { error } = await admin
      .from("cf_financial_scenarios")
      .delete()
      .eq("id", id)
      .eq("workspace_id", auth.workspaceId);
    if (error) throw new ResponseError("Erro ao excluir cenário.", 500);
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de cenários não encontrada." }, 404);
}
