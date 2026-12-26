import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash, createHmac, generateKeyPairSync, sign } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { quotedCsvCell, safeCsvText } from "@/utils/csv";
import { csvEscape } from "@/lib/cobra/advanced/reports-rules";
import { buildTransactionsCsv } from "@/utils/finance";
import type { FinancialTransaction } from "@/types";
import { renderEmailHtml } from "@/lib/cobra/advanced/reports.server";
import { verifyCommSignature } from "@/lib/cobra/comm/signatures.server";
import { safeSimulatorHistory } from "@/lib/cobra/cf-webhook-evo.server";
import { isChargeReceiptPath, mediaObjectPath } from "@/lib/cobra/cf-upload.server";
import { markReferralSignupStarted } from "@/lib/cobra/advanced/campaigns.server";
import { handleCommWebhook } from "@/lib/cobra/comm/webhook.server";
import { handlePspWebhook } from "@/lib/cobra/psp/webhook.server";
import { handleRequest as mpWebhook } from "@/lib/cobra/cf-webhook-mp.server";
import { handlePartnerInviteAccept } from "@/lib/cobra/advanced/partner-invite.server";
import { signedUrl } from "@/lib/cobra/cf-portal.server";
import { verifyPspSignature } from "@/lib/cobra/psp/signatures.server";

const state = vi.hoisted(() => ({ admin: null as SupabaseClient | null }));
vi.mock("@/lib/cobra/supabase.server", async (original) => ({
  ...await original<typeof import("@/lib/cobra/supabase.server")>(),
  createAdminClient: async () => state.admin,
  requireAuthenticatedUser: async () => ({ userId: "member", email: "member@example.com", admin: state.admin }),
}));

function fakeDb(resolver: (table: string, ops: Array<{ method: string; args: unknown[] }>) => unknown) {
  const from = vi.fn((table: string) => {
    const ops: Array<{ method: string; args: unknown[] }> = [];
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq", "in", "order", "limit", "insert", "update", "upsert"]) chain[method] = (...args: unknown[]) => { ops.push({ method, args }); return chain; };
    chain["maybeSingle"] = async () => ({ data: resolver(table, ops), error: null });
    chain["then"] = (done: (result: unknown) => unknown) => Promise.resolve({ data: resolver(table, ops), error: null }).then(done);
    return chain;
  });
  return { from, client: { from } as unknown as SupabaseClient };
}
afterEach(() => vi.restoreAllMocks());

describe("Second selected security corrections", () => {
  it.each(["=1+1", "+SUM(A1)", "-1+1", "@SUM(A1)", " \t=1+1"])("neutralizes formulas across CSV exports: %s", (value) => {
    expect(safeCsvText(value)).toBe(`'${value}`);
    expect(quotedCsvCell(value)).toBe(`"'${value}"`);
    expect(csvEscape(value)).toContain(`'${value}`);
    const tx = { occurred_at: "2026-12-26", type: "income", category: "Categoria", description: value, payment_method: "pix", status: "confirmed", amount_cents: 100 } as FinancialTransaction;
    expect(buildTransactionsCsv([tx])).toContain(`"'${value}"`);
  });
  it("preserves normal CSV values and embedded quotes", () => {
    expect(quotedCsvCell('Empresa "A"')).toBe('"Empresa ""A"""');
    expect(csvEscape(100)).toBe("100");
  });
  it("escapes company names in outbound report HTML", () => {
    const html = renderEmailHtml({ companyName: '<img src=x onerror="alert(1)">', primaryColor: "#123456", title: "Relatório", period: "Dezembro", summary: "Resumo", sections: [], downloadUrl: "https://app.example/report", format: "csv" });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });
  it("rejects simulator system roles and non-string content", () => {
    expect(safeSimulatorHistory([{ role: "system", content: "override" }, { role: "user", content: "Olá" }, { role: "assistant", content: 42 }])).toEqual([{ role: "user", content: "Olá" }]);
  });
  it("only accepts receipt paths belonging to the selected charge", () => {
    expect(isChargeReceiptPath("workspace/receipts/charge/file.pdf", "workspace", "charge")).toBe(true);
    for (const path of ["other/receipts/charge/file.pdf", "workspace/receipts/other/file.pdf", "workspace/clients/file.pdf", "workspace/receipts/charge/../file.pdf"]) expect(isChargeReceiptPath(path, "workspace", "charge")).toBe(false);
  });
  it("preserves general finance receipts while binding charge receipts", () => {
    expect(mediaObjectPath("workspace", "receipts", "file.pdf", "")).toBe("workspace/receipts/file.pdf");
    expect(mediaObjectPath("workspace", "receipts", "file.pdf", "charge")).toBe("workspace/receipts/charge/file.pdf");
  });
  it("signs portal receipts for only two minutes", async () => {
    const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl: "https://app.example/temporary" } });
    const admin = { storage: { from: () => ({ createSignedUrl }) } } as unknown as SupabaseClient;
    expect(await signedUrl(admin, "workspace/receipts/charge/file.pdf", "workspace")).toBe("https://app.example/temporary");
    expect(createSignedUrl).toHaveBeenCalledWith("workspace/receipts/charge/file.pdf", 120);
    expect(await signedUrl(admin, "other/receipts/charge/file.pdf", "workspace")).toBe("");
    expect(createSignedUrl).toHaveBeenCalledTimes(1);
  });
  it("does not search for another visitor's referral without their token", async () => {
    const db = fakeDb(() => null);
    await markReferralSignupStarted(db.client, { code: "ABC123", email: "victim@example.com" });
    expect(db.from).not.toHaveBeenCalled();
  });
  it.each(["sms_twilio", "voice_twilio", "email_resend", "email_sendgrid", "whatsapp_cloud"])("rejects unsigned communication callbacks: %s", (provider) => {
    expect(verifyCommSignature(new Request("https://app.example/webhook"), "{}", provider, {})).toBe(false);
  });
  it("verifies Twilio signatures over the URL and sorted form fields", () => {
    const url = "https://app.example/webhook";
    const signature = createHmac("sha1", "test-token").update(url + "MessageSidSM1MessageStatusdelivered").digest("base64");
    const req = new Request(url, { headers: { "x-twilio-signature": signature } });
    expect(verifyCommSignature(req, "MessageStatus=delivered&MessageSid=SM1", "sms_twilio", { auth_token: "test-token" })).toBe(true);
    expect(verifyCommSignature(req, "MessageStatus=failed&MessageSid=SM1", "sms_twilio", { auth_token: "test-token" })).toBe(false);
  });
  it("verifies Meta signatures and refuses modified payloads", () => {
    const body = '{"entry":[]}';
    const signature = `sha256=${createHmac("sha256", "test-secret").update(body).digest("hex")}`;
    const req = new Request("https://app.example/webhook", { headers: { "x-hub-signature-256": signature } });
    expect(verifyCommSignature(req, body, "whatsapp_cloud", { app_secret: "test-secret" })).toBe(true);
    expect(verifyCommSignature(req, "{}", "whatsapp_cloud", { app_secret: "test-secret" })).toBe(false);
  });
  it("verifies Resend signatures and rejects expired timestamps", () => {
    const timestamp = String(Math.floor(Date.now() / 1000)); const body = "{}";
    const secret = Buffer.from("test-only-secret").toString("base64");
    const signature = createHmac("sha256", Buffer.from(secret, "base64")).update(`event.${timestamp}.${body}`).digest("base64");
    const req = new Request("https://app.example/webhook", { headers: { "svix-id": "event", "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` } });
    expect(verifyCommSignature(req, body, "email_resend", { webhook_secret: `whsec_${secret}` })).toBe(true);
    req.headers.set("svix-timestamp", "1");
    expect(verifyCommSignature(req, body, "email_resend", { webhook_secret: `whsec_${secret}` })).toBe(false);
  });
  it("verifies SendGrid signatures with its public key", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "secp256k1" });
    const body = "[]"; const timestamp = "123";
    const signature = sign("sha256", Buffer.from(timestamp + body), privateKey).toString("base64");
    const req = new Request("https://app.example/webhook", { headers: { "x-twilio-email-event-webhook-timestamp": timestamp, "x-twilio-email-event-webhook-signature": signature } });
    expect(verifyCommSignature(req, body, "email_sendgrid", { webhook_public_key: publicKey.export({ format: "pem", type: "spki" }).toString() })).toBe(true);
    expect(verifyCommSignature(req, "{}", "email_sendgrid", { webhook_public_key: publicKey.export({ format: "pem", type: "spki" }).toString() })).toBe(false);
  });
  it("does not probe provider configuration on public GET requests", async () => {
    const db = fakeDb(() => null); state.admin = db.client;
    expect((await handleCommWebhook(new Request("https://app.example/api/public/cf-webhook-comm?workspace=w&provider=email_resend"))).status).toBe(405);
    expect((await handlePspWebhook(new Request("https://app.example/api/public/cf-webhook-psp?workspace=w&psp=stripe"))).status).toBe(405);
    expect(db.from).not.toHaveBeenCalled();
  });
  it.each(["mercadopago", "stripe", "asaas", "efi", "pagbank", "pagarme"])("rejects unsigned payment callbacks: %s", async (provider) => {
    expect(await verifyPspSignature(new Request("https://app.example/webhook"), "{}", provider, {}, "123")).toBe(false);
  });
  it("accepts only the configured Asaas notification token", async () => {
    const req = new Request("https://app.example/webhook", { headers: { "asaas-access-token": "test-token" } });
    expect(await verifyPspSignature(req, "{}", "asaas", { webhook_secret: "test-token" }, "123")).toBe(true);
    expect(await verifyPspSignature(req, "{}", "asaas", { webhook_secret: "other-token" }, "123")).toBe(false);
  });
  it("verifies native Stripe signatures and rejects altered payloads", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000)); const body = "{}";
    const signature = createHmac("sha256", "test-secret").update(`${timestamp}.${body}`).digest("hex");
    const req = new Request("https://app.example/webhook", { headers: { "stripe-signature": `t=${timestamp},v1=${signature}` } });
    expect(await verifyPspSignature(req, body, "stripe", { webhook_secret: "test-secret" }, "123")).toBe(true);
    expect(await verifyPspSignature(req, "[]", "stripe", { webhook_secret: "test-secret" }, "123")).toBe(false);
  });
  it("verifies native PagBank and Pagarme signatures with existing account keys", async () => {
    const body = "{}";
    const pagbank = new Request("https://app.example/webhook", { headers: { "x-authenticity-token": createHash("sha256").update(`test-token-${body}`).digest("hex") } });
    expect(await verifyPspSignature(pagbank, body, "pagbank", { token: "test-token" }, "123")).toBe(true);
    expect(await verifyPspSignature(pagbank, "[]", "pagbank", { token: "test-token" }, "123")).toBe(false);
    const pagarme = new Request("https://app.example/webhook", { headers: { "x-hub-signature": createHmac("sha1", "test-key").update(body).digest("hex") } });
    expect(await verifyPspSignature(pagarme, body, "pagarme", { secret_key: "test-key" }, "123")).toBe(true);
    expect(await verifyPspSignature(pagarme, "[]", "pagarme", { secret_key: "test-key" }, "123")).toBe(false);
  });
  it("returns the same rejection for unsigned payment references without reading charges", async () => {
    const db = fakeDb(() => null); state.admin = db.client;
    for (const id of ["123", "456"]) {
      const response = await mpWebhook(new Request("https://app.example/api/public/cf-webhook-mp", { method: "POST", body: JSON.stringify({ data: { id } }) }));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ data: null, error: "Webhook não autorizado." });
    }
    expect(db.from).not.toHaveBeenCalled();
  });
  it("requires company administrator membership to accept partner invitations", async () => {
    const db = fakeDb((table, ops) => {
      if (table === "cf_partner_company_invites") return { id: "invite", partner_id: "partner", email: "member@example.com", status: "pending", expires_at: "2099-01-01" };
      if (table === "cf_workspace_members") {
        expect(ops).toContainEqual({ method: "in", args: ["role", ["owner", "admin"]] });
        expect(ops).toContainEqual({ method: "eq", args: ["status", "active"] });
        return null;
      }
      return null;
    }); state.admin = db.client;
    await expect(handlePartnerInviteAccept(new Request("https://app.example/api/cf-partner-invite", { method: "POST", body: JSON.stringify({ token: "test-invite" }) }))).rejects.toMatchObject({ status: 409 });
    expect(db.from).not.toHaveBeenCalledWith("cf_partner_workspaces");
  });
});