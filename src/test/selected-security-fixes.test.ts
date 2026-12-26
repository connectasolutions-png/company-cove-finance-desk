import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const state = vi.hoisted(() => ({ admin: null as SupabaseClient | null, global: false }));
vi.mock("@/lib/cobra/supabase.server", async (original) => ({
  ...await original<typeof import("@/lib/cobra/supabase.server")>(),
  requireAuthenticatedUser: async () => ({ userId: "member", email: "member@example.com", admin: state.admin }),
  createUserClient: () => ({ rpc: async () => ({ data: state.global, error: null }) }),
}));
import { hasActiveWhiteLabel } from "@/lib/cobra/admin-access.server";
import { handleRequest } from "@/lib/cobra/cf-admin.server";
import { fixedCentralEvolution } from "@/lib/cobra/evolution-central.server";

function database(licenses: Record<string, unknown>[], licenseError: unknown = null) {
  const from = vi.fn((table: string) => {
    const result = table === "cf_partner_members" ? { data: [{ partner_id: "partner", status: "active" }] }
      : table === "cf_wl_licenses" ? { data: licenses, error: licenseError }
      : table === "cf_workspace_members" ? { data: [{ role: "owner", status: "active" }] }
      : { data: [{ id: "partner", status: "active", approval_status: "approved", white_label_approved: true }] };
    const chain = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
    return chain;
  });
  return { client: { from } as unknown as SupabaseClient, from };
}

afterEach(() => { vi.unstubAllEnvs(); state.global = false; });
describe("Selected security corrections", () => {
  it.each(["suspended", "cancelled", "expired"])("does not override a %s license with partner approval", async (status) => {
    const db = database([{ partner_id: "partner", status }]);
    expect(await hasActiveWhiteLabel(db.client, "member")).toBe(false);
    expect(db.from).not.toHaveBeenCalledWith("cf_partners");
  });
  it("fails closed when license lookup fails", async () => {
    expect(await hasActiveWhiteLabel(database([], { message: "unavailable" }).client, "member")).toBe(false);
  });
  it("preserves active licenses and approval fallback only without a license", async () => {
    expect(await hasActiveWhiteLabel(database([{ partner_id: "partner", status: "active" }]).client, "member")).toBe(true);
    expect(await hasActiveWhiteLabel(database([]).client, "member")).toBe(true);
  });
  it.each([false, true])("blocks global company listing for company and partner admins: %s", async (licensed) => {
    const db = database(licensed ? [{ partner_id: "partner", status: "active" }] : []); state.admin = db.client;
    const response = await handleRequest(new Request("https://app.example/api/cf-admin?action=companies"));
    expect(response.status).toBe(403);
    expect(db.from).not.toHaveBeenCalledWith("cf_workspaces");
  });
  it.each(["settings", "ops-alert"])("blocks global writes from a company admin: %s", async (action) => {
    const db = database([]); state.admin = db.client;
    const response = await handleRequest(new Request(`https://app.example/api/cf-admin?action=${action}`, { method: action === "settings" ? "PUT" : "POST", body: "{}" }));
    expect(response.status).toBe(403);
    expect(db.from).not.toHaveBeenCalledWith("cf_platform_settings");
    expect(db.from).not.toHaveBeenCalledWith("cf_admin_alerts");
  });
  it("has no messaging credential fallback in source", () => {
    vi.stubEnv("EVOLUTION_API_KEY", ""); vi.stubEnv("EVOLUTION_APIKEY", "");
    expect(fixedCentralEvolution()).toBeNull();
  });
  it("loads messaging credentials from secrets", () => {
    vi.stubEnv("EVOLUTION_API_KEY", "test-only-secret");
    expect(fixedCentralEvolution()?.apiKey).toBe("test-only-secret");
  });
});