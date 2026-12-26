import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { addDaysIso, isIsoDate, todayIso, type AdvCtx } from "../context";
import { loadPlanningData } from "./data.server";
import { buildProfitability } from "./profitability";
import { handleBudgets } from "./budgets.server";
import { handleCostCenterResults } from "./cost-centers.server";
import { handleCategories } from "./categories.server";
import { handleGoals } from "./goals.server";
import { handleBudgetRule } from "./budget-rule.server";
import { handleScenarios } from "./scenarios.server";
import { handlePlanningReports } from "./reports.server";

export async function handlePlanning(ctx: AdvCtx): Promise<Response> {
  const { req, url } = ctx;
  const section = url.searchParams.get("section") ?? "budgets";

  if (section === "budgets") return handleBudgets(ctx);
  if (section === "cost-centers") return handleCostCenterResults(ctx);
  if (section === "categories") return handleCategories(ctx);
  if (section === "goals") return handleGoals(ctx);
  if (section === "budget-rule") return handleBudgetRule(ctx);
  if (section === "scenarios") return handleScenarios(ctx);
  if (section === "reports") return handlePlanningReports(ctx);

  if (section === "profitability") {
    assertCan(ctx.access, "finance", "view");
    const today = todayIso();
    const to = isIsoDate(url.searchParams.get("to")) ? String(url.searchParams.get("to")) : today;
    const from = isIsoDate(url.searchParams.get("from"))
      ? String(url.searchParams.get("from"))
      : addDaysIso(to, -89);
    const data = await loadPlanningData(ctx);
    return jsonResponse(req, { data: buildProfitability(data, from, to), error: null });
  }

  return jsonResponse(req, { data: null, error: "Seção de planejamento não encontrada." }, 404);
}
