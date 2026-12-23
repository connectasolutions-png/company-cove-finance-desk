import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import { daysBetween, todayIso, type AdvCtx } from "./context";

interface ChargeRow {
  id: string;
  charge_code: string;
  title: string;
  amount_cents: number;
  paid_amount_cents: number;
  due_date: string;
  status: string;
  paid_at: string | null;
  client_id: string;
  cf_clients?: { name?: string } | null;
}

interface TxRow {
  id: string;
  charge_id: string | null;
  client_id: string | null;
  description: string;
  amount_cents: number;
  occurred_at: string;
  status: string;
  payment_method: string;
  reconciled_at: string | null;
  reconciliation_note: string;
}

interface PaymentRow {
  id: string;
  charge_id: string;
  amount_cents: number;
  paid_at: string;
  method: string;
  source: string;
  status: string;
}

export interface Divergence {
  kind:
    | "unlinked_transaction"
    | "charge_without_transaction"
    | "amount_mismatch"
    | "duplicate_transaction"
    | "duplicate_payment"
    | "partial_payment"
    | "refunded_charge";
  severity: "info" | "warn" | "critical";
  charge_id?: string;
  transaction_id?: string;
  charge_code?: string;
  client_name?: string;
  expected_cents?: number;
  actual_cents?: number;
  difference_cents?: number;
  message: string;
}

async function logEvent(
  ctx: AdvCtx,
  action: string,
  payload: {
    transaction_id?: string | null;
    charge_id?: string | null;
    status?: string;
    amount_cents?: number;
    divergence_cents?: number;
    details?: Record<string, unknown>;
  },
) {
  await ctx.admin.from("cf_reconciliation_events").insert({
    workspace_id: ctx.auth.workspaceId,
    transaction_id: payload.transaction_id ?? null,
    charge_id: payload.charge_id ?? null,
    actor_user_id: ctx.auth.userId,
    action,
    status: payload.status ?? "info",
    amount_cents: payload.amount_cents ?? 0,
    divergence_cents: payload.divergence_cents ?? 0,
    details: payload.details ?? {},
  });
}

async function loadData(ctx: AdvCtx) {
  const [chargesRes, txRes, paymentsRes] = await Promise.all([
    ctx.admin
      .from("cf_charges")
      .select(
        "id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, paid_at, client_id, cf_clients(name)",
      )
      .eq("workspace_id", ctx.auth.workspaceId)
      .order("due_date", { ascending: false })
      .limit(400),
    ctx.admin
      .from("cf_transactions")
      .select(
        "id, charge_id, client_id, description, amount_cents, occurred_at, status, payment_method, reconciled_at, reconciliation_note",
      )
      .eq("workspace_id", ctx.auth.workspaceId)
      .eq("type", "income")
      .order("occurred_at", { ascending: false })
      .limit(600),
    ctx.admin
      .from("cf_charge_payments")
      .select("id, charge_id, amount_cents, paid_at, method, source, status")
      .eq("workspace_id", ctx.auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(600),
  ]);
  return {
    charges: (chargesRes.data ?? []) as unknown as ChargeRow[],
    transactions: (txRes.data ?? []) as unknown as TxRow[],
    payments: (paymentsRes.data ?? []) as unknown as PaymentRow[],
  };
}

export function computeDivergences(
  charges: ChargeRow[],
  transactions: TxRow[],
  payments: PaymentRow[],
): Divergence[] {
  const out: Divergence[] = [];
  const txByCharge = new Map<string, TxRow[]>();
  for (const tx of transactions) {
    if (tx.status === "cancelled") continue;
    if (tx.charge_id) {
      const list = txByCharge.get(tx.charge_id) ?? [];
      list.push(tx);
      txByCharge.set(tx.charge_id, list);
    }
  }

  for (const tx of transactions) {
    if (tx.status === "cancelled") continue;
    if (!tx.charge_id) {
      out.push({
        kind: "unlinked_transaction",
        severity: "warn",
        transaction_id: tx.id,
        actual_cents: tx.amount_cents,
        message: `Entrada "${tx.description}" de ${tx.occurred_at} não está vinculada a nenhuma cobrança.`,
      });
    }
  }

  for (const charge of charges) {
    if (charge.status === "cancelled") continue;
    const linked = txByCharge.get(charge.id) ?? [];
    const paidTotal = linked.reduce((s, t) => s + Number(t.amount_cents), 0);
    const expected = Number(charge.amount_cents);

    // Etapa 20 — estorno/chargeback: cobrança estornada ainda com entrada confirmada no caixa.
    if (charge.status === "refunded") {
      if (linked.length > 0) {
        out.push({
          kind: "refunded_charge",
          severity: "critical",
          charge_id: charge.id,
          charge_code: charge.charge_code,
          client_name: charge.cf_clients?.name,
          expected_cents: 0,
          actual_cents: paidTotal,
          difference_cents: paidTotal,
          message: `Cobrança ${charge.charge_code} foi estornada, mas ainda há ${linked.length} entrada(s) de caixa vinculada(s). Avalie o estorno da transação.`,
        });
      }
      continue;
    }

    if (linked.length > 1) {
      out.push({
        kind: "duplicate_transaction",
        severity: "critical",
        charge_id: charge.id,
        charge_code: charge.charge_code,
        client_name: charge.cf_clients?.name,
        expected_cents: expected,
        actual_cents: paidTotal,
        difference_cents: paidTotal - expected,
        message: `Cobrança ${charge.charge_code} possui ${linked.length} transações vinculadas (possível duplicidade).`,
      });
    }

    if (charge.status === "paid") {
      if (linked.length === 0) {
        out.push({
          kind: "charge_without_transaction",
          severity: "warn",
          charge_id: charge.id,
          charge_code: charge.charge_code,
          client_name: charge.cf_clients?.name,
          expected_cents: expected,
          actual_cents: 0,
          difference_cents: -expected,
          message: `Cobrança ${charge.charge_code} está paga, mas não há transação de entrada vinculada.`,
        });
      } else if (paidTotal !== expected) {
        out.push({
          kind: "amount_mismatch",
          severity: "critical",
          charge_id: charge.id,
          charge_code: charge.charge_code,
          client_name: charge.cf_clients?.name,
          expected_cents: expected,
          actual_cents: paidTotal,
          difference_cents: paidTotal - expected,
          message: `Cobrança ${charge.charge_code}: valor da cobrança difere do total conciliado.`,
        });
      }
    } else if (linked.length > 0 && paidTotal > 0) {
      out.push({
        kind: "partial_payment",
        severity: "info",
        charge_id: charge.id,
        charge_code: charge.charge_code,
        client_name: charge.cf_clients?.name,
        expected_cents: expected,
        actual_cents: paidTotal,
        difference_cents: paidTotal - expected,
        message: `Cobrança ${charge.charge_code} (${charge.status}) tem ${linked.length} entrada(s) conciliada(s) somando valor diferente do total.`,
      });
    }
  }

  const payByCharge = new Map<string, PaymentRow[]>();
  for (const p of payments) {
    if (p.status !== "confirmed") continue;
    const list = payByCharge.get(p.charge_id) ?? [];
    list.push(p);
    payByCharge.set(p.charge_id, list);
  }
  for (const [chargeId, list] of payByCharge) {
    const seen = new Set<string>();
    for (const p of list) {
      const key = `${p.amount_cents}|${p.paid_at}`;
      if (seen.has(key)) {
        const charge = charges.find((c) => c.id === chargeId);
        out.push({
          kind: "duplicate_payment",
          severity: "critical",
          charge_id: chargeId,
          charge_code: charge?.charge_code,
          client_name: charge?.cf_clients?.name,
          actual_cents: p.amount_cents,
          message: `Pagamento duplicado registrado em ${p.paid_at} para a cobrança ${charge?.charge_code ?? chargeId}.`,
        });
        break;
      }
      seen.add(key);
    }
  }

  return out;
}

function suggestMatches(charges: ChargeRow[], transactions: TxRow[]) {
  const suggestions: Array<{
    transaction_id: string;
    charge_id: string;
    charge_code: string;
    confidence: number;
    reason: string;
  }> = [];
  const unlinked = transactions.filter((t) => !t.charge_id && t.status !== "cancelled");
  const openCharges = charges.filter(
    (c) => c.status !== "cancelled" && c.status !== "refunded",
  );
  for (const tx of unlinked) {
    let best: { charge: ChargeRow; score: number; reason: string } | null = null;
    for (const charge of openCharges) {
      const sameClient = tx.client_id && tx.client_id === charge.client_id;
      const sameAmount = Number(tx.amount_cents) === Number(charge.amount_cents);
      const dateRef = charge.paid_at ? charge.paid_at.slice(0, 10) : charge.due_date;
      const gap = Math.abs(daysBetween(dateRef, tx.occurred_at));
      if (!sameAmount && !(sameClient && gap <= 3)) continue;
      let score = 0;
      const reasons: string[] = [];
      if (sameAmount) {
        score += 55;
        reasons.push("valor idêntico");
      }
      if (sameClient) {
        score += 25;
        reasons.push("mesmo cliente");
      }
      if (gap <= 1) {
        score += 15;
        reasons.push("data compatível");
      } else if (gap <= 7) {
        score += 8;
        reasons.push(`data próxima (${gap}d)`);
      }
      if (charge.status === "paid") {
        score += 5;
        reasons.push("cobrança paga");
      }
      if (!best || score > best.score) {
        best = { charge, score, reason: reasons.join(", ") };
      }
    }
    if (best && best.score >= 55) {
      suggestions.push({
        transaction_id: tx.id,
        charge_id: best.charge.id,
        charge_code: best.charge.charge_code,
        confidence: Math.min(99, best.score),
        reason: best.reason,
      });
    }
  }
  return suggestions;
}

export async function handleReconciliation(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, action, body } = ctx;

  if (req.method === "GET" && action === "history") {
    assertCan(ctx.access, "finance", "view");
    const { data } = await admin
      .from("cf_reconciliation_events")
      .select("*")
      .eq("workspace_id", auth.workspaceId)
      .order("created_at", { ascending: false })
      .limit(120);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "GET") {
    assertCan(ctx.access, "finance", "view");
    const { charges, transactions, payments } = await loadData(ctx);
    const divergences = computeDivergences(charges, transactions, payments);
    const suggestions = suggestMatches(charges, transactions);
    const linked = transactions.filter((t) => t.charge_id && t.status !== "cancelled");
    const reconciled = linked.filter((t) => t.reconciled_at);
    const totalLinked = linked.reduce((s, t) => s + Number(t.amount_cents), 0);
    const totalDivergent = divergences
      .filter((d) => d.kind === "amount_mismatch" || d.kind === "duplicate_transaction")
      .reduce((s, d) => s + Math.abs(Number(d.difference_cents ?? 0)), 0);
    return jsonResponse(req, {
      data: {
        charges,
        transactions,
        payments,
        divergences,
        suggestions,
        summary: {
          linked_count: linked.length,
          reconciled_count: reconciled.length,
          pending_reconciliation: linked.length - reconciled.length,
          total_linked_cents: totalLinked,
          divergent_cents: totalDivergent,
          divergence_count: divergences.length,
          critical_count: divergences.filter((d) => d.severity === "critical").length,
        },
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "auto") {
    assertCan(ctx.access, "finance", "edit");
    const { charges, transactions, payments } = await loadData(ctx);
    const suggestions = suggestMatches(charges, transactions);
    let linkedCount = 0;
    for (const s of suggestions) {
      const tx = transactions.find((t) => t.id === s.transaction_id);
      const charge = charges.find((c) => c.id === s.charge_id);
      if (!tx || !charge) continue;
      const { data: alreadyLinked } = await admin
        .from("cf_transactions")
        .select("id")
        .eq("workspace_id", auth.workspaceId)
        .eq("charge_id", charge.id)
        .eq("type", "income")
        .maybeSingle();
      if (alreadyLinked) continue;
      const { error } = await admin
        .from("cf_transactions")
        .update({
          charge_id: charge.id,
          client_id: charge.client_id,
          reconciled_at: new Date().toISOString(),
          reconciliation_note: `Conciliação automática (${s.confidence}% · ${s.reason})`,
          updated_at: new Date().toISOString(),
        })
        .eq("id", tx.id)
        .eq("workspace_id", auth.workspaceId)
        .is("charge_id", null);
      if (!error) {
        linkedCount += 1;
        await logEvent(ctx, "auto_linked", {
          transaction_id: tx.id,
          charge_id: charge.id,
          status: "ok",
          amount_cents: tx.amount_cents,
          details: { confidence: s.confidence, reason: s.reason },
        });
      }
    }
    const divergences = computeDivergences(charges, transactions, payments);
    return jsonResponse(req, {
      data: {
        linked: linkedCount,
        suggestions: suggestions.length,
        remaining_divergences: divergences.length,
      },
      error: null,
    });
  }

  if (req.method === "POST" && action === "link") {
    assertCan(ctx.access, "finance", "edit");
    const transactionId = String(body.transaction_id ?? id ?? "").trim();
    const chargeId = String(body.charge_id ?? "").trim();
    if (!transactionId || !chargeId)
      throw new ResponseError("Informe a transação e a cobrança para conciliar.", 400);
    const [{ data: tx }, { data: charge }] = await Promise.all([
      admin
        .from("cf_transactions")
        .select("id, amount_cents, charge_id, description")
        .eq("id", transactionId)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle(),
      admin
        .from("cf_charges")
        .select("id, amount_cents, client_id, charge_code, status")
        .eq("id", chargeId)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle(),
    ]);
    if (!tx) throw new ResponseError("Transação não encontrada.", 404);
    if (!charge) throw new ResponseError("Cobrança não encontrada.", 404);
    if (tx.charge_id && tx.charge_id !== chargeId)
      throw new ResponseError("Esta transação já está vinculada a outra cobrança.", 409);

    const { data: alreadyLinked } = await admin
      .from("cf_transactions")
      .select("id")
      .eq("workspace_id", auth.workspaceId)
      .eq("charge_id", chargeId)
      .eq("type", "income")
      .neq("id", transactionId)
      .maybeSingle();
    if (alreadyLinked)
      throw new ResponseError(
        "Esta cobrança já possui uma entrada vinculada. Desvincule a entrada atual antes de conciliar outra (possível duplicidade).",
        409,
      );

    const divergence = Number(tx.amount_cents) - Number(charge.amount_cents);
    const { error } = await admin
      .from("cf_transactions")
      .update({
        charge_id: chargeId,
        client_id: charge.client_id,
        reconciled_at: new Date().toISOString(),
        reconciliation_note: String(body.note ?? "Conciliação manual").slice(0, 300),
        updated_at: new Date().toISOString(),
      })
      .eq("id", transactionId)
      .eq("workspace_id", auth.workspaceId);
    if (error) throw new ResponseError("Erro ao conciliar transação.", 500);
    await logEvent(ctx, "manual_linked", {
      transaction_id: transactionId,
      charge_id: chargeId,
      status: divergence === 0 ? "ok" : "divergent",
      amount_cents: Number(tx.amount_cents),
      divergence_cents: divergence,
      details: { charge_code: charge.charge_code, note: body.note ?? "" },
    });
    return jsonResponse(req, {
      data: { linked: true, divergence_cents: divergence },
      error: null,
    });
  }

  if (req.method === "POST" && action === "unlink") {
    assertCan(ctx.access, "finance", "edit");
    const transactionId = String(body.transaction_id ?? id ?? "").trim();
    if (!transactionId) throw new ResponseError("Informe a transação.", 400);
    const { data: tx } = await admin
      .from("cf_transactions")
      .select("id, charge_id, amount_cents")
      .eq("id", transactionId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!tx) throw new ResponseError("Transação não encontrada.", 404);
    const { error } = await admin
      .from("cf_transactions")
      .update({
        charge_id: null,
        reconciled_at: null,
        reconciliation_note: "",
        updated_at: new Date().toISOString(),
      })
      .eq("id", transactionId)
      .eq("workspace_id", auth.workspaceId);
    if (error) throw new ResponseError("Erro ao desvincular transação.", 500);
    await logEvent(ctx, "manual_unlinked", {
      transaction_id: transactionId,
      charge_id: tx.charge_id,
      status: "info",
      amount_cents: Number(tx.amount_cents),
    });
    return jsonResponse(req, { data: { unlinked: true }, error: null });
  }

  if (req.method === "POST" && action === "mark-reconciled") {
    assertCan(ctx.access, "finance", "edit");
    const transactionId = String(body.transaction_id ?? id ?? "").trim();
    if (!transactionId) throw new ResponseError("Informe a transação.", 400);
    const { data: tx } = await admin
      .from("cf_transactions")
      .select("id, charge_id, amount_cents")
      .eq("id", transactionId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!tx) throw new ResponseError("Transação não encontrada.", 404);
    const { error } = await admin
      .from("cf_transactions")
      .update({
        reconciled_at: new Date().toISOString(),
        reconciliation_note: String(body.note ?? "Conferido manualmente").slice(0, 300),
        updated_at: new Date().toISOString(),
      })
      .eq("id", transactionId)
      .eq("workspace_id", auth.workspaceId);
    if (error) throw new ResponseError("Erro ao marcar conciliação.", 500);
    await logEvent(ctx, "marked_reconciled", {
      transaction_id: transactionId,
      charge_id: tx.charge_id,
      status: "ok",
      amount_cents: Number(tx.amount_cents),
      details: { note: body.note ?? "" },
    });
    return jsonResponse(req, { data: { reconciled: true, date: todayIso() }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Ação de conciliação não encontrada." }, 404);
}
