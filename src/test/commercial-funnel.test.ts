import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const adminHolder = vi.hoisted(() => ({ client: null as SupabaseClient | null }));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return adminHolder.client;
  },
}));

import { handleRequest as subscriptionApi } from "@/lib/cobra/cf-subscription.server";
import { handleRequest as publicCheckout } from "@/lib/cobra/public-plan-checkout.server";
import { processSubscriptionWebhook } from "@/lib/cobra/subscription-webhook.server";
import { assertWithinLimit } from "@/lib/cobra/plan-limits.server";
import { sha256Hex } from "@/lib/cobra/crypto.server";

type Op = { method: string; args: unknown[] };
type Result = { data?: unknown; error?: unknown; count?: number | null };

function fakeDb(
  resolver: (table: string, ops: Op[]) => Result,
  authUser?: { id: string; email: string; email_confirmed_at: string | null },
) {
  const calls: Array<{ table: string; ops: Op[] }> = [];
  const from = (table: string) => {
    const ops: Op[] = [];
    calls.push({ table, ops });
    const resolve = () => resolver(table, ops);
    const builder: Record<string, unknown> = {};
    for (const m of ["select", "eq", "neq", "gte", "lte", "gt", "lt", "is", "in", "order", "limit"]) {
      builder[m] = (...args: unknown[]) => {
        ops.push({ method: m, args });
        return builder;
      };
    }
    builder.insert = (values: unknown) => {
      ops.push({ method: "insert", args: [values] });
      return builder;
    };
    builder.update = (values: unknown) => {
      ops.push({ method: "update", args: [values] });
      return builder;
    };
    builder.upsert = (values: unknown, opts?: unknown) => {
      ops.push({ method: "upsert", args: [values, opts] });
      return builder;
    };
    builder.maybeSingle = async () => {
      const r = resolve();
      return { data: r.data ?? null, error: r.error ?? null };
    };
    builder.single = async () => {
      const r = resolve();
      return { data: r.data ?? null, error: r.error ?? null };
    };
    builder.then = (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) => {
      const r = resolve();
      return Promise.resolve({
        data: r.data ?? null,
        error: r.error ?? null,
        count: r.count ?? null,
      }).then(onOk, onErr);
    };
    return builder;
  };
  const rpc = async (name: string, args: unknown) => {
    const r = resolver(`rpc:${name}`, [{ method: "rpc", args: [args] }]);
    return { data: r.data ?? null, error: r.error ?? null };
  };
  const client = {
    from,
    rpc,
    auth: {
      getUser: async () => ({
        data: { user: authUser ?? null },
        error: authUser ? null : { message: "invalid" },
      }),
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

const AUTH = { id: "user-1", email: "cliente@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" };

function authReq(path: string, method: string, body?: unknown) {
  return new Request(`https://app.example${path}`, {
    method,
    headers: { Authorization: "Bearer token", "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const purchaseBase = {
  id: "purchase-1",
  plan_id: "plan-pro",
  plan_slug: "pro",
  plan_name: "Pro",
  billing_type: "monthly",
  amount_cents: 3990,
  status: "approved",
  workspace_id: null as string | null,
  access_token_hash: "",
  payer_email: "cliente@example.com",
  mp_payment_id: "mp-1",
  mp_external_reference: "pub_purchase-1",
  claimed_at: null as string | null,
};

function claimDb(opts: {
  purchase: Record<string, unknown>;
  memberships?: Array<Record<string, unknown>>;
  currentSub?: Record<string, unknown> | null;
}) {
  const memberships = opts.memberships ?? [
    { workspace_id: "ws-1", role: "owner", status: "active", cf_workspaces: { name: "Empresa A" } },
  ];
  return fakeDb((table, ops) => {
    if (table === "cf_workspace_members") {
      if (ops.some((o) => o.method === "eq" && o.args[0] === "status")) return { data: memberships };
      return { data: memberships[0] ?? null };
    }
    if (table === "cf_workspaces") return { data: { admin_status: "active" } };
    if (table === "cf_plan_purchases") {
      if (ops.some((o) => o.method === "update")) return { error: null };
      return { data: opts.purchase };
    }
    if (table === "cf_workspace_subscriptions") {
      if (ops.some((o) => o.method === "upsert")) return { error: null };
      return { data: opts.currentSub ?? null };
    }
    if (table === "cf_clients" || table === "cf_charges" || table === "cf_messages") {
      return { count: 0 };
    }
    return { data: null, error: null };
  });
}

beforeEach(() => {
  adminHolder.client = null;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  adminHolder.client = null;
});

describe("Etapa 18 — vínculo da compra pública à empresa (claim)", () => {
  it("rejeita claim sem autenticação", async () => {
    const db = fakeDb(() => ({ data: null }));
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      new Request("https://app.example/api/cf-subscription?action=claim", {
        method: "POST",
        body: JSON.stringify({ purchase_id: "purchase-1", access_token: "tok" }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("ativa o plano na empresa única do usuário autenticado e registra histórico", async () => {
    const token = "token-secreto";
    const db = claimDb({
      purchase: { ...purchaseBase, access_token_hash: await sha256Hex(token) },
      currentSub: { status: "trial", billing_type: "trial", cf_platform_plans: { slug: "gratuito" } },
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=claim", "POST", {
        purchase_id: "purchase-1",
        access_token: token,
      }),
    );
    expect(res.status).toBe(200);
    const upsert = db.calls.find(
      (c) => c.table === "cf_workspace_subscriptions" && c.ops.some((o) => o.method === "upsert"),
    );
    const values = upsert?.ops.find((o) => o.method === "upsert")?.args[0] as Record<string, unknown>;
    expect(values).toMatchObject({ workspace_id: "ws-1", plan_id: "plan-pro", status: "active" });
    const event = db.calls.find(
      (c) => c.table === "cf_subscription_events" && c.ops.some((o) => o.method === "insert"),
    );
    expect(event).toBeTruthy();
  });

  it("exige seleção explícita quando o usuário administra mais de uma empresa", async () => {
    const db = claimDb({
      purchase: { ...purchaseBase, access_token_hash: await sha256Hex("tok") },
      memberships: [
        { workspace_id: "ws-1", role: "owner", status: "active", cf_workspaces: { name: "Empresa A" } },
        { workspace_id: "ws-2", role: "admin", status: "active", cf_workspaces: { name: "Empresa B" } },
      ],
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=claim", "POST", {
        purchase_id: "purchase-1",
        access_token: "tok",
      }),
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as {
      data: { requires_workspace_selection: boolean; workspaces: Array<{ id: string }> };
    };
    expect(body.data.requires_workspace_selection).toBe(true);
    expect(body.data.workspaces.map((w) => w.id)).toEqual(["ws-1", "ws-2"]);
    expect(db.calls.some((c) => c.table === "cf_workspace_subscriptions")).toBe(false);
  });

  it("vincula à empresa escolhida explicitamente quando informada", async () => {
    const db = claimDb({
      purchase: { ...purchaseBase, access_token_hash: await sha256Hex("tok") },
      memberships: [
        { workspace_id: "ws-1", role: "owner", status: "active", cf_workspaces: { name: "Empresa A" } },
        { workspace_id: "ws-2", role: "admin", status: "active", cf_workspaces: { name: "Empresa B" } },
      ],
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=claim", "POST", {
        purchase_id: "purchase-1",
        access_token: "tok",
        workspace_id: "ws-2",
      }),
    );
    expect(res.status).toBe(200);
    const upsert = db.calls.find(
      (c) => c.table === "cf_workspace_subscriptions" && c.ops.some((o) => o.method === "upsert"),
    );
    const values = upsert?.ops.find((o) => o.method === "upsert")?.args[0] as Record<string, unknown>;
    expect(values["workspace_id"]).toBe("ws-2");
  });

  it("recusa empresa sem permissão de administrador", async () => {
    const db = claimDb({
      purchase: { ...purchaseBase, access_token_hash: await sha256Hex("tok") },
      memberships: [
        { workspace_id: "ws-1", role: "owner", status: "active", cf_workspaces: { name: "Empresa A" } },
        { workspace_id: "ws-2", role: "operator", status: "active", cf_workspaces: { name: "Empresa B" } },
      ],
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=claim", "POST", {
        purchase_id: "purchase-1",
        access_token: "tok",
        workspace_id: "ws-2",
      }),
    );
    expect(res.status).toBe(403);
  });

  it("não ativa compra com pagamento pendente", async () => {
    const db = claimDb({
      purchase: { ...purchaseBase, status: "pending", access_token_hash: await sha256Hex("tok") },
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=claim", "POST", {
        purchase_id: "purchase-1",
        access_token: "tok",
      }),
    );
    expect(res.status).toBe(402);
    expect(db.calls.some((c) => c.table === "cf_workspace_subscriptions")).toBe(false);
  });

  it("é idempotente: compra já vinculada à mesma empresa não reaplica o plano", async () => {
    const db = claimDb({
      purchase: {
        ...purchaseBase,
        workspace_id: "ws-1",
        claimed_at: "2026-01-02T00:00:00Z",
        access_token_hash: await sha256Hex("tok"),
      },
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=claim", "POST", {
        purchase_id: "purchase-1",
        access_token: "tok",
      }),
    );
    expect(res.status).toBe(200);
    expect(db.calls.some((c) => c.table === "cf_workspace_subscriptions")).toBe(false);
  });

  it("recusa compra já vinculada a outra empresa", async () => {
    const db = claimDb({
      purchase: {
        ...purchaseBase,
        workspace_id: "ws-outra",
        access_token_hash: await sha256Hex("tok"),
      },
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=claim", "POST", {
        purchase_id: "purchase-1",
        access_token: "tok",
      }),
    );
    expect(res.status).toBe(409);
  });

  it("impede rebaixar plano pago ativo com compra de plano inferior", async () => {
    const db = claimDb({
      purchase: { ...purchaseBase, plan_slug: "basico", plan_name: "Básico", amount_cents: 2990 },
      currentSub: { status: "active", billing_type: "monthly", cf_platform_plans: { slug: "business" } },
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=claim", "POST", {
        purchase_id: "purchase-1",
        access_token: "tok",
      }),
    );
    expect(res.status).toBe(409);
    expect(db.calls.some((c) => c.table === "cf_workspace_subscriptions")).toBe(false);
  });

  it("impede substituir Vitalício ativo por plano mensal", async () => {
    const db = claimDb({
      purchase: { ...purchaseBase, plan_slug: "pro", plan_name: "Pro" },
      currentSub: { status: "active", billing_type: "lifetime", cf_platform_plans: { slug: "vitalicio" } },
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=claim", "POST", {
        purchase_id: "purchase-1",
        access_token: "tok",
      }),
    );
    expect(res.status).toBe(409);
  });

  it("impede aplicar trial sobre plano pago ativo", async () => {
    const db = claimDb({
      purchase: { ...purchaseBase, plan_slug: "gratuito", plan_name: "Gratuito", billing_type: "trial", amount_cents: 0 },
      currentSub: { status: "active", billing_type: "monthly", cf_platform_plans: { slug: "basico" } },
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=claim", "POST", {
        purchase_id: "purchase-1",
        access_token: "tok",
      }),
    );
    expect(res.status).toBe(409);
  });

  it("ativa Vitalício sem renovação (ends_at e next_due_at nulos)", async () => {
    const db = claimDb({
      purchase: { ...purchaseBase, plan_slug: "vitalicio", plan_name: "Vitalício", billing_type: "lifetime", amount_cents: 9990 },
      currentSub: { status: "trial", billing_type: "trial", cf_platform_plans: { slug: "gratuito" } },
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=claim", "POST", {
        purchase_id: "purchase-1",
        access_token: "tok",
      }),
    );
    expect(res.status).toBe(200);
    const upsert = db.calls.find(
      (c) => c.table === "cf_workspace_subscriptions" && c.ops.some((o) => o.method === "upsert"),
    );
    const values = upsert?.ops.find((o) => o.method === "upsert")?.args[0] as Record<string, unknown>;
    expect(values).toMatchObject({ status: "active", billing_type: "lifetime", ends_at: null, next_due_at: null });
  });
});

describe("Etapa 18 — checkout autenticado e idempotência", () => {
  it("reaproveita PIX pendente e válido do mesmo plano sem criar nova cobrança", async () => {
    const db = fakeDb((table, ops) => {
      if (table === "cf_workspace_members") return { data: { workspace_id: "ws-1", role: "owner", display_name: "Ana" } };
      if (table === "cf_workspaces") return { data: { admin_status: "active" } };
      if (table === "cf_platform_plans") {
        return {
          data: { id: "plan-pro", slug: "pro", name: "Pro", billing_type: "monthly", monthly_price_cents: 3990 },
        };
      }
      if (table === "cf_workspace_subscriptions") {
        return {
          data: {
            status: "trial",
            ends_at: "2099-01-01T00:00:00Z",
            cf_platform_plans: {
              name: "Gratuito",
              slug: "gratuito",
              billing_type: "trial",
              member_limit: 1,
              client_limit: 10,
              charge_limit: 50,
              monthly_message_limit: 100,
            },
          },
        };
      }
      if (table === "cf_subscription_payments") {
        if (ops.some((o) => o.method === "gt")) {
          return {
            data: {
              id: "pay-pending",
              mp_payment_id: "mp-pending",
              plan_slug: "pro",
              plan_name: "Pro",
              billing_type: "monthly",
              amount_cents: 3990,
              original_amount_cents: 3990,
              discount_cents: 0,
              coupon_code: "",
              pix_qr_code: "00020126PIX",
              pix_qr_code_base64: "",
              pix_ticket_url: "",
              pix_expires_at: "2099-01-01T00:00:00Z",
            },
          };
        }
        return { data: null };
      }
      return { data: null, error: null };
    });
    adminHolder.client = db.client;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=checkout", "POST", { plan_slug: "pro" }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { payment_id: string; reused: boolean } };
    expect(body.data.payment_id).toBe("pay-pending");
    expect(body.data.reused).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("bloqueia nova contratação quando o Vitalício já está ativo", async () => {
    const db = fakeDb((table) => {
      if (table === "cf_workspace_members") return { data: { workspace_id: "ws-1", role: "owner", display_name: "Ana" } };
      if (table === "cf_workspaces") return { data: { admin_status: "active" } };
      if (table === "cf_platform_plans") {
        return { data: { id: "plan-pro", slug: "pro", name: "Pro", billing_type: "monthly", monthly_price_cents: 3990 } };
      }
      if (table === "cf_workspace_subscriptions") {
        return {
          data: {
            status: "active",
            ends_at: null,
            cf_platform_plans: {
              name: "Vitalício",
              slug: "vitalicio",
              billing_type: "lifetime",
              member_limit: null,
              client_limit: null,
              charge_limit: null,
              monthly_message_limit: null,
            },
          },
        };
      }
      return { data: null, error: null };
    });
    adminHolder.client = db.client;
    const res = await subscriptionApi(
      authReq("/api/cf-subscription?action=checkout", "POST", { plan_slug: "pro" }),
    );
    expect(res.status).toBe(409);
  });
});

describe("Etapa 18 — compra pública idempotente e webhook", () => {
  it.each([undefined, "invalid", "b".repeat(64)])("does not retrieve another buyer's checkout without their token: %s", async (token) => {
    const db = fakeDb((table, ops) => {
      if (table === "cf_platform_plans") return { data: { id: "plan-pro", slug: "pro", name: "Pro", billing_type: "monthly", monthly_price_cents: 3990 } };
      if (table === "cf_plan_purchases" && ops.some((op) => op.method === "gt")) {
        const hashFilter = ops.find((op) => op.method === "eq" && op.args[0] === "access_token_hash");
        if (!hashFilter) return { data: { id: "victim", pix_qr_code: "private-pix" } };
      }
      return { data: null, error: null };
    });
    adminHolder.client = db.client;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const response = await publicCheckout(new Request("https://app.example/api/public/cf-plan-checkout?action=create", {
      method: "POST", body: JSON.stringify({ plan_slug: "pro", name: "Maria Silva", email: "maria@example.com", access_token: token }),
    }));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private-pix");
    expect(db.calls.some((call) => call.table === "cf_plan_purchases" && call.ops.some((op) => op.method === "update"))).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("reaproveita compra pública somente com o token original sem substituí-lo", async () => {
    const db = fakeDb((table, ops) => {
      if (table === "cf_platform_plans") {
        return { data: { id: "plan-pro", slug: "pro", name: "Pro", billing_type: "monthly", monthly_price_cents: 3990 } };
      }
      if (table === "cf_platform_mp_credentials") return { data: null };
      if (table === "user_roles") return { data: [] };
      if (table === "cf_plan_purchases") {
        if (ops.some((o) => o.method === "gt")) {
          return {
            data: {
              id: "purchase-old",
              plan_slug: "pro",
              plan_name: "Pro",
              billing_type: "monthly",
              amount_cents: 3990,
              discount_cents: 0,
              coupon_code: "",
              pix_qr_code: "00020126PIX",
              pix_qr_code_base64: "",
              pix_ticket_url: "",
              pix_expires_at: "2099-01-01T00:00:00Z",
            },
          };
        }
        return { data: null, error: null };
      }
      return { data: null, error: null };
    });
    adminHolder.client = db.client;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await publicCheckout(
      new Request("https://app.example/api/public/cf-plan-checkout?action=create", {
        method: "POST",
        body: JSON.stringify({ plan_slug: "pro", name: "Maria Silva", email: "maria@example.com", access_token: "a".repeat(64) }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { purchase_id: string; reused: boolean; access_token: string } };
    expect(body.data.purchase_id).toBe("purchase-old");
    expect(body.data.reused).toBe(true);
    expect(body.data.access_token).toBe("a".repeat(64));
    expect(db.calls.some((call) => call.ops.some((op) => op.method === "eq" && op.args[0] === "access_token_hash"))).toBe(true);
    expect(db.calls.some((call) => call.table === "cf_plan_purchases" && call.ops.some((op) => op.method === "update"))).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("webhook de assinatura não rebaixa Vitalício ativo para plano mensal", async () => {
    vi.stubEnv("MERCADO_PAGO_ACCESS_TOKEN", "test-only-token");
    const payment = {
      id: "pay-9",
      workspace_id: "ws-1",
      plan_id: "plan-pro",
      plan_slug: "pro",
      plan_name: "Pro",
      billing_type: "monthly",
      amount_cents: 3990,
      status: "pending",
      mp_payment_id: "mp-9",
      mp_external_reference: "sub_ws-1_pro_9",
      created_by: "user-1",
      paid_at: null,
    };
    let freshReads = 0;
    const db = fakeDb((table, ops) => {
      if (table === "cf_subscription_payments") {
        if (ops.some((o) => o.method === "update")) return { error: null };
        freshReads += 1;
        return { data: freshReads === 1 ? payment : { ...payment, status: "approved" } };
      }
      if (table === "cf_workspace_subscriptions") {
        return {
          data: { status: "active", billing_type: "lifetime", cf_platform_plans: { slug: "vitalicio" } },
        };
      }
      if (table === "cf_platform_mp_credentials") return { data: null };
      if (table === "user_roles") return { data: [] };
      return { data: null, error: null };
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "approved",
          transaction_amount: 39.9,
          currency_id: "BRL",
          external_reference: "sub_ws-1_pro_9",
          collector_id: "",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const res = await processSubscriptionWebhook({
      admin: db.client,
      dataId: "mp-9",
      xSignature: null,
      xRequestId: null,
    });
    expect(res).toMatchObject({ handled: true, status: "approved", reason: "downgrade_blocked" });
    expect(
      db.calls.some(
        (c) => c.table === "cf_workspace_subscriptions" && c.ops.some((o) => o.method === "upsert"),
      ),
    ).toBe(false);
  });
});

describe("Etapa 18 — inadimplência da assinatura mensal", () => {
  it("bloqueia operações quando a assinatura mensal ativa está vencida", async () => {
    const db = fakeDb((table) =>
      table === "cf_workspace_subscriptions"
        ? {
            data: {
              status: "active",
              starts_at: "2020-01-01T00:00:00Z",
              ends_at: "2020-02-01T00:00:00Z",
              cf_platform_plans: {
                name: "Pro",
                slug: "pro",
                billing_type: "monthly",
                member_limit: 2,
                client_limit: 300,
                charge_limit: 500,
                monthly_message_limit: 1500,
              },
            },
          }
        : { data: null },
    );
    await expect(assertWithinLimit(db.client, "ws", "clients")).rejects.toMatchObject({ status: 402 });
  });

  it("não bloqueia assinatura mensal ativa dentro do período", async () => {
    const db = fakeDb((table) =>
      table === "cf_workspace_subscriptions"
        ? {
            data: {
              status: "active",
              starts_at: "2026-01-01T00:00:00Z",
              ends_at: "2099-01-01T00:00:00Z",
              cf_platform_plans: {
                name: "Pro",
                slug: "pro",
                billing_type: "monthly",
                member_limit: 2,
                client_limit: 300,
                charge_limit: 500,
                monthly_message_limit: 1500,
              },
            },
          }
        : table === "cf_clients"
          ? { count: 0 }
          : { data: null },
    );
    await expect(assertWithinLimit(db.client, "ws", "clients")).resolves.toBeUndefined();
  });
});
