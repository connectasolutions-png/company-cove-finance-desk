import { jsonResponse } from "../../cors.server";
import { assertCan } from "../../access.server";
import { ResponseError } from "../../supabase.server";
import { addDaysIso, isIsoDate, todayIso, type AdvCtx } from "../context";
import { allocateTransaction, inPeriod } from "./calc";
import { loadPlanningData } from "./data.server";

export async function handleCostCenterResults(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action, body } = ctx;
  assertCan(ctx.access, "finance", req.method === "GET" ? "view" : "edit");

  if (req.method === "GET" && action === "results") {
    const to = isIsoDate(url.searchParams.get("to")) ? String(url.searchParams.get("to")) : todayIso();
    const from = isIsoDate(url.searchParams.get("from"))
      ? String(url.searchParams.get("from"))
      : addDaysIso(to, -89);
    const data = await loadPlanningData(ctx);
    const active = data.transactions.filter(
      (t) => t.status !== "cancelled" && inPeriod(t.occurred_at, from, to),
    );
    const byCenter = new Map<string, { income_cents: number; expense_cents: number; tx_count: number }>();
    for (const tx of active) {
      for (const part of allocateTransaction(tx, data.allocations)) {
        const key = part.cost_center_id ?? "";
        const entry = byCenter.get(key) ?? { income_cents: 0, expense_cents: 0, tx_count: 0 };
        if (tx.type === "income") entry.income_cents += part.amount_cents;
        else entry.expense_cents += part.amount_cents;
        entry.tx_count += 1;
        byCenter.set(key, entry);
      }
    }
    const rows = data.costCenters.map((cc) => {
      const e = byCenter.get(cc.id) ?? { income_cents: 0, expense_cents: 0, tx_count: 0 };
      return {
        cost_center_id: cc.id,
        name: cc.name,
        code: cc.code,
        is_active: cc.is_active,
        income_cents: e.income_cents,
        expense_cents: e.expense_cents,
        result_cents: e.income_cents - e.expense_cents,
        tx_count: e.tx_count,
      };
    });
    const unassigned = byCenter.get("") ?? { income_cents: 0, expense_cents: 0, tx_count: 0 };
    return jsonResponse(req, {
      data: {
        period: { from, to },
        centers: rows.sort((a, b) => b.expense_cents - a.expense_cents),
        unassigned: {
          name: "Sem centro de custo",
          income_cents: unassigned.income_cents,
          expense_cents: unassigned.expense_cents,
          result_cents: unassigned.income_cents - unassigned.expense_cents,
          tx_count: unassigned.tx_count,
        },
        top_expense_center: rows.slice().sort((a, b) => b.expense_cents - a.expense_cents)[0]?.name ?? null,
      },
      error: null,
    });
  }

  if (req.method === "GET" && action === "allocations") {
    const txId = String(url.searchParams.get("transaction_id") ?? "").trim();
    if (!txId) throw new ResponseError("Informe o lançamento.", 400);
    const { data } = await admin
      .from("cf_transaction_cost_allocations")
      .select("id, transaction_id, cost_center_id, share_pct, amount_cents, cf_cost_centers(name)")
      .eq("workspace_id", auth.workspaceId)
      .eq("transaction_id", txId);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "POST" && action === "allocate") {
    const txId = String(body.transaction_id ?? "").trim();
    const raw = Array.isArray(body.allocations) ? body.allocations : [];
    const items = raw
      .map((r) => {
        const o = (r ?? {}) as Record<string, unknown>;
        return {
          cost_center_id: String(o.cost_center_id ?? "").trim(),
          share_pct: Math.round(Number(o.share_pct ?? 0) * 100) / 100,
        };
      })
      .filter((r) => r.cost_center_id && r.share_pct > 0);
    if (!txId) throw new ResponseError("Informe o lançamento.", 400);
    const { data: tx } = await admin
      .from("cf_transactions")
      .select("id, amount_cents")
      .eq("id", txId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!tx) throw new ResponseError("Lançamento não encontrado.", 404);
    if (items.length > 0) {
      const total = items.reduce((s, r) => s + r.share_pct, 0);
      if (Math.abs(total - 100) > 0.5)
        throw new ResponseError("A soma dos percentuais do rateio deve ser 100%.", 400);
      const unique = new Set(items.map((r) => r.cost_center_id));
      if (unique.size !== items.length)
        throw new ResponseError("Não repita o mesmo centro de custo no rateio.", 400);
    }
    await admin
      .from("cf_transaction_cost_allocations")
      .delete()
      .eq("workspace_id", auth.workspaceId)
      .eq("transaction_id", txId);
    if (items.length > 0) {
      const amount = Number(tx.amount_cents ?? 0);
      let remaining = amount;
      const rows = items.map((r, idx) => {
        const cents =
          idx === items.length - 1 ? remaining : Math.round((amount * r.share_pct) / 100);
        remaining -= cents;
        return {
          workspace_id: auth.workspaceId,
          transaction_id: txId,
          cost_center_id: r.cost_center_id,
          share_pct: r.share_pct,
          amount_cents: Math.max(0, cents),
        };
      });
      const { error } = await admin.from("cf_transaction_cost_allocations").insert(rows);
      if (error) throw new ResponseError("Erro ao salvar rateio.", 500);
    }
    await admin.from("cf_classification_history").insert({
      workspace_id: auth.workspaceId,
      entity: "transaction",
      entity_id: txId,
      actor_user_id: auth.userId,
      action: "cost_allocation",
      changes: { allocations: items },
    });
    return jsonResponse(req, { data: { saved: true, count: items.length }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de centro de custo não encontrada." }, 404);
}
