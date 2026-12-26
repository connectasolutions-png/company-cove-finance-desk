import { handleCorsPreflight, jsonResponse } from "./cors.server";
import { encryptSecret, maskLast4, sha256Hex } from "./crypto.server";
import {
  assertAdminRole,
  DEFAULT_WORKFLOW_EDGES,
  DEFAULT_WORKFLOW_NODES,
  requireAuthContext,
  ResponseError,
} from "./supabase.server";
import { isValidCpf, maskCpfDisplay, sanitizePhoneNumber } from "./validators.server";
import { assertWithinLimit } from "./plan-limits.server";

const ALLOWED_OPENAI_MODELS = new Set(["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"]);
const ALLOWED_LEAD_STAGES = new Set([
  "novo",
  "contato",
  "proposta",
  "negociacao",
  "ganho",
  "perdido",
]);
const ALLOWED_CHARGE_STATUS = new Set(["pending", "paid", "overdue", "cancelled", "refunded"]);

function generateChargeCode(): string {
  return `CF-${Math.floor(10000 + Math.random() * 89999)}`;
}

function parsePagination(url: URL): {
  enabled: boolean;
  page: number;
  limit: number;
  from: number;
  to: number;
} {
  const hasPage = url.searchParams.has("page");
  const hasLimit = url.searchParams.has("limit");
  if (!hasPage && !hasLimit) {
    return { enabled: false, page: 1, limit: 0, from: 0, to: 0 };
  }
  const page = Math.max(1, Math.floor(Number(url.searchParams.get("page") ?? 1)) || 1);
  const rawLimit = Math.floor(Number(url.searchParams.get("limit") ?? 10)) || 10;
  const limit = Math.min(100, Math.max(1, rawLimit));
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  return { enabled: true, page, limit, from, to };
}

function sanitizeSearchFilter(raw: string): string {
  return raw
    .trim()
    .replace(/[,%()]/g, " ")
    .slice(0, 80);
}

function buildPaginatedPayload<T>(items: T[], total: number, page: number, limit: number) {
  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

function sanitizeClientOut(
  row: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!row || typeof row !== "object") return null;
  const { cpf_ciphertext, cpf_digits_hash, cnpj_ciphertext, cnpj_digits_hash, ...rest } = row;
  void cpf_digits_hash;
  void cnpj_digits_hash;
  return {
    ...rest,
    has_cpf: Boolean(cpf_ciphertext),
    has_cnpj: Boolean(cnpj_ciphertext),
  };
}

function sanitizeChargeOut(row: Record<string, unknown>): Record<string, unknown> {
  const client = row.cf_clients as Record<string, unknown> | null | undefined;
  return {
    ...row,
    cf_clients: client ? sanitizeClientOut(client) : null,
  };
}

export async function handleRequest(req: Request): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const { auth, admin } = await requireAuthContext(req);

    // Rate limiting por usuário autenticado (proteção contra abuso e rajadas de requisições).
    // Etapa 69 — contador persistente no banco (compartilhado entre instâncias) e limite por plano.
    const {
      checkRateLimitPersistent,
      rateLimitKey,
      rateLimitHeaders,
      resolveWorkspacePlanSlug,
      planRateLimit,
    } = await import("./rate-limit.server");
    const planSlug = await resolveWorkspacePlanSlug(admin, auth.workspaceId);
    const rl = await checkRateLimitPersistent(admin, rateLimitKey(req, "cf-api", auth.userId), {
      limit: planRateLimit(planSlug),
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      const limited = jsonResponse(
        req,
        {
          data: null,
          error: `Muitas requisições em pouco tempo. Aguarde ${rl.retryAfterSeconds}s e tente novamente.`,
        },
        429,
      );
      for (const [k, v] of Object.entries(rateLimitHeaders(rl))) limited.headers.set(k, v);
      return limited;
    }

    const url = new URL(req.url);
    const resource = url.searchParams.get("resource") ?? "";
    const id = url.searchParams.get("id") ?? "";
    const action = url.searchParams.get("action") ?? "";

    // =========================================================================
    // PERMISSÕES DO PERFIL (equipe) — consulta leve usada pela interface
    // =========================================================================
    if (resource === "me" && req.method === "GET") {
      const { loadMemberAccess } = await import("./access.server");
      const access = await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role);
      // Etapa 33 — recursos efetivos da empresa (plano + liberações + permissões do usuário).
      const { loadWorkspaceFeatureContext, publicFeatureMap } = await import(
        "./feature-access.server"
      );
      const featureCtx = await loadWorkspaceFeatureContext(admin, auth.workspaceId, auth.userId);
      return jsonResponse(req, {
        data: {
          ...access,
          features: publicFeatureMap(featureCtx),
          feature_details: featureCtx.features,
          plan_slug: featureCtx.planSlug,
          plan_name: featureCtx.planName,
          suspended: featureCtx.suspended,
        },
        error: null,
      });
    }

    // =========================================================================
    // Etapa 33 — autorização centralizada de recursos por endpoint da API interna.
    // =========================================================================
    const RESOURCE_FEATURES: Record<string, string[]> = {
      dashboard: ["fin_dashboard"],
      clients: ["fin_clients"],
      charges: ["fin_charges"],
      transactions: ["fin_receipts"],
      leads: ["fin_clients"],
      appointments: ["fin_clients"],
      "ai-config": ["int_ai"],
      knowledge: ["int_ai"],
      workflow: ["col_dunning"],
      messages: ["int_whatsapp"],
    };
    const requiredFeatures = RESOURCE_FEATURES[resource];
    if (requiredFeatures) {
      const { assertAnyFeature } = await import("./feature-access.server");
      await assertAnyFeature(admin, auth.workspaceId, requiredFeatures, auth.userId);
    }

    // =========================================================================
    // Etapa 46 — permissão individual de leitura (perfil do funcionário).
    // O frontend não é autorização: toda leitura também passa por assertCan.
    // =========================================================================
    const RESOURCE_MODULES: Record<string, string> = {
      dashboard: "dashboard",
      clients: "clients",
      charges: "charges",
      transactions: "finance",
      leads: "clients",
      appointments: "clients",
      messages: "ai",
      knowledge: "ai",
      "ai-config": "ai",
      workflow: "ai",
    };
    const moduleKey = RESOURCE_MODULES[resource];
    if (moduleKey && (req.method === "GET" || (resource === "clients" && action === "search"))) {
      const { assertCan, loadMemberAccess } = await import("./access.server");
      const access = await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role);
      assertCan(access, moduleKey as Parameters<typeof assertCan>[1], "view");
    }

    // =========================================================================
    // DASHBOARD SUMMARY
    // =========================================================================
    if (resource === "dashboard" && req.method === "GET") {
      type SafeRows = { data: Array<Record<string, unknown>> };
      const safe = (p: PromiseLike<unknown>): Promise<SafeRows> =>
        Promise.resolve(p)
          .then((res) => res as SafeRows)
          .catch((err) => {
            console.error("[cf-api] falha em consulta do dashboard:", err);
            return { data: [] as Array<Record<string, unknown>> };
          });
      const [clientsRes, chargesRes, txRes, leadsRes, apptsRes, msgsRes, contractsRes, scheduledRes, paymentsRes] = await Promise.all([
        safe(
          admin
            .from("cf_clients")
            .select("id, name, email, phone_sanitized, company_name, status, created_at")
            .eq("workspace_id", auth.workspaceId),
        ),
        safe(
          admin
            .from("cf_charges")
            .select(
              "*, cf_clients(id, name, email, phone_sanitized, cpf_masked, cpf_ciphertext, company_name)",
            )
            .eq("workspace_id", auth.workspaceId)
            .order("due_date", { ascending: false })
            .limit(500),
        ),
        safe(
          admin
            .from("cf_transactions")
            .select("*")
            .eq("workspace_id", auth.workspaceId)
            .order("occurred_at", { ascending: false })
            .limit(500),
        ),
        safe(
          admin
            .from("cf_leads")
            .select("id, stage, estimated_value_cents")
            .eq("workspace_id", auth.workspaceId),
        ),
        safe(
          admin
            .from("cf_appointments")
            .select("*, cf_leads(name), cf_clients(name)")
            .eq("workspace_id", auth.workspaceId)
            .eq("status", "agendado")
            .order("scheduled_at", { ascending: true })
            .limit(8),
        ),
        safe(
          admin
            .from("cf_messages")
            .select("id, status, event_type, created_at, error_detail, client_id, charge_id, phone_sanitized, message")
            .eq("workspace_id", auth.workspaceId)
            .order("created_at", { ascending: false })
            .limit(200),
        ),
        safe(
          admin
            .from("cf_contracts")
            .select("id, status, amount_cents, next_billing_date, name, client_id")
            .eq("workspace_id", auth.workspaceId),
        ),
        safe(
          admin
            .from("cf_scheduled_messages")
            .select("id, status, scheduled_for, template_key, charge_id, cf_charges(charge_code, title, due_date, cf_clients(name))")
            .eq("workspace_id", auth.workspaceId)
            .order("scheduled_for", { ascending: true })
            .limit(120),
        ),
        safe(
          admin
            .from("cf_charge_payments")
            .select("id, charge_id, amount_cents, paid_at, method, source, status, created_at, cf_charges(charge_code, title, cf_clients(name))")
            .eq("workspace_id", auth.workspaceId)
            .order("created_at", { ascending: false })
            .limit(80),
        ),
      ]);

      return jsonResponse(req, {
        data: {
          clients: clientsRes.data ?? [],
          charges: (chargesRes.data ?? []).map((ch) =>
            sanitizeChargeOut(ch as Record<string, unknown>),
          ),
          transactions: txRes.data ?? [],
          leads: leadsRes.data ?? [],
          appointments: apptsRes.data ?? [],
          messages: msgsRes.data ?? [],
          contracts: contractsRes.data ?? [],
          scheduled_messages: scheduledRes.data ?? [],
          payments: paymentsRes.data ?? [],
        },
        error: null,
      });
    }

    // =========================================================================
    // CLIENTS CRUD
    // =========================================================================
    if (resource === "clients") {
      if (req.method === "GET" || (req.method === "POST" && action === "search")) {
        const pag = parsePagination(url);
        const statusParam = url.searchParams.get("status") ?? "";
        const searchBody = req.method === "POST" ? await req.json().catch(() => ({})) : {};
        const searchParam = sanitizeSearchFilter(String(searchBody.search ?? ""));

        let query = admin
          .from("cf_clients")
          .select("*", pag.enabled ? { count: "exact" } : undefined)
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false });

        if (
          statusParam &&
          statusParam !== "all" &&
          ["active", "inactive", "delinquent"].includes(statusParam)
        ) {
          query = query.eq("status", statusParam);
        }
        if (searchParam) {
          query = query.or(
            `name.ilike.%${searchParam}%,email.ilike.%${searchParam}%,company_name.ilike.%${searchParam}%,phone_sanitized.ilike.%${searchParam}%`,
          );
        }
        if (pag.enabled) {
          query = query.range(pag.from, pag.to);
        }

        const { data, count, error } = await query;
        if (error) return jsonResponse(req, { data: null, error: "Erro ao listar clientes." }, 500);
        const items = (data ?? []).map((row) => sanitizeClientOut(row as Record<string, unknown>));
        return jsonResponse(req, {
          data: pag.enabled
            ? buildPaginatedPayload(items, count ?? items.length, pag.page, pag.limit)
            : items,
          error: null,
        });
      }

      if (req.method === "POST") {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "clients",
          "create",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const name = String(body.name ?? "")
          .trim()
          .slice(0, 120);
        if (name.length < 2) {
          return jsonResponse(
            req,
            { data: null, error: "Informe o nome completo do cliente." },
            400,
          );
        }
        const phoneCheck = sanitizePhoneNumber(String(body.phone_raw ?? body.phone ?? ""));
        if (!phoneCheck.valid || !phoneCheck.sanitized) {
          return jsonResponse(
            req,
            { data: null, error: phoneCheck.error || "WhatsApp inválido." },
            400,
          );
        }

        const rawCpf = String(body.cpf ?? "").replace(/\D/g, "");
        let cpfMasked = "";
        let cpfHash: string | null = null;
        let cpfCiphertext: string | null = null;
        if (rawCpf.length > 0) {
          if (!isValidCpf(rawCpf)) {
            return jsonResponse(req, { data: null, error: "CPF informado é inválido." }, 400);
          }
          cpfMasked = maskCpfDisplay(rawCpf);
          cpfHash = await sha256Hex(`${auth.workspaceId}:${rawCpf}`);
          cpfCiphertext = await encryptSecret(rawCpf, "client_cpf");
        }

        const tags = Array.isArray(body.tags)
          ? body.tags
              .map((t) => String(t).trim().slice(0, 32))
              .filter(Boolean)
              .slice(0, 8)
          : [];

        // Limite de clientes do plano (backend)
        {
          const { data: existingClient } = await admin
            .from("cf_clients")
            .select("id")
            .eq("workspace_id", auth.workspaceId)
            .eq("phone_sanitized", phoneCheck.sanitized)
            .maybeSingle();
          if (!existingClient) await assertWithinLimit(admin, auth.workspaceId, "clients", 1);
        }

        const personType = String(body.person_type ?? "pf") === "pj" ? "pj" : "pf";
        const rawCnpj = String(body.cnpj ?? "").replace(/\D/g, "");
        let cnpjMasked = "";
        let cnpjHash: string | null = null;
        let cnpjCiphertext: string | null = null;
        if (rawCnpj.length > 0) {
          if (rawCnpj.length !== 14) {
            return jsonResponse(req, { data: null, error: "CNPJ deve conter 14 dígitos." }, 400);
          }
          // Etapa 20 — validação de dígitos verificadores do CNPJ.
          const { isValidCnpj } = await import("@/utils/validators");
          if (!isValidCnpj(rawCnpj)) {
            return jsonResponse(req, { data: null, error: "CNPJ informado é inválido." }, 400);
          }
          cnpjMasked = `${rawCnpj.slice(0, 2)}.${rawCnpj.slice(2, 5)}.${rawCnpj.slice(5, 8)}/${rawCnpj.slice(8, 12)}-${rawCnpj.slice(12)}`;
          cnpjHash = await sha256Hex(`${auth.workspaceId}:cnpj:${rawCnpj}`);
          cnpjCiphertext = await encryptSecret(rawCnpj, "client_cnpj");
          // Etapa 20 — impede cadastro duplicado do mesmo CNPJ na empresa.
          const { data: dupCnpj } = await admin
            .from("cf_clients")
            .select("id")
            .eq("workspace_id", auth.workspaceId)
            .eq("cnpj_digits_hash", cnpjHash)
            .maybeSingle();
          if (dupCnpj) {
            return jsonResponse(
              req,
              { data: null, error: "Já existe um cliente cadastrado com este CNPJ." },
              409,
            );
          }
        }

        const upsertPayload: Record<string, unknown> = {
          workspace_id: auth.workspaceId,
          person_type: personType,
          state: String(body.state ?? "").trim().slice(0, 2).toUpperCase(),
          postal_code: String(body.postal_code ?? "").trim().slice(0, 12),
          neighborhood: String(body.neighborhood ?? "").trim().slice(0, 80),
          complement: String(body.complement ?? "").trim().slice(0, 80),
          name,
          email: String(body.email ?? "")
            .trim()
            .slice(0, 140),
          phone_raw: String(body.phone_raw ?? body.phone ?? "")
            .trim()
            .slice(0, 32),
          phone_sanitized: phoneCheck.sanitized,
          company_name: String(body.company_name ?? "")
            .trim()
            .slice(0, 120),
          address: String(body.address ?? "")
            .trim()
            .slice(0, 200),
          city: String(body.city ?? "")
            .trim()
            .slice(0, 80),
          notes: String(body.notes ?? "")
            .trim()
            .slice(0, 600),
          tags,
          avatar_url: String(body.avatar_url ?? "")
            .trim()
            .slice(0, 500),
          document_url: String(body.document_url ?? "")
            .trim()
            .slice(0, 500),
          status: ["active", "inactive", "delinquent"].includes(String(body.status))
            ? String(body.status)
            : "active",
          updated_at: new Date().toISOString(),
        };
        if (rawCpf.length > 0) {
          upsertPayload.cpf_masked = cpfMasked;
          upsertPayload.cpf_digits_hash = cpfHash;
          upsertPayload.cpf_ciphertext = cpfCiphertext;
        }
        if (rawCnpj.length > 0) {
          upsertPayload.cnpj_masked = cnpjMasked;
          upsertPayload.cnpj_digits_hash = cnpjHash;
          upsertPayload.cnpj_ciphertext = cnpjCiphertext;
        }

        const { data, error } = await admin
          .from("cf_clients")
          .upsert(upsertPayload, { onConflict: "workspace_id,phone_sanitized" })
          .select("*")
          .single();

        if (error || !data) {
          return jsonResponse(
            req,
            { data: null, error: "Não foi possível salvar o cliente." },
            500,
          );
        }
        // Etapa 35 — histórico de atividades (autor, data, ação e entidade).
        {
          const { recordActivity } = await import("./advanced/activity.server");
          await recordActivity(admin, {
            workspaceId: auth.workspaceId,
            actorUserId: auth.userId,
            actorName: auth.displayName,
            actorEmail: auth.email,
            action: "client_created",
            entityType: "client",
            entityId: String((data as Record<string, unknown>)["id"] ?? ""),
            entityLabel: name,
            summary: `Cliente ${name} cadastrado.`,
          });
        }
        // Etapa 60 — evento de saída: cliente cadastrado (webhooks assinados + integrações conectadas).
        try {
          const clientId = String((data as Record<string, unknown>)["id"] ?? "");
          const payload = { id: clientId, client_id: clientId, name, email: String(body.email ?? "") };
          const { dispatchWorkspaceWebhook } = await import("./advanced/webhooks.server");
          await dispatchWorkspaceWebhook({
            admin,
            workspaceId: auth.workspaceId,
            event: "client.created",
            dedupeKey: `client.created:${clientId}`,
            data: payload,
          });
          const { dispatchIntegrationEvent } = await import("./advanced/integrations/dispatch.server");
          await dispatchIntegrationEvent(admin, auth.workspaceId, "client.created", payload);
        } catch {
          // falha de webhook nunca bloqueia o cadastro
        }
        return jsonResponse(
          req,
          { data: sanitizeClientOut(data as Record<string, unknown>), error: null },
          201,
        );
      }

      if (req.method === "PATCH" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "clients",
          "edit",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (typeof body.name === "string" && body.name.trim().length >= 2)
          patch.name = body.name.trim().slice(0, 120);
        if (typeof body.email === "string") patch.email = body.email.trim().slice(0, 140);
        if (typeof body.company_name === "string")
          patch.company_name = body.company_name.trim().slice(0, 120);
        if (typeof body.address === "string") patch.address = body.address.trim().slice(0, 200);
        if (typeof body.city === "string") patch.city = body.city.trim().slice(0, 80);
        if (typeof body.state === "string") patch.state = body.state.trim().slice(0, 2).toUpperCase();
        if (typeof body.postal_code === "string") patch.postal_code = body.postal_code.trim().slice(0, 12);
        if (typeof body.neighborhood === "string")
          patch.neighborhood = body.neighborhood.trim().slice(0, 80);
        if (typeof body.complement === "string") patch.complement = body.complement.trim().slice(0, 80);
        if (body.person_type === "pf" || body.person_type === "pj") patch.person_type = body.person_type;
        if (typeof body.cnpj === "string" && body.cnpj.replace(/\D/g, "").length > 0) {
          const digits = body.cnpj.replace(/\D/g, "");
          if (digits.length !== 14) {
            return jsonResponse(req, { data: null, error: "CNPJ deve conter 14 dígitos." }, 400);
          }
          const { isValidCnpj } = await import("@/utils/validators");
          if (!isValidCnpj(digits)) {
            return jsonResponse(req, { data: null, error: "CNPJ informado é inválido." }, 400);
          }
          const cnpjHashPatch = await sha256Hex(`${auth.workspaceId}:cnpj:${digits}`);
          const { data: dupCnpjPatch } = await admin
            .from("cf_clients")
            .select("id")
            .eq("workspace_id", auth.workspaceId)
            .eq("cnpj_digits_hash", cnpjHashPatch)
            .neq("id", id)
            .maybeSingle();
          if (dupCnpjPatch) {
            return jsonResponse(
              req,
              { data: null, error: "Já existe outro cliente cadastrado com este CNPJ." },
              409,
            );
          }
          patch.cnpj_masked = `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
          patch.cnpj_digits_hash = cnpjHashPatch;
          patch.cnpj_ciphertext = await encryptSecret(digits, "client_cnpj");
        }
        if (typeof body.notes === "string") patch.notes = body.notes.trim().slice(0, 600);
        if (typeof body.avatar_url === "string")
          patch.avatar_url = body.avatar_url.trim().slice(0, 500);
        if (typeof body.document_url === "string")
          patch.document_url = body.document_url.trim().slice(0, 500);
        if (Array.isArray(body.tags)) {
          patch.tags = body.tags
            .map((t) => String(t).trim().slice(0, 32))
            .filter(Boolean)
            .slice(0, 8);
        }
        if (["active", "inactive", "delinquent"].includes(String(body.status))) {
          patch.status = String(body.status);
        }
        if (body.phone_raw || body.phone) {
          const check = sanitizePhoneNumber(String(body.phone_raw ?? body.phone));
          if (!check.valid || !check.sanitized) {
            return jsonResponse(
              req,
              { data: null, error: check.error || "WhatsApp inválido." },
              400,
            );
          }
          patch.phone_raw = String(body.phone_raw ?? body.phone)
            .trim()
            .slice(0, 32);
          patch.phone_sanitized = check.sanitized;
        }
        if (typeof body.cpf === "string" && body.cpf.replace(/\D/g, "").length > 0) {
          const digits = body.cpf.replace(/\D/g, "");
          if (!isValidCpf(digits)) {
            return jsonResponse(req, { data: null, error: "CPF informado é inválido." }, 400);
          }
          patch.cpf_masked = maskCpfDisplay(digits);
          patch.cpf_digits_hash = await sha256Hex(`${auth.workspaceId}:${digits}`);
          patch.cpf_ciphertext = await encryptSecret(digits, "client_cpf");
        }

        const { data, error } = await admin
          .from("cf_clients")
          .update(patch)
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .select("*")
          .single();

        if (error || !data)
          return jsonResponse(req, { data: null, error: "Cliente não encontrado." }, 404);
        {
          const { recordActivity } = await import("./advanced/activity.server");
          await recordActivity(admin, {
            workspaceId: auth.workspaceId,
            actorUserId: auth.userId,
            actorName: auth.displayName,
            actorEmail: auth.email,
            action: "client_updated",
            entityType: "client",
            entityId: id,
            entityLabel: String((data as Record<string, unknown>)["name"] ?? ""),
            summary: `Cadastro do cliente ${String((data as Record<string, unknown>)["name"] ?? "")} atualizado.`,
            metadata: { fields: Object.keys(patch).filter((k) => k !== "updated_at") },
          });
        }
        return jsonResponse(req, {
          data: sanitizeClientOut(data as Record<string, unknown>),
          error: null,
        });
      }

      if (req.method === "DELETE" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "clients",
          "delete",
        );
        // Etapa 23 — integridade financeira: cliente com histórico financeiro não é excluído.
        const [{ count: clientCharges }, { count: clientTx }] = await Promise.all([
          admin
            .from("cf_charges")
            .select("id", { count: "exact", head: true })
            .eq("workspace_id", auth.workspaceId)
            .eq("client_id", id),
          admin
            .from("cf_transactions")
            .select("id", { count: "exact", head: true })
            .eq("workspace_id", auth.workspaceId)
            .eq("client_id", id),
        ]);
        if ((clientCharges ?? 0) > 0 || (clientTx ?? 0) > 0) {
          return jsonResponse(
            req,
            {
              data: null,
              error:
                "Este cliente possui cobranças ou lançamentos financeiros e não pode ser excluído. Cancele as cobranças em aberto ou mantenha o histórico.",
            },
            409,
          );
        }
        const { error } = await admin
          .from("cf_clients")
          .delete()
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId);
        if (error) return jsonResponse(req, { data: null, error: "Erro ao excluir cliente." }, 500);
        {
          const { recordActivity } = await import("./advanced/activity.server");
          await recordActivity(admin, {
            workspaceId: auth.workspaceId,
            actorUserId: auth.userId,
            actorName: auth.displayName,
            actorEmail: auth.email,
            action: "client_deleted",
            entityType: "client",
            entityId: id,
            summary: "Cliente excluído.",
          });
        }
        return jsonResponse(req, { data: { deleted: true }, error: null });
      }
    }

    // =========================================================================
    // CHARGES CRUD
    // =========================================================================
    if (resource === "charges") {
      if (req.method === "GET") {
        const pag = parsePagination(url);
        const statusParam = url.searchParams.get("status") ?? "";
        const searchParam = sanitizeSearchFilter(url.searchParams.get("search") ?? "");
        const todayIso = new Date().toISOString().slice(0, 10);

        let query = admin
          .from("cf_charges")
          .select(
            "*, cf_clients(id, name, email, phone_sanitized, cpf_masked, cpf_ciphertext, company_name)",
            pag.enabled ? { count: "exact" } : undefined,
          )
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false });

        if (statusParam === "paid") {
          query = query.eq("status", "paid");
        } else if (statusParam === "overdue") {
          query = query.or(`status.eq.overdue,and(status.eq.pending,due_date.lt.${todayIso})`);
        } else if (statusParam === "pending") {
          query = query.eq("status", "pending").gte("due_date", todayIso);
        } else if (statusParam && statusParam !== "all" && ALLOWED_CHARGE_STATUS.has(statusParam)) {
          query = query.eq("status", statusParam);
        }

        if (searchParam) {
          query = query.or(`title.ilike.%${searchParam}%,charge_code.ilike.%${searchParam}%`);
        }
        if (pag.enabled) {
          query = query.range(pag.from, pag.to);
        }

        const { data, count, error } = await query;
        if (error)
          return jsonResponse(req, { data: null, error: "Erro ao listar cobranças." }, 500);
        const items = (data ?? []).map((ch) => sanitizeChargeOut(ch as Record<string, unknown>));
        return jsonResponse(req, {
          data: pag.enabled
            ? buildPaginatedPayload(items, count ?? items.length, pag.page, pag.limit)
            : items,
          error: null,
        });
      }

      if (req.method === "POST") {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "charges",
          "create",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const clientId = String(body.client_id ?? "").trim();
        const title = String(body.title ?? "")
          .trim()
          .slice(0, 140);
        const amountCents = Math.round(Number(body.amount_cents ?? 0));
        const dueDate = String(body.due_date ?? "").slice(0, 10);
        const installments = Math.min(
          24,
          Math.max(1, Math.round(Number(body.installment_total ?? 1))),
        );

        if (
          !clientId ||
          title.length < 2 ||
          !Number.isFinite(amountCents) ||
          amountCents < 100 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)
        ) {
          return jsonResponse(
            req,
            {
              data: null,
              error:
                "Informe cliente, descrição, valor mínimo de R$ 1,00 e data de vencimento válida.",
            },
            400,
          );
        }

        const { data: client } = await admin
          .from("cf_clients")
          .select("id, total_billed_cents")
          .eq("id", clientId)
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();

        if (!client) {
          return jsonResponse(
            req,
            { data: null, error: "Cliente não pertence a este workspace." },
            404,
          );
        }

        // Limite de cobranças do plano (backend)
        await assertWithinLimit(admin, auth.workspaceId, "charges", installments);

        const createdCharges: Record<string, unknown>[] = [];
        const baseDate = new Date(`${dueDate}T12:00:00Z`);

        for (let idx = 0; idx < installments; idx++) {
          const d = new Date(baseDate.getTime());
          d.setUTCMonth(d.getUTCMonth() + idx);
          const isoDue = d.toISOString().slice(0, 10);
          const code = generateChargeCode();

          const { data: charge, error } = await admin
            .from("cf_charges")
            .insert({
              workspace_id: auth.workspaceId,
              client_id: clientId,
              charge_code: code,
              title: installments > 1 ? `${title} (${idx + 1}/${installments})` : title,
              description: String(body.description ?? "")
                .trim()
                .slice(0, 400),
              amount_cents: amountCents,
              due_date: isoDue,
              status: "pending",
              payment_method: ["pix", "boleto", "cartao", "dinheiro"].includes(
                String(body.payment_method),
              )
                ? String(body.payment_method)
                : "pix",
              installment_number: idx + 1,
              installment_total: installments,
              contract_id: body.contract_id ? String(body.contract_id) : null,
              auto_send_whatsapp: body.auto_send_whatsapp !== false,
              attachment_url: String(body.attachment_url ?? "")
                .trim()
                .slice(0, 500),
              notes: String(body.notes ?? "")
                .trim()
                .slice(0, 400),
            })
            .select(
              "*, cf_clients(id, name, email, phone_sanitized, cpf_masked, cpf_ciphertext, company_name)",
            )
            .single();

          if (!error && charge) {
            createdCharges.push(sanitizeChargeOut(charge as Record<string, unknown>));
            const { rescheduleChargeMessages } = await import("./collection.server");
            await rescheduleChargeMessages(admin, auth.workspaceId, String(charge.id)).catch(
              () => undefined,
            );
          }
        }

        await admin
          .from("cf_clients")
          .update({
            total_billed_cents:
              Number(client.total_billed_cents ?? 0) + amountCents * createdCharges.length,
            updated_at: new Date().toISOString(),
          })
          .eq("id", clientId)
          .eq("workspace_id", auth.workspaceId);

        // Etapa 35 — histórico de atividades.
        {
          const { recordActivity } = await import("./advanced/activity.server");
          const first = createdCharges[0] as Record<string, unknown> | undefined;
          await recordActivity(admin, {
            workspaceId: auth.workspaceId,
            actorUserId: auth.userId,
            actorName: auth.displayName,
            actorEmail: auth.email,
            action: "charge_created",
            entityType: "charge",
            entityId: String(first?.["id"] ?? ""),
            entityLabel: String(first?.["charge_code"] ?? title),
            summary:
              installments > 1
                ? `${installments} cobranças criadas para ${title}.`
                : `Cobrança ${title} criada.`,
            metadata: { installments, amount_cents: amountCents },
          });
        }

        return jsonResponse(
          req,
          { data: installments === 1 ? createdCharges[0] : createdCharges, error: null },
          201,
        );
      }

      if (req.method === "PATCH" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "charges",
          "edit",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const nextStatus = String(body.status ?? "");
        if (nextStatus === "paid") {
          const { data: existing } = await admin
            .from("cf_charges")
            .select("id, amount_cents")
            .eq("id", id)
            .eq("workspace_id", auth.workspaceId)
            .maybeSingle();
          if (!existing)
            return jsonResponse(req, { data: null, error: "Cobrança não encontrada." }, 404);

          const { data: synced, error } = await admin.rpc("cf_apply_mp_payment_status", {
            p_charge_id: id,
            p_next_status: "paid",
            p_mp_status: "manual_approved",
            p_mp_status_detail: "Baixa manual pelo operador",
            p_mp_payment_id: null,
            p_amount_cents: existing.amount_cents,
            p_source: "manual_panel",
          });
          if (error || !synced) {
            return jsonResponse(req, { data: null, error: "Erro ao dar baixa na cobrança." }, 500);
          }
          const { cancelPendingMessages } = await import("./collection.server");
          await cancelPendingMessages(admin, auth.workspaceId, id).catch(() => undefined);
          {
            const { recordActivity } = await import("./advanced/activity.server");
            await recordActivity(admin, {
              workspaceId: auth.workspaceId,
              actorUserId: auth.userId,
              actorName: auth.displayName,
              actorEmail: auth.email,
              action: "payment_confirmed",
              entityType: "charge",
              entityId: id,
              summary: "Pagamento confirmado manualmente pelo operador.",
            });
          }
          return jsonResponse(req, { data: synced, error: null });
        }

        // Etapa 23 — estorno só pelo Mercado Pago; cancelamento não se aplica a cobrança paga.
        if (nextStatus === "refunded") {
          return jsonResponse(
            req,
            {
              data: null,
              error: "Estorno deve ser realizado pelo Mercado Pago para manter a conciliação correta.",
            },
            400,
          );
        }
        if (nextStatus === "cancelled") {
          const { data: currentCharge } = await admin
            .from("cf_charges")
            .select("status, paid_amount_cents")
            .eq("id", id)
            .eq("workspace_id", auth.workspaceId)
            .maybeSingle();
          if (
            currentCharge &&
            (String(currentCharge.status) === "paid" ||
              Number(currentCharge.paid_amount_cents ?? 0) > 0)
          ) {
            return jsonResponse(
              req,
              { data: null, error: "Cobrança com pagamento registrado não pode ser cancelada." },
              409,
            );
          }
        }

        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (ALLOWED_CHARGE_STATUS.has(nextStatus)) patch.status = nextStatus;
        if (typeof body.title === "string" && body.title.trim().length >= 2)
          patch.title = body.title.trim().slice(0, 140);
        if (typeof body.due_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.due_date))
          patch.due_date = body.due_date;
        if (typeof body.notes === "string") patch.notes = body.notes.trim().slice(0, 400);

        const { data, error } = await admin
          .from("cf_charges")
          .update(patch)
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .select(
            "*, cf_clients(id, name, email, phone_sanitized, cpf_masked, cpf_ciphertext, company_name)",
          )
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Cobrança não encontrada." }, 404);
        if (patch.due_date || patch.status === "cancelled") {
          const { rescheduleChargeMessages, cancelPendingMessages } = await import(
            "./collection.server"
          );
          if (patch.status === "cancelled") {
            await cancelPendingMessages(admin, auth.workspaceId, id).catch(() => undefined);
          } else {
            await rescheduleChargeMessages(admin, auth.workspaceId, id).catch(() => undefined);
          }
        }
        {
          const { recordActivity } = await import("./advanced/activity.server");
          const row = data as Record<string, unknown>;
          await recordActivity(admin, {
            workspaceId: auth.workspaceId,
            actorUserId: auth.userId,
            actorName: auth.displayName,
            actorEmail: auth.email,
            action: patch.status === "cancelled" ? "charge_cancelled" : "charge_updated",
            entityType: "charge",
            entityId: id,
            entityLabel: String(row["charge_code"] ?? ""),
            summary:
              patch.status === "cancelled"
                ? `Cobrança ${String(row["charge_code"] ?? "")} cancelada.`
                : `Cobrança ${String(row["charge_code"] ?? "")} alterada.`,
            metadata: { fields: Object.keys(patch).filter((k) => k !== "updated_at") },
          });
        }
        return jsonResponse(req, {
          data: sanitizeChargeOut(data as Record<string, unknown>),
          error: null,
        });
      }

      if (req.method === "DELETE" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "charges",
          "delete",
        );
        // Etapa 23 — cobrança com pagamento registrado não pode ser excluída (preserva histórico).
        const { data: existingCharge } = await admin
          .from("cf_charges")
          .select("id, status, paid_amount_cents")
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();
        if (!existingCharge)
          return jsonResponse(req, { data: null, error: "Cobrança não encontrada." }, 404);
        if (
          String(existingCharge.status) === "paid" ||
          Number(existingCharge.paid_amount_cents ?? 0) > 0
        ) {
          return jsonResponse(
            req,
            {
              data: null,
              error:
                "Cobrança com pagamento registrado não pode ser excluída. Cancele apenas cobranças em aberto.",
            },
            409,
          );
        }
        const { error } = await admin
          .from("cf_charges")
          .delete()
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId);
        if (error)
          return jsonResponse(req, { data: null, error: "Erro ao remover cobrança." }, 500);
        {
          const { recordActivity } = await import("./advanced/activity.server");
          await recordActivity(admin, {
            workspaceId: auth.workspaceId,
            actorUserId: auth.userId,
            actorName: auth.displayName,
            actorEmail: auth.email,
            action: "charge_deleted",
            entityType: "charge",
            entityId: id,
            summary: "Cobrança excluída.",
          });
        }
        return jsonResponse(req, { data: { deleted: true }, error: null });
      }
    }

    // =========================================================================
    // FINANCIAL TRANSACTIONS (ENTRADAS E SAÍDAS)
    // =========================================================================
    if (resource === "transactions") {
      if (req.method === "GET") {
        const pag = parsePagination(url);
        const typeParam = url.searchParams.get("type") ?? "";
        const searchParam = sanitizeSearchFilter(url.searchParams.get("search") ?? "");

        let query = admin
          .from("cf_transactions")
          .select("*, cf_clients(name)", pag.enabled ? { count: "exact" } : undefined)
          .eq("workspace_id", auth.workspaceId)
          .order("occurred_at", { ascending: false })
          .order("created_at", { ascending: false });

        if (typeParam === "income" || typeParam === "expense") {
          query = query.eq("type", typeParam);
        }
        if (searchParam) {
          query = query.or(`description.ilike.%${searchParam}%,category.ilike.%${searchParam}%`);
        }
        if (pag.enabled) {
          query = query.range(pag.from, pag.to);
        }

        const { data, count, error } = await query;
        if (error)
          return jsonResponse(req, { data: null, error: "Erro ao listar lançamentos." }, 500);
        const items = data ?? [];
        return jsonResponse(req, {
          data: pag.enabled
            ? buildPaginatedPayload(items, count ?? items.length, pag.page, pag.limit)
            : items,
          error: null,
        });
      }

      if (req.method === "POST") {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "finance",
          "create",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const type = body.type === "expense" ? "expense" : "income";
        const description = String(body.description ?? "")
          .trim()
          .slice(0, 180);
        const amountCents = Math.round(Number(body.amount_cents ?? 0));
        const occurredAt = String(body.occurred_at ?? new Date().toISOString().slice(0, 10)).slice(
          0,
          10,
        );

        if (description.length < 2 || !Number.isFinite(amountCents) || amountCents <= 0) {
          return jsonResponse(
            req,
            { data: null, error: "Informe descrição e valor positivo válido." },
            400,
          );
        }

        const { data, error } = await admin
          .from("cf_transactions")
          .insert({
            workspace_id: auth.workspaceId,
            client_id: body.client_id ? String(body.client_id) : null,
            type,
            category: String(body.category ?? (type === "income" ? "Serviços" : "Operacional"))
              .trim()
              .slice(0, 60),
            description,
            amount_cents: amountCents,
            status: ["confirmed", "pending", "cancelled"].includes(String(body.status))
              ? String(body.status)
              : "confirmed",
            occurred_at: /^\d{4}-\d{2}-\d{2}$/.test(occurredAt)
              ? occurredAt
              : new Date().toISOString().slice(0, 10),
            payment_method: String(body.payment_method ?? "pix")
              .trim()
              .slice(0, 40),
            attachment_url: String(body.attachment_url ?? "")
              .trim()
              .slice(0, 500),
            notes: String(body.notes ?? "")
              .trim()
              .slice(0, 400),
          })
          .select("*, cf_clients(name)")
          .single();

        if (error || !data)
          return jsonResponse(req, { data: null, error: "Erro ao salvar lançamento." }, 500);
        return jsonResponse(req, { data, error: null }, 201);
      }

      if (req.method === "PATCH" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "finance",
          "edit",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (["confirmed", "pending", "cancelled"].includes(String(body.status)))
          patch.status = String(body.status);
        if (typeof body.category === "string") patch.category = body.category.trim().slice(0, 60);
        if (typeof body.description === "string")
          patch.description = body.description.trim().slice(0, 180);

        const { data, error } = await admin
          .from("cf_transactions")
          .update(patch)
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .select("*")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Lançamento não encontrado." }, 404);
        return jsonResponse(req, { data, error: null });
      }

      if (req.method === "DELETE" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "finance",
          "delete",
        );
        const { error } = await admin
          .from("cf_transactions")
          .delete()
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId);
        if (error)
          return jsonResponse(req, { data: null, error: "Erro ao excluir lançamento." }, 500);
        return jsonResponse(req, { data: { deleted: true }, error: null });
      }
    }

    // =========================================================================
    // CRM & LEADS
    // =========================================================================
    if (resource === "leads") {
      if (req.method === "GET") {
        const { data, error } = await admin
          .from("cf_leads")
          .select("*")
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false });
        if (error) return jsonResponse(req, { data: null, error: "Erro ao listar leads." }, 500);
        return jsonResponse(req, { data: data ?? [], error: null });
      }

      if (req.method === "POST" && action === "convert" && id) {
        const { data: lead } = await admin
          .from("cf_leads")
          .select("*")
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();
        if (!lead) return jsonResponse(req, { data: null, error: "Lead não encontrado." }, 404);

        const phoneCheck = sanitizePhoneNumber(lead.phone_sanitized || lead.phone_raw);
        if (!phoneCheck.valid || !phoneCheck.sanitized) {
          return jsonResponse(
            req,
            {
              data: null,
              error: "Informe um número de WhatsApp brasileiro válido no lead antes de converter.",
            },
            400,
          );
        }

        const { data: client, error: clientErr } = await admin
          .from("cf_clients")
          .upsert(
            {
              workspace_id: auth.workspaceId,
              name: lead.name,
              email: lead.email || "",
              phone_raw: lead.phone_raw || phoneCheck.sanitized,
              phone_sanitized: phoneCheck.sanitized,
              company_name: lead.company || "",
              notes: lead.notes || "",
              tags: ["Convertido CRM"],
              lifecycle_stage: "em_negociacao",
              relationship_started_at: new Date().toISOString().slice(0, 10),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "workspace_id,phone_sanitized" },
          )
          .select("*")
          .single();

        if (clientErr || !client) {
          return jsonResponse(
            req,
            { data: null, error: "Erro ao converter lead em cliente." },
            500,
          );
        }

        await admin
          .from("cf_leads")
          .update({ stage: "ganho", client_id: client.id, updated_at: new Date().toISOString() })
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId);

        // Fase 9: registra a movimentação de jornada sem duplicar o cadastro do cliente.
        await admin.from("cf_client_journey_history").insert({
          workspace_id: auth.workspaceId,
          client_id: client.id,
          from_stage: "lead",
          to_stage: "em_negociacao",
          note: `Convertido a partir do lead ${String(lead.name ?? "").slice(0, 120)}.`,
          moved_by: auth.userId,
        });

        return jsonResponse(req, { data: { client, lead_id: id }, error: null }, 201);
      }

      if (req.method === "POST") {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "clients",
          "create",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const name = String(body.name ?? "")
          .trim()
          .slice(0, 120);
        if (name.length < 2)
          return jsonResponse(req, { data: null, error: "Informe o nome do lead." }, 400);

        let phoneSanitized = "";
        const rawPhone = String(body.phone_raw ?? body.phone ?? "").trim();
        if (rawPhone) {
          const check = sanitizePhoneNumber(rawPhone);
          if (!check.valid || !check.sanitized) {
            return jsonResponse(
              req,
              { data: null, error: check.error || "WhatsApp inválido." },
              400,
            );
          }
          phoneSanitized = check.sanitized;
        }

        const { data, error } = await admin
          .from("cf_leads")
          .insert({
            workspace_id: auth.workspaceId,
            name,
            company: String(body.company ?? "")
              .trim()
              .slice(0, 120),
            email: String(body.email ?? "")
              .trim()
              .slice(0, 140),
            phone_raw: rawPhone.slice(0, 32),
            phone_sanitized: phoneSanitized,
            stage: ALLOWED_LEAD_STAGES.has(String(body.stage)) ? String(body.stage) : "novo",
            estimated_value_cents: Math.max(0, Math.round(Number(body.estimated_value_cents ?? 0))),
            source: ["whatsapp_ia", "site", "indicacao", "campanha", "manual"].includes(
              String(body.source),
            )
              ? String(body.source)
              : "manual",
            temperature: ["frio", "morno", "quente"].includes(String(body.temperature))
              ? String(body.temperature)
              : "morno",
            next_follow_up: body.next_follow_up ? String(body.next_follow_up) : null,
            notes: String(body.notes ?? "")
              .trim()
              .slice(0, 600),
          })
          .select("*")
          .single();

        if (error || !data)
          return jsonResponse(req, { data: null, error: "Erro ao cadastrar lead." }, 500);
        return jsonResponse(req, { data, error: null }, 201);
      }

      if (req.method === "PATCH" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "clients",
          "edit",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (ALLOWED_LEAD_STAGES.has(String(body.stage))) patch.stage = String(body.stage);
        if (typeof body.name === "string" && body.name.trim().length >= 2)
          patch.name = body.name.trim().slice(0, 120);
        if (typeof body.company === "string") patch.company = body.company.trim().slice(0, 120);
        if (typeof body.email === "string") patch.email = body.email.trim().slice(0, 140);
        if (body.estimated_value_cents !== undefined) {
          patch.estimated_value_cents = Math.max(
            0,
            Math.round(Number(body.estimated_value_cents) || 0),
          );
        }
        if (["frio", "morno", "quente"].includes(String(body.temperature)))
          patch.temperature = String(body.temperature);
        if (typeof body.notes === "string") patch.notes = body.notes.trim().slice(0, 600);
        if (body.next_follow_up !== undefined) patch.next_follow_up = body.next_follow_up || null;

        const { data, error } = await admin
          .from("cf_leads")
          .update(patch)
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .select("*")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Lead não encontrado." }, 404);
        return jsonResponse(req, { data, error: null });
      }

      if (req.method === "DELETE" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "clients",
          "delete",
        );
        const { error } = await admin
          .from("cf_leads")
          .delete()
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId);
        if (error) return jsonResponse(req, { data: null, error: "Erro ao excluir lead." }, 500);
        return jsonResponse(req, { data: { deleted: true }, error: null });
      }
    }

    // =========================================================================
    // AGENDA (APPOINTMENTS)
    // =========================================================================
    if (resource === "appointments") {
      if (req.method === "GET") {
        const pag = parsePagination(url);
        const statusParam = url.searchParams.get("status") ?? "";

        let query = admin
          .from("cf_appointments")
          .select(
            "*, cf_leads(id, name, phone_sanitized), cf_clients(id, name, phone_sanitized)",
            pag.enabled ? { count: "exact" } : undefined,
          )
          .eq("workspace_id", auth.workspaceId)
          .order("scheduled_at", { ascending: true });

        if (
          statusParam &&
          statusParam !== "all" &&
          ["agendado", "concluido", "cancelado", "remarcado"].includes(statusParam)
        ) {
          query = query.eq("status", statusParam);
        }
        if (pag.enabled) {
          query = query.range(pag.from, pag.to);
        }

        const { data, count, error } = await query;
        if (error) return jsonResponse(req, { data: null, error: "Erro ao carregar agenda." }, 500);
        const items = data ?? [];
        return jsonResponse(req, {
          data: pag.enabled
            ? buildPaginatedPayload(items, count ?? items.length, pag.page, pag.limit)
            : items,
          error: null,
        });
      }

      if (req.method === "POST") {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "clients",
          "create",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const title = String(body.title ?? "")
          .trim()
          .slice(0, 140);
        const scheduledAt = String(body.scheduled_at ?? "").trim();
        if (title.length < 2 || !scheduledAt) {
          return jsonResponse(
            req,
            { data: null, error: "Informe o título e a data/hora do agendamento." },
            400,
          );
        }

        const { data, error } = await admin
          .from("cf_appointments")
          .insert({
            workspace_id: auth.workspaceId,
            lead_id: body.lead_id ? String(body.lead_id) : null,
            client_id: body.client_id ? String(body.client_id) : null,
            title,
            description: String(body.description ?? "")
              .trim()
              .slice(0, 500),
            scheduled_at: scheduledAt,
            duration_minutes: Math.min(
              480,
              Math.max(5, Math.round(Number(body.duration_minutes ?? 30))),
            ),
            type: ["reuniao", "retorno", "cobranca", "demonstracao"].includes(String(body.type))
              ? String(body.type)
              : "retorno",
            status: "agendado",
            reminder_whatsapp: body.reminder_whatsapp !== false,
            location: String(body.location ?? "")
              .trim()
              .slice(0, 140),
          })
          .select("*, cf_leads(id, name, phone_sanitized), cf_clients(id, name, phone_sanitized)")
          .single();

        if (error || !data)
          return jsonResponse(req, { data: null, error: "Erro ao criar agendamento." }, 500);

        if (body.lead_id) {
          await admin
            .from("cf_leads")
            .update({ next_follow_up: scheduledAt, updated_at: new Date().toISOString() })
            .eq("id", String(body.lead_id))
            .eq("workspace_id", auth.workspaceId);
        }
        return jsonResponse(req, { data, error: null }, 201);
      }

      if (req.method === "PATCH" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "clients",
          "edit",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (["agendado", "concluido", "cancelado", "remarcado"].includes(String(body.status))) {
          patch.status = String(body.status);
        }
        if (typeof body.title === "string") patch.title = body.title.trim().slice(0, 140);
        if (typeof body.scheduled_at === "string") patch.scheduled_at = body.scheduled_at;
        if (typeof body.description === "string")
          patch.description = body.description.trim().slice(0, 500);

        const { data, error } = await admin
          .from("cf_appointments")
          .update(patch)
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .select("*, cf_leads(id, name, phone_sanitized), cf_clients(id, name, phone_sanitized)")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Compromisso não encontrado." }, 404);
        return jsonResponse(req, { data, error: null });
      }

      if (req.method === "DELETE" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "clients",
          "delete",
        );
        const { error } = await admin
          .from("cf_appointments")
          .delete()
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId);
        if (error)
          return jsonResponse(req, { data: null, error: "Erro ao excluir compromisso." }, 500);
        return jsonResponse(req, { data: { deleted: true }, error: null });
      }
    }

    // =========================================================================
    // AI AGENT CONFIG (OPENAI — NEVER EXPOSES RAW API KEY)
    // =========================================================================
    if (resource === "ai-config") {
      if (req.method === "GET") {
        const { data } = await admin
          .from("cf_ai_agent_config")
          .select("*")
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();

        return jsonResponse(req, {
          data: {
            enabled: data?.enabled !== false,
            has_openai_key: Boolean(data?.openai_key_ciphertext),
            openai_key_masked: maskLast4(data?.openai_key_last4, "sk-"),
            model: data?.model || "gpt-4o-mini",
            agent_name: data?.agent_name || "Clara · Assistente Financeira",
            tone: data?.tone || "Cordial, clara e resolutiva",
            temperature: Number(data?.temperature ?? 0.35),
            greeting_message: data?.greeting_message || "",
            system_prompt: data?.system_prompt || "",
            auto_sync_context: data?.auto_sync_context !== false,
            auto_create_leads: data?.auto_create_leads !== false,
            auto_send_pix_copy: data?.auto_send_pix_copy !== false,
            fallback_human_message: data?.fallback_human_message || "",
          },
          error: null,
        });
      }

      if (req.method === "PUT") {
        assertAdminRole(auth);
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const { data: existing } = await admin
          .from("cf_ai_agent_config")
          .select("openai_key_ciphertext, openai_key_last4")
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();

        const rawKey = typeof body.openai_api_key === "string" ? body.openai_api_key.trim() : "";
        let keyCipher = existing?.openai_key_ciphertext ?? "";
        let keyLast4 = existing?.openai_key_last4 ?? "";
        if (rawKey.length > 0) {
          keyCipher = await encryptSecret(rawKey, "openai");
          keyLast4 = rawKey.slice(-4);
        }

        const model = ALLOWED_OPENAI_MODELS.has(String(body.model))
          ? String(body.model)
          : "gpt-4o-mini";
        const temp = Math.min(1, Math.max(0, Number(body.temperature ?? 0.35)));

        const { error } = await admin.from("cf_ai_agent_config").upsert(
          {
            workspace_id: auth.workspaceId,
            enabled: body.enabled !== false,
            openai_key_ciphertext: keyCipher,
            openai_key_last4: keyLast4,
            model,
            agent_name: String(body.agent_name ?? "Clara · Assistente Financeira")
              .trim()
              .slice(0, 80),
            tone: String(body.tone ?? "Cordial, clara e resolutiva")
              .trim()
              .slice(0, 120),
            temperature: Number.isFinite(temp) ? temp : 0.35,
            greeting_message: String(body.greeting_message ?? "")
              .trim()
              .slice(0, 400),
            system_prompt: String(body.system_prompt ?? "")
              .trim()
              .slice(0, 2500),
            auto_sync_context: body.auto_sync_context !== false,
            auto_create_leads: body.auto_create_leads !== false,
            auto_send_pix_copy: body.auto_send_pix_copy !== false,
            fallback_human_message: String(body.fallback_human_message ?? "")
              .trim()
              .slice(0, 400),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "workspace_id" },
        );

        if (error)
          return jsonResponse(req, { data: null, error: "Erro ao salvar agente IA." }, 500);

        // Etapa 41 — o agente de WhatsApp passa pelo serviço central de IA.
        // Ao salvar uma chave neste painel, ela é sincronizada (criptografada) para a configuração
        // central, com o agente de WhatsApp habilitado e o consentimento registrado pelo administrador.
        if (rawKey.length > 0) {
          const { encryptSecret: encryptCentral } = await import("./crypto.server");
          const centralCipher = await encryptCentral(rawKey, "cf_ai_provider");
          const nowIso = new Date().toISOString();
          const { data: existingCentral } = await admin
            .from("cf_ai_provider_config")
            .select("workspace_id, provider, model")
            .eq("workspace_id", auth.workspaceId)
            .maybeSingle();
          const centralPatch: Record<string, unknown> = {
            workspace_id: auth.workspaceId,
            enabled: true,
            api_key_ciphertext: centralCipher,
            api_key_last4: rawKey.slice(-4),
            whatsapp_agent_enabled: true,
            consent_granted: true,
            consent_granted_at: nowIso,
            consent_granted_by: auth.userId,
            consent_version: "1.0",
            updated_by: auth.userId,
            updated_at: nowIso,
          };
          // Preserva provedor/modelo já escolhidos na configuração central; só define OpenAI se ainda não houver.
          if (!existingCentral) {
            centralPatch.provider = "openai";
            centralPatch.model = model;
          }
          await admin
            .from("cf_ai_provider_config")
            .upsert(centralPatch, { onConflict: "workspace_id" });
        }

        return jsonResponse(req, {
          data: {
            saved: true,
            has_openai_key: Boolean(keyCipher),
            openai_key_masked: maskLast4(keyLast4, "sk-"),
            model,
          },
          error: null,
        });
      }
    }

    // =========================================================================
    // KNOWLEDGE BASE CRUD
    // =========================================================================
    if (resource === "knowledge") {
      if (req.method === "GET") {
        const { data } = await admin
          .from("cf_knowledge_base")
          .select("*")
          .eq("workspace_id", auth.workspaceId)
          .order("created_at", { ascending: false });
        return jsonResponse(req, { data: data ?? [], error: null });
      }
      if (req.method === "POST") {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "ai",
          "create",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const title = String(body.title ?? "")
          .trim()
          .slice(0, 120);
        const content = String(body.content ?? "")
          .trim()
          .slice(0, 2000);
        if (title.length < 2 || content.length < 4) {
          return jsonResponse(
            req,
            { data: null, error: "Informe título e conteúdo do artigo." },
            400,
          );
        }
        const { data, error } = await admin
          .from("cf_knowledge_base")
          .insert({
            workspace_id: auth.workspaceId,
            title,
            category: ["cobranca", "pix", "servicos", "agenda", "faq"].includes(
              String(body.category),
            )
              ? String(body.category)
              : "faq",
            content,
            is_active: body.is_active !== false,
          })
          .select("*")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Erro ao salvar artigo." }, 500);
        return jsonResponse(req, { data, error: null }, 201);
      }
      if (req.method === "PATCH" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "ai",
          "edit",
        );
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
        if (typeof body.title === "string") patch.title = body.title.trim().slice(0, 120);
        if (typeof body.content === "string") patch.content = body.content.trim().slice(0, 2000);
        const { data, error } = await admin
          .from("cf_knowledge_base")
          .update(patch)
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId)
          .select("*")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Artigo não encontrado." }, 404);
        return jsonResponse(req, { data, error: null });
      }
      if (req.method === "DELETE" && id) {
        const { assertCan, loadMemberAccess } = await import("./access.server");
        assertCan(
          await loadMemberAccess(admin, auth.workspaceId, auth.userId, auth.role),
          "ai",
          "delete",
        );
        await admin
          .from("cf_knowledge_base")
          .delete()
          .eq("id", id)
          .eq("workspace_id", auth.workspaceId);
        return jsonResponse(req, { data: { deleted: true }, error: null });
      }
    }

    // =========================================================================
    // WORKFLOW 5 NÓS
    // =========================================================================
    if (resource === "workflow") {
      if (req.method === "GET") {
        const { data } = await admin
          .from("cf_workflows")
          .select("*")
          .eq("workspace_id", auth.workspaceId)
          .maybeSingle();

        return jsonResponse(req, {
          data: data ?? {
            name: "Fluxo Principal · Cobranças & Leads WhatsApp IA",
            is_active: true,
            nodes: DEFAULT_WORKFLOW_NODES,
            edges: DEFAULT_WORKFLOW_EDGES,
          },
          error: null,
        });
      }
      if (req.method === "PUT") {
        assertAdminRole(auth);
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const { data, error } = await admin
          .from("cf_workflows")
          .upsert(
            {
              workspace_id: auth.workspaceId,
              name: String(body.name ?? "Fluxo Principal · Cobranças & Leads WhatsApp IA").slice(
                0,
                120,
              ),
              is_active: body.is_active !== false,
              nodes: Array.isArray(body.nodes) ? body.nodes : DEFAULT_WORKFLOW_NODES,
              edges: Array.isArray(body.edges) ? body.edges : DEFAULT_WORKFLOW_EDGES,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "workspace_id" },
          )
          .select("*")
          .single();
        if (error || !data)
          return jsonResponse(req, { data: null, error: "Erro ao salvar workflow." }, 500);
        return jsonResponse(req, { data, error: null });
      }
    }

    // =========================================================================
    // WHATSAPP MESSAGES AUDIT LOG
    // =========================================================================
    if (resource === "messages" && req.method === "GET") {
      const pag = parsePagination(url);
      let query = admin
        .from("cf_messages")
        .select("*", pag.enabled ? { count: "exact" } : undefined)
        .eq("workspace_id", auth.workspaceId)
        .order("created_at", { ascending: false });

      if (pag.enabled) {
        query = query.range(pag.from, pag.to);
      } else {
        query = query.limit(120);
      }

      const { data, count, error } = await query;
      if (error)
        return jsonResponse(
          req,
          { data: null, error: "Erro ao carregar histórico de mensagens." },
          500,
        );
      const items = data ?? [];
      return jsonResponse(req, {
        data: pag.enabled
          ? buildPaginatedPayload(items, count ?? items.length, pag.page, pag.limit)
          : items,
        error: null,
      });
    }

    return jsonResponse(req, { data: null, error: "Recurso não encontrado." }, 404);
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse(req, { data: null, error: err.message }, err.status);
    }
    // Diagnóstico: registra a causa real no log do servidor sem expor segredos ao cliente.
    console.error("[cf-api] erro interno:", err);
    const raw = err instanceof Error ? err.message : "";
    // Falhas de infraestrutura conhecidas recebem mensagem clara e status 503.
    if (/Missing Supabase environment variable|Missing runtime service key/i.test(raw)) {
      return jsonResponse(
        req,
        {
          data: null,
          error: "Serviço temporariamente indisponível. Tente novamente em instantes.",
        },
        503,
      );
    }
    const { sanitizeErrorText } = await import("./advanced/health-utils");
    const detail = sanitizeErrorText(raw, 240);
    return jsonResponse(
      req,
      { data: null, error: detail || "Erro interno no servidor." },
      500,
    );
  }
}
