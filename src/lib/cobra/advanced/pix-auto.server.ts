/**
 * Etapa 61 — PIX Automático: geração de cobranças recorrentes a partir das recorrências ativas.
 * Idempotente: o código da cobrança (PIXAUTO-<recorrência>-<competência>) impede duplicidade.
 * Nunca confirma pagamento nem simula autorização: apenas cria a cobrança pendente.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDaysIso, addMonthsIso, todayIso } from "./context";

export interface PixAutoRunResult {
  recurrences_checked: number;
  charges_created: number;
  skipped_existing: number;
  skipped_inactive: number;
  errors: number;
}

function nextDate(periodicity: string, fromIso: string, customDays: number): string {
  if (periodicity === "weekly") return addDaysIso(fromIso, 7);
  if (periodicity === "biweekly") return addDaysIso(fromIso, 14);
  if (periodicity === "quarterly") return addMonthsIso(fromIso, 3);
  if (periodicity === "semiannual") return addMonthsIso(fromIso, 6);
  if (periodicity === "annual") return addMonthsIso(fromIso, 12);
  if (periodicity === "custom" && customDays > 0) return addDaysIso(fromIso, customDays);
  return addMonthsIso(fromIso, 1);
}

export async function generateDuePixAutomaticCharges(params: {
  admin: SupabaseClient;
  workspaceId: string;
  today?: string;
}): Promise<PixAutoRunResult> {
  const { admin, workspaceId } = params;
  const today = params.today ?? todayIso();
  const result: PixAutoRunResult = { recurrences_checked: 0, charges_created: 0, skipped_existing: 0, skipped_inactive: 0, errors: 0 };

  const { data } = await admin
    .from("cf_pix_automatic_recurrences")
    .select("id, authorization_id, client_id, contract_id, description, amount_cents, max_amount_cents, periodicity, custom_days, next_charge_date, status, charges_created")
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .not("next_charge_date", "is", null)
    .lte("next_charge_date", today)
    .order("next_charge_date", { ascending: true })
    .limit(200);
  const rows = (data ?? []) as Array<Record<string, unknown>>;

  for (const rec of rows) {
    result.recurrences_checked += 1;
    const authId = String(rec["authorization_id"] ?? "");
    const { data: authRow } = await admin
      .from("cf_pix_automatic_authorizations")
      .select("status, psp_key")
      .eq("id", authId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!authRow || !["authorized", "active"].includes(String(authRow["status"] ?? ""))) {
      result.skipped_inactive += 1;
      continue;
    }
    const dueDate = String(rec["next_charge_date"] ?? today);
    const amount = Math.max(100, Math.round(Number(rec["amount_cents"] ?? 0)));
    const maxAmount = Math.round(Number(rec["max_amount_cents"] ?? 0));
    if (maxAmount > 0 && amount > maxAmount) {
      result.errors += 1;
      continue;
    }
    const code = `PIXAUTO-${String(rec["id"]).slice(0, 8)}-${dueDate.slice(0, 7)}`;
    const { data: existing } = await admin
      .from("cf_charges")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("charge_code", code)
      .maybeSingle();
    if (existing) {
      result.skipped_existing += 1;
    } else {
      const { error } = await admin.from("cf_charges").insert({
        workspace_id: workspaceId,
        client_id: rec["client_id"],
        contract_id: rec["contract_id"],
        charge_code: code,
        title: String(rec["description"] || "Cobrança PIX Automático").slice(0, 160),
        description: `Cobrança recorrente PIX Automático (${String(authRow["psp_key"] ?? "")}).`,
        amount_cents: amount,
        due_date: dueDate,
        status: "pending",
        payment_method: "pix",
        notes: `Gerada pela recorrência PIX Automático ${String(rec["id"])}.`,
      });
      if (error) {
        result.errors += 1;
        continue;
      }
      result.charges_created += 1;
    }
    const next = nextDate(String(rec["periodicity"] ?? "monthly"), dueDate, Number(rec["custom_days"] ?? 0));
    await admin
      .from("cf_pix_automatic_recurrences")
      .update({
        next_charge_date: next,
        last_charge_date: dueDate,
        charges_created: Number(rec["charges_created"] ?? 0) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", String(rec["id"]))
      .eq("workspace_id", workspaceId);
  }
  return result;
}
