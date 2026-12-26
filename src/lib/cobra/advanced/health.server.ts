import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { assertCan } from "../access.server";
import { ResponseError } from "../supabase.server";
import type { AdvCtx } from "./context";
import { recordOpsEvent } from "./ops.server";
import { retryDueWebhookDeliveries } from "./webhooks.server";
import {
  daysUntilIso,
  minutesSince,
  sanitizeErrorText,
  worstStatus,
  type HealthAlert,
  type HealthComponent,
  type HealthStatus,
} from "./health-utils";

/**
 * Etapa 36 — Central de saúde das integrações (visão da empresa).
 * Todos os estados são derivados de dados reais do banco/Storage; nenhuma integração
 * é marcada como operacional sem comprovação (credencial + evidência recente).
 */

export interface CronRunRow {
  id: string;
  trigger: string;
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
  duration_ms: number;
  details: Record<string, unknown>;
  created_at: string;
}

export interface InboundWebhookRow {
  id: string;
  provider: string;
  event_id: string;
  event_type: string;
  status: string;
  signature_valid: boolean | null;
  attempts: number;
  last_error: string;
  received_at: string;
  processed_at: string | null;
}

export interface DeliveryRow {
  id: string;
  event: string;
  status: string;
  attempts: number;
  last_error: string;
  last_status_code: number | null;
  next_attempt_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceHealthPayload {
  generated_at: string;
  scope: "workspace";
  overall: HealthStatus;
  components: HealthComponent[];
  alerts: HealthAlert[];
  cron: {
    last_run: CronRunRow | null;
    next_run_estimated: string | null;
    schedule_confirmed: boolean;
    history: CronRunRow[];
    totals_24h: { runs: number; processed: number; sent: number; failed: number; skipped: number };
  };
  webhooks: {
    configured: number;
    active: number;
    outbound: { delivered: number; failed: number; pending: number };
    inbound: {
      received: number;
      processed: number;
      rejected: number;
      duplicate: number;
      failed: number;
      signature_failures: number;
      reprocess_attempts: number;
    };
    recent_inbound: InboundWebhookRow[];
    recent_failed: DeliveryRow[];
  };
}

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function rec(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

export async function buildWorkspaceHealth(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<WorkspaceHealthPayload> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const since24 = new Date(now - 86400_000).toISOString();

  const dbStart = Date.now();
  const [
    dbRes,
    mpRes,
    mpSyncRes,
    evoRes,
    cronRes,
    hooksRes,
    deliveriesRes,
    inboundRes,
    aiCfgRes,
    aiUsageRes,
    domainsRes,
    backupRes,
    subRes,
    opsErrRes,
    launchRes,
    bucketsRes,
    pushSubsRes,
    pushSentRes,
  ] = await Promise.all([
    admin.from("cf_workspaces").select("id").eq("id", workspaceId).maybeSingle(),
    admin
      .from("cf_mp_credentials")
      .select("access_token_last4, environment, pix_enabled, webhook_secret_last4, updated_at")
      .eq("workspace_id", workspaceId)
      .limit(1),
    admin
      .from("cf_charges")
      .select("mp_last_checked_at")
      .eq("workspace_id", workspaceId)
      .not("mp_last_checked_at", "is", null)
      .order("mp_last_checked_at", { ascending: false })
      .limit(1),
    admin
      .from("cf_evolution_config")
      .select("base_url, selected_instance, connection_status, last_checked_at, last_error")
      .eq("workspace_id", workspaceId)
      .limit(1),
    admin
      .from("cf_automation_runs")
      .select("id, trigger, processed, sent, failed, skipped, duration_ms, details, created_at")
      .eq("workspace_id", workspaceId)
      .eq("trigger", "cron")
      .order("created_at", { ascending: false })
      .limit(20),
    admin.from("cf_webhooks").select("id, is_active").eq("workspace_id", workspaceId).limit(50),
    admin
      .from("cf_webhook_deliveries")
      .select("id, event, status, attempts, last_error, last_status_code, next_attempt_at, created_at, updated_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(60),
    admin
      .from("cf_webhook_inbound_events")
      .select("id, provider, event_id, event_type, status, signature_valid, attempts, last_error, received_at, processed_at")
      .eq("workspace_id", workspaceId)
      .order("received_at", { ascending: false })
      .limit(100),
    admin
      .from("cf_ai_provider_config")
      .select("enabled, provider, model, api_key_last4, monthly_request_limit")
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    admin
      .from("cf_ai_usage_logs")
      .select("status")
      .eq("workspace_id", workspaceId)
      .gte("created_at", since24)
      .limit(500),
    admin
      .from("cf_workspace_domains")
      .select("domain, status, ssl_status, ownership_verified, last_checked_at, last_error")
      .eq("workspace_id", workspaceId)
      .limit(20),
    admin
      .from("cf_backup_checks")
      .select("check_kind, status, checked_at")
      .order("checked_at", { ascending: false })
      .limit(30),
    admin
      .from("cf_workspace_subscriptions")
      .select("status, next_due_at, ends_at, billing_type")
      .eq("workspace_id", workspaceId)
      .order("updated_at", { ascending: false })
      .limit(1),
    admin
      .from("cf_ops_events")
      .select("id, category, severity, source, message, created_at")
      .eq("workspace_id", workspaceId)
      .in("severity", ["error", "critical"])
      .gte("created_at", since24)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("cf_launch_checks")
      .select("check_key, status")
      .in("check_key", ["cron_scheduler", "email_delivery", "backup_confirmed", "ssl_issued"]),
    admin.storage.listBuckets().then(
      (r) => ({ data: r.data ?? null, error: r.error }),
      (err: unknown) => ({ data: null, error: { message: String(err) } }),
    ),
    // Etapa 69 — saúde do PWA/notificações: assinaturas ativas e envios de push.
    admin
      .from("cf_push_subscriptions")
      .select("id, active, last_seen_at")
      .eq("workspace_id", workspaceId)
      .limit(500),
    admin
      .from("cf_push_sent")
      .select("id, sent_at")
      .eq("workspace_id", workspaceId)
      .gte("sent_at", since24)
      .limit(500),
  ]);
  const dbLatency = Date.now() - dbStart;

  const components: HealthComponent[] = [];
  const alerts: HealthAlert[] = [];
  const push = (c: Omit<HealthComponent, "checked_at">) =>
    components.push({ ...c, checked_at: nowIso });

  // 1) Supabase / Banco de dados
  const dbOk = !dbRes.error && Boolean(dbRes.data);
  push({
    key: "database",
    label: "Supabase · Banco de dados",
    group: "Plataforma",
    status: dbOk ? (dbLatency > 2500 ? "attention" : "operational") : "failure",
    detail: dbOk
      ? `Consulta de verificação respondida em ${dbLatency} ms.`
      : `Falha ao consultar o banco: ${sanitizeErrorText(dbRes.error?.message ?? "sem resposta")}`,
    evidence: { latency_ms: dbLatency },
    latency_ms: dbLatency,
  });

  // 2) Mercado Pago
  const mpRow = ((mpRes.data ?? []) as unknown as Array<Record<string, unknown>>)[0];
  const mp = rec(mpRow);
  const mpConfigured = Boolean(mpRow && String(mp["access_token_last4"] ?? "").length > 0);
  const mpSync = (mpSyncRes.data ?? [])[0] as Record<string, unknown> | undefined;
  const mpSyncMin = minutesSince(mpSync?.["mp_last_checked_at"], now);
  const mpErrors = ((opsErrRes.data ?? []) as Array<Record<string, unknown>>).filter((e) =>
    /mercado|mercadopago|\bmp\b|pix/i.test(`${String(e["source"] ?? "")} ${String(e["message"] ?? "")}`),
  );
  if (!mpConfigured) {
    push({
      key: "mercado_pago",
      label: "Mercado Pago",
      group: "Pagamentos",
      status: "not_configured",
      detail: "Credenciais do Mercado Pago não cadastradas nesta empresa.",
      evidence: {},
    });
  } else if (mpErrors.length > 0 && (mpSyncMin === null || mpSyncMin > 1440)) {
    push({
      key: "mercado_pago",
      label: "Mercado Pago",
      group: "Pagamentos",
      status: "failure",
      detail: `${mpErrors.length} erro(s) de integração nas últimas 24h: ${sanitizeErrorText(mpErrors[0]?.["message"])}`,
      evidence: { errors_24h: mpErrors.length, environment: mp["environment"] ?? "" },
    });
  } else if (mpSyncMin !== null && mpSyncMin <= 1440) {
    push({
      key: "mercado_pago",
      label: "Mercado Pago",
      group: "Pagamentos",
      status: mpErrors.length > 0 ? "attention" : "operational",
      detail: `Credenciais salvas (ambiente ${String(mp["environment"] ?? "não informado")}). Última sincronização de pagamento há ${mpSyncMin} min.`,
      evidence: { last_sync_minutes: mpSyncMin, errors_24h: mpErrors.length },
    });
  } else {
    push({
      key: "mercado_pago",
      label: "Mercado Pago",
      group: "Pagamentos",
      status: mpErrors.length > 0 ? "attention" : "unverified",
      detail:
        mpErrors.length > 0
          ? `${mpErrors.length} erro(s) de integração nas últimas 24h.`
          : "Credenciais cadastradas, mas ainda sem sincronização de pagamento registrada para comprovar a conexão.",
      evidence: { errors_24h: mpErrors.length },
    });
  }

  // 3) Evolution API / WhatsApp
  const evoRow = ((evoRes.data ?? []) as unknown as Array<Record<string, unknown>>)[0];
  const evo = rec(evoRow);
  const evoConfigured = Boolean(
    evoRow && String(evo["base_url"] ?? "").trim() && String(evo["selected_instance"] ?? "").trim(),
  );
  const evoStatus = String(evo["connection_status"] ?? "not_verified");
  const evoCheckedMin = minutesSince(evo["last_checked_at"], now);
  if (!evoConfigured) {
    push({
      key: "whatsapp",
      label: "Evolution API · WhatsApp",
      group: "Comunicação",
      status: "not_configured",
      detail: "Instância da Evolution API não configurada nesta empresa.",
      evidence: {},
    });
  } else if (evoStatus === "open") {
    push({
      key: "whatsapp",
      label: "Evolution API · WhatsApp",
      group: "Comunicação",
      status: evoCheckedMin !== null && evoCheckedMin > 1440 ? "attention" : "operational",
      detail:
        evoCheckedMin !== null
          ? `Instância conectada (open). Última verificação há ${evoCheckedMin} min.`
          : "Instância conectada (open).",
      evidence: { connection_status: evoStatus, last_checked_at: evo["last_checked_at"] ?? null },
    });
  } else if (evoStatus === "error" || evoStatus === "close" || evoStatus === "closed") {
    push({
      key: "whatsapp",
      label: "Evolution API · WhatsApp",
      group: "Comunicação",
      status: "failure",
      detail: `Instância desconectada (${evoStatus}). ${sanitizeErrorText(evo["last_error"])}`.trim(),
      evidence: { connection_status: evoStatus },
    });
  } else if (evoStatus === "connecting" || evoStatus === "qrcode" || evoStatus === "pairing") {
    push({
      key: "whatsapp",
      label: "Evolution API · WhatsApp",
      group: "Comunicação",
      status: "attention",
      detail: "Instância aguardando leitura do QR Code para conectar.",
      evidence: { connection_status: evoStatus },
    });
  } else {
    push({
      key: "whatsapp",
      label: "Evolution API · WhatsApp",
      group: "Comunicação",
      status: "unverified",
      detail: "Configuração salva, conexão ainda não verificada.",
      evidence: { connection_status: evoStatus },
    });
  }

  // 4) Cron
  const runs = (cronRes.data ?? []) as unknown as CronRunRow[];
  const lastRun = runs[0] ?? null;
  const lastRunMin = minutesSince(lastRun?.created_at, now);
  const launchMap = new Map<string, string>();
  for (const row of (launchRes.data ?? []) as Array<Record<string, unknown>>) {
    launchMap.set(String(row["check_key"] ?? ""), String(row["status"] ?? ""));
  }
  const scheduleConfirmed = launchMap.get("cron_scheduler") === "ok";
  const nextRunEstimated =
    scheduleConfirmed && lastRun ? new Date(Date.parse(lastRun.created_at) + 10 * 60000).toISOString() : null;
  const totals24 = runs
    .filter((r) => Date.parse(r.created_at) >= now - 86400_000)
    .reduce(
      (acc, r) => ({
        runs: acc.runs + 1,
        processed: acc.processed + num(r.processed),
        sent: acc.sent + num(r.sent),
        failed: acc.failed + num(r.failed),
        skipped: acc.skipped + num(r.skipped),
      }),
      { runs: 0, processed: 0, sent: 0, failed: 0, skipped: 0 },
    );
  if (!lastRun) {
    push({
      key: "cron",
      label: "Cron · Automação agendada",
      group: "Automação",
      status: "unverified",
      detail: "Nenhuma execução do cron registrada para esta empresa.",
      evidence: { schedule_confirmed: scheduleConfirmed },
    });
  } else if (lastRunMin !== null && lastRunMin <= 30) {
    push({
      key: "cron",
      label: "Cron · Automação agendada",
      group: "Automação",
      status: num(lastRun.failed) > 0 ? "attention" : "operational",
      detail: `Última execução há ${lastRunMin} min · ${num(lastRun.processed)} processada(s), ${num(lastRun.sent)} enviada(s), ${num(lastRun.failed)} falha(s).`,
      evidence: { last_run: lastRun.created_at, duration_ms: num(lastRun.duration_ms) },
    });
  } else if (lastRunMin !== null && lastRunMin <= 120) {
    push({
      key: "cron",
      label: "Cron · Automação agendada",
      group: "Automação",
      status: "attention",
      detail: `Última execução há ${lastRunMin} min (acima do intervalo esperado de 10 min).`,
      evidence: { last_run: lastRun.created_at },
    });
  } else {
    push({
      key: "cron",
      label: "Cron · Automação agendada",
      group: "Automação",
      status: "failure",
      detail: `Sem execução do cron há ${lastRunMin} min. Confirme o agendador externo.`,
      evidence: { last_run: lastRun.created_at },
    });
  }

  // 5) Webhooks
  const hooks = (hooksRes.data ?? []) as Array<Record<string, unknown>>;
  const activeHooks = hooks.filter((h) => h["is_active"] === true).length;
  const deliveries = (deliveriesRes.data ?? []) as unknown as DeliveryRow[];
  const outbound = {
    delivered: deliveries.filter((d) => d.status === "delivered").length,
    failed: deliveries.filter((d) => d.status === "failed").length,
    pending: deliveries.filter((d) => d.status === "pending").length,
  };
  const inboundRows = (inboundRes.data ?? []) as unknown as InboundWebhookRow[];
  const inbound = {
    received: inboundRows.length,
    processed: inboundRows.filter((r) => r.status === "processed").length,
    rejected: inboundRows.filter((r) => r.status === "rejected").length,
    duplicate: inboundRows.filter((r) => r.status === "duplicate").length,
    failed: inboundRows.filter((r) => r.status === "failed").length,
    signature_failures: inboundRows.filter((r) => r.signature_valid === false).length,
    reprocess_attempts: inboundRows.reduce((acc, r) => acc + Math.max(0, num(r.attempts) - 1), 0),
  };
  const failed24 = deliveries.filter(
    (d) => d.status === "failed" && Date.parse(d.created_at) >= now - 86400_000,
  ).length;
  if (hooks.length === 0 && inboundRows.length === 0) {
    push({
      key: "webhooks",
      label: "Webhooks",
      group: "Integrações",
      status: "not_configured",
      detail: "Nenhum webhook de saída cadastrado e nenhum evento de entrada recebido.",
      evidence: {},
    });
  } else if (failed24 > 0 || inbound.failed > 0 || inbound.signature_failures > 0) {
    push({
      key: "webhooks",
      label: "Webhooks",
      group: "Integrações",
      status: failed24 >= 3 || inbound.signature_failures >= 3 ? "failure" : "attention",
      detail: `${failed24} entrega(s) com falha em 24h · ${inbound.failed} evento(s) de entrada com falha · ${inbound.signature_failures} assinatura(s) inválida(s).`,
      evidence: { outbound, inbound },
    });
  } else {
    push({
      key: "webhooks",
      label: "Webhooks",
      group: "Integrações",
      status: "operational",
      detail: `${activeHooks} webhook(s) ativo(s) · ${outbound.delivered} entrega(s) concluída(s) · ${inbound.processed} evento(s) de entrada processado(s).`,
      evidence: { outbound, inbound },
    });
  }

  // 6) IA
  const aiCfg = rec(aiCfgRes.data);
  const aiConfigured = Boolean(aiCfgRes.data && aiCfg["enabled"] === true && String(aiCfg["api_key_last4"] ?? "").length > 0);
  const aiRows = (aiUsageRes.data ?? []) as Array<Record<string, unknown>>;
  const aiOk = aiRows.filter((r) => r["status"] === "ok" || r["status"] === "cached").length;
  const aiErr = aiRows.filter((r) => r["status"] === "error").length;
  if (!aiConfigured) {
    push({
      key: "ai",
      label: "Inteligência artificial",
      group: "Inteligência",
      status: "not_configured",
      detail: "Provedor de IA não habilitado ou sem chave cadastrada.",
      evidence: {},
    });
  } else if (aiErr > 0 && aiOk === 0) {
    push({
      key: "ai",
      label: "Inteligência artificial",
      group: "Inteligência",
      status: "failure",
      detail: `${aiErr} chamada(s) com erro nas últimas 24h e nenhuma bem-sucedida.`,
      evidence: { ok_24h: aiOk, errors_24h: aiErr },
    });
  } else if (aiOk > 0) {
    push({
      key: "ai",
      label: "Inteligência artificial",
      group: "Inteligência",
      status: aiErr > 0 ? "attention" : "operational",
      detail: `${aiOk} chamada(s) concluída(s) nas últimas 24h${aiErr > 0 ? ` · ${aiErr} erro(s)` : ""}.`,
      evidence: { ok_24h: aiOk, errors_24h: aiErr, provider: aiCfg["provider"] ?? "" },
    });
  } else {
    push({
      key: "ai",
      label: "Inteligência artificial",
      group: "Inteligência",
      status: "unverified",
      detail: "Provedor habilitado, sem chamadas registradas nas últimas 24h.",
      evidence: {},
    });
  }

  // 7) Armazenamento
  const buckets = (bucketsRes.data ?? []) as unknown as Array<Record<string, unknown>>;
  const storageErr = bucketsRes.error ? String((bucketsRes.error as { message?: string }).message ?? "erro") : "";
  push({
    key: "storage",
    label: "Armazenamento (Storage)",
    group: "Plataforma",
    status: storageErr ? "failure" : buckets.length > 0 ? "operational" : "attention",
    detail: storageErr
      ? `Falha ao consultar o Storage: ${sanitizeErrorText(storageErr)}`
      : buckets.length > 0
        ? `${buckets.length} bucket(s) disponível(is).`
        : "Storage acessível, porém sem buckets criados.",
    evidence: { buckets: buckets.length },
  });

  // 8) E-mail transacional
  const emailConfirmed = launchMap.get("email_delivery") === "ok";
  push({
    key: "email",
    label: "E-mail transacional",
    group: "Comunicação",
    status: emailConfirmed ? "operational" : "unverified",
    detail: emailConfirmed
      ? "Envio de e-mails transacionais conferido no checklist de prontidão."
      : "Envio de e-mails é feito pelo provedor de autenticação; sem confirmação registrada no checklist de prontidão.",
    evidence: { launch_check: launchMap.get("email_delivery") ?? "pending" },
  });

  // 8.1) PWA e notificações push (Etapa 69)
  const pushSubs = (pushSubsRes.data ?? []) as Array<Record<string, unknown>>;
  const pushActive = pushSubs.filter((s) => s["active"] !== false).length;
  const pushSent24h = (pushSentRes.data ?? []).length;
  const vapidReady =
    String(process.env["VAPID_PUBLIC_KEY"] ?? "").trim().length > 0 &&
    String(process.env["VAPID_PRIVATE_KEY"] ?? "").trim().length > 0;
  push({
    key: "pwa_push",
    label: "PWA e notificações push",
    group: "Comunicação",
    status: !vapidReady
      ? "not_configured"
      : pushActive > 0
        ? "operational"
        : "attention",
    detail: !vapidReady
      ? "Chaves VAPID não configuradas no servidor: o app usa apenas notificações locais."
      : `${pushActive} dispositivo(s) inscrito(s) · ${pushSent24h} notificação(ões) enviada(s) nas últimas 24h.`,
    evidence: { active_subscriptions: pushActive, sent_24h: pushSent24h, vapid_configured: vapidReady },
  });

  // 9) Domínios e SSL
  const domains = (domainsRes.data ?? []) as Array<Record<string, unknown>>;
  if (domains.length === 0) {
    push({
      key: "domains_ssl",
      label: "Domínios e SSL",
      group: "Plataforma",
      status: "not_configured",
      detail: "Nenhum domínio próprio cadastrado (uso do endereço padrão da plataforma).",
      evidence: {},
    });
  } else {
    const failed = domains.filter((d) => d["status"] === "failed" || d["ssl_status"] === "failed").length;
    const pending = domains.filter(
      (d) => d["status"] === "pending" || d["ssl_status"] === "pending" || d["ssl_status"] === "not_configured",
    ).length;
    const active = domains.filter(
      (d) => d["status"] === "verified" && d["ssl_status"] === "issued" && d["ownership_verified"] === true,
    ).length;
    push({
      key: "domains_ssl",
      label: "Domínios e SSL",
      group: "Plataforma",
      status: failed > 0 ? "failure" : pending > 0 ? "attention" : active > 0 ? "operational" : "unverified",
      detail: `${active} ativo(s) · ${pending} pendente(s) · ${failed} com falha.`,
      evidence: { total: domains.length, active, pending, failed },
    });
  }

  // 10) Backup (Etapa 45) — estado real: conferência só conta com evidência recente.
  const backups = (backupRes.data ?? []) as Array<Record<string, unknown>>;
  const lastBackupOk = backups.find((b) => b["status"] === "ok");
  const lastBackupFailed = backups.find((b) => b["status"] === "failed");
  const backupAgeDays = lastBackupOk ? Math.floor((now - Date.parse(String(lastBackupOk["checked_at"]))) / 86400_000) : null;
  const readinessRes = await admin.rpc("cf_backup_readiness");
  const readiness = rec(readinessRes.data);
  const readinessChecks = rec(readiness["checks"]);
  const effectiveKind = (k: string) => String(rec(readinessChecks[k])["effective_status"] ?? "not_confirmed");
  const requiredKinds = ["database", "storage", "secrets", "retention", "frequency", "responsible"];
  const confirmedKinds = requiredKinds.filter((k) => effectiveKind(k) === "ok");
  const failedKinds = Object.keys(readinessChecks).filter((k) => effectiveKind(k) === "failed");
  const restoreTest = rec(readiness["restore_test"]);
  const restoreValid = restoreTest["valid"] === true;
  const secretsPending = Number(rec(readiness["secrets"])["pending"] ?? 0) || 0;
  const integrityRows = Array.isArray(readiness["integrity"]) ? (readiness["integrity"] as Array<Record<string, unknown>>) : [];
  const refRows = Array.isArray(readiness["storage_references"]) ? (readiness["storage_references"] as Array<Record<string, unknown>>) : [];
  const integrityMismatches = integrityRows.reduce((acc, r) => acc + (Number(r["mismatch_count"] ?? 0) || 0), 0);
  const missingObjects = refRows.reduce((acc, r) => acc + (Number(r["missing_count"] ?? 0) || 0), 0);
  const readinessError = readinessRes.error ? sanitizeErrorText(readinessRes.error.message) : "";
  if (readinessError) {
    push({
      key: "backup",
      label: "Backup e recuperação",
      group: "Plataforma",
      status: "unverified",
      detail: `Não foi possível ler a prontidão de backup: ${readinessError}`,
      evidence: {},
    });
  } else if (failedKinds.length > 0 || integrityMismatches > 0 || missingObjects > 0) {
    push({
      key: "backup",
      label: "Backup e recuperação",
      group: "Plataforma",
      status: "failure",
      detail: `Falha ou divergência: ${failedKinds.join(", ") || "integridade"} · divergências: ${integrityMismatches} · arquivos ausentes: ${missingObjects}.`,
      evidence: { failed_kinds: failedKinds, integrity_mismatches: integrityMismatches, missing_storage_objects: missingObjects },
    });
  } else if (confirmedKinds.length === 0 && !restoreValid) {
    push({
      key: "backup",
      label: "Backup e recuperação",
      group: "Plataforma",
      status: "unverified",
      detail: "Nenhuma conferência de backup com evidência registrada.",
      evidence: { last_check_at: lastBackupOk?.["checked_at"] ?? null },
    });
  } else if (confirmedKinds.length === requiredKinds.length && restoreValid && secretsPending === 0) {
    push({
      key: "backup",
      label: "Backup e recuperação",
      group: "Plataforma",
      status: "operational",
      detail: "Conferências de banco, Storage, segredos, retenção, frequência e responsável comprovadas, com teste de restauração válido.",
      evidence: { confirmed_kinds: confirmedKinds, restore_test_valid: true, last_check_at: lastBackupOk?.["checked_at"] ?? null },
    });
  } else {
    push({
      key: "backup",
      label: "Backup e recuperação",
      group: "Plataforma",
      status: "attention",
      detail: `Conferências comprovadas: ${confirmedKinds.length}/${requiredKinds.length} · teste de restauração ${restoreValid ? "válido" : "pendente"} · segredos pendentes: ${secretsPending}.`,
      evidence: { confirmed_kinds: confirmedKinds, restore_test_valid: restoreValid, secrets_pending: secretsPending },
    });
  }

  // Alertas derivados
  const sub = rec(((subRes.data ?? []) as unknown as Array<Record<string, unknown>>)[0]);
  const subDueIn = daysUntilIso(sub["next_due_at"], now);
  const trialIn = daysUntilIso(sub["ends_at"], now);
  const byKey = new Map<string, HealthComponent>(components.map((c) => [c.key, c] as const));
  const alertIf = (cond: boolean, a: HealthAlert) => {
    if (cond) alerts.push(a);
  };
  alertIf(byKey.get("whatsapp")?.status === "failure", {
    key: "whatsapp_disconnected",
    component: "whatsapp",
    severity: "error",
    title: "WhatsApp desconectado",
    detail: "A instância da Evolution API está desconectada. Releia o QR Code em Integrações.",
    link: "/integracoes",
  });
  alertIf(byKey.get("mercado_pago")?.status === "failure", {
    key: "mp_failure",
    component: "mercado_pago",
    severity: "error",
    title: "Falhas na integração com o Mercado Pago",
    detail: "Foram registrados erros recentes de integração. Verifique as credenciais e o webhook.",
    link: "/integracoes",
  });
  alertIf(byKey.get("cron")?.status === "failure", {
    key: "cron_stale",
    component: "cron",
    severity: "error",
    title: "Cron sem execução recente",
    detail: "A automação agendada não registra execução há mais de 2 horas.",
    link: "/automacao",
  });
  alertIf(byKey.get("webhooks")?.status === "failure" || byKey.get("webhooks")?.status === "attention", {
    key: "webhook_errors",
    component: "webhooks",
    severity: byKey.get("webhooks")?.status === "failure" ? "error" : "warn",
    title: "Webhooks com erros",
    detail: "Há entregas com falha ou eventos de entrada rejeitados. Revise os endpoints e assinaturas.",
    link: "/desenvolvedor",
  });
  alertIf(byKey.get("storage")?.status === "failure", {
    key: "storage_unavailable",
    component: "storage",
    severity: "critical",
    title: "Storage indisponível",
    detail: "Não foi possível consultar o armazenamento de arquivos.",
    link: "/auditoria",
  });
  alertIf(byKey.get("domains_ssl")?.status === "failure", {
    key: "ssl_problem",
    component: "domains_ssl",
    severity: "error",
    title: "Problema de SSL em domínio próprio",
    detail: "Há domínio com falha de verificação ou certificado SSL.",
    link: "/comercial",
  });
  alertIf(byKey.get("backup")?.status === "failure" || byKey.get("backup")?.status === "unverified", {
    key: "backup_unconfirmed",
    component: "backup",
    severity: "warn",
    title: "Backup sem confirmação",
    detail: "Nenhuma conferência de backup OK recente foi registrada.",
    link: "/auditoria",
  });
  alertIf(subDueIn !== null && subDueIn <= 7 && String(sub["status"] ?? "") === "active", {
    key: "subscription_due",
    component: "subscription",
    severity: subDueIn !== null && subDueIn < 0 ? "error" : "warn",
    title: subDueIn !== null && subDueIn < 0 ? "Mensalidade vencida" : `Assinatura vence em ${subDueIn} dia(s)`,
    detail: "Regularize a assinatura para manter todos os recursos do plano ativos.",
    link: "/assinatura",
  });
  alertIf(trialIn !== null && trialIn <= 3 && String(sub["status"] ?? "") === "trial", {
    key: "trial_ending",
    component: "subscription",
    severity: "warn",
    title: trialIn !== null && trialIn < 0 ? "Período de teste encerrado" : `Teste gratuito termina em ${trialIn} dia(s)`,
    detail: "Escolha um plano para continuar usando todos os recursos.",
    link: "/assinatura",
  });
  const recentErrors = (opsErrRes.data ?? []) as Array<Record<string, unknown>>;
  alertIf(recentErrors.length >= 3, {
    key: "repeated_failures",
    component: "ops",
    severity: "warn",
    title: "Falhas repetidas nas últimas 24h",
    detail: `${recentErrors.length} eventos de erro/crítico registrados. Último: ${sanitizeErrorText(recentErrors[0]?.["message"])}`,
    link: "/auditoria",
  });

  return {
    generated_at: nowIso,
    scope: "workspace",
    overall: worstStatus(components.map((c) => c.status)),
    components,
    alerts,
    cron: {
      last_run: lastRun,
      next_run_estimated: nextRunEstimated,
      schedule_confirmed: scheduleConfirmed,
      history: runs,
      totals_24h: totals24,
    },
    webhooks: {
      configured: hooks.length,
      active: activeHooks,
      outbound,
      inbound,
      recent_inbound: inboundRows.slice(0, 25),
      recent_failed: deliveries.filter((d) => d.status === "failed").slice(0, 15),
    },
  };
}

async function saveSnapshots(
  admin: SupabaseClient,
  workspaceId: string,
  components: HealthComponent[],
  userId: string,
) {
  const rows = components.map((c) => ({
    scope: "workspace",
    workspace_id: workspaceId,
    component: c.key,
    status: c.status,
    detail: c.detail.slice(0, 500),
    evidence: c.evidence,
    latency_ms: c.latency_ms ?? null,
    checked_by: userId,
  }));
  if (rows.length) await admin.from("cf_health_snapshots").insert(rows);
}

/** Endpoint da seção "health" (Central de Saúde das Integrações da empresa). */
export async function handleHealth(ctx: AdvCtx): Promise<Response> {
  const { req, admin, auth, body, action } = ctx;
  assertCan(ctx.access, "reports", "view");

  if (req.method === "GET") {
    const payload = await buildWorkspaceHealth(admin, auth.workspaceId);
    return jsonResponse(req, { data: payload, error: null });
  }

  if (req.method === "POST" && action === "check") {
    const payload = await buildWorkspaceHealth(admin, auth.workspaceId);
    await saveSnapshots(admin, auth.workspaceId, payload.components, auth.userId);
    return jsonResponse(req, { data: payload, error: null });
  }

  if (req.method === "POST" && action === "reprocess-webhook") {
    assertCan(ctx.access, "developer", "edit");
    const deliveryId = String(body["delivery_id"] ?? "").trim();
    if (!deliveryId) throw new ResponseError("Informe a entrega de webhook a reprocessar.", 400);
    const { data: delivery } = await admin
      .from("cf_webhook_deliveries")
      .select("id, status, attempts, event")
      .eq("id", deliveryId)
      .eq("workspace_id", auth.workspaceId)
      .maybeSingle();
    if (!delivery) throw new ResponseError("Entrega de webhook não encontrada.", 404);
    if (delivery.status === "delivered")
      throw new ResponseError("Esta entrega já foi concluída; reprocessamento não é necessário.", 409);
    if (num(delivery.attempts) >= 4)
      throw new ResponseError("Limite de tentativas atingido. Revise o endpoint antes de tentar novamente.", 409);
    const { error } = await admin
      .from("cf_webhook_deliveries")
      .update({ status: "pending", next_attempt_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", deliveryId)
      .eq("workspace_id", auth.workspaceId);
    if (error) throw new ResponseError("Não foi possível preparar o reprocessamento.", 500);
    const result = await retryDueWebhookDeliveries({ admin, workspaceId: auth.workspaceId, limit: 5 });
    await recordOpsEvent(admin, {
      workspaceId: auth.workspaceId,
      category: "webhook",
      severity: "info",
      source: "health.reprocess",
      message: `Reprocessamento autorizado da entrega ${deliveryId} (${String(delivery.event ?? "")}).`,
      context: { delivery_id: deliveryId, retried: result.retried, delivered: result.delivered, failed: result.failed },
    });
    return jsonResponse(req, { data: { delivery_id: deliveryId, ...result }, error: null });
  }

  throw new ResponseError("Operação de saúde não encontrada.", 404);
}
