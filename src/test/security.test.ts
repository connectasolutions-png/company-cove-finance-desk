import { describe, it, expect, vi } from "vitest";
import {
  assertAdminRole,
  ResponseError,
  requireAuthenticatedUser,
} from "@/lib/cobra/supabase.server";
import { verifyMercadoPagoSignature } from "@/lib/cobra/crypto.server";
import { handleRequest as evolutionWebhook } from "@/lib/cobra/cf-webhook-evo.server";
import { handleRequest as paymentsWebhook } from "@/lib/cobra/cf-webhook-mp.server";

describe("Access and administrative rules", () => {
  it("rejects an unauthenticated caller before accessing any private data", async () => {
    await expect(
      requireAuthenticatedUser(new Request("https://example.com/api/cf-api")),
    ).rejects.toMatchObject({ status: 401 });
  });
  it("does not let an operator perform company administrative operations", () => {
    expect(() =>
      assertAdminRole({
        userId: "u",
        email: "u@example.com",
        workspaceId: "w",
        role: "operator",
        displayName: "User",
      }),
    ).toThrow(ResponseError);
  });
  it("allows a company administrator to perform only company operations", () => {
    expect(() =>
      assertAdminRole({
        userId: "u",
        email: "u@example.com",
        workspaceId: "w",
        role: "admin",
        displayName: "User",
      }),
    ).not.toThrow();
  });
  it("rejects a payment notification without its signature", async () => {
    expect(
      await verifyMercadoPagoSignature({
        xSignature: null,
        xRequestId: null,
        dataId: "123",
        webhookSecret: "test-only-not-a-real-key",
      }),
    ).toBe(false);
  });
  it("rejects an Evolution notification without its tenant secret", async () => {
    const response = await evolutionWebhook(
      new Request("https://example.com/api/public/cf-webhook-evo", { method: "POST", body: "{}" }),
    );
    expect(response.status).toBe(401);
  });
  it("ignores malformed payment notifications without invoking external services", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const response = await paymentsWebhook(
      new Request("https://example.com/api/public/cf-webhook-mp", { method: "POST", body: "{}" }),
    );
    expect(response.status).toBe(200);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
