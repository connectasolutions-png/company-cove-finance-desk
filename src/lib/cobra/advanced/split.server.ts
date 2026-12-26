/**
 * Etapa 61 — Split de pagamentos: validação das regras, estornos e relatório por beneficiário.
 * Nunca simula transferência: apenas valida regras e registra o que o PSP efetivamente informou.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export interface SplitRuleInput {
  id?: string;
  recipient_id: string;
  split_type: "percentage" | "fixed";
  percentage: number;
  fixed_cents: number;
  applies_to: string;
  is_active: boolean;
}

/** Valida a soma das divisões: percentuais ativos não podem passar de 100% e valores fixos não podem exceder o total. */
export function validateSplitRules(
  rules: SplitRuleInput[],
  sampleAmountCents?: number,
): { valid: boolean; errors: string[]; total_percentage: number; total_fixed_cents: number } {
  const errors: string[] = [];
  const active = rules.filter((r) => r.is_active);
  let totalPercentage = 0;
  let totalFixed = 0;
  for (const r of active) {
    if (r.split_type === "percentage") {
      if (!Number.isFinite(r.percentage) || r.percentage <= 0 || r.percentage > 100) {
        errors.push(`Percentual inválido na regra do recebedor ${r.recipient_id} (use entre 0 e 100).`);
      } else {
        totalPercentage += r.percentage;
      }
    } else {
      if (!Number.isFinite(r.fixed_cents) || r.fixed_cents <= 0) {
        errors.push(`Valor fixo inválido na regra do recebedor ${r.recipient_id}.`);
      } else {
        totalFixed += r.fixed_cents;
      }
    }
  }
  if (totalPercentage > 100) errors.push(`A soma dos percentuais ativos é ${totalPercentage.toFixed(2)}% e excede 100%.`);
  if (sampleAmountCents && sampleAmountCents > 0) {
    const fixedFromPct = Math.round((sampleAmountCents * totalPercentage) / 100);
    if (fixedFromPct + totalFixed > sampleAmountCents) {
      errors.push("A soma das divisões excede o valor da cobrança de referência.");
    }
  }
  return { valid: errors.length === 0, errors, total_percentage: totalPercentage, total_fixed_cents: totalFixed };
}

/** Registra estorno (total ou parcial) de uma transferência de split já existente. */
export async function refundSplitTransfer(params: {
  admin: SupabaseClient;
  workspaceId: string;
  transferId: string;
  amountCents: number;
  reason: string;
}): Promise<Record<string, unknown>> {
  const { admin, workspaceId, transferId } = params;
  const { data } = await admin
    .from("cf_split_transfers")
    .select("*")
    .eq("id", transferId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) throw new Error("Transferência de split não encontrada.");
  const row = data as Record<string, unknown>;
  const amount = Math.round(Number(row["amount_cents"] ?? 0));
  const alreadyRefunded = Math.round(Number(row["refunded_cents"] ?? 0));
  const requested = Math.round(params.amountCents);
  if (requested <= 0) throw new Error("Informe um valor de estorno maior que zero.");
  if (alreadyRefunded + requested > amount) throw new Error("O estorno excede o valor da transferência.");
  const totalRefunded = alreadyRefunded + requested;
  const status = totalRefunded >= amount ? "refunded" : "partially_refunded";
  const { data: updated, error } = await admin
    .from("cf_split_transfers")
    .update({
      refunded_cents: totalRefunded,
      refund_reason: params.reason.slice(0, 400),
      status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", transferId)
    .eq("workspace_id", workspaceId)
    .select("*")
    .single();
  if (error || !updated) throw new Error("Não foi possível registrar o estorno do split.");
  return updated as Record<string, unknown>;
}

/** Relatório por beneficiário: total distribuído, taxas, estornos e líquido. */
export async function splitReportByRecipient(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<Array<Record<string, unknown>>> {
  const [{ data: recipients }, { data: transfers }] = await Promise.all([
    admin.from("cf_split_recipients").select("id, name, document, psp_key, is_active").eq("workspace_id", workspaceId),
    admin
      .from("cf_split_transfers")
      .select("recipient_id, amount_cents, fee_cents, refunded_cents, status, created_at")
      .eq("workspace_id", workspaceId)
      .limit(5000),
  ]);
  const byRecipient = new Map<string, { gross: number; fees: number; refunded: number; count: number; pending: number }>();
  for (const t of (transfers ?? []) as Array<Record<string, unknown>>) {
    const id = String(t["recipient_id"] ?? "");
    const cur = byRecipient.get(id) ?? { gross: 0, fees: 0, refunded: 0, count: 0, pending: 0 };
    cur.gross += Math.round(Number(t["amount_cents"] ?? 0));
    cur.fees += Math.round(Number(t["fee_cents"] ?? 0));
    cur.refunded += Math.round(Number(t["refunded_cents"] ?? 0));
    cur.count += 1;
    if (["processing", "pending"].includes(String(t["status"] ?? ""))) cur.pending += Math.round(Number(t["amount_cents"] ?? 0));
    byRecipient.set(id, cur);
  }
  return ((recipients ?? []) as Array<Record<string, unknown>>).map((r) => {
    const id = String(r["id"]);
    const agg = byRecipient.get(id) ?? { gross: 0, fees: 0, refunded: 0, count: 0, pending: 0 };
    return {
      recipient_id: id,
      name: String(r["name"] ?? ""),
      document: String(r["document"] ?? ""),
      psp_key: String(r["psp_key"] ?? ""),
      is_active: r["is_active"] === true,
      transfers_count: agg.count,
      gross_cents: agg.gross,
      fee_cents: agg.fees,
      refunded_cents: agg.refunded,
      pending_cents: agg.pending,
      net_cents: agg.gross - agg.fees - agg.refunded,
    };
  });
}
