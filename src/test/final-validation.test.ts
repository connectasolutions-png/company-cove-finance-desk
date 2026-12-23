import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

// O cliente administrativo é resolvido por import dinâmico dentro de createAdminClient,
// então o mock do módulo client.server controla todas as chamadas de servidor nos testes.
const adminHolder = vi.hoisted(() => ({ client: null as SupabaseClient | null }));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return adminHolder.client;
  },
}));

import { requireAuthContext, ResponseError } from "@/lib/cobra/supabase.server";
import { OFFICIAL_PLANS, getOfficialPlan } from "@/lib/plans";
import { loadWorkspacePlanLimits, assertWithinLimit } from "@/lib/cobra/plan-limits.server";
import {
  DEFAULT_TEMPLATES,
  validateTemplateContent,
  loadTemplate,
  renderMessageTemplate,
} from "@/lib/cobra/templates.server";
import { buildPortalUrl, ensurePortalLink, resolvePortalToken } from "@/lib/cobra/portal.server";
import {
  handleRequest as publicCheckout,
  processPublicPurchaseWebhook,
} from "@/lib/cobra/public-plan-checkout.server";
import { processSubscriptionWebhook } from "@/lib/cobra/subscription-webhook.server";
import {
  processDueScheduledMessages,
  rescheduleChargeMessages,
} from "@/lib/cobra/collection.server";
import { handleRequest as evolutionWebhook } from "@/lib/cobra/cf-webhook-evo.server";
import { sealIntegration } from "@/lib/cobra/integration-secrets.server";
import {
  assertCan,
  can,
  normalizePermissions,
  type MemberAccess,
} from "@/lib/cobra/access.server";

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
    builder.then = (
      onOk: (v: unknown) => unknown,
      onErr?: (e: unknown) => unknown,
    ) => {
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

const eqVal = (ops: Op[], col: string) =>
  ops.find((o) => o.method === "eq" && o.args[0] === col)?.args[1];

function mpJson(payload: Record<string, unknown>): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  adminHolder.client = null;
});

describe("Planos oficiais e limites comerciais", () => {
  it("mantém os cinco planos com os limites oficiais", () => {
    const bySlug = Object.fromEntries(OFFICIAL_PLANS.map((p) => [p.slug, p]));
    expect(Object.keys(bySlug).sort()).toEqual(["basico", "business", "gratuito", "pro", "vitalicio"]);
    expect(bySlug["gratuito"]).toMatchObject({
      billingType: "trial",
      trialDays: 7,
      memberLimit: 1,
      clientLimit: 10,
      chargeLimit: 50,
      messageLimit: 100,
    });
    expect(bySlug["basico"]).toMatchObject({ memberLimit: 1, clientLimit: 100, chargeLimit: 100, messageLimit: 300 });
    expect(bySlug["pro"]).toMatchObject({ memberLimit: 2, clientLimit: 300, chargeLimit: 500, messageLimit: 1500 });
    expect(bySlug["business"]).toMatchObject({ memberLimit: 5, clientLimit: 500, chargeLimit: 2000, messageLimit: 5000 });
    expect(bySlug["vitalicio"]).toMatchObject({
      billingType: "lifetime",
      isUnlimited: true,
      memberLimit: null,
      clientLimit: null,
      chargeLimit: null,
      messageLimit: null,
    });
    expect(getOfficialPlan("vitalicio")?.priceCents).toBe(9990);
  });

  it("bloqueia o trial de 7 dias expirado e libera o Vitalício ilimitado", async () => {
    const expired = fakeDb((table) =>
      table === "cf_workspace_subscriptions"
        ? {
            data: {
              status: "trial",
              starts_at: "2020-01-01T00:00:00Z",
              ends_at: "2020-01-08T00:00:00Z",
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
          }
        : { data: null },
    );
    await expect(assertWithinLimit(expired.client, "ws", "clients")).rejects.toMatchObject({ status: 402 });

    const lifetime = fakeDb((table) =>
      table === "cf_workspace_subscriptions"
        ? {
            data: {
              status: "active",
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
          }
        : { data: null },
    );
    const limits = await loadWorkspacePlanLimits(lifetime.client, "ws");
    expect(limits.billingType).toBe("lifetime");
    expect(limits.clientLimit).toBeNull();
    await expect(assertWithinLimit(lifetime.client, "ws", "clients")).resolves.toBeUndefined();
  });

  it("respeita o limite de clientes do plano e conta apenas membros ativos", async () => {
    const db = fakeDb((table) => {
      if (table === "cf_workspace_subscriptions")
        return {
          data: {
            status: "active",
            cf_platform_plans: {
              name: "Básico",
              slug: "basico",
              billing_type: "monthly",
              member_limit: 1,
              client_limit: 100,
              charge_limit: 100,
              monthly_message_limit: 300,
            },
          },
        };
      if (table === "cf_clients") return { count: 100 };
      if (table === "cf_workspace_members") return { count: 1 };
      return { data: null };
    });
    await expect(assertWithinLimit(db.client, "ws", "clients")).rejects.toMatchObject({ status: 402 });
    await expect(assertWithinLimit(db.client, "ws", "members")).rejects.toMatchObject({ status: 402 });
    const memberCall = db.calls.find((c) => c.table === "cf_workspace_members");
    expect(eqVal(memberCall?.ops ?? [], "status")).toBe("active");
  });
});

describe("Portal do cliente em todos os modelos de cobrança", () => {
  it("todos os modelos padrão contêm {link_portal}", () => {
    expect(DEFAULT_TEMPLATES.length).toBeGreaterThanOrEqual(8);
    for (const tpl of DEFAULT_TEMPLATES) {
      expect(tpl.content).toContain("{link_portal}");
    }
  });

  it("rejeita modelo sem link do portal e injeta o link em modelos antigos", async () => {
    expect(validateTemplateContent("Olá {primeiro_nome}, sua cobrança venceu.", true)).toContain(
      "link_portal",
    );
    expect(
      validateTemplateContent("Olá {primeiro_nome}! Pague em {link_pagamento}. Portal: {link_portal}", true),
    ).toBeNull();

    const db = fakeDb((table) =>
      table === "cf_message_templates"
        ? { data: { content: "Olá {primeiro_nome}, sua cobrança venceu.", is_active: true } }
        : { data: null },
    );
    const tpl = await loadTemplate(db.client, "ws", "after_due");
    expect(tpl.content).toContain("{link_portal}");
    const rendered = renderMessageTemplate(tpl.content, {
      primeiro_nome: "Ana",
      link_portal: "https://app.example/portal/abc",
    });
    expect(rendered).toContain("https://app.example/portal/abc");
  });

  it("monta o link individual e recusa token inválido, revogado ou expirado", async () => {
    expect(buildPortalUrl("https://app.example/", "tok123")).toBe("https://app.example/portal/tok123");
    expect(await resolvePortalToken(fakeDb(() => ({ data: null })).client, "curto")).toBeNull();

    const revoked = fakeDb((table) =>
      table === "cf_client_portal_tokens"
        ? {
            data: {
              id: "t1",
              workspace_id: "w",
              client_id: "c",
              expires_at: "2099-01-01T00:00:00Z",
              revoked_at: "2026-01-01T00:00:00Z",
              use_count: 0,
            },
          }
        : { data: null },
    );
    expect(await resolvePortalToken(revoked.client, "a".repeat(40))).toBeNull();

    vi.stubEnv("PUBLIC_APP_URL", "");
    const noBase = fakeDb((table) =>
      table === "cf_workspaces" ? { data: { portal_base_url: "" } } : { data: null },
    );
    await expect(ensurePortalLink(noBase.client, "ws", "client")).rejects.toThrow(
      "Endereço público do portal",
    );
  });
});

describe("Compra de planos antes do cadastro e idempotência", () => {
  beforeEach(() => {
    adminHolder.client = null;
  });

  it("inicia o trial gratuito de 7 dias sem pagamento e bloqueia reutilização pelo mesmo e-mail", async () => {
    const ok = fakeDb((table, ops) => {
      if (table === "cf_platform_plans")
        return {
          data: { id: "plan-free", slug: "gratuito", name: "Gratuito", billing_type: "trial", monthly_price_cents: 0 },
        };
      if (table === "cf_plan_purchases" && ops.some((o) => o.method === "insert")) return { error: null };
      return { data: null };
    });
    adminHolder.client = ok.client;
    const res = await publicCheckout(
      new Request("https://app.example/api/public/cf-plan-checkout?action=create", {
        method: "POST",
        body: JSON.stringify({ plan_slug: "gratuito", name: "Maria Silva", email: "maria@example.com" }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { mode: string; billing_type: string; access_token: string };
    };
    expect(body.data.mode).toBe("trial");
    expect(body.data.billing_type).toBe("trial");
    expect(body.data.access_token.length).toBeGreaterThan(20);

    const dup = fakeDb((table) =>
      table === "cf_platform_plans"
        ? {
            data: {
              id: "plan-free",
              slug: "gratuito",
              name: "Gratuito",
              billing_type: "trial",
              monthly_price_cents: 0,
            },
          }
        : table === "cf_plan_purchases"
          ? { data: { id: "old", workspace_id: "w", claimed_at: null } }
          : { data: null },
    );
    adminHolder.client = dup.client;
    const res2 = await publicCheckout(
      new Request("https://app.example/api/public/cf-plan-checkout?action=create", {
        method: "POST",
        body: JSON.stringify({ plan_slug: "gratuito", name: "Maria Silva", email: "maria@example.com" }),
      }),
    );
    expect(res2.status).toBe(409);
  });

  it("rejeita plano inválido", async () => {
    adminHolder.client = fakeDb(() => ({ data: null })).client;
    const res = await publicCheckout(
      new Request("https://app.example/api/public/cf-plan-checkout?action=create", {
        method: "POST",
        body: JSON.stringify({ plan_slug: "inexistente", name: "Ana", email: "ana@example.com" }),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("webhook público valida valor/referência e nunca rebaixa pagamento já aprovado", async () => {
    vi.stubEnv("MERCADO_PAGO_ACCESS_TOKEN", "test-only-token");
    const purchase = {
      id: "p1",
      plan_id: "plan-pro",
      plan_slug: "pro",
      plan_name: "Pro",
      billing_type: "monthly",
      amount_cents: 3990,
      status: "pending",
      mp_payment_id: "mp-1",
      mp_external_reference: "pub_p1",
      paid_at: null,
    };
    const db = fakeDb((table) => {
      if (table === "cf_plan_purchases") return { data: purchase };
      if (table === "cf_platform_mp_credentials") return { data: null };
      if (table === "user_roles") return { data: [] };
      return { data: null };
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      mpJson({
        status: "approved",
        transaction_amount: 39.9,
        currency_id: "BRL",
        external_reference: "pub_p1",
        collector_id: "",
      }),
    );
    const ok = await processPublicPurchaseWebhook({
      admin: db.client,
      dataId: "mp-1",
      xSignature: null,
      xRequestId: null,
    });
    expect(ok).toMatchObject({ handled: true, status: "approved" });
    expect(
      db.calls.some((c) => c.table === "cf_plan_purchases" && c.ops.some((o) => o.method === "update")),
    ).toBe(true);

    const mismatch = fakeDb((table) => {
      if (table === "cf_plan_purchases") return { data: purchase };
      if (table === "cf_platform_mp_credentials") return { data: null };
      if (table === "user_roles") return { data: [] };
      return { data: null };
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      mpJson({
        status: "approved",
        transaction_amount: 1.0,
        currency_id: "BRL",
        external_reference: "pub_p1",
      }),
    );
    expect(
      await processPublicPurchaseWebhook({
        admin: mismatch.client,
        dataId: "mp-1",
        xSignature: null,
        xRequestId: null,
      }),
    ).toMatchObject({ handled: true, reason: "amount_mismatch" });

    const approved = fakeDb((table) => {
      if (table === "cf_plan_purchases") return { data: { ...purchase, status: "approved" } };
      if (table === "cf_platform_mp_credentials") return { data: null };
      if (table === "user_roles") return { data: [] };
      return { data: null };
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      mpJson({
        status: "pending",
        transaction_amount: 39.9,
        currency_id: "BRL",
        external_reference: "pub_p1",
      }),
    );
    expect(
      await processPublicPurchaseWebhook({
        admin: approved.client,
        dataId: "mp-1",
        xSignature: null,
        xRequestId: null,
      }),
    ).toMatchObject({ handled: true, status: "approved" });
    expect(
      approved.calls.some(
        (c) => c.table === "cf_plan_purchases" && c.ops.some((o) => o.method === "update"),
      ),
    ).toBe(false);
  });

  it("webhook de assinatura ativa o plano uma única vez e não rebaixa pagamento aprovado", async () => {
    vi.stubEnv("MERCADO_PAGO_ACCESS_TOKEN", "test-only-token");
    const payment = {
      id: "pay-1",
      workspace_id: "ws-1",
      plan_id: "plan-pro",
      plan_slug: "pro",
      plan_name: "Pro",
      billing_type: "monthly",
      amount_cents: 3990,
      status: "pending",
      mp_payment_id: "mp-2",
      mp_external_reference: "sub_ws-1_pro_1",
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
      if (table === "cf_platform_mp_credentials") return { data: null };
      if (table === "user_roles") return { data: [] };
      return { data: null, error: null };
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      mpJson({
        status: "approved",
        transaction_amount: 39.9,
        currency_id: "BRL",
        external_reference: "sub_ws-1_pro_1",
        collector_id: "",
      }),
    );
    const res = await processSubscriptionWebhook({
      admin: db.client,
      dataId: "mp-2",
      xSignature: null,
      xRequestId: null,
    });
    expect(res).toMatchObject({ handled: true, status: "approved" });
    const upsert = db.calls.find(
      (c) => c.table === "cf_workspace_subscriptions" && c.ops.some((o) => o.method === "upsert"),
    );
    expect(upsert).toBeTruthy();
    const values = upsert?.ops.find((o) => o.method === "upsert")?.args[0] as Record<string, unknown>;
    expect(values).toMatchObject({
      workspace_id: "ws-1",
      plan_id: "plan-pro",
      status: "active",
      billing_type: "monthly",
    });

    const already = fakeDb((table) => {
      if (table === "cf_subscription_payments") return { data: { ...payment, status: "approved" } };
      if (table === "cf_platform_mp_credentials") return { data: null };
      if (table === "user_roles") return { data: [] };
      return { data: null };
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      mpJson({
        status: "pending",
        transaction_amount: 39.9,
        currency_id: "BRL",
        external_reference: "sub_ws-1_pro_1",
      }),
    );
    expect(
      await processSubscriptionWebhook({
        admin: already.client,
        dataId: "mp-2",
        xSignature: null,
        xRequestId: null,
      }),
    ).toMatchObject({ handled: true, status: "approved" });
    expect(already.calls.some((c) => c.table === "cf_workspace_subscriptions")).toBe(false);
  });
});

describe("Régua automática, Evolution e portal", () => {
  it("não envia mensagem da régua quando o envio automático está desligado", async () => {
    const db = fakeDb((table) =>
      table === "cf_workspaces" ? { data: { auto_send_enabled: false } } : { data: null },
    );
    const res = await processDueScheduledMessages({ admin: db.client, workspaceId: "ws" });
    expect(res).toMatchObject({ processed: 0, sent: 0, autoSendEnabled: false });
  });

  it("não envia cobrança da régua sem o link individual do portal", async () => {
    vi.stubEnv("CF_INTEGRATION_ENCRYPTION_KEY", "test-only-key");
    vi.stubEnv("PUBLIC_APP_URL", "");
    const sealed = await sealIntegration("test-only-token");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const db = fakeDb((table, ops) => {
      if (table === "cf_workspaces")
        return { data: { name: "Empresa", auto_send_enabled: true, portal_base_url: "" } };
      if (table === "cf_scheduled_messages") {
        if (ops.some((o) => o.method === "update")) return { error: null };
        return {
          data: [{ id: "sm-1", charge_id: "ch-1", client_id: "cl-1", template_key: "before_due", attempts: 0 }],
        };
      }
      if (table === "cf_charges")
        return {
          data: {
            id: "ch-1",
            client_id: "cl-1",
            title: "Mensalidade",
            amount_cents: 10000,
            due_date: "2099-01-10",
            status: "pending",
            cf_clients: { id: "cl-1", name: "Ana Souza", phone_sanitized: "5511999999999" },
          },
        };
      if (table === "cf_evolution_config")
        return {
          data: {
            base_url: "https://evolution.example",
            selected_instance: "inst-a",
            auth_token_ciphertext: sealed,
            api_key_ciphertext: "",
          },
        };
      if (table === "cf_message_templates") return { data: null };
      return { data: null, error: null };
    });
    const res = await processDueScheduledMessages({ admin: db.client, workspaceId: "ws" });
    expect(res.sent).toBe(0);
    expect(res.failed).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    const update = db.calls.find(
      (c) => c.table === "cf_scheduled_messages" && c.ops.some((o) => o.method === "update"),
    );
    const values = update?.ops.find((o) => o.method === "update")?.args[0] as Record<string, unknown>;
    expect(String(values["last_error"])).toContain("portal do cliente");
  });

  it("recalcula agendamentos sem duplicar mensagens já enviadas", async () => {
    const db = fakeDb((table, ops) => {
      if (table === "cf_charges")
        return { data: { id: "ch-1", client_id: "cl-1", due_date: "2099-01-10", status: "pending" } };
      if (table === "cf_collection_rules")
        return {
          data: [
            { id: "r1", offset_days: -3, send_time: "09:00", template_key: "before_due", is_active: true },
            { id: "r2", offset_days: 0, send_time: "09:00", template_key: "on_due", is_active: true },
            { id: "r3", offset_days: 3, send_time: "09:00", template_key: "after_due", is_active: true },
            { id: "r4", offset_days: 7, send_time: "09:00", template_key: "second_overdue", is_active: true },
          ],
        };
      if (table === "cf_scheduled_messages") {
        if (ops.some((o) => o.method === "upsert")) return { error: null };
        if (eqVal(ops, "status") === "sent") return { data: [{ dedupe_key: "ch-1:r1:2099-01-10" }] };
        return { data: [] };
      }
      return { data: null };
    });
    const res = await rescheduleChargeMessages(db.client, "ws", "ch-1");
    expect(res.scheduled).toBe(3);
    const upserts = db.calls
      .filter((c) => c.table === "cf_scheduled_messages")
      .flatMap((c) => c.ops.filter((o) => o.method === "upsert"))
      .map((o) => (o.args[0] as Record<string, unknown>)["dedupe_key"]);
    expect(upserts).not.toContain("ch-1:r1:2099-01-10");
    expect(new Set(upserts).size).toBe(upserts.length);
  });

  it("webhook Evolution ignora mensagens quando o envio automático está desligado", async () => {
    adminHolder.client = fakeDb((table) =>
      table === "cf_workspaces" ? { data: { id: "ws", auto_send_enabled: false } } : { data: null },
    ).client;
    const res = await evolutionWebhook(
      new Request("https://app.example/api/public/cf-webhook-evo?tenant=empresa&secret=abc", {
        method: "POST",
        body: JSON.stringify({ event: "messages.upsert", data: {} }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { ignored: "auto_send_disabled" } });
  });
});

describe("Isolamento entre empresas, permissões e duplo contexto", () => {
  it("nega acesso sem sessão e sem vínculo com empresa", async () => {
    await expect(requireAuthContext(new Request("https://app.example/api/cf-api"))).rejects.toMatchObject({
      status: 401,
    });

    const db = fakeDb(
      (table) => {
        if (table === "cf_workspace_members") return { data: null };
        if (table === "rpc:has_role") return { data: false };
        return { data: null };
      },
      { id: "u1", email: "u@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" },
    );
    adminHolder.client = db.client;
    await expect(
      requireAuthContext(
        new Request("https://app.example/api/cf-api", { headers: { authorization: "Bearer token" } }),
      ),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("preserva o duplo contexto da conta administradora (empresa própria garantida)", async () => {
    const db = fakeDb(
      (table) => {
        if (table === "cf_workspace_members") return { data: null };
        if (table === "rpc:has_role") return { data: true };
        if (table === "rpc:cf_ensure_admin_workspace") return { data: { workspace: { id: "ws-admin" } } };
        return { data: null };
      },
      { id: "admin-1", email: "admin@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" },
    );
    adminHolder.client = db.client;
    const ctx = await requireAuthContext(
      new Request("https://app.example/api/cf-api", { headers: { authorization: "Bearer token" } }),
    );
    expect(ctx.auth.workspaceId).toBe("ws-admin");
    expect(ctx.auth.role).toBe("owner");
  });

  it("bloqueia ações não permitidas pelo perfil do membro", () => {
    const access: MemberAccess = {
      jobRole: "leitura",
      permissions: normalizePermissions("leitura", { clients: ["view"], charges: [] }),
      isOwner: false,
      legacyRole: "operator",
    };
    expect(can(access, "clients", "view")).toBe(true);
    expect(() => assertCan(access, "clients", "create")).toThrow(ResponseError);
    expect(() => assertCan(access, "charges", "approve")).toThrow(ResponseError);
  });
});
