import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const mocks = vi.hoisted(() => ({
  dispatch: vi.fn(),
  creds: vi.fn(),
  portal: vi.fn(),
  template: vi.fn(),
  limit: vi.fn(),
}));

vi.mock("@/lib/cobra/evolution.server", () => ({
  loadEvolutionCredentials: (...args: unknown[]) => mocks.creds(...args),
  dispatchEvolutionMessage: (...args: unknown[]) => mocks.dispatch(...args),
}));
vi.mock("@/lib/cobra/portal.server", () => ({
  ensurePortalLink: (...args: unknown[]) => mocks.portal(...args),
}));
vi.mock("@/lib/cobra/templates.server", () => ({
  loadTemplate: (...args: unknown[]) => mocks.template(...args),
  renderMessageTemplate: (content: string, vars: Record<string, string>) =>
    content.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? ""),
}));
vi.mock("@/lib/cobra/plan-limits.server", () => ({
  assertWithinLimit: (...args: unknown[]) => mocks.limit(...args),
}));

import { processDueCampaignItems } from "@/lib/cobra/campaign-processing.server";
import { ALLOWED_FOLDERS, isWorkspaceScopedPath, resolveUploadFolder } from "@/lib/cobra/cf-upload.server";

type Op = { method: string; args: unknown[] };
type Result = { data?: unknown; error?: unknown; count?: number | null };

function fakeDb(resolver: (table: string, ops: Op[]) => Result) {
  const calls: Array<{ table: string; ops: Op[] }> = [];
  const from = (table: string) => {
    const ops: Op[] = [];
    calls.push({ table, ops });
    const resolveResult = () => resolver(table, ops);
    const builder: Record<string, unknown> = {};
    for (const m of ["select", "eq", "neq", "gte", "lte", "gt", "lt", "is", "in", "order", "limit"]) {
      builder[m] = (...args: unknown[]) => {
        ops.push({ method: m, args });
        return builder;
      };
    }
    builder.update = (values: unknown) => {
      ops.push({ method: "update", args: [values] });
      return builder;
    };
    builder.insert = (values: unknown) => {
      ops.push({ method: "insert", args: [values] });
      return builder;
    };
    builder.maybeSingle = async () => {
      const r = resolveResult();
      return { data: r.data ?? null, error: r.error ?? null };
    };
    builder.single = async () => {
      const r = resolveResult();
      return { data: r.data ?? null, error: r.error ?? null };
    };
    builder.then = (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) => {
      const r = resolveResult();
      return Promise.resolve({ data: r.data ?? null, error: r.error ?? null, count: r.count ?? null }).then(
        onOk,
        onErr,
      );
    };
    return builder;
  };
  return { client: { from } as unknown as SupabaseClient, calls };
}

const PAST = "2020-01-01T00:00:00.000Z";
const ITEM = {
  id: "item-1",
  campaign_id: "camp-1",
  client_id: "cl-1",
  charge_id: "ch-1",
  attempts: 0,
  dedupe_key: "camp-1:cl-1",
  scheduled_for: PAST,
};
const CHARGE = {
  id: "ch-1",
  client_id: "cl-1",
  title: "Mensalidade",
  amount_cents: 10000,
  due_date: "2099-01-10",
  status: "pending",
  cf_clients: {
    id: "cl-1",
    name: "Ana Souza",
    phone_sanitized: "5511999999999",
    whatsapp_opt_out: false,
    contact_consent: true,
  },
};

function baseResolver(overrides?: {
  item?: Record<string, unknown>;
  charge?: Record<string, unknown>;
  paused?: boolean;
  autoSend?: boolean;
  campaigns?: Array<Record<string, unknown>>;
  claimOk?: boolean;
}) {
  const item = overrides?.item ?? ITEM;
  const charge = overrides?.charge ?? CHARGE;
  return (table: string, ops: Op[]): Result => {
    if (table === "cf_workspaces") return { data: { auto_send_enabled: overrides?.autoSend ?? true } };
    if (table === "cf_automation_controls") return { data: { paused: overrides?.paused ?? false } };
    if (table === "cf_collection_campaigns")
      return {
        data: overrides?.campaigns ?? [
          { id: "camp-1", name: "Campanha", template_key: "after_due", status: "active" },
        ],
      };
    if (table === "cf_collection_campaign_items") {
      const isUpdate = ops.some((o) => o.method === "update");
      if (isUpdate) {
        const values = ops.find((o) => o.method === "update")?.args[0] as Record<string, unknown>;
        if (values && "claimed_at" in values && values["claimed_at"] !== null) {
          return { data: overrides?.claimOk === false ? null : { id: item["id"] } };
        }
        return { data: null, error: null };
      }
      return { data: [item] };
    }
    if (table === "cf_charges") return { data: charge };
    if (table === "cf_collection_strategies") return { count: 0, data: null };
    if (table === "cf_workspace_branding") return { data: { message_signature: "" } };
    return { data: null, error: null };
  };
}

function itemUpdates(db: ReturnType<typeof fakeDb>) {
  return db.calls
    .filter((c) => c.table === "cf_collection_campaign_items")
    .flatMap((c) => c.ops.filter((o) => o.method === "update"))
    .map((o) => o.args[0] as Record<string, unknown>);
}

beforeEach(() => {
  mocks.dispatch.mockReset().mockResolvedValue({ ok: true, messageId: "msg-1" });
  mocks.creds.mockReset().mockResolvedValue({ selectedInstance: "inst" });
  mocks.portal.mockReset().mockResolvedValue({ url: "https://app.example/portal/token-abc" });
  mocks.template.mockReset().mockResolvedValue({
    key: "after_due",
    isActive: true,
    content: "Olá {{primeiro_nome}}, regularize {{valor}}.",
  });
  mocks.limit.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Etapa 17 — processamento de campanhas pelo cron existente", () => {
  it("envia item queued vencido, inclui o link do portal e marca como sent", async () => {
    const db = fakeDb(baseResolver());
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws", origin: "https://app.example" });
    expect(res).toMatchObject({ processed: 1, sent: 1, failed: 0, skipped: 0 });
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    const sentMessage = String((mocks.dispatch.mock.calls[0]?.[0] as { message?: string })?.message ?? "");
    expect(sentMessage).toContain("https://app.example/portal/token-abc");
    const updates = itemUpdates(db);
    expect(updates.some((u) => u["status"] === "sent" && u["message_id"] === "msg-1")).toBe(true);
  });

  it("garante idempotência: item já reivindicado por outro ciclo não é enviado de novo", async () => {
    const db = fakeDb(baseResolver({ claimOk: false }));
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res.sent).toBe(0);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("não processa quando a automação está pausada", async () => {
    const db = fakeDb(baseResolver({ paused: true }));
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res).toEqual({ processed: 0, sent: 0, failed: 0, skipped: 0 });
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("não processa quando o envio automático está desligado", async () => {
    const db = fakeDb(baseResolver({ autoSend: false }));
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res.sent).toBe(0);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("ignora campanhas que não estão ativas", async () => {
    const db = fakeDb(baseResolver({ campaigns: [] }));
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res).toEqual({ processed: 0, sent: 0, failed: 0, skipped: 0 });
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("respeita opt-out do cliente e marca como skipped", async () => {
    const db = fakeDb(
      baseResolver({
        charge: {
          ...CHARGE,
          cf_clients: { ...CHARGE.cf_clients, whatsapp_opt_out: true },
        },
      }),
    );
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res.skipped).toBe(1);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(itemUpdates(db).some((u) => u["status"] === "skipped")).toBe(true);
  });

  it("respeita o limite de mensagens do plano", async () => {
    mocks.limit.mockRejectedValue(new Error("Limite de mensagens do plano atingido."));
    const db = fakeDb(baseResolver());
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res.skipped).toBe(1);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    const skipped = itemUpdates(db).find((u) => u["status"] === "skipped");
    expect(String(skipped?.["last_error"])).toContain("Limite de mensagens");
  });

  it("não envia sem link individual do portal e mantém o item para nova tentativa", async () => {
    mocks.portal.mockResolvedValue(null);
    const db = fakeDb(baseResolver());
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res.failed).toBe(1);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    const retry = itemUpdates(db).find((u) => u["attempts"] === 1);
    expect(retry?.["status"]).toBe("queued");
    expect(String(retry?.["last_error"])).toContain("portal do cliente");
  });

  it("registra falha do envio e reprograma nova tentativa", async () => {
    mocks.dispatch.mockResolvedValue({ ok: false, error: "Instância desconectada." });
    const db = fakeDb(baseResolver());
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res.failed).toBe(1);
    const retry = itemUpdates(db).find((u) => u["attempts"] === 1);
    expect(retry?.["status"]).toBe("queued");
    expect(String(retry?.["last_error"])).toContain("Instância desconectada");
    expect(String(retry?.["scheduled_for"]) > PAST).toBe(true);
  });

  it("marca como failed ao atingir o máximo de tentativas", async () => {
    const db = fakeDb(baseResolver({ item: { ...ITEM, attempts: 3 } }));
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res.failed).toBe(1);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(itemUpdates(db).some((u) => u["status"] === "failed")).toBe(true);
  });

  it("não envia para cobrança paga ou cancelada", async () => {
    const db = fakeDb(baseResolver({ charge: { ...CHARGE, status: "paid" } }));
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res.skipped).toBe(1);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("libera reivindicação abandonada (claimed_at antigo) antes de buscar itens", async () => {
    const db = fakeDb(baseResolver());
    await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    const releaseCall = db.calls.find(
      (c) =>
        c.table === "cf_collection_campaign_items" &&
        c.ops.some(
          (o) =>
            o.method === "update" &&
            (o.args[0] as Record<string, unknown>)["claimed_at"] === null,
        ) &&
        c.ops.some((o) => o.method === "lt" && o.args[0] === "claimed_at"),
    );
    expect(releaseCall).toBeTruthy();
  });

  it("marca como skipped item cujo cliente não existe mais (não reenvia indefinidamente)", async () => {
    const db = fakeDb(
      baseResolver({
        item: { ...ITEM, client_id: "", charge_id: "ch-1" },
        charge: { ...CHARGE, client_id: "", cf_clients: {} },
      }),
    );
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res.skipped).toBe(1);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    const skipped = itemUpdates(db).find((u) => u["status"] === "skipped");
    expect(String(skipped?.["last_error"])).toContain("Cliente inválido");
  });

  it("marca como skipped cliente sem WhatsApp cadastrado (defeito permanente)", async () => {
    const db = fakeDb(
      baseResolver({
        charge: { ...CHARGE, cf_clients: { ...CHARGE.cf_clients, phone_sanitized: "" } },
      }),
    );
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res.skipped).toBe(1);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    const skipped = itemUpdates(db).find((u) => u["status"] === "skipped");
    expect(String(skipped?.["last_error"])).toContain("sem WhatsApp");
  });

  it("mantém em queued com backoff quando a Evolution API não está configurada", async () => {
    mocks.creds.mockResolvedValue(null);
    const db = fakeDb(baseResolver());
    const res = await processDueCampaignItems({ admin: db.client, workspaceId: "ws" });
    expect(res.failed).toBe(1);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    const retry = itemUpdates(db).find((u) => u["attempts"] === 1);
    expect(retry?.["status"]).toBe("queued");
    expect(String(retry?.["last_error"])).toContain("Evolution API");
  });
});

describe("Etapa 17 — upload privado e allowlist de pastas", () => {
  it("permite a pasta support e preserva as pastas antigas", () => {
    expect(ALLOWED_FOLDERS.has("support")).toBe(true);
    expect(ALLOWED_FOLDERS.has("receipts")).toBe(true);
    expect(ALLOWED_FOLDERS.has("logos")).toBe(true);
    expect(resolveUploadFolder("support")).toBe("support");
    expect(resolveUploadFolder("../../etc")).toBe("receipts");
  });

  it("isola caminhos do bucket privado por empresa e pasta permitida", () => {
    expect(isWorkspaceScopedPath("ws-a/support/arquivo.pdf", "ws-a")).toBe(true);
    expect(isWorkspaceScopedPath("ws-b/support/arquivo.pdf", "ws-a")).toBe(false);
    expect(isWorkspaceScopedPath("ws-a/../ws-b/support/x.pdf", "ws-a")).toBe(false);
    expect(isWorkspaceScopedPath("ws-a/desconhecida/x.pdf", "ws-a")).toBe(false);
    expect(isWorkspaceScopedPath("", "ws-a")).toBe(false);
  });

  it("migração de RLS ignora vínculos inativos e mantém global_admin", () => {
    const sql = readFileSync(
      resolve(process.cwd(), "supabase/migrations/20260917120000_etapa17_rls_membros_ativos.sql"),
      "utf8",
    );
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.cf_user_workspace_ids()");
    expect(sql).toContain("NOT IN ('inactive', 'disabled')");
    expect(sql).toContain("ON CONFLICT (id) DO UPDATE SET public = false");
    expect(sql).toContain("cf_media_member_select");
  });

  it("migração da Etapa 17 mantém bucket privado e RLS com global_admin", () => {
    const sql = readFileSync(
      resolve(process.cwd(), "supabase/migrations/20260916120000_etapa17_estabilizacao_tecnica.sql"),
      "utf8",
    );
    expect(sql).toContain("ON CONFLICT (id) DO UPDATE SET public = false");
    expect(sql).toContain("cf_media_member_select");
    expect(sql).toContain("global_admin");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS attempts");
  });
});
