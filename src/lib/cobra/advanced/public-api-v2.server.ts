import { handleCorsPreflight, jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import { authenticate, hasScope, logUsage, withVersion, type KeyRow } from "./public-api.server";

/**
 * Fase 56 — API pública v2 (a v1 continua ativa e inalterada).
 * Novidades: paginação por cursor, filtros por período, endpoints de conciliação bancária,
 * contas bancárias, documentos fiscais, integrações e indicadores executivos.
 * Autenticação: X-API-Key (mesmas chaves da v1, com escopos e rate limit).
 */

function cursorEncode(createdAt: string, id: string): string {
  return btoa(`${createdAt}|${id}`).replace(/=+$/, "");
}

function cursorDecode(raw: string): { createdAt: string; id: string } | null {
  try {
    const decoded = atob(raw);
    const [createdAt, id] = decoded.split("|");
    if (!createdAt || !id) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

function periodFromUrl(url: URL): { from: string; to: string } {
  const today = new Date().toISOString().slice(0, 10);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("from") ?? "")
    ? String(url.searchParams.get("from"))
    : new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("to") ?? "") ? String(url.searchParams.get("to")) : today;
  return { from, to };
}

async function handleV2Inner(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/v2\/?/, "").replace(/\/+$/, "");
  let key: KeyRow | null = null;
  let admin: Awaited<ReturnType<typeof authenticate>>["admin"] | null = null;
  try {
    const auth = await authenticate(req);
    admin = auth.admin;
    key = auth.key;
    const ws = key.workspace_id;
    const version = "v2";
    // Etapa 72 — a API v2 exige o recurso int_api_v2 habilitado para a empresa
    // (plano contratado, liberação/restrição administrativa e permissão do usuário).
    {
      const { assertFeature } = await import("../feature-access.server");
      await assertFeature(admin, ws, "int_api_v2");
    }

    if (path === "openapi.json" && req.method === "GET") {
      const { openApiDocument } = await import("./developer.server");
      const doc = openApiDocument(url.origin);
      const paths = (doc["paths"] ?? {}) as Record<string, unknown>;
      paths["/api/v2/clients"] = { get: { summary: "Lista clientes com paginação por cursor (v2)" } };
      paths["/api/v2/charges"] = { get: { summary: "Lista cobranças com filtros de período e status (v2)" } };
      paths["/api/v2/bank-accounts"] = { get: { summary: "Lista contas bancárias da empresa (v2)" } };
      paths["/api/v2/bank-movements"] = { get: { summary: "Lista movimentações bancárias conciliadas ou pendentes (v2)" } };
      paths["/api/v2/fiscal-documents"] = { get: { summary: "Lista documentos fiscais emitidos (v2)" } };
      paths["/api/v2/integrations"] = { get: { summary: "Lista integrações conectadas e status (v2)" } };
      paths["/api/v2/indicators"] = { get: { summary: "Indicadores executivos do período (v2)" } };
      doc["paths"] = paths;
      const info = (doc["info"] ?? {}) as Record<string, unknown>;
      info["version"] = "2.0.0";
      doc["info"] = info;
      await logUsage(admin, key, req, path, 200);
      return withVersion(jsonResponse(req, { data: doc, error: null }), version);
    }

    if (path === "clients" && req.method === "GET") {
      if (!hasScope(key, "read") && !hasScope(key, "clients")) throw new ResponseError("Escopo insuficiente: read ou clients.", 403);
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));
      const cursor = url.searchParams.get("cursor");
      const search = (url.searchParams.get("search") ?? "").trim().slice(0, 80);
      let q = admin
        .from("cf_clients")
        .select("id, name, email, phone_sanitized, company_name, person_type, status, created_at")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(limit + 1);
      if (search) q = q.ilike("name", `%${search}%`);
      if (cursor) {
        const c = cursorDecode(cursor);
        if (!c) throw new ResponseError("Cursor inválido.", 400);
        q = q.lt("created_at", c.createdAt);
      }
      const { data, error } = await q;
      if (error) throw new ResponseError("Erro ao listar clientes.", 500);
      const rows = (data ?? []) as Array<Record<string, unknown>>;
      const hasMore = rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows;
      const last = items[items.length - 1];
      await logUsage(admin, key, req, path, 200);
      return withVersion(
        jsonResponse(req, {
          data: {
            items,
            next_cursor: hasMore && last ? cursorEncode(String(last["created_at"]), String(last["id"])) : null,
            has_more: hasMore,
          },
          error: null,
        }),
        version,
      );
    }

    if (path === "charges" && req.method === "GET") {
      if (!hasScope(key, "read") && !hasScope(key, "charges")) throw new ResponseError("Escopo insuficiente: read ou charges.", 403);
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));
      const status = url.searchParams.get("status") ?? "";
      const { from, to } = periodFromUrl(url);
      let q = admin
        .from("cf_charges")
        .select("id, charge_code, title, amount_cents, paid_amount_cents, due_date, status, paid_at, client_id, created_at")
        .eq("workspace_id", ws)
        .gte("due_date", from)
        .lte("due_date", to)
        .order("due_date", { ascending: false })
        .limit(limit);
      if (status) q = q.eq("status", status);
      const { data, error } = await q;
      if (error) throw new ResponseError("Erro ao listar cobranças.", 500);
      await logUsage(admin, key, req, path, 200);
      return withVersion(jsonResponse(req, { data: { items: data ?? [], period: { from, to } }, error: null }), version);
    }

    if (path === "bank-accounts" && req.method === "GET") {
      if (!hasScope(key, "read") && !hasScope(key, "finance")) throw new ResponseError("Escopo insuficiente: read ou finance.", 403);
      const { data, error } = await admin
        .from("cf_bank_accounts")
        .select("id, name, bank_name, bank_code, agency, account_number, account_type, initial_balance_cents, is_active, created_at")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: true })
        .limit(200);
      if (error) throw new ResponseError("Erro ao listar contas bancárias.", 500);
      await logUsage(admin, key, req, path, 200);
      return withVersion(jsonResponse(req, { data: data ?? [], error: null }), version);
    }

    if (path === "bank-movements" && req.method === "GET") {
      if (!hasScope(key, "read") && !hasScope(key, "finance")) throw new ResponseError("Escopo insuficiente: read ou finance.", 403);
      const { from, to } = periodFromUrl(url);
      const status = url.searchParams.get("status") ?? "";
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 100) || 100));
      let q = admin
        .from("cf_bank_movements")
        .select("id, bank_account_id, movement_date, amount_cents, direction, kind, description, document, status, matched_charge_id, match_confidence, match_reason")
        .eq("workspace_id", ws)
        .gte("movement_date", from)
        .lte("movement_date", to)
        .order("movement_date", { ascending: false })
        .limit(limit);
      if (status) q = q.eq("status", status);
      const { data, error } = await q;
      if (error) throw new ResponseError("Erro ao listar movimentações bancárias.", 500);
      await logUsage(admin, key, req, path, 200);
      return withVersion(jsonResponse(req, { data: { items: data ?? [], period: { from, to } }, error: null }), version);
    }

    if (path === "fiscal-documents" && req.method === "GET") {
      if (!hasScope(key, "read") && !hasScope(key, "finance")) throw new ResponseError("Escopo insuficiente: read ou finance.", 403);
      const { data, error } = await admin
        .from("cf_fiscal_documents")
        .select("id, charge_id, doc_type, provider, environment, status, amount_cents, number, series, protocol, pdf_url, xml_url, issued_at, created_at")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw new ResponseError("Erro ao listar documentos fiscais.", 500);
      await logUsage(admin, key, req, path, 200);
      return withVersion(jsonResponse(req, { data: data ?? [], error: null }), version);
    }

    if (path === "integrations" && req.method === "GET") {
      if (!hasScope(key, "read") && !hasScope(key, "webhooks")) throw new ResponseError("Escopo insuficiente: read ou webhooks.", 403);
      const { data, error } = await admin
        .from("cf_integration_connections")
        .select("id, provider, category, name, status, is_active, last_sync_at, last_error")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false });
      if (error) throw new ResponseError("Erro ao listar integrações.", 500);
      await logUsage(admin, key, req, path, 200);
      return withVersion(jsonResponse(req, { data: data ?? [], error: null }), version);
    }

    if (path === "indicators" && req.method === "GET") {
      if (!hasScope(key, "read") && !hasScope(key, "finance")) throw new ResponseError("Escopo insuficiente: read ou finance.", 403);
      const { from, to } = periodFromUrl(url);
      const [chargesRes, payablesRes, contractsRes] = await Promise.all([
        admin
          .from("cf_charges")
          .select("amount_cents, paid_amount_cents, due_date, status")
          .eq("workspace_id", ws)
          .gte("due_date", from)
          .lte("due_date", to)
          .limit(5000),
        admin
          .from("cf_payables")
          .select("amount_cents, status")
          .eq("workspace_id", ws)
          .gte("due_date", from)
          .lte("due_date", to)
          .limit(5000),
        admin.from("cf_contracts").select("amount_cents, periodicity, status").eq("workspace_id", ws).limit(2000),
      ]);
      const charges = (chargesRes.data ?? []) as Array<Record<string, unknown>>;
      const payables = (payablesRes.data ?? []) as Array<Record<string, unknown>>;
      const contracts = (contractsRes.data ?? []) as Array<Record<string, unknown>>;
      const today = new Date().toISOString().slice(0, 10);
      let billed = 0;
      let received = 0;
      let overdue = 0;
      let paidCount = 0;
      let count = 0;
      for (const c of charges) {
        if (c["status"] === "cancelled") continue;
        count += 1;
        const amount = Number(c["amount_cents"] ?? 0);
        const paid = Number(c["paid_amount_cents"] ?? 0);
        billed += amount;
        received += paid;
        if (c["status"] === "paid") paidCount += 1;
        const open = Math.max(0, amount - paid);
        if (open > 0 && String(c["due_date"] ?? "") < today) overdue += open;
      }
      const expenses = payables.filter((p) => p["status"] !== "cancelled").reduce((s, p) => s + Number(p["amount_cents"] ?? 0), 0);
      const periodMonths: Record<string, number> = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 };
      const mrr = contracts
        .filter((c) => c["status"] === "active")
        .reduce((s, c) => s + Math.round(Number(c["amount_cents"] ?? 0) / (periodMonths[String(c["periodicity"] ?? "monthly")] ?? 1)), 0);
      await logUsage(admin, key, req, path, 200);
      return withVersion(
        jsonResponse(req, {
          data: {
            period: { from, to },
            billed_cents: billed,
            received_cents: received,
            overdue_cents: overdue,
            expenses_cents: expenses,
            operational_result_cents: received - expenses,
            mrr_cents: mrr,
            arr_cents: mrr * 12,
            ticket_cents: paidCount > 0 ? Math.round(received / paidCount) : 0,
            delinquency_rate_pct: billed > 0 ? Number(((overdue / billed) * 100).toFixed(2)) : 0,
            conversion_rate_pct: count > 0 ? Number(((paidCount / count) * 100).toFixed(2)) : 0,
          },
          error: null,
        }),
        version,
      );
    }

    await logUsage(admin, key, req, path, 404);
    return withVersion(jsonResponse(req, { data: null, error: "Endpoint não encontrado na API v2." }, 404), version);
  } catch (err) {
    if (admin && key) {
      const status = err instanceof ResponseError ? err.status : 500;
      await logUsage(admin, key, req, path, status).catch(() => undefined);
    }
    if (err instanceof ResponseError) {
      return withVersion(jsonResponse(req, { data: null, error: err.message }, err.status), "v2");
    }
    const { sanitizeErrorText } = await import("./health-utils");
    return withVersion(
      jsonResponse(req, { data: null, error: sanitizeErrorText(err instanceof Error ? err.message : "Erro interno na API.") }, 500),
      "v2",
    );
  }
}

export async function handleV2Request(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;
  return handleV2Inner(req);
}
