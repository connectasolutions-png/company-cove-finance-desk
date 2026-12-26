import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recoverySummary } from "@/lib/cobra/advanced/automation/ai-recovery";
import { checkAntifraudForCharge } from "@/lib/cobra/advanced/pix-robustez.server";
import { loadWorkspaceFeatureContext } from "@/lib/cobra/feature-access.server";

function fakeDb(rows: Record<string, unknown>, onFilter?: (table: string, key: string, value: unknown) => void): SupabaseClient {
  return {
    from(table: string) {
      const result = Promise.resolve({ data: rows[table] ?? [], error: null });
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => { onFilter?.(table, key, value); return query; },
        gte: () => query,
        maybeSingle: () => result,
        insert: () => result,
        then: result.then.bind(result),
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

describe("Regressões da compilação da prévia", () => {
  it("usa a data do levantamento no resumo de recuperação", () => {
    expect(recoverySummary([], "2026-12-26")).toMatchObject({ clients: 0, generated_for: "2026-12-26" });
  });

  it.each([
    { setting: "max_charges_per_client_day", value: 1, charges: [{ amount_cents: 100 }], pix: [], amount: 100 },
    { setting: "max_amount_cents_per_client_day", value: 100, charges: [{ amount_cents: 100 }], pix: [], amount: 100 },
    { setting: "max_pix_attempts_per_hour", value: 1, charges: [], pix: [{ id: "pix-1" }], amount: 100 },
  ])("respeita o limite salvo $setting na avaliação antifraude", async ({ setting, value, charges, pix, amount }) => {
    const admin = fakeDb({
      cf_pix_settings: { [setting]: value },
      cf_antifraud_blocks: null,
      cf_charges: charges,
      cf_pix_codes: pix,
    });
    const verdict = await checkAntifraudForCharge({ admin, workspaceId: "ws-test", clientId: "client-test", chargeId: "charge-test", amountCents: amount });
    expect(verdict.action).toBe("block");
  });

  it("consulta a matriz do plano contratado depois de carregar a assinatura", async () => {
    const filters: Array<{ table: string; key: string; value: unknown }> = [];
    const admin = fakeDb({
      cf_workspace_subscriptions: { status: "active", cf_platform_plans: { slug: "pro", name: "Pro", billing_type: "monthly" } },
      cf_workspaces: { admin_status: "active" },
      cf_workspace_members: { status: "active" },
      cf_feature_catalog: [{ feature_key: "int_ai", is_active: true }],
      cf_plan_features: [{ feature_key: "int_ai", state: "included" }],
    }, (table, key, value) => filters.push({ table, key, value }));
    const context = await loadWorkspaceFeatureContext(admin, "ws-regression", "user-test", { fresh: true });
    expect(filters).toContainEqual({ table: "cf_plan_features", key: "plan_slug", value: "pro" });
    expect(context.planSlug).toBe("pro");
    expect(context.features["int_ai"]?.enabled).toBe(true);
  });
});