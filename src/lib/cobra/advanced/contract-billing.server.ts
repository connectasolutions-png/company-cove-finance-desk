import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIso } from "./context";
import {
  contractChargeCode,
  dueBillings,
  nextBillingAfter,
  type RecurringContractInput,
} from "@/utils/contractRecurrence";

export interface ContractBillingResult {
  contracts_checked: number;
  charges_created: number;
  contracts_advanced: number;
  skipped_existing: number;
  errors: number;
}

interface ContractRow extends RecurringContractInput {
  workspace_id: string;
  client_id: string;
  name: string;
  description: string | null;
  amount_cents: number;
  due_day: number;
  generated_count: number | null;
}

/**
 * Etapa 20 — Geração recorrente de cobranças a partir de contratos ativos.
 * - Idempotente: o código da cobrança (CT-<contrato>-<competência>) impede duplicidade.
 * - Nunca confirma pagamento nem envia mensagem: apenas cria a cobrança pendente.
 * - Avança next_billing_date e registra histórico em cf_contract_history.
 */
export async function generateDueContractCharges(params: {
  admin: SupabaseClient;
  workspaceId: string;
  today?: string;
  contractId?: string;
  maxPerContract?: number;
}): Promise<ContractBillingResult> {
  const { admin, workspaceId } = params;
  const today = params.today ?? todayIso();
  const result: ContractBillingResult = {
    contracts_checked: 0,
    charges_created: 0,
    contracts_advanced: 0,
    skipped_existing: 0,
    errors: 0,
  };

  let query = admin
    .from("cf_contracts")
    .select(
      "id, workspace_id, client_id, name, description, amount_cents, periodicity, due_day, next_billing_date, end_date, status, auto_generate, generated_count",
    )
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .eq("auto_generate", true)
    .not("next_billing_date", "is", null)
    .lte("next_billing_date", today)
    .order("next_billing_date", { ascending: true })
    .limit(200);
  if (params.contractId) query = query.eq("id", params.contractId);

  const { data, error } = await query;
  if (error) {
    result.errors += 1;
    return result;
  }
  const contracts = (data ?? []) as unknown as ContractRow[];

  for (const contract of contracts) {
    result.contracts_checked += 1;
    const billings = dueBillings(contract, today, params.maxPerContract ?? 12);
    if (billings.length === 0) continue;

    let lastGenerated = "";
    let createdForContract = 0;
    for (const billingDate of billings) {
      const code = contractChargeCode(contract.id, billingDate);
      const { data: existing } = await admin
        .from("cf_charges")
        .select("id")
        .eq("workspace_id", workspaceId)
        .eq("charge_code", code)
        .maybeSingle();
      if (existing) {
        result.skipped_existing += 1;
        lastGenerated = billingDate;
        continue;
      }
      const { error: insErr } = await admin.from("cf_charges").insert({
        workspace_id: workspaceId,
        client_id: contract.client_id,
        contract_id: contract.id,
        charge_code: code,
        title: `${contract.name} · ${billingDate.slice(0, 7)}`,
        description: contract.description ?? `Cobrança recorrente do contrato ${contract.name}.`,
        amount_cents: Math.max(100, Math.round(Number(contract.amount_cents) || 0)),
        due_date: billingDate,
        status: "pending",
        payment_method: "pix",
        notes: `Gerada automaticamente pela recorrência do contrato ${contract.id}.`,
      });
      if (insErr) {
        result.errors += 1;
        continue;
      }
      result.charges_created += 1;
      createdForContract += 1;
      lastGenerated = billingDate;
    }

    if (!lastGenerated) continue;
    const nextDate = nextBillingAfter(contract.periodicity, lastGenerated);
    const { error: updErr } = await admin
      .from("cf_contracts")
      .update({
        next_billing_date: nextDate,
        last_generated_at: new Date().toISOString(),
        generated_count: Number(contract.generated_count ?? 0) + createdForContract,
        updated_at: new Date().toISOString(),
      })
      .eq("id", contract.id)
      .eq("workspace_id", workspaceId);
    if (updErr) {
      result.errors += 1;
      continue;
    }
    result.contracts_advanced += 1;
    await admin.from("cf_contract_history").insert({
      workspace_id: workspaceId,
      contract_id: contract.id,
      actor_user_id: null,
      action: "recurrence_generated",
      changes: {
        billings: billings,
        charges_created: createdForContract,
        next_billing_date: nextDate,
      },
    });
  }

  return result;
}
