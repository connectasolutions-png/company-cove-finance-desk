import { handleCorsPreflight, jsonResponse } from "../cors.server";
import { sha256Hex } from "../crypto.server";
import { createAdminClient, ResponseError } from "../supabase.server";
import { sanitizePhoneNumber } from "../validators.server";
import { dispatchWorkspaceWebhook } from "./webhooks.server";

export interface KeyRow {
  id: string;
  workspace_id: string;
  scopes: string[];
  rate_limit_per_min: number;
  is_active: boolean;
  request_count: number;
  api_version?: string;
}

const SUPPORTED_API_VERSIONS = ["v1", "v2"];

export function withVersion(resp: Response, version: string): Response {
  const headers = new Headers(resp.headers);
  headers.set("X-CF-API-Version", version);
  return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers });
}

export function hasScope(key: KeyRow, scope: string): boolean {
  const scopes = Array.isArray(key.scopes) ? key.scopes : [];
  return scopes.includes(scope) || scopes.includes("admin");
}

export async function authenticate(req: Request) {
  const raw = (req.headers.get("x-api-key") ?? "").trim();
  if (!raw) throw new ResponseError("Informe o header X-API-Key.", 401);
  const admin = await createAdminClient();
  const hash = await sha256Hex(raw);
  const { data } = await admin
    .from("cf_api_keys")
    .select("id, workspace_id, scopes, rate_limit_per_min, is_active, request_count, api_version")
    .eq("key_hash", hash)
    .maybeSingle();
  if (!data || !data.is_active) throw new ResponseError("Chave de API inválida ou revogada.", 401);
  const key = data as unknown as KeyRow;

  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await admin
    .from("cf_api_key_usage")
    .select("id", { count: "exact", head: true })
    .eq("api_key_id", key.id)
    .gte("created_at", since);
  if ((count ?? 0) >= key.rate_limit_per_min) {
    throw new ResponseError(
      `Limite de ${key.rate_limit_per_min} requisições por minuto atingido para esta chave.`,
      429,
    );
  }
  // Etapa 33 — a API pública exige o recurso int_public_api habilitado para a empresa.
  const { assertFeature } = await import("../feature-access.server");
  await assertFeature(admin, key.workspace_id, "int_public_api");
  return { admin, key };
}

export async function logUsage(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  key: KeyRow,
  req: Request,
  path: string,
  statusCode: number,
) {
  await admin.from("cf_api_key_usage").insert({
    workspace_id: key.workspace_id,
    api_key_id: key.id,
    method: req.method,
    path,
    status_code: statusCode,
  });
  await admin
    .from("cf_api_keys")
    .update({ last_used_at: new Date().toISOString(), request_count: Number(key.request_count ?? 0) + 1 })
    .eq("id", key.id);
}

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  const response = await handleInner(req);
  const idempotencyKey = (req.headers.get("idempotency-key") ?? "").trim().slice(0, 120);
  if (req.method === "POST" && idempotencyKey && response.status < 500) {
    try {
      const rawKey = (req.headers.get("x-api-key") ?? "").trim();
      if (rawKey) {
        const admin = await createAdminClient();
        const hash = await sha256Hex(rawKey);
        const { data: keyRow } = await admin
          .from("cf_api_keys")
          .select("id, workspace_id")
          .eq("key_hash", hash)
          .maybeSingle();
        if (keyRow) {
          const cloned = response.clone();
          const bodyText = await cloned.text();
          let parsed: unknown = {};
          try {
            parsed = JSON.parse(bodyText);
          } catch {
            parsed = { raw: bodyText.slice(0, 2000) };
          }
          await admin.from("cf_api_idempotency_keys").upsert(
            {
              workspace_id: keyRow.workspace_id,
              api_key_id: keyRow.id,
              idempotency_key: idempotencyKey,
              method: req.method,
              path: new URL(req.url).pathname,
              status_code: response.status,
              response_body: parsed,
            },
            { onConflict: "workspace_id,idempotency_key" },
          );
        }
      }
    } catch {
      // Falha ao registrar idempotência não deve quebrar a resposta já produzida.
    }
  }
  return response;
}

async function handleInner(req: Request): Promise<Response> {

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/v1\/?/, "").replace(/\/+$/, "");
  let key: KeyRow | null = null;
  let admin: Awaited<ReturnType<typeof createAdminClient>> | null = null;

  try {
    const auth = await authenticate(req);
    admin = auth.admin;
    key = auth.key;
    const ws = auth.key.workspace_id;
    const apiVersion = String(key.api_version ?? "v1");
    if (!SUPPORTED_API_VERSIONS.includes(apiVersion)) {
      throw new ResponseError(`Versão de API não suportada: ${apiVersion}.`, 400);
    }

    // Idempotência: POST com header Idempotency-Key devolve a resposta original sem reexecutar.
    const idempotencyKey = (req.headers.get("idempotency-key") ?? "").trim().slice(0, 120);
    if (req.method === "POST" && idempotencyKey) {
      const { data: cached } = await admin
        .from("cf_api_idempotency_keys")
        .select("status_code, response_body")
        .eq("workspace_id", ws)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (cached) {
        const headers = new Headers({ "Content-Type": "application/json", "X-CF-Idempotent-Replay": "true" });
        return new Response(JSON.stringify(cached.response_body ?? {}), {
          status: Number(cached.status_code ?? 200),
          headers,
        });
      }
    }

    if (path === "openapi.json" && req.method === "GET") {
      const { openApiDocument } = await import("./developer.server");
      await logUsage(admin, key, req, path, 200);
      return withVersion(jsonResponse(req, { data: openApiDocument(url.origin), error: null }), apiVersion);
    }

    if (path === "versions" && req.method === "GET") {
      const { data } = await admin
        .from("cf_api_versions")
        .select("version, status, changelog, released_at")
        .order("released_at", { ascending: false });
      await logUsage(admin, key, req, path, 200);
      return withVersion(jsonResponse(req, { data: data ?? [], error: null }), apiVersion);
    }

    if (path === "clients" && req.method === "GET") {
      if (!hasScope(key, "read") && !hasScope(key, "clients"))
        throw new ResponseError("Escopo insuficiente: read ou clients.", 403);
      const search = (url.searchParams.get("search") ?? "").trim().slice(0, 80);
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));
      let query = admin
        .from("cf_clients")
        .select("id, name, email, phone_sanitized, company_name, person_type, status, created_at")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (search) query = query.ilike("name", `%${search}%`);
      const { data, error } = await query;
      if (error) throw new ResponseError("Erro ao listar clientes.", 500);
      await logUsage(admin, key, req, path, 200);
      return jsonResponse(req, { data: data ?? [], error: null });
    }

    if (path === "clients" && req.method === "POST") {
      if (!hasScope(key, "write") && !hasScope(key, "clients"))
        throw new ResponseError("Escopo insuficiente: write ou clients.", 403);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const name = String(body.name ?? "").trim().slice(0, 120);
      const phone = sanitizePhoneNumber(String(body.phone ?? body.phone_raw ?? ""));
      if (name.length < 2 || !phone.valid || !phone.sanitized)
        throw new ResponseError("Informe nome e telefone válidos.", 400);
      // Etapa 23 — API v1 também respeita os limites do plano da empresa.
      {
        const { assertWithinLimit } = await import("../plan-limits.server");
        await assertWithinLimit(admin, ws, "clients", 1);
      }
      const { data, error } = await admin
        .from("cf_clients")
        .insert({
          workspace_id: ws,
          name,
          email: String(body.email ?? "").trim().slice(0, 140),
          phone_raw: String(body.phone ?? body.phone_raw ?? "").trim().slice(0, 32),
          phone_sanitized: phone.sanitized,
          person_type: String(body.person_type ?? "pf") === "pj" ? "pj" : "pf",
          company_name: String(body.company_name ?? "").trim().slice(0, 120),
          status: "active",
        })
        .select("id, name, email, phone_sanitized, person_type, status, created_at")
        .single();
      if (error || !data) throw new ResponseError("Erro ao cadastrar cliente.", 500);
      await logUsage(admin, key, req, path, 201);
      return jsonResponse(req, { data, error: null }, 201);
    }

    if (path === "charges" && req.method === "GET") {
      if (!hasScope(key, "read") && !hasScope(key, "charges"))
        throw new ResponseError("Escopo insuficiente: read ou charges.", 403);
      const status = url.searchParams.get("status") ?? "";
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));
      let query = admin
        .from("cf_charges")
        .select("id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, paid_at, client_id, created_at")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (status) query = query.eq("status", status);
      const { data, error } = await query;
      if (error) throw new ResponseError("Erro ao listar cobranças.", 500);
      await logUsage(admin, key, req, path, 200);
      return jsonResponse(req, { data: data ?? [], error: null });
    }

    if (path === "charges" && req.method === "POST") {
      if (!hasScope(key, "write") && !hasScope(key, "charges"))
        throw new ResponseError("Escopo insuficiente: write ou charges.", 403);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const clientId = String(body.client_id ?? "").trim();
      const title = String(body.title ?? "").trim().slice(0, 140);
      const amountCents = Math.round(Number(body.amount_cents ?? 0));
      const dueDate = String(body.due_date ?? "").slice(0, 10);
      if (!clientId || title.length < 2 || amountCents < 100 || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate))
        throw new ResponseError("Informe client_id, title, amount_cents (>=100) e due_date.", 400);
      const { data: client } = await admin
        .from("cf_clients")
        .select("id")
        .eq("id", clientId)
        .eq("workspace_id", ws)
        .maybeSingle();
      if (!client) throw new ResponseError("Cliente não encontrado nesta empresa.", 404);
      // Etapa 23 — API v1 também respeita os limites do plano da empresa.
      {
        const { assertWithinLimit } = await import("../plan-limits.server");
        await assertWithinLimit(admin, ws, "charges", 1);
      }
      const code = `CF-${Math.floor(10000 + Math.random() * 89999)}`;
      const { data, error } = await admin
        .from("cf_charges")
        .insert({
          workspace_id: ws,
          client_id: clientId,
          charge_code: code,
          title,
          description: String(body.description ?? "").slice(0, 400),
          amount_cents: amountCents,
          due_date: dueDate,
          status: "pending",
          payment_method: "pix",
          notes: "Criada via API v1",
        })
        .select("id, charge_code, title, amount_cents, due_date, status, client_id, created_at")
        .single();
      if (error || !data) throw new ResponseError("Erro ao criar cobrança.", 500);
      await dispatchWorkspaceWebhook({
        admin,
        workspaceId: ws,
        event: "charge.created",
        dedupeKey: `charge.created:${data.id}`,
        data: { charge: data },
      });
      await logUsage(admin, key, req, path, 201);
      return jsonResponse(req, { data, error: null }, 201);
    }

    if (path === "transactions" && req.method === "GET") {
      if (!hasScope(key, "read") && !hasScope(key, "finance"))
        throw new ResponseError("Escopo insuficiente: read ou finance.", 403);
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));
      const { data, error } = await admin
        .from("cf_transactions")
        .select("id, type, category, description, amount_cents, status, occurred_at, payment_method, charge_id")
        .eq("workspace_id", ws)
        .order("occurred_at", { ascending: false })
        .limit(limit);
      if (error) throw new ResponseError("Erro ao listar lançamentos.", 500);
      await logUsage(admin, key, req, path, 200);
      return jsonResponse(req, { data: data ?? [], error: null });
    }

    if (path === "summary" && req.method === "GET") {
      if (!hasScope(key, "read") && !hasScope(key, "finance"))
        throw new ResponseError("Escopo insuficiente: read ou finance.", 403);
      const [chargesRes, txRes] = await Promise.all([
        admin
          .from("cf_charges")
          .select("status, amount_cents, paid_amount_cents, due_date")
          .eq("workspace_id", ws)
          .limit(2000),
        admin
          .from("cf_transactions")
          .select("type, amount_cents, status")
          .eq("workspace_id", ws)
          .neq("status", "cancelled")
          .limit(2000),
      ]);
      const charges = (chargesRes.data ?? []) as Array<Record<string, unknown>>;
      const tx = (txRes.data ?? []) as Array<Record<string, unknown>>;
      const today = new Date().toISOString().slice(0, 10);
      const open = charges.filter((c) => c.status === "pending" || c.status === "overdue");
      const overdue = open.filter((c) => String(c.due_date) < today);
      await logUsage(admin, key, req, path, 200);
      return jsonResponse(req, {
        data: {
          generated_at: new Date().toISOString(),
          charges: {
            total: charges.length,
            open_count: open.length,
            open_cents: open.reduce(
              (s, c) => s + Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0)),
              0,
            ),
            overdue_count: overdue.length,
            overdue_cents: overdue.reduce(
              (s, c) => s + Math.max(0, Number(c.amount_cents) - Number(c.paid_amount_cents ?? 0)),
              0,
            ),
            paid_count: charges.filter((c) => c.status === "paid").length,
          },
          cashflow: {
            income_cents: tx.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount_cents), 0),
            expense_cents: tx.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount_cents), 0),
          },
        },
        error: null,
      });
    }

    await logUsage(admin, key, req, path, 404);
    return jsonResponse(req, { data: null, error: "Endpoint não encontrado na API v1." }, 404);
  } catch (err) {
    if (admin && key) {
      const status = err instanceof ResponseError ? err.status : 500;
      await logUsage(admin, key, req, path, status).catch(() => undefined);
    }
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    // Etapa 47 — auditoria: API pública nunca devolve detalhe técnico/segredo em erro 500.
    const { sanitizeErrorText } = await import("./health-utils");
    return jsonResponse(
      req,
      {
        data: null,
        error: sanitizeErrorText(err instanceof Error ? err.message : "Erro interno na API."),
      },
      500,
    );
  }
}
