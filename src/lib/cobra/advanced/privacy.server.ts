import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";
import { recordAccessAudit } from "./ops.server";

const TYPES = ["export", "correction", "deletion", "consent", "info"];
const STATUSES = ["received", "in_review", "completed", "rejected"];
const DOC_KEYS = ["privacy_policy", "terms_of_use", "cookie_policy", "data_processing"];

const DEFAULT_SETTINGS = {
  dpo_name: "",
  dpo_email: "",
  contact_channel: "",
  response_days: 15,
  retention_years: 5,
  legal_hold_default: false,
};

const NOTICE =
  "Este registro organiza as solicitações do titular. A exclusão definitiva depende de análise jurídica e das obrigações legais de guarda (fiscal, contratual e regulatória).";

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeSettings(raw: Record<string, unknown> | null | undefined) {
  const r = raw ?? {};
  return {
    dpo_name: String(r["dpo_name"] ?? "").slice(0, 140),
    dpo_email: String(r["dpo_email"] ?? "").slice(0, 180),
    contact_channel: String(r["contact_channel"] ?? "").slice(0, 300),
    response_days: clampInt(r["response_days"], 1, 60, DEFAULT_SETTINGS.response_days),
    retention_years: clampInt(r["retention_years"], 1, 30, DEFAULT_SETTINGS.retention_years),
    legal_hold_default: r["legal_hold_default"] === true,
  };
}

function buildProtocol(): string {
  const now = new Date();
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Math.floor(Math.random() * 0xffff)
    .toString(16)
    .toUpperCase()
    .padStart(4, "0");
  return `LGPD-${ymd}-${rand}`;
}

async function logPrivacyEvent(
  admin: SupabaseClient,
  input: {
    workspaceId: string;
    requestId: string;
    eventType: string;
    note?: string;
    actorId?: string | null;
  },
): Promise<void> {
  try {
    await admin.from("cf_privacy_request_events").insert({
      workspace_id: input.workspaceId,
      request_id: input.requestId,
      event_type: input.eventType.slice(0, 60),
      note: String(input.note ?? "").slice(0, 2000),
      actor_id: input.actorId ?? null,
    });
  } catch {
    // Histórico best-effort.
  }
}

async function loadSettings(admin: SupabaseClient, workspaceId: string) {
  const { data } = await admin
    .from("cf_privacy_settings")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return normalizeSettings(data as Record<string, unknown> | null);
}

async function loadDocuments(admin: SupabaseClient, workspaceId: string) {
  const { data } = await admin
    .from("cf_privacy_documents")
    .select("id, doc_key, title, version, content, status, requires_legal_review, published_at, updated_at")
    .eq("workspace_id", workspaceId)
    .order("doc_key", { ascending: true });
  return (data ?? []) as Array<Record<string, unknown>>;
}

async function loadRetention(admin: SupabaseClient, workspaceId: string) {
  try {
    const { data, error } = await admin.rpc("cf_privacy_retention_candidates", {
      p_workspace_id: workspaceId,
    });
    if (error || !data) return null;
    return data as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * LGPD — registro de solicitações do titular (exportação, correção, exclusão,
 * consentimento e informações), verificação de identidade, prazos, retenção,
 * exportação de dados do cliente e documentos jurídicos versionados.
 * Não executa exclusão automática: apenas registra o pedido e o encaminhamento,
 * respeitando obrigações legais de guarda.
 */
export async function handlePrivacy(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body } = ctx;
  const ws = auth.workspaceId;

  if (req.method === "GET") {
    assertCan(ctx.access, "clients", "view");
    const [requestsRes, settings, documents, eventsRes, retention, clientsRes] = await Promise.all([
      admin
        .from("cf_privacy_requests")
        .select(
          "id, protocol, client_id, request_type, status, requester_name, requester_email, subject, details, legal_basis, resolution_note, identity_verified, verified_at, legal_hold, legal_hold_reason, retention_until, due_at, source, handled_at, created_at, updated_at",
        )
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(200),
      loadSettings(admin, ws),
      loadDocuments(admin, ws),
      admin
        .from("cf_privacy_request_events")
        .select("id, request_id, event_type, note, created_at")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(120),
      loadRetention(admin, ws),
      admin
        .from("cf_clients")
        .select("id, name")
        .eq("workspace_id", ws)
        .order("name", { ascending: true })
        .limit(300),
    ]);
    if (requestsRes.error) {
      throw new ResponseError("Não foi possível carregar as solicitações de privacidade.", 500);
    }
    const rows = (requestsRes.data ?? []) as Array<Record<string, unknown>>;
    const counts: Record<string, number> = {};
    let overdue = 0;
    const nowMs = Date.now();
    for (const r of rows) {
      const st = String(r["status"] ?? "received");
      counts[st] = (counts[st] ?? 0) + 1;
      const due = r["due_at"] ? Date.parse(String(r["due_at"])) : NaN;
      if (
        Number.isFinite(due) &&
        due < nowMs &&
        (st === "received" || st === "in_review")
      ) {
        overdue += 1;
      }
    }
    return jsonResponse(req, {
      data: {
        requests: rows,
        summary: {
          total: rows.length,
          open: (counts["received"] ?? 0) + (counts["in_review"] ?? 0),
          completed: counts["completed"] ?? 0,
          rejected: counts["rejected"] ?? 0,
          overdue,
        },
        types: TYPES,
        statuses: STATUSES,
        notice: NOTICE,
        settings,
        documents,
        events: eventsRes.data ?? [],
        retention,
        clients: (clientsRes.data ?? []) as Array<{ id: string; name: string }>,
      },
      error: null,
    });
  }

  if (req.method === "POST") {
    const action = String(body.action ?? "create");

    // Etapa 69 — LGPD self-service: o próprio usuário baixa seus dados (portabilidade).
    if (action === "self-export") {
      const [memberRes, wsRes, subRes] = await Promise.all([
        admin
          .from("cf_workspace_members")
          .select("workspace_id, role, job_role, display_name, status, created_at")
          .eq("user_id", auth.userId)
          .eq("workspace_id", ws)
          .maybeSingle(),
        admin.from("cf_workspaces").select("id, name, created_at").eq("id", ws).maybeSingle(),
        admin
          .from("cf_workspace_subscriptions")
          .select("status, starts_at, ends_at, cf_platform_plans(name, slug)")
          .eq("workspace_id", ws)
          .order("updated_at", { ascending: false })
          .limit(1),
      ]);
      const subRow = ((subRes.data ?? []) as Array<Record<string, unknown>>)[0] ?? null;
      const plan = (subRow?.["cf_platform_plans"] ?? null) as Record<string, unknown> | null;
      await recordAccessAudit(admin, {
        workspaceId: ws,
        actorType: "user",
        actorId: auth.userId,
        action: "privacy.self_export",
        resource: "cf_workspace_members",
        resourceId: auth.userId,
        metadata: {},
      });
      return jsonResponse(req, {
        data: {
          generated_at: new Date().toISOString(),
          user: {
            id: auth.userId,
            email: auth.email,
            display_name: auth.displayName,
            role: auth.role,
          },
          membership: memberRes.data ?? null,
          workspace: wsRes.data ?? null,
          subscription: subRow
            ? {
                status: subRow["status"] ?? null,
                starts_at: subRow["starts_at"] ?? null,
                ends_at: subRow["ends_at"] ?? null,
                plan_name: plan?.["name"] ?? null,
                plan_slug: plan?.["slug"] ?? null,
              }
            : null,
          note: "Exportação dos dados pessoais e de vínculo do próprio usuário (LGPD, art. 18, V — portabilidade).",
        },
        error: null,
      });
    }

    // Etapa 69 — LGPD self-service: o próprio usuário solicita a exclusão dos seus dados.
    if (action === "self-deletion") {
      const settings = await loadSettings(admin, ws);
      const now = new Date();
      const dueAt = new Date(now.getTime() + settings.response_days * 86400000).toISOString();
      const protocol = buildProtocol();
      const { data, error } = await admin
        .from("cf_privacy_requests")
        .insert({
          workspace_id: ws,
          request_type: "deletion",
          status: "received",
          protocol,
          due_at: dueAt,
          requester_name: auth.displayName || auth.email,
          requester_email: auth.email,
          subject: "Solicitação de exclusão de dados (autoatendimento)",
          details:
            "Solicitação registrada pelo próprio usuário na área Segurança e privacidade. A exclusão definitiva depende de análise das obrigações legais de guarda.",
          legal_hold: settings.legal_hold_default,
          source: "self_service",
          updated_by: auth.userId,
        })
        .select("id, protocol, status, due_at, created_at")
        .single();
      if (error || !data) throw new ResponseError("Não foi possível registrar a solicitação.", 500);
      await logPrivacyEvent(admin, {
        workspaceId: ws,
        requestId: String(data.id),
        eventType: "created",
        note: `Solicitação de exclusão registrada pelo próprio usuário com protocolo ${protocol}.`,
        actorId: auth.userId,
      });
      await recordAccessAudit(admin, {
        workspaceId: ws,
        actorType: "user",
        actorId: auth.userId,
        action: "privacy.self_deletion_requested",
        resource: "cf_privacy_requests",
        resourceId: String(data.id),
        metadata: { protocol },
      });
      return jsonResponse(req, { data, error: null }, 201);
    }

    if (action === "export-client") {
      assertCan(ctx.access, "clients", "view");
      const clientId = String(body.client_id ?? "").trim();
      if (!clientId) throw new ResponseError("Selecione o cliente para exportar os dados.", 400);
      const { data, error } = await admin.rpc("cf_privacy_export_client", {
        p_workspace_id: ws,
        p_client_id: clientId,
      });
      if (error) {
        throw new ResponseError("Não foi possível gerar a exportação de dados.", 500);
      }
      const payload = (data ?? { found: false }) as Record<string, unknown>;
      if (payload["found"] !== true) throw new ResponseError("Cliente não encontrado.", 404);
      await recordAccessAudit(admin, {
        workspaceId: ws,
        actorType: "user",
        actorId: auth.userId,
        action: "privacy.client_exported",
        resource: "cf_clients",
        resourceId: clientId,
        metadata: { request_id: String(body.request_id ?? "") || null },
      });
      const requestId = String(body.request_id ?? "").trim();
      if (requestId) {
        await logPrivacyEvent(admin, {
          workspaceId: ws,
          requestId,
          eventType: "export_generated",
          note: "Exportação dos dados pessoais do cliente gerada pelo painel.",
          actorId: auth.userId,
        });
      }
      return jsonResponse(req, { data: payload, error: null });
    }

    if (action === "save-document") {
      assertCan(ctx.access, "clients", "edit");
      const docKey = String(body.doc_key ?? "").trim();
      if (!DOC_KEYS.includes(docKey)) throw new ResponseError("Documento inválido.", 400);
      const title = String(body.title ?? "").trim().slice(0, 180);
      const version = String(body.version ?? "1.0").trim().slice(0, 30) || "1.0";
      const content = String(body.content ?? "").trim().slice(0, 60000);
      if (title.length < 3 || content.length < 20) {
        throw new ResponseError("Informe título e conteúdo do documento.", 400);
      }
      const requiresReview = body.requires_legal_review !== false;
      const nowIso = new Date().toISOString();
      const { data: existing } = await admin
        .from("cf_privacy_documents")
        .select("id")
        .eq("workspace_id", ws)
        .eq("doc_key", docKey)
        .maybeSingle();
      let savedId = existing?.id ? String(existing.id) : "";
      if (savedId) {
        const { error } = await admin
          .from("cf_privacy_documents")
          .update({
            title,
            version,
            content,
            requires_legal_review: requiresReview,
            updated_by: auth.userId,
            updated_at: nowIso,
          })
          .eq("id", savedId)
          .eq("workspace_id", ws);
        if (error) throw new ResponseError("Não foi possível salvar o documento.", 500);
      } else {
        const { data: inserted, error } = await admin
          .from("cf_privacy_documents")
          .insert({
            workspace_id: ws,
            doc_key: docKey,
            title,
            version,
            content,
            status: "draft",
            requires_legal_review: requiresReview,
            updated_by: auth.userId,
          })
          .select("id")
          .single();
        if (error || !inserted) throw new ResponseError("Não foi possível salvar o documento.", 500);
        savedId = String(inserted.id);
      }
      await recordAccessAudit(admin, {
        workspaceId: ws,
        actorType: "user",
        actorId: auth.userId,
        action: "privacy.document_saved",
        resource: "cf_privacy_documents",
        resourceId: savedId,
        metadata: { doc_key: docKey, version },
      });
      return jsonResponse(req, { data: { id: savedId, doc_key: docKey, version }, error: null }, 201);
    }

    if (action === "publish-document") {
      assertCan(ctx.access, "clients", "edit");
      const docKey = String(body.doc_key ?? "").trim();
      if (!DOC_KEYS.includes(docKey)) throw new ResponseError("Documento inválido.", 400);
      const status = body.status === "draft" ? "draft" : "published";
      const nowIso = new Date().toISOString();
      const { data, error } = await admin
        .from("cf_privacy_documents")
        .update({
          status,
          published_at: status === "published" ? nowIso : null,
          requires_legal_review: body.requires_legal_review !== false,
          updated_by: auth.userId,
          updated_at: nowIso,
        })
        .eq("workspace_id", ws)
        .eq("doc_key", docKey)
        .select("id, doc_key, status, published_at")
        .maybeSingle();
      if (error || !data) throw new ResponseError("Documento não encontrado.", 404);
      await recordAccessAudit(admin, {
        workspaceId: ws,
        actorType: "user",
        actorId: auth.userId,
        action: status === "published" ? "privacy.document_published" : "privacy.document_unpublished",
        resource: "cf_privacy_documents",
        resourceId: String(data.id),
        metadata: { doc_key: docKey },
      });
      return jsonResponse(req, { data, error: null });
    }

    if (action === "save-settings") {
      assertCan(ctx.access, "clients", "edit");
      const settings = normalizeSettings(body);
      const { data, error } = await admin
        .from("cf_privacy_settings")
        .upsert(
          {
            workspace_id: ws,
            ...settings,
            updated_by: auth.userId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "workspace_id" },
        )
        .select("*")
        .single();
      if (error || !data) throw new ResponseError("Não foi possível salvar as configurações.", 500);
      await recordAccessAudit(admin, {
        workspaceId: ws,
        actorType: "user",
        actorId: auth.userId,
        action: "privacy.settings_updated",
        resource: "cf_privacy_settings",
        resourceId: ws,
        metadata: { response_days: settings.response_days, retention_years: settings.retention_years },
      });
      return jsonResponse(req, { data: normalizeSettings(data as Record<string, unknown>), error: null });
    }

    if (action === "verify") {
      assertCan(ctx.access, "clients", "edit");
      const requestId = String(body.request_id ?? "").trim();
      if (!requestId) throw new ResponseError("Informe a solicitação.", 400);
      const verified = body.identity_verified === true;
      const nowIso = new Date().toISOString();
      const { data, error } = await admin
        .from("cf_privacy_requests")
        .update({
          identity_verified: verified,
          verified_at: verified ? nowIso : null,
          verified_by: verified ? auth.userId : null,
          updated_by: auth.userId,
          updated_at: nowIso,
        })
        .eq("id", requestId)
        .eq("workspace_id", ws)
        .select("id, identity_verified, verified_at")
        .maybeSingle();
      if (error || !data) throw new ResponseError("Solicitação não encontrada.", 404);
      await logPrivacyEvent(admin, {
        workspaceId: ws,
        requestId,
        eventType: verified ? "identity_verified" : "identity_unverified",
        note: String(body.note ?? "").slice(0, 1000),
        actorId: auth.userId,
      });
      await recordAccessAudit(admin, {
        workspaceId: ws,
        actorType: "user",
        actorId: auth.userId,
        action: "privacy.identity_checked",
        resource: "cf_privacy_requests",
        resourceId: requestId,
        metadata: { identity_verified: verified },
      });
      return jsonResponse(req, { data, error: null });
    }

    // Ação padrão: registrar nova solicitação do titular.
    assertCan(ctx.access, "clients", "create");
    const requestType = TYPES.includes(String(body.request_type)) ? String(body.request_type) : "info";
    const requesterName = String(body.requester_name ?? "").trim().slice(0, 140);
    const requesterEmail = String(body.requester_email ?? "").trim().slice(0, 180);
    const subject = String(body.subject ?? "").trim().slice(0, 180);
    const details = String(body.details ?? "").trim().slice(0, 3000);
    if (requesterName.length < 2 || subject.length < 3 || details.length < 10) {
      throw new ResponseError("Informe nome do solicitante, assunto e detalhamento da solicitação.", 400);
    }
    const clientId = String(body.client_id ?? "").trim() || null;
    if (clientId) {
      const { data: client } = await admin
        .from("cf_clients")
        .select("id")
        .eq("id", clientId)
        .eq("workspace_id", ws)
        .maybeSingle();
      if (!client) throw new ResponseError("Cliente não encontrado.", 404);
    }
    const settings = await loadSettings(admin, ws);
    const now = new Date();
    const dueAt = new Date(now.getTime() + settings.response_days * 86400000).toISOString();
    const protocol = buildProtocol();
    const { data, error } = await admin
      .from("cf_privacy_requests")
      .insert({
        workspace_id: ws,
        client_id: clientId,
        request_type: requestType,
        status: "received",
        protocol,
        due_at: dueAt,
        requester_name: requesterName,
        requester_email: requesterEmail,
        subject,
        details,
        legal_basis: String(body.legal_basis ?? "").trim().slice(0, 500),
        legal_hold: settings.legal_hold_default,
        source: String(body.source ?? "workspace").slice(0, 40),
        updated_by: auth.userId,
      })
      .select("id, protocol, status, due_at, created_at")
      .single();
    if (error || !data) throw new ResponseError("Não foi possível registrar a solicitação.", 500);
    await logPrivacyEvent(admin, {
      workspaceId: ws,
      requestId: String(data.id),
      eventType: "created",
      note: `Solicitação registrada com protocolo ${protocol}. Prazo de resposta: ${settings.response_days} dias.`,
      actorId: auth.userId,
    });
    await recordAccessAudit(admin, {
      workspaceId: ws,
      actorType: "user",
      actorId: auth.userId,
      action: "privacy.request_created",
      resource: "cf_privacy_requests",
      resourceId: String(data.id),
      metadata: { request_type: requestType, protocol },
    });
    return jsonResponse(req, { data, error: null }, 201);
  }

  if (req.method === "PATCH") {
    assertCan(ctx.access, "clients", "edit");
    const requestId = String(body.request_id ?? "").trim();
    const status = STATUSES.includes(String(body.status)) ? String(body.status) : "in_review";
    if (!requestId) throw new ResponseError("Informe a solicitação.", 400);
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status,
      resolution_note: String(body.resolution_note ?? "").trim().slice(0, 2000),
      handled_by: auth.userId,
      handled_at: status === "received" ? null : nowIso,
      updated_by: auth.userId,
      updated_at: nowIso,
    };
    if (typeof body.legal_hold === "boolean") {
      patch["legal_hold"] = body.legal_hold;
      patch["legal_hold_reason"] = String(body.legal_hold_reason ?? "").trim().slice(0, 500);
    }
    if (body.retention_until !== undefined) {
      const raw = String(body.retention_until ?? "").trim();
      patch["retention_until"] = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
    }
    const { data, error } = await admin
      .from("cf_privacy_requests")
      .update(patch)
      .eq("id", requestId)
      .eq("workspace_id", ws)
      .select("id, status, handled_at, legal_hold, retention_until")
      .maybeSingle();
    if (error || !data) throw new ResponseError("Solicitação não encontrada.", 404);
    await logPrivacyEvent(admin, {
      workspaceId: ws,
      requestId,
      eventType: "status_changed",
      note: `Situação alterada para ${status}.${patch["resolution_note"] ? ` ${String(patch["resolution_note"]).slice(0, 500)}` : ""}`,
      actorId: auth.userId,
    });
    await recordAccessAudit(admin, {
      workspaceId: ws,
      actorType: "user",
      actorId: auth.userId,
      action: "privacy.request_updated",
      resource: "cf_privacy_requests",
      resourceId: requestId,
      metadata: { status, legal_hold: patch["legal_hold"] ?? null },
    });
    return jsonResponse(req, { data, error: null });
  }

  throw new ResponseError("Método não permitido.", 405);
}
