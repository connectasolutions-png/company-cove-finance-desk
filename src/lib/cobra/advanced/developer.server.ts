import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { decryptSecret, encryptSecret, sha256Hex } from "../crypto.server";
import { ResponseError } from "../supabase.server";
import { validateSafeExternalUrl } from "../validators.server";
import type { AdvCtx } from "./context";

export const API_SCOPES = [
  { key: "read", label: "Leitura de dados" },
  { key: "write", label: "Criação e edição" },
  { key: "charges", label: "Cobranças" },
  { key: "clients", label: "Clientes" },
  { key: "finance", label: "Financeiro" },
  { key: "webhooks", label: "Webhooks" },
];

export const WEBHOOK_EVENTS = [
  "charge.created",
  "charge.paid",
  "charge.overdue",
  "charge.cancelled",
  "payment.confirmed",
  "payment.rejected",
  "payment.refunded",
  "client.created",
  "contract.created",
  "bank.reconciled",
  "negotiation.approved",
  "payable.paid",
];

function randomKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function sanitizeScopes(raw: unknown): string[] {
  const allowed = new Set(API_SCOPES.map((s) => s.key));
  const list = Array.isArray(raw) ? raw.map((s) => String(s)) : [];
  const cleaned = list.filter((s) => allowed.has(s));
  return cleaned.length > 0 ? [...new Set(cleaned)] : ["read"];
}

function sanitizeEvents(raw: unknown): string[] {
  const allowed = new Set(WEBHOOK_EVENTS);
  const list = Array.isArray(raw) ? raw.map((s) => String(s)) : [];
  const cleaned = list.filter((s) => allowed.has(s));
  return cleaned.length > 0 ? [...new Set(cleaned)] : ["charge.paid"];
}

export function openApiDocument(origin: string): Record<string, unknown> {
  const base = origin || "https://seu-dominio";
  return {
    openapi: "3.0.3",
    info: {
      title: "Connect Finance API",
      version: "1.0.0",
      description:
        "API versionada do Connect Finance. Autentique com o header X-API-Key (chave gerada em API e Webhooks). Cada chave possui escopos e limite de requisições por minuto.",
    },
    servers: [{ url: `${base}/api/v1` }],
    security: [{ ApiKeyAuth: [] }],
    components: {
      securitySchemes: {
        ApiKeyAuth: { type: "apiKey", in: "header", name: "X-API-Key" },
      },
    },
    paths: {
      "/clients": {
        get: {
          summary: "Lista clientes da empresa",
          parameters: [
            { name: "search", in: "query", schema: { type: "string" } },
            { name: "limit", in: "query", schema: { type: "integer", default: 50 } },
          ],
          responses: { "200": { description: "Lista de clientes" } },
        },
        post: {
          summary: "Cadastra um cliente",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["name", "phone"],
                  properties: {
                    name: { type: "string" },
                    phone: { type: "string" },
                    email: { type: "string" },
                    person_type: { type: "string", enum: ["pf", "pj"] },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Cliente criado" } },
        },
      },
      "/charges": {
        get: {
          summary: "Lista cobranças",
          parameters: [
            { name: "status", in: "query", schema: { type: "string" } },
            { name: "limit", in: "query", schema: { type: "integer", default: 50 } },
          ],
          responses: { "200": { description: "Lista de cobranças" } },
        },
        post: {
          summary: "Cria uma cobrança",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["client_id", "title", "amount_cents", "due_date"],
                  properties: {
                    client_id: { type: "string", format: "uuid" },
                    title: { type: "string" },
                    amount_cents: { type: "integer" },
                    due_date: { type: "string", format: "date" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Cobrança criada" } },
        },
      },
      "/transactions": {
        get: { summary: "Lista lançamentos financeiros", responses: { "200": { description: "OK" } } },
      },
      "/summary": {
        get: { summary: "Resumo financeiro do período", responses: { "200": { description: "OK" } } },
      },
      "/versions": {
        get: { summary: "Versões disponíveis da API", responses: { "200": { description: "OK" } } },
      },
    },
  };
}

export async function handleDeveloper(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, id, action, body } = ctx;

  if (req.method === "GET" && action === "openapi") {
    return jsonResponse(req, { data: openApiDocument(ctx.origin), error: null });
  }

  if (req.method === "GET" && action === "versions") {
    const { data } = await admin
      .from("cf_api_versions")
      .select("version, status, changelog, released_at")
      .order("released_at", { ascending: false });
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  assertCan(ctx.access, "developer", req.method === "GET" ? "view" : "edit");

  // ── Chaves de API ─────────────────────────────────────────────────────────
  if (url.searchParams.get("section") === "keys") {
    if (req.method === "GET") {
      const [keysRes, usageRes] = await Promise.all([
        admin
          .from("cf_api_keys")
          .select("id, name, key_prefix, scopes, rate_limit_per_min, is_active, revoked_at, last_used_at, request_count, api_version, created_at")
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false })
          .limit(100),
        admin
          .from("cf_api_key_usage")
          .select("id, api_key_id, method, path, status_code, created_at")
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false })
          .limit(120),
      ]);
      return jsonResponse(req, {
        data: { keys: keysRes.data ?? [], usage: usageRes.data ?? [], scopes: API_SCOPES },
        error: null,
      });
    }
    if (req.method === "POST") {
      const name = String(body.name ?? "").trim().slice(0, 80);
      if (name.length < 2) throw new ResponseError("Informe um nome para a chave.", 400);
      const scopes = sanitizeScopes(body.scopes);
      const rateLimit = Math.max(10, Math.min(600, Math.round(Number(body.rate_limit_per_min ?? 60)) || 60));
      const raw = `cf_live_${randomKey()}`;
      const hash = await sha256Hex(raw);
      const prefix = raw.slice(0, 14);
      const { data, error } = await admin
        .from("cf_api_keys")
        .insert({
          workspace_id: auth.workspaceId,
          name,
          key_prefix: prefix,
          key_hash: hash,
          scopes,
          rate_limit_per_min: rateLimit,
          is_active: true,
          api_version: "v1",
          created_by: auth.userId,
        })
        .select("id, name, key_prefix, scopes, rate_limit_per_min, is_active, api_version, created_at")
        .single();
      if (error || !data) throw new ResponseError("Erro ao criar chave de API.", 500);
      // A chave completa só é exibida uma única vez.
      return jsonResponse(req, { data: { key: data, secret: raw }, error: null }, 201);
    }
    if (req.method === "POST" && action === "revoke") {
      const keyId = String(body.key_id ?? id ?? "").trim();
      const { data, error } = await admin
        .from("cf_api_keys")
        .update({ is_active: false, revoked_at: new Date().toISOString(), revoked_by: auth.userId })
        .eq("id", keyId)
        .eq("workspace_id", auth.workspaceId)
        .select("id")
        .maybeSingle();
      if (error || !data) throw new ResponseError("Chave não encontrada.", 404);
      return jsonResponse(req, { data: { revoked: true }, error: null });
    }
  }

  // ── Webhooks ──────────────────────────────────────────────────────────────
  if (url.searchParams.get("section") === "webhooks") {
    if (req.method === "GET") {
      const [hooksRes, deliveriesRes] = await Promise.all([
        admin
          .from("cf_webhooks")
          .select("id, name, url, events, is_active, created_at, updated_at")
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false })
          .limit(100),
        admin
          .from("cf_webhook_deliveries")
          .select("id, webhook_id, event, dedupe_key, status, attempts, last_status_code, last_error, delivered_at, created_at")
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false })
          .limit(150),
      ]);
      return jsonResponse(req, {
        data: {
          webhooks: hooksRes.data ?? [],
          deliveries: deliveriesRes.data ?? [],
          events: WEBHOOK_EVENTS,
        },
        error: null,
      });
    }
    if (req.method === "POST") {
      const check = validateSafeExternalUrl(String(body.url ?? ""));
      if (!check.valid) throw new ResponseError(check.error ?? "URL inválida.", 400);
      const secret = `whsec_${randomKey()}`;
      const cipher = await encryptSecret(secret, "webhook-secret");
      const { data, error } = await admin
        .from("cf_webhooks")
        .insert({
          workspace_id: auth.workspaceId,
          name: String(body.name ?? "").trim().slice(0, 80) || "Webhook",
          url: check.normalized,
          secret_ciphertext: cipher,
          events: sanitizeEvents(body.events),
          is_active: body.is_active !== false,
          created_by: auth.userId,
        })
        .select("id, name, url, events, is_active, created_at")
        .single();
      if (error || !data) throw new ResponseError("Erro ao cadastrar webhook.", 500);
      return jsonResponse(req, { data: { webhook: data, secret }, error: null }, 201);
    }
    if (req.method === "PATCH" && id) {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.url === "string") {
        const check = validateSafeExternalUrl(body.url);
        if (!check.valid) throw new ResponseError(check.error ?? "URL inválida.", 400);
        patch.url = check.normalized;
      }
      if (typeof body.name === "string") patch.name = body.name.trim().slice(0, 80);
      if (body.events !== undefined) patch.events = sanitizeEvents(body.events);
      if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
      const { data, error } = await admin
        .from("cf_webhooks")
        .update(patch)
        .eq("id", id)
        .eq("workspace_id", auth.workspaceId)
        .select("id, name, url, events, is_active")
        .maybeSingle();
      if (error || !data) throw new ResponseError("Webhook não encontrado.", 404);
      return jsonResponse(req, { data, error: null });
    }
    if (req.method === "DELETE" && id) {
      const { error } = await admin
        .from("cf_webhooks")
        .delete()
        .eq("id", id)
        .eq("workspace_id", auth.workspaceId);
      if (error) throw new ResponseError("Erro ao excluir webhook.", 500);
      return jsonResponse(req, { data: { deleted: true }, error: null });
    }
    // Etapa 20 — retentativa manual de uma entrega pendente/falha (mantém histórico e contador).
    if (req.method === "POST" && action === "retry") {
      const deliveryId = String(body.delivery_id ?? id ?? "").trim();
      if (!deliveryId) throw new ResponseError("Informe a entrega.", 400);
      const { data: delivery } = await admin
        .from("cf_webhook_deliveries")
        .select("id, webhook_id, event, payload, attempts, status")
        .eq("id", deliveryId)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();
      if (!delivery) throw new ResponseError("Entrega não encontrada.", 404);
      if (delivery.status === "delivered")
        throw new ResponseError("Esta entrega já foi concluída.", 409);
      const { data: hook } = await admin
        .from("cf_webhooks")
        .select("id, url, secret_ciphertext, is_active")
        .eq("id", delivery.webhook_id)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();
      if (!hook) throw new ResponseError("Webhook não encontrado.", 404);
      if (!hook.is_active) throw new ResponseError("Webhook inativo.", 409);
      const raw = JSON.stringify(delivery.payload ?? {});
      const secret = await decryptSecret(String(hook.secret_ciphertext ?? ""), "webhook-secret");
      const signature = await sha256Hex(`${secret}.${raw}`);
      let statusCode = 0;
      let errorText = "";
      try {
        const resp = await fetch(String(hook.url), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CF-Event": String(delivery.event ?? ""),
            "X-CF-Signature": signature,
            "X-CF-Delivery": String(delivery.id),
          },
          body: raw,
          signal: AbortSignal.timeout(10_000),
        });
        statusCode = resp.status;
        if (!resp.ok) errorText = `HTTP ${resp.status}`;
      } catch (err) {
        errorText = err instanceof Error ? err.message : "Falha de rede";
      }
      const attempts = Number(delivery.attempts ?? 0) + 1;
      const ok = !errorText;
      await admin
        .from("cf_webhook_deliveries")
        .update({
          status: ok ? "delivered" : "pending",
          attempts,
          last_status_code: statusCode || null,
          last_error: errorText,
          next_attempt_at: ok ? null : new Date(Date.now() + 5 * 60_000).toISOString(),
          delivered_at: ok ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", delivery.id);
      return jsonResponse(req, {
        data: { delivered: ok, status_code: statusCode, error: errorText || null, attempts },
        error: null,
      });
    }
    if (req.method === "POST" && action === "test") {
      const webhookId = String(body.webhook_id ?? id ?? "").trim();
      const { data: hook } = await admin
        .from("cf_webhooks")
        .select("id, url, secret_ciphertext, events")
        .eq("id", webhookId)
        .eq("workspace_id", auth.workspaceId)
        .maybeSingle();
      if (!hook) throw new ResponseError("Webhook não encontrado.", 404);
      const secret = await decryptSecret(String(hook.secret_ciphertext ?? ""), "webhook-secret");
      const payload = {
        event: "webhook.test",
        workspace_id: auth.workspaceId,
        created_at: new Date().toISOString(),
        data: { message: "Evento de teste do Connect Finance" },
      };
      const raw = JSON.stringify(payload);
      const signature = await sha256Hex(`${secret}.${raw}`);
      let statusCode = 0;
      let errorText = "";
      try {
        const resp = await fetch(String(hook.url), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CF-Event": "webhook.test",
            "X-CF-Signature": signature,
          },
          body: raw,
          signal: AbortSignal.timeout(10_000),
        });
        statusCode = resp.status;
        if (!resp.ok) errorText = `HTTP ${resp.status}`;
      } catch (err) {
        errorText = err instanceof Error ? err.message : "Falha de rede";
      }
      await admin.from("cf_webhook_deliveries").insert({
        workspace_id: auth.workspaceId,
        webhook_id: webhookId,
        event: "webhook.test",
        dedupe_key: `test:${Date.now()}`,
        payload,
        status: errorText ? "failed" : "delivered",
        attempts: 1,
        last_status_code: statusCode || null,
        last_error: errorText,
        delivered_at: errorText ? null : new Date().toISOString(),
      });
      return jsonResponse(req, {
        data: { delivered: !errorText, status_code: statusCode, error: errorText || null },
        error: null,
      });
    }
  }

  return jsonResponse(req, { data: null, error: "Recurso de desenvolvedor não encontrado." }, 404);
}
