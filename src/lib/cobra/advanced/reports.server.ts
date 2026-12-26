/**
 * Etapa 64 — Relatórios automáticos: modelos, agendamentos, geração, distribuição
 * pelos provedores de comunicação existentes, histórico, falhas e retentativas.
 * Roteado por /api/cf-collection?resource=advanced&sub=reports-auto&action=...
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";
import { todayIso } from "./context";
import { buildArtifact, base64ToBytes, type ReportDocument } from "./report-export";
import { buildReportDocument } from "./report-builder.server";
import {
  REPORT_KINDS,
  REPORT_INDICATORS,
  computeNextRun,
  normalizeScheduleInput,
  resolveReportPeriod,
  validateScheduleInput,
  type ReportFormat,
  type ReportRecipient,
} from "./reports-rules";

function randomToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

async function loadBranding(admin: SupabaseClient, workspaceId: string): Promise<Record<string, unknown>> {
  const [{ data: ws }, { data: brand }] = await Promise.all([
    admin.from("cf_workspaces").select("name").eq("id", workspaceId).maybeSingle(),
    admin.from("cf_workspace_branding").select("*").eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  const b = (brand ?? {}) as Record<string, unknown>;
  return {
    company_name: str(b["commercial_name"] || ws?.name || "Connect Finance"),
    primary_color: str(b["primary_color"] || "#0b0f14"),
    logo_url: str(b["logo_url"] ?? ""),
  };
}

export function renderEmailHtml(params: {
  companyName: string;
  primaryColor: string;
  title: string;
  period: string;
  summary: string;
  sections: Array<{ heading: string; lines: string[] }>;
  downloadUrl: string;
  format: string;
}): string {
  const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
  params = { ...params, companyName: escape(params.companyName), title: escape(params.title), period: escape(params.period), summary: escape(params.summary), downloadUrl: escape(params.downloadUrl), primaryColor: /^#[a-f0-9]{3,8}$/i.test(params.primaryColor) ? params.primaryColor : "#2563eb" };
  const sections = params.sections
    .map(
      (s) =>
        `<h3 style="margin:16px 0 6px;font-size:14px;color:${params.primaryColor}">${escape(s.heading)}</h3><ul style="margin:0;padding-left:18px;font-size:13px;color:#333">${s.lines
          .map((l) => `<li>${escape(l)}</li>`)
          .join("")}</ul>`,
    )
    .join("");
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#f5f6f8;padding:24px">
<div style="max-width:640px;margin:0 auto;background:#fff;border-radius:10px;overflow:hidden;border:1px solid #e5e7eb">
<div style="background:${params.primaryColor};color:#fff;padding:18px 22px">
<div style="font-size:12px;opacity:.8">${params.companyName}</div>
<div style="font-size:18px;font-weight:700">${params.title}</div>
<div style="font-size:12px;opacity:.85">${params.period}</div></div>
<div style="padding:20px 22px">
<p style="font-size:14px;color:#111;margin:0 0 12px">${params.summary.replace(/</g, "&lt;")}</p>
${sections}
<p style="margin-top:20px"><a href="${params.downloadUrl}" style="display:inline-block;background:${params.primaryColor};color:#fff;text-decoration:none;padding:10px 16px;border-radius:6px;font-size:13px">Baixar relatório (${params.format.toUpperCase()})</a></p>
<p style="font-size:11px;color:#6b7280;margin-top:16px">Link protegido com validade de 30 dias. Não encaminhe este e-mail para destinatários não autorizados.</p>
</div></div></body></html>`;
}

async function generateAndStore(params: {
  admin: SupabaseClient;
  workspaceId: string;
  kind: string;
  format: ReportFormat;
  from: string;
  to: string;
  runId: string | null;
  baseName: string;
}): Promise<{ artifactId: string; token: string; doc: ReportDocument }> {
  const doc = await buildReportDocument({
    admin: params.admin,
    workspaceId: params.workspaceId,
    kind: params.kind,
    from: params.from,
    to: params.to,
  });
  const built = buildArtifact(doc, params.format, params.baseName);
  const token = randomToken();
  const { data, error } = await params.admin
    .from("cf_report_artifacts")
    .insert({
      workspace_id: params.workspaceId,
      run_id: params.runId,
      filename: built.filename,
      mime_type: built.mime_type,
      content_text: built.content_text,
      size_bytes: built.size_bytes,
      access_token: token,
    })
    .select("id")
    .single();
  if (error || !data) throw new ResponseError("Não foi possível armazenar o arquivo do relatório.", 500);
  return { artifactId: String(data.id), token, doc };
}

async function deliverToRecipients(params: {
  admin: SupabaseClient;
  workspaceId: string;
  runId: string;
  recipients: ReportRecipient[];
  doc: ReportDocument;
  format: ReportFormat;
  from: string;
  to: string;
  downloadUrl: string;
  origin: string;
}): Promise<{ sent: number; failed: number }> {
  const { admin, workspaceId, runId } = params;
  const branding = await loadBranding(admin, workspaceId);
  const { dispatchComm } = await import("../comm/service.server");
  let sent = 0;
  let failed = 0;
  for (const rec of params.recipients) {
    const { data: delivery } = await admin
      .from("cf_report_deliveries")
      .insert({
        workspace_id: workspaceId,
        run_id: runId,
        recipient_email: rec.email,
        recipient_name: rec.name,
        status: "pending",
      })
      .select("id")
      .single();
    const deliveryId = delivery ? String(delivery.id) : "";
    try {
      const html = renderEmailHtml({
        companyName: String(branding["company_name"]),
        primaryColor: String(branding["primary_color"]),
        title: params.doc.title,
        period: params.doc.subtitle,
        summary: params.doc.summary,
        sections: params.doc.sections,
        downloadUrl: params.downloadUrl,
        format: params.format,
      });
      const result = await dispatchComm({
        admin,
        workspaceId,
        channel: "email",
        to: { email: rec.email },
        subject: `${params.doc.title} — ${params.from} a ${params.to}`,
        text: `${params.doc.title}\n${params.doc.subtitle}\n\n${params.doc.summary}\n\nBaixe o arquivo: ${params.downloadUrl}`,
        html,
        eventType: "report_delivery",
        dedupeKey: `report:${runId}:${rec.email}`,
        metadata: { run_id: runId, report_kind: params.doc.title, recipient: rec.email },
        origin: params.origin,
        skipPlanLimit: true,
      });
      if (result.ok) {
        sent++;
        if (deliveryId)
          await admin
            .from("cf_report_deliveries")
            .update({ status: "sent", attempts: 1, comm_message_id: result.messageId, sent_at: new Date().toISOString() })
            .eq("id", deliveryId);
      } else {
        failed++;
        if (deliveryId)
          await admin
            .from("cf_report_deliveries")
            .update({ status: "failed", attempts: 1, last_error: (result.error ?? result.skipReason ?? "Falha no envio.").slice(0, 400) })
            .eq("id", deliveryId);
      }
    } catch (err) {
      failed++;
      if (deliveryId)
        await admin
          .from("cf_report_deliveries")
          .update({ status: "failed", attempts: 1, last_error: (err instanceof Error ? err.message : "Erro no envio.").slice(0, 400) })
          .eq("id", deliveryId);
    }
  }
  return { sent, failed };
}

/** Executa um agendamento (usado pelo botão "Executar agora" e pelo cron). */
export async function executeSchedule(params: {
  admin: SupabaseClient;
  schedule: Record<string, unknown>;
  origin: string;
  triggeredBy: "schedule" | "manual" | "retry";
  userId?: string;
}): Promise<{ run_id: string; status: string; sent: number; failed: number }> {
  const { admin, schedule, origin } = params;
  const workspaceId = str(schedule["workspace_id"]);
  const input = normalizeScheduleInput(schedule);
  const today = todayIso();
  const period = resolveReportPeriod(input.period_mode, input.frequency, today);
  const { data: run, error } = await admin
    .from("cf_report_runs")
    .insert({
      workspace_id: workspaceId,
      schedule_id: schedule["id"] ? str(schedule["id"]) : null,
      template_id: input.template_id,
      report_kind: input.report_kind,
      format: input.format,
      period_from: period.from,
      period_to: period.to,
      status: "pending",
      recipients_total: input.recipients.length,
      triggered_by: params.triggeredBy,
      created_by: params.userId ?? null,
    })
    .select("id")
    .single();
  if (error || !run) throw new ResponseError("Não foi possível registrar a execução do relatório.", 500);
  const runId = String(run.id);
  try {
    const kindLabel = REPORT_KINDS.find((k) => k.key === input.report_kind)?.label ?? "Relatório";
    const generated = await generateAndStore({
      admin,
      workspaceId,
      kind: input.report_kind,
      format: input.format,
      from: period.from,
      to: period.to,
      runId,
      baseName: `${kindLabel}-${period.from}_a_${period.to}`,
    });
    await admin.from("cf_report_runs").update({ artifact_id: generated.artifactId }).eq("id", runId);
    const downloadUrl = `${origin}/api/public/cf-report-file?token=${generated.token}`;
    const { sent, failed } = await deliverToRecipients({
      admin,
      workspaceId,
      runId,
      recipients: input.recipients,
      doc: generated.doc,
      format: input.format,
      from: period.from,
      to: period.to,
      downloadUrl,
      origin,
    });
    const status = failed === 0 ? "sent" : sent > 0 ? "partial" : "failed";
    await admin
      .from("cf_report_runs")
      .update({
        status,
        recipients_sent: sent,
        recipients_failed: failed,
        error: failed > 0 ? `${failed} destinatário(s) com falha de envio.` : "",
        finished_at: new Date().toISOString(),
      })
      .eq("id", runId);
    if (schedule["id"]) {
      const next = computeNextRun(input, new Date());
      await admin
        .from("cf_report_schedules")
        .update({
          last_run_at: new Date().toISOString(),
          last_status: status,
          last_error: failed > 0 ? `${failed} falha(s) de envio.` : "",
          next_run_at: next.toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", str(schedule["id"]));
    }
    return { run_id: runId, status, sent, failed };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao gerar relatório.";
    await admin
      .from("cf_report_runs")
      .update({ status: "failed", error: message.slice(0, 500), finished_at: new Date().toISOString() })
      .eq("id", runId);
    if (schedule["id"]) {
      await admin
        .from("cf_report_schedules")
        .update({ last_run_at: new Date().toISOString(), last_status: "failed", last_error: message.slice(0, 400) })
        .eq("id", str(schedule["id"]));
    }
    throw err;
  }
}

/** Executado pelo cron: dispara agendamentos vencidos de todas as empresas. */
export async function runDueReportSchedules(admin: SupabaseClient, origin: string): Promise<{ processed: number; failed: number }> {
  const nowIso = new Date().toISOString();
  const { data } = await admin
    .from("cf_report_schedules")
    .select("*")
    .eq("enabled", true)
    .lte("next_run_at", nowIso)
    .order("next_run_at", { ascending: true })
    .limit(25);
  let processed = 0;
  let failed = 0;
  for (const schedule of (data ?? []) as Array<Record<string, unknown>>) {
    try {
      await executeSchedule({ admin, schedule, origin, triggeredBy: "schedule" });
      processed++;
    } catch {
      failed++;
    }
  }
  return { processed, failed };
}

export async function handleReportsAuto(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, url, action, body, id } = ctx;
  assertCan(ctx.access, "reports", req.method === "GET" ? "view" : "edit");
  const { assertModuleAccess } = await import("./white-label.server");
  await assertModuleAccess(admin, { workspaceId: auth.workspaceId, userId: auth.userId, moduleKey: "advanced_reports" });
  const ws = auth.workspaceId;

  if (req.method === "GET" && action === "meta") {
    return jsonResponse(req, {
      data: { kinds: REPORT_KINDS, indicators: REPORT_INDICATORS, branding: await loadBranding(admin, ws) },
      error: null,
    });
  }

  if (req.method === "GET" && action === "templates") {
    const { data } = await admin.from("cf_report_templates").select("*").eq("workspace_id", ws).order("created_at", { ascending: false }).limit(100);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "POST" && action === "template-save") {
    const name = str(body["name"]).trim().slice(0, 140);
    if (name.length < 3) throw new ResponseError("Informe um nome para o modelo.", 400);
    const kind = REPORT_KINDS.some((k) => k.key === str(body["report_kind"])) ? str(body["report_kind"]) : "daily_summary";
    const format = ["pdf", "csv", "xlsx"].includes(str(body["format"])) ? str(body["format"]) : "pdf";
    const indicators = Array.isArray(body["indicators"]) ? (body["indicators"] as unknown[]).map(String) : [];
    const branding = body["branding"] && typeof body["branding"] === "object" ? (body["branding"] as Record<string, unknown>) : {};
    const payload = {
      workspace_id: ws,
      name,
      report_kind: kind,
      format,
      indicators,
      branding,
      is_active: body["is_active"] !== false,
      updated_at: new Date().toISOString(),
    };
    const query = id
      ? admin.from("cf_report_templates").update(payload).eq("id", id).eq("workspace_id", ws).select("id").maybeSingle()
      : admin.from("cf_report_templates").insert({ ...payload, created_by: auth.userId }).select("id").single();
    const { data, error } = await query;
    if (error || !data) throw new ResponseError("Não foi possível salvar o modelo de relatório.", 500);
    return jsonResponse(req, { data: { saved: true, id: String(data.id) }, error: null });
  }

  if (req.method === "GET" && action === "schedules") {
    const { data } = await admin.from("cf_report_schedules").select("*").eq("workspace_id", ws).order("created_at", { ascending: false }).limit(100);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "POST" && action === "schedule-save") {
    const input = normalizeScheduleInput(body);
    const errors = validateScheduleInput(input);
    if (errors.length > 0) throw new ResponseError(errors.join(" "), 400);
    const next = computeNextRun(input, new Date());
    const payload = {
      workspace_id: ws,
      template_id: input.template_id,
      name: input.name,
      report_kind: input.report_kind,
      frequency: input.frequency,
      weekday: input.weekday,
      day_of_month: input.day_of_month,
      send_time: input.send_time,
      timezone: input.timezone,
      period_mode: input.period_mode,
      format: input.format,
      recipients: input.recipients,
      indicators: input.indicators,
      enabled: input.enabled,
      next_run_at: next.toISOString(),
      updated_at: new Date().toISOString(),
    };
    const query = id
      ? admin.from("cf_report_schedules").update(payload).eq("id", id).eq("workspace_id", ws).select("id").maybeSingle()
      : admin.from("cf_report_schedules").insert({ ...payload, created_by: auth.userId }).select("id").single();
    const { data, error } = await query;
    if (error || !data) throw new ResponseError("Não foi possível salvar o agendamento.", 500);
    return jsonResponse(req, { data: { saved: true, id: String(data.id), next_run_at: next.toISOString() }, error: null });
  }

  if (req.method === "POST" && action === "schedule-toggle") {
    const enabled = body["enabled"] === true;
    const { data: current } = await admin.from("cf_report_schedules").select("*").eq("id", id).eq("workspace_id", ws).maybeSingle();
    if (!current) throw new ResponseError("Agendamento não encontrado.", 404);
    const input = normalizeScheduleInput(current as Record<string, unknown>);
    const next = enabled ? computeNextRun(input, new Date()).toISOString() : null;
    const { error } = await admin
      .from("cf_report_schedules")
      .update({ enabled, next_run_at: next, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("workspace_id", ws);
    if (error) throw new ResponseError("Não foi possível alterar o agendamento.", 500);
    return jsonResponse(req, { data: { saved: true, enabled, next_run_at: next }, error: null });
  }

  if (req.method === "DELETE" && id) {
    const { error } = await admin.from("cf_report_schedules").delete().eq("id", id).eq("workspace_id", ws);
    if (error) throw new ResponseError("Não foi possível excluir o agendamento.", 500);
    return jsonResponse(req, { data: { deleted: true }, error: null });
  }

  if (req.method === "POST" && action === "run-now") {
    const { data: schedule } = await admin.from("cf_report_schedules").select("*").eq("id", id).eq("workspace_id", ws).maybeSingle();
    if (!schedule) throw new ResponseError("Agendamento não encontrado.", 404);
    const result = await executeSchedule({
      admin,
      schedule: schedule as Record<string, unknown>,
      origin: ctx.origin,
      triggeredBy: "manual",
      userId: auth.userId,
    });
    return jsonResponse(req, { data: result, error: null });
  }

  if (req.method === "POST" && action === "retry-run") {
    const { data: run } = await admin.from("cf_report_runs").select("*").eq("id", id).eq("workspace_id", ws).maybeSingle();
    if (!run) throw new ResponseError("Execução não encontrada.", 404);
    const { data: failedDeliveries } = await admin
      .from("cf_report_deliveries")
      .select("recipient_email, recipient_name")
      .eq("run_id", id)
      .eq("status", "failed");
    const recipients: ReportRecipient[] = ((failedDeliveries ?? []) as Array<Record<string, unknown>>).map((d) => ({
      email: str(d["recipient_email"]),
      name: str(d["recipient_name"]),
    }));
    if (recipients.length === 0) throw new ResponseError("Não há destinatários com falha para reenviar.", 400);
    const format = (["pdf", "csv", "xlsx"].includes(str(run.format)) ? str(run.format) : "pdf") as ReportFormat;
    const kindLabel = REPORT_KINDS.find((k) => k.key === str(run.report_kind))?.label ?? "Relatório";
    const generated = await generateAndStore({
      admin,
      workspaceId: ws,
      kind: str(run.report_kind),
      format,
      from: str(run.period_from).slice(0, 10),
      to: str(run.period_to).slice(0, 10),
      runId: id,
      baseName: `${kindLabel}-${str(run.period_from).slice(0, 10)}_a_${str(run.period_to).slice(0, 10)}`,
    });
    const downloadUrl = `${ctx.origin}/api/public/cf-report-file?token=${generated.token}`;
    const { sent, failed } = await deliverToRecipients({
      admin,
      workspaceId: ws,
      runId: id,
      recipients,
      doc: generated.doc,
      format,
      from: str(run.period_from).slice(0, 10),
      to: str(run.period_to).slice(0, 10),
      downloadUrl,
      origin: ctx.origin,
    });
    const totalSent = Number(run.recipients_sent ?? 0) + sent;
    const totalFailed = Math.max(0, Number(run.recipients_failed ?? 0) - sent);
    await admin
      .from("cf_report_runs")
      .update({
        status: totalFailed === 0 ? "sent" : totalSent > 0 ? "partial" : "failed",
        recipients_sent: totalSent,
        recipients_failed: totalFailed,
        error: totalFailed > 0 ? `${totalFailed} destinatário(s) com falha de envio.` : "",
      })
      .eq("id", id);
    return jsonResponse(req, { data: { retried: recipients.length, sent, failed }, error: null });
  }

  if (req.method === "GET" && action === "runs") {
    const { data } = await admin
      .from("cf_report_runs")
      .select("id, schedule_id, report_kind, format, period_from, period_to, status, recipients_total, recipients_sent, recipients_failed, error, triggered_by, created_at, finished_at, artifact_id")
      .eq("workspace_id", ws)
      .order("created_at", { ascending: false })
      .limit(80);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "GET" && action === "deliveries") {
    const { data } = await admin
      .from("cf_report_deliveries")
      .select("id, run_id, recipient_email, recipient_name, status, attempts, last_error, sent_at, created_at")
      .eq("workspace_id", ws)
      .eq("run_id", id)
      .order("created_at", { ascending: false })
      .limit(100);
    return jsonResponse(req, { data: data ?? [], error: null });
  }

  if (req.method === "GET" && action === "preview") {
    const kind = REPORT_KINDS.some((k) => k.key === str(url.searchParams.get("kind"))) ? str(url.searchParams.get("kind")) : "daily_summary";
    const today = todayIso();
    const from = /^\d{4}-\d{2}-\d{2}$/.test(str(url.searchParams.get("from"))) ? str(url.searchParams.get("from")) : resolveReportPeriod("last_30_days", "daily", today).from;
    const to = /^\d{4}-\d{2}-\d{2}$/.test(str(url.searchParams.get("to"))) ? str(url.searchParams.get("to")) : today;
    const doc = await buildReportDocument({ admin, workspaceId: ws, kind, from, to });
    return jsonResponse(req, { data: doc, error: null });
  }

  if (req.method === "GET" && action === "download") {
    const { data: artifact } = await admin
      .from("cf_report_artifacts")
      .select("id, filename, mime_type, content_text, expires_at")
      .eq("id", id)
      .eq("workspace_id", ws)
      .maybeSingle();
    if (!artifact) throw new ResponseError("Arquivo não encontrado.", 404);
    if (new Date(str(artifact.expires_at)).getTime() < Date.now()) throw new ResponseError("Arquivo expirado.", 410);
    const mime = str(artifact.mime_type);
    const content = str(artifact.content_text);
    const bytes = mime.includes("spreadsheetml") ? base64ToBytes(content) : new TextEncoder().encode(content);
    return new Response(new Blob([bytes as unknown as BlobPart]), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `attachment; filename="${str(artifact.filename)}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  // Etapa 64 — White Label: o proprietário configura identidade visual e empresas habilitadas
  // dentro das empresas vinculadas ao seu parceiro. O cliente final nunca acessa esta ação.
  if (action === "wl-config") {
    const { assertManager, partnerWorkspaceIds } = await import("./white-label.server");
    const access = await assertManager(admin, auth.userId, ws);
    if (req.method === "GET") {
      const allowed = access.partnerId ? await partnerWorkspaceIds(admin, access.partnerId) : [ws];
      const scopeIds = allowed.length > 0 ? allowed : [ws];
      const wsRes = await admin.from("cf_workspaces").select("id, name").in("id", scopeIds).order("name", { ascending: true }).limit(200);
      const tplRes = await admin
        .from("cf_report_templates")
        .select("id, workspace_id, name, report_kind, format, indicators, branding, is_active")
        .in("workspace_id", scopeIds)
        .order("created_at", { ascending: false })
        .limit(200);
      return jsonResponse(req, {
        data: { workspaces: wsRes.data ?? [], templates: tplRes.data ?? [], scope: access.level },
        error: null,
      });
    }
    if (req.method === "POST") {
      const targetWorkspace = str(body["workspace_id"]) || ws;
      const allowed = access.partnerId ? await partnerWorkspaceIds(admin, access.partnerId) : [ws];
      if (!allowed.includes(targetWorkspace)) {
        throw new ResponseError("Empresa não vinculada ao seu escopo White Label.", 403);
      }
      const name = str(body["name"]).trim().slice(0, 140);
      if (name.length < 3) throw new ResponseError("Informe um nome para o modelo.", 400);
      const kind = REPORT_KINDS.some((k) => k.key === str(body["report_kind"])) ? str(body["report_kind"]) : "daily_summary";
      const format = ["pdf", "csv", "xlsx"].includes(str(body["format"])) ? str(body["format"]) : "pdf";
      const indicators = Array.isArray(body["indicators"]) ? (body["indicators"] as unknown[]).map(String) : [];
      const branding = body["branding"] && typeof body["branding"] === "object" ? (body["branding"] as Record<string, unknown>) : {};
      const { data, error } = await admin
        .from("cf_report_templates")
        .insert({
          workspace_id: targetWorkspace,
          partner_id: access.partnerId,
          name,
          report_kind: kind,
          format,
          indicators,
          branding,
          is_active: true,
          created_by: auth.userId,
        })
        .select("id")
        .single();
      if (error || !data) throw new ResponseError("Não foi possível salvar o modelo White Label.", 500);
      return jsonResponse(req, { data: { saved: true, id: str(data.id) }, error: null });
    }
  }

  return jsonResponse(req, { data: null, error: "Ação de relatórios automáticos não encontrada." }, 404);
}
