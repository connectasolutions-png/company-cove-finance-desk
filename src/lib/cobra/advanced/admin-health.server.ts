import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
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
 * Etapa 36 — Central de saúde da plataforma (somente administrador global).
 * Consolida o estado real de Supabase/banco, Storage, Mercado Pago da plataforma,
 * Evolution API global, cron, webhooks, IA, e-mail, domínios/SSL e backup.
 * Nenhuma integração é marcada como operacional sem evidência registrada.
 */

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}
function rec(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

export interface PlatformWorkspaceHealthRow {
  workspace_id: string;
  name: string;
  mp: HealthStatus;
  whatsapp: HealthStatus;
  domains: HealthStatus;
  cron: HealthStatus;
  overall: HealthStatus;
}

export async function buildPlatformHealth(admin: SupabaseClient) {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const since24 = new Date(now - 86400_000).toISOString();

  const dbStart = Date.now();
  const [
    dbRes,
    bucketsRes,
    mpRes,
    evoRes,
    cronRes,
    hooksRes,
    deliveriesRes,
    inboundRes,
    aiRes,
    domainsRes,
    backupRes,
    launchRes,
    subRes,
    opsErrRes,
    wsRes,
    wsMpRes,
    wsEvoRes,
    wsDomRes,
    wsCronRes,
    pushSubsRes,
    pushSentRes,
    rateHitsRes,
  ] = await Promise.all([
    admin.from("cf_workspaces").select("id", { count: "exact", head: true }),
    admin.storage.listBuckets().then(
      (r) => ({ data: r.data ?? null, error: r.error }),
      (err: unknown) => ({ data: null, error: { message: String(err) } }),
    ),
    admin
      .from("cf_platform_mp_credentials")
      .select("access_token_last4, environment, webhook_secret_last4, updated_at")
      .eq("id", "global")
      .maybeSingle(),
    admin
      .from("cf_platform_evolution_config")
      .select("base_url, selected_instance, connection_status, last_checked_at, last_error")
      .eq("id", "global")
      .maybeSingle(),
    admin
      .from("cf_automation_runs")
      .select("id, workspace_id, trigger, processed, sent, failed, skipped, duration_ms, created_at")
      .eq("trigger", "cron")
      .order("created_at", { ascending: false })
      .limit(40),
    admin.from("cf_webhooks").select("id, is_active").limit(500),
    admin
      .from("cf_webhook_deliveries")
      .select("id, workspace_id, event, status, attempts, last_error, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("cf_webhook_inbound_events")
      .select("id, workspace_id, provider, event_id, event_type, status, signature_valid, attempts, last_error, received_at")
      .order("received_at", { ascending: false })
      .limit(200),
    admin
      .from("cf_ai_usage_logs")
      .select("status")
      .gte("created_at", since24)
      .limit(1000),
    admin
      .from("cf_workspace_domains")
      .select("domain, workspace_id, status, ssl_status, ownership_verified, last_checked_at")
      .limit(200),
    admin
      .from("cf_backup_checks")
      .select("check_kind, status, checked_at")
      .order("checked_at", { ascending: false })
      .limit(40),
    admin
      .from("cf_launch_checks")
      .select("check_key, status")
      .in("check_key", ["cron_scheduler", "email_delivery", "backup_confirmed", "ssl_issued"]),
    admin
      .from("cf_workspace_subscriptions")
      .select("workspace_id, status, next_due_at, ends_at")
      .in("status", ["active", "trial", "past_due", "overdue"])
      .limit(500),
    admin
      .from("cf_ops_events")
      .select("id, workspace_id, category, severity, source, message, created_at")
      .in("severity", ["error", "critical"])
      .gte("created_at", since24)
      .order("created_at", { ascending: false })
      .limit(100),
    admin.from("cf_workspaces").select("id, name").order("created_at", { ascending: false }).limit(100),
    admin.from("cf_mp_credentials").select("workspace_id, access_token_last4, environment").limit(500),
    admin
      .from("cf_evolution_config")
      .select("workspace_id, connection_status, last_checked_at")
      .limit(500),
    admin.from("cf_workspace_domains").select("workspace_id, status, ssl_status").limit(500),
    admin
      .from("cf_automation_runs")
      .select("workspace_id, created_at")
      .eq("trigger", "cron")
      .order("created_at", { ascending: false })
      .limit(300),
    // Etapa 72 — saúde do PWA/Web Push e do rate limit persistente no painel administrativo.
    admin
      .from("cf_push_subscriptions")
      .select("id, workspace_id, active, last_seen_at")
      .limit(2000),
    admin
      .from("cf_push_sent")
      .select("id, workspace_id, sent_at")
      .gte("sent_at", since24)
      .limit(2000),
    admin
      .from("cf_rate_limit_hits")
      .select("bucket_key, hit_at")
      .gte("hit_at", since24)
      .limit(5000),
  ]);
  const dbLatency = Date.now() - dbStart;

  const components: HealthComponent[] = [];
  const alerts: HealthAlert[] = [];
  const push = (c: Omit<HealthComponent, "checked_at">) => components.push({ ...c, checked_at: nowIso });

  // Supabase / banco
  const dbOk = !dbRes.error;
  push({
    key: "database",
    label: "Supabase · Banco de dados",
    group: "Plataforma",
    status: dbOk ? (dbLatency > 2500 ? "attention" : "operational") : "failure",
    detail: dbOk
      ? `Consulta de verificação respondida em ${dbLatency} ms · ${dbRes.count ?? 0} empresa(s) cadastrada(s).`
      : `Falha ao consultar o banco: ${sanitizeErrorText(dbRes.error?.message ?? "sem resposta")}`,
    evidence: { latency_ms: dbLatency, workspaces: dbRes.count ?? 0 },
    latency_ms: dbLatency,
  });

  // Storage
  const buckets = (bucketsRes.data ?? []) as unknown as Array<Record<string, unknown>>;
  const storageErr = bucketsRes.error ? String((bucketsRes.error as { message?: string }).message ?? "erro") : "";
  push({
    key: "storage",
    label: "Armazenamento (Storage)",
    group: "Plataforma",
    status: storageErr ? "failure" : buckets.length > 0 ? "operational" : "attention",
    detail: storageErr
      ? `Falha ao consultar o Storage: ${sanitizeErrorText(storageErr)}`
      : `${buckets.length} bucket(s) disponível(is).`,
    evidence: { buckets: buckets.length },
  });

  // Mercado Pago da plataforma
  const mp = rec(mpRes.data);
  const mpConfigured = Boolean(mpRes.data && String(mp["access_token_last4"] ?? "").length > 0);
  const mpErrors = ((opsErrRes.data ?? []) as Array<Record<string, unknown>>).filter((e) =>
    /mercado|mercadopago|\bmp\b|pix/i.test(`${String(e["source"] ?? "")} ${String(e["message"] ?? "")}`),
  );
  push({
    key: "mercado_pago",
    label: "Mercado Pago (plataforma)",
    group: "Pagamentos",
    status: !mpConfigured
      ? "not_configured"
      : mpErrors.length > 0
        ? "attention"
        : "operational",
    detail: !mpConfigured
      ? "Credenciais da plataforma não cadastradas."
      : `Credenciais salvas (ambiente ${String(mp["environment"] ?? "não informado")})${mpErrors.length > 0 ? ` · ${mpErrors.length} erro(s) em 24h` : ""}.`,
    evidence: { environment: mp["environment"] ?? "", errors_24h: mpErrors.length },
  });

  // Evolution API global (inclui a infraestrutura central pré-cadastrada no servidor)
  const evo = rec(evoRes.data);
  const { fixedCentralEvolution } = await import("../evolution-central.server");
  const fixedEvo = fixedCentralEvolution();
  const evoBaseUrl = String(evo["base_url"] ?? "").trim() || fixedEvo?.baseUrl || "";
  const evoInstance = String(evo["selected_instance"] ?? "").trim() || (fixedEvo ? "platform" : "");
  const evoConfigured = Boolean(evoBaseUrl && evoInstance);
  const evoStatus = String(evo["connection_status"] ?? "not_verified");
  push({
    key: "whatsapp",
    label: "Evolution API (global)",
    group: "Comunicação",
    status: !evoConfigured
      ? "not_configured"
      : evoStatus === "open"
        ? "operational"
        : evoStatus === "error" || evoStatus === "close" || evoStatus === "closed"
          ? "failure"
          : evoStatus === "connecting" || evoStatus === "qrcode"
            ? "attention"
            : "unverified",
    detail: !evoConfigured
      ? "Configuração global da Evolution API não cadastrada."
      : `Estado da instância: ${evoStatus}. ${sanitizeErrorText(evo["last_error"])}`.trim(),
    evidence: { connection_status: evoStatus, last_checked_at: evo["last_checked_at"] ?? null },
  });

  // Cron global
  const cronRuns = (cronRes.data ?? []) as Array<Record<string, unknown>>;
  const lastCron = cronRuns[0];
  const lastCronMin = minutesSince(lastCron?.["created_at"], now);
  const launchMap = new Map<string, string>();
  for (const row of (launchRes.data ?? []) as Array<Record<string, unknown>>) {
    launchMap.set(String(row["check_key"] ?? ""), String(row["status"] ?? ""));
  }
  const scheduleConfirmed = launchMap.get("cron_scheduler") === "ok";
  const cronTotals24 = cronRuns
    .filter((r) => Date.parse(String(r["created_at"])) >= now - 86400_000)
    .reduce<{ runs: number; processed: number; sent: number; failed: number }>(
      (acc, r) => ({
        runs: acc.runs + 1,
        processed: acc.processed + num(r["processed"]),
        sent: acc.sent + num(r["sent"]),
        failed: acc.failed + num(r["failed"]),
      }),
      { runs: 0, processed: 0, sent: 0, failed: 0 },
    );
  push({
    key: "cron",
    label: "Cron · Automação agendada",
    group: "Automação",
    status: !lastCron
      ? "unverified"
      : lastCronMin !== null && lastCronMin <= 30
        ? num(lastCron["failed"]) > 0
          ? "attention"
          : "operational"
        : lastCronMin !== null && lastCronMin <= 120
          ? "attention"
          : "failure",
    detail: !lastCron
      ? "Nenhuma execução do cron registrada."
      : `Última execução há ${lastCronMin} min · ${cronTotals24.runs} execução(ões) em 24h · ${cronTotals24.processed} processada(s), ${cronTotals24.sent} enviada(s), ${cronTotals24.failed} falha(s).`,
    evidence: { last_run: lastCron?.["created_at"] ?? null, totals_24h: cronTotals24, schedule_confirmed: scheduleConfirmed },
  });

  // Webhooks
  const hooks = (hooksRes.data ?? []) as Array<Record<string, unknown>>;
  const activeHooks = hooks.filter((h) => h["is_active"] === true).length;
  const deliveries = (deliveriesRes.data ?? []) as Array<Record<string, unknown>>;
  const inboundRows = (inboundRes.data ?? []) as Array<Record<string, unknown>>;
  const failed24 = deliveries.filter(
    (d) => d["status"] === "failed" && Date.parse(String(d["created_at"])) >= now - 86400_000,
  ).length;
  const inboundFailed = inboundRows.filter((r) => r["status"] === "failed").length;
  const sigFailures = inboundRows.filter((r) => r["signature_valid"] === false).length;
  push({
    key: "webhooks",
    label: "Webhooks",
    group: "Integrações",
    status:
      hooks.length === 0 && inboundRows.length === 0
        ? "not_configured"
        : failed24 >= 3 || inboundFailed >= 3 || sigFailures >= 3
          ? "failure"
          : failed24 > 0 || inboundFailed > 0 || sigFailures > 0
            ? "attention"
            : "operational",
    detail: `${activeHooks} webhook(s) ativo(s) · ${failed24} entrega(s) com falha em 24h · ${inboundRows.length} evento(s) de entrada (${inboundFailed} falha(s), ${sigFailures} assinatura(s) inválida(s)).`,
    evidence: { active_hooks: activeHooks, failed_24h: failed24, inbound_failed: inboundFailed, signature_failures: sigFailures },
  });

  // IA
  const aiRows = (aiRes.data ?? []) as Array<Record<string, unknown>>;
  const aiOk = aiRows.filter((r) => r["status"] === "ok" || r["status"] === "cached").length;
  const aiErr = aiRows.filter((r) => r["status"] === "error").length;
  push({
    key: "ai",
    label: "Inteligência artificial",
    group: "Inteligência",
    status: aiRows.length === 0 ? "unverified" : aiErr > 0 && aiOk === 0 ? "failure" : aiErr > 0 ? "attention" : "operational",
    detail:
      aiRows.length === 0
        ? "Sem chamadas de IA registradas nas últimas 24h."
        : `${aiOk} chamada(s) concluída(s) e ${aiErr} erro(s) nas últimas 24h.`,
    evidence: { ok_24h: aiOk, errors_24h: aiErr },
  });

  // E-mail transacional
  const emailConfirmed = launchMap.get("email_delivery") === "ok";
  push({
    key: "email",
    label: "E-mail transacional",
    group: "Comunicação",
    status: emailConfirmed ? "operational" : "unverified",
    detail: emailConfirmed
      ? "Envio de e-mails transacionais conferido no checklist de prontidão."
      : "Sem confirmação registrada no checklist de prontidão.",
    evidence: { launch_check: launchMap.get("email_delivery") ?? "pending" },
  });

  // Domínios e SSL
  const domains = (domainsRes.data ?? []) as Array<Record<string, unknown>>;
  const domFailed = domains.filter((d) => d["status"] === "failed" || d["ssl_status"] === "failed").length;
  const domPending = domains.filter(
    (d) => d["status"] === "pending" || d["ssl_status"] === "pending" || d["ssl_status"] === "not_configured",
  ).length;
  const domActive = domains.filter(
    (d) => d["status"] === "verified" && d["ssl_status"] === "issued" && d["ownership_verified"] === true,
  ).length;
  push({
    key: "domains_ssl",
    label: "Domínios e SSL",
    group: "Plataforma",
    status:
      domains.length === 0
        ? "not_configured"
        : domFailed > 0
          ? "failure"
          : domPending > 0
            ? "attention"
            : domActive > 0
              ? "operational"
              : "unverified",
    detail:
      domains.length === 0
        ? "Nenhum domínio próprio cadastrado por empresas ou parceiros."
        : `${domActive} ativo(s) · ${domPending} pendente(s) · ${domFailed} com falha.`,
    evidence: { total: domains.length, active: domActive, pending: domPending, failed: domFailed },
  });

  // Backup (Etapa 45) — estado real: só é operacional com conferências de banco, Storage,
  // segredos, retenção, frequência e responsável comprovadas por evidência recente.
  const backups = (backupRes.data ?? []) as Array<Record<string, unknown>>;
  const lastBackupOk = backups.find((b) => b["status"] === "ok");
  const lastBackupFailed = backups.find((b) => b["status"] === "failed");
  const backupAgeDays = lastBackupOk ? Math.floor((now - Date.parse(String(lastBackupOk["checked_at"]))) / 86400_000) : null;
  const readinessRes = await admin.rpc("cf_backup_readiness");
  const readiness = rec(readinessRes.data);
  const readinessChecks = rec(readiness["checks"]);
  const effective = (kind: string) => String(rec(readinessChecks[kind])["effective_status"] ?? "not_confirmed");
  const requiredKinds = ["database", "storage", "secrets", "retention", "frequency", "responsible"];
  const confirmedKinds = requiredKinds.filter((k) => effective(k) === "ok");
  const failedKinds = Object.keys(readinessChecks).filter((k) => effective(k) === "failed");
  const restoreTest = rec(readiness["restore_test"]);
  const restoreValid = restoreTest["valid"] === true;
  const secretsInfo = rec(readiness["secrets"]);
  const secretsPending = num(secretsInfo["pending"]);
  const integrityRows = Array.isArray(readiness["integrity"]) ? (readiness["integrity"] as Array<Record<string, unknown>>) : [];
  const refRows = Array.isArray(readiness["storage_references"]) ? (readiness["storage_references"] as Array<Record<string, unknown>>) : [];
  const integrityMismatches = integrityRows.reduce((acc, r) => acc + num(r["mismatch_count"]), 0);
  const missingObjects = refRows.reduce((acc, r) => acc + num(r["missing_count"]), 0);
  const readinessError = readinessRes.error ? sanitizeErrorText(readinessRes.error.message) : "";
  const backupStatus: HealthStatus = readinessError
    ? "unverified"
    : failedKinds.length > 0 || integrityMismatches > 0 || missingObjects > 0
      ? "failure"
      : confirmedKinds.length === 0 && !restoreValid
        ? "unverified"
        : confirmedKinds.length === requiredKinds.length && restoreValid && secretsPending === 0
          ? "operational"
          : "attention";
  push({
    key: "backup",
    label: "Backup e recuperação",
    group: "Plataforma",
    status: backupStatus,
    detail: readinessError
      ? `Não foi possível ler a prontidão de backup: ${readinessError}`
      : backupStatus === "operational"
        ? `Conferências comprovadas: ${confirmedKinds.length}/${requiredKinds.length} · teste de restauração válido · segredos verificados.`
        : `Conferências comprovadas: ${confirmedKinds.length}/${requiredKinds.length} (${confirmedKinds.join(", ") || "nenhuma"}) · teste de restauração ${restoreValid ? "válido" : "pendente"} · segredos pendentes: ${secretsPending} · divergências de integridade: ${integrityMismatches} · arquivos ausentes: ${missingObjects}.`,
    evidence: {
      confirmed_kinds: confirmedKinds,
      failed_kinds: failedKinds,
      restore_test_valid: restoreValid,
      secrets_pending: secretsPending,
      integrity_mismatches: integrityMismatches,
      missing_storage_objects: missingObjects,
      last_check_at: lastBackupOk?.["checked_at"] ?? null,
      last_check_age_days: backupAgeDays,
      last_failed_at: lastBackupFailed?.["checked_at"] ?? null,
    },
  });

  // PWA e notificações push (Etapa 72) — assinaturas ativas, envios 24h e chave VAPID.
  const { isWebPushConfigured } = await import("../push.server");
  const vapidConfigured = isWebPushConfigured();
  const pushSubs = (pushSubsRes.data ?? []) as Array<Record<string, unknown>>;
  const pushSubsError = pushSubsRes.error ? sanitizeErrorText(pushSubsRes.error.message) : "";
  const pushActive = pushSubs.filter((s) => s["active"] === true).length;
  const pushWorkspaces = new Set(pushSubs.filter((s) => s["active"] === true).map((s) => String(s["workspace_id"]))).size;
  const pushSent24 = ((pushSentRes.data ?? []) as Array<Record<string, unknown>>).length;
  const pushSentError = pushSentRes.error ? sanitizeErrorText(pushSentRes.error.message) : "";
  const pwaStatus: HealthStatus = pushSubsError || pushSentError
    ? "unverified"
    : !vapidConfigured
      ? "not_configured"
      : pushActive === 0
        ? "unverified"
        : "operational";
  push({
    key: "pwa_push",
    label: "PWA e notificações push",
    group: "Comunicação",
    status: pwaStatus,
    detail: pushSubsError || pushSentError
      ? `Não foi possível ler as assinaturas de push: ${pushSubsError || pushSentError}`
      : !vapidConfigured
        ? "Chaves VAPID não configuradas no servidor (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY). O app instalável funciona, mas o envio com o app fechado fica desativado."
        : `${pushActive} assinatura(s) ativa(s) em ${pushWorkspaces} empresa(s) · ${pushSent24} notificação(ões) enviada(s) nas últimas 24h.`,
    evidence: {
      vapid_configured: vapidConfigured,
      active_subscriptions: pushActive,
      total_subscriptions: pushSubs.length,
      workspaces_with_push: pushWorkspaces,
      sent_24h: pushSent24,
    },
  });

  // Rate limit persistente (Etapa 72) — uso real do contador compartilhado no banco.
  const rateHits = (rateHitsRes.data ?? []) as Array<Record<string, unknown>>;
  const rateError = rateHitsRes.error ? sanitizeErrorText(rateHitsRes.error.message) : "";
  const rateBuckets = new Set(rateHits.map((r) => String(r["bucket_key"] ?? ""))).size;
  const rateByScope = new Map<string, number>();
  for (const r of rateHits) {
    const scope = String(r["bucket_key"] ?? "").split(":")[0] || "outros";
    rateByScope.set(scope, (rateByScope.get(scope) ?? 0) + 1);
  }
  const rateTop = Array.from(rateByScope.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([scope, hits]) => ({ scope, hits }));
  push({
    key: "rate_limit",
    label: "Rate limit persistente",
    group: "Plataforma",
    status: rateError ? "unverified" : "operational",
    detail: rateError
      ? `Não foi possível ler o contador persistente: ${rateError}`
      : `${rateHits.length} requisição(ões) contabilizada(s) em ${rateBuckets} chave(s) nas últimas 24h (contador compartilhado entre instâncias).`,
    evidence: { hits_24h: rateHits.length, buckets_24h: rateBuckets, top_scopes: rateTop },
  });

  // Alertas derivados (idempotentes por dedupe_key diário)
  const byKey = new Map<string, HealthComponent>(components.map((c) => [c.key, c] as const));
  const derived: Array<{ key: string; severity: HealthAlert["severity"]; title: string; detail: string }> = [];
  const day = nowIso.slice(0, 10);
  const add = (cond: boolean, key: string, severity: HealthAlert["severity"], title: string, detail: string) => {
    if (cond) derived.push({ key: `${key}_${day}`, severity, title, detail });
  };
  add(byKey.get("whatsapp")?.status === "failure", "health_whatsapp", "error", "Evolution API global desconectada", "A instância global da Evolution API está desconectada.");
  add(byKey.get("cron")?.status === "failure", "health_cron", "error", "Cron sem execução recente", "Nenhuma execução do cron nas últimas 2 horas.");
  add(byKey.get("webhooks")?.status === "failure", "health_webhooks", "error", "Webhooks com falhas repetidas", "Entregas com falha ou eventos de entrada rejeitados.");
  add(byKey.get("storage")?.status === "failure", "health_storage", "critical", "Storage indisponível", "Não foi possível consultar o Storage da plataforma.");
  add(byKey.get("domains_ssl")?.status === "failure", "health_ssl", "error", "Problema de SSL em domínio próprio", "Há domínio com falha de verificação ou certificado SSL.");
  add(byKey.get("backup")?.status === "failure", "health_backup_failure", "error", "Backup com divergência ou falha", "Há conferência de backup com falha, divergência de integridade ou arquivo do Storage ausente.");
  add(byKey.get("backup")?.status === "unverified" || byKey.get("backup")?.status === "attention", "health_backup", "warn", "Backup sem confirmação completa", "Faltam conferências comprovadas de banco, Storage, segredos, retenção, frequência, responsável ou teste de restauração válido.");
  const subs = (subRes.data ?? []) as Array<Record<string, unknown>>;
  const dueSoon = subs.filter((s) => {
    const d = daysUntilIso(s["next_due_at"], now);
    return d !== null && d <= 7 && String(s["status"] ?? "") === "active";
  }).length;
  add(dueSoon > 0, "health_subscriptions_due", "warn", `${dueSoon} assinatura(s) próximas do vencimento`, "Empresas com mensalidade vencendo nos próximos 7 dias.");
  for (const d of derived) {
    alerts.push({
      key: d.key,
      component: "platform",
      severity: d.severity,
      title: d.title,
      detail: d.detail,
      link: "/administracao?section=health",
    });
    const { data: existing } = await admin.from("cf_admin_alerts").select("id").eq("dedupe_key", d.key).maybeSingle();
    if (!existing) {
      await admin.from("cf_admin_alerts").insert({
        kind: "health",
        severity: d.severity,
        title: d.title,
        detail: d.detail,
        dedupe_key: d.key,
        status: "open",
      });
    }
  }

  // Resumo por empresa (somente integrações, sem dados financeiros)
  const mpByWs = new Map<string, Record<string, unknown>>();
  for (const r of (wsMpRes.data ?? []) as Array<Record<string, unknown>>) mpByWs.set(String(r["workspace_id"]), r);
  const evoByWs = new Map<string, Record<string, unknown>>();
  for (const r of (wsEvoRes.data ?? []) as Array<Record<string, unknown>>) evoByWs.set(String(r["workspace_id"]), r);
  const domByWs = new Map<string, Array<Record<string, unknown>>>();
  for (const r of (wsDomRes.data ?? []) as Array<Record<string, unknown>>) {
    const k = String(r["workspace_id"]);
    domByWs.set(k, [...(domByWs.get(k) ?? []), r]);
  }
  const cronByWs = new Map<string, string>();
  for (const r of (wsCronRes.data ?? []) as Array<Record<string, unknown>>) {
    const k = String(r["workspace_id"]);
    if (!cronByWs.has(k)) cronByWs.set(k, String(r["created_at"]));
  }
  const workspaceRows: PlatformWorkspaceHealthRow[] = ((wsRes.data ?? []) as Array<Record<string, unknown>>).map((w) => {
    const id = String(w["id"]);
    const mpRow = mpByWs.get(id);
    const mpStatus: HealthStatus = mpRow && String(mpRow["access_token_last4"] ?? "").length > 0 ? "operational" : "not_configured";
    const evoRow = evoByWs.get(id);
    const evoState = String(evoRow?.["connection_status"] ?? "not_verified");
    const waStatus: HealthStatus = !evoRow
      ? "not_configured"
      : evoState === "open"
        ? "operational"
        : evoState === "error" || evoState === "close" || evoState === "closed"
          ? "failure"
          : evoState === "connecting" || evoState === "qrcode"
            ? "attention"
            : "unverified";
    const doms = domByWs.get(id) ?? [];
    const domStatus: HealthStatus =
      doms.length === 0
        ? "not_configured"
        : doms.some((d) => d["status"] === "failed" || d["ssl_status"] === "failed")
          ? "failure"
          : doms.some((d) => d["status"] === "pending" || d["ssl_status"] === "pending")
            ? "attention"
            : "operational";
    const lastCronAt = cronByWs.get(id);
    const cronMin = minutesSince(lastCronAt, now);
    const cronStatus: HealthStatus =
      cronMin === null ? "unverified" : cronMin <= 30 ? "operational" : cronMin <= 120 ? "attention" : "failure";
    return {
      workspace_id: id,
      name: String(w["name"] ?? "Empresa"),
      mp: mpStatus,
      whatsapp: waStatus,
      domains: domStatus,
      cron: cronStatus,
      overall: worstStatus([mpStatus, waStatus, domStatus, cronStatus]),
    };
  });

  return {
    generated_at: nowIso,
    scope: "platform" as const,
    overall: worstStatus(components.map((c) => c.status)),
    components,
    alerts,
    cron: {
      last_run: lastCron ?? null,
      next_run_estimated: scheduleConfirmed && lastCron ? new Date(Date.parse(String(lastCron["created_at"])) + 10 * 60000).toISOString() : null,
      schedule_confirmed: scheduleConfirmed,
      history: cronRuns.slice(0, 20),
      totals_24h: cronTotals24,
    },
    webhooks: {
      active: activeHooks,
      total: hooks.length,
      failed_24h: failed24,
      inbound_total: inboundRows.length,
      inbound_failed: inboundFailed,
      signature_failures: sigFailures,
      recent_inbound: inboundRows.slice(0, 25).map((r) => ({
        id: String(r["id"]),
        workspace_id: String(r["workspace_id"] ?? ""),
        provider: String(r["provider"] ?? ""),
        event_type: String(r["event_type"] ?? ""),
        status: String(r["status"] ?? ""),
        signature_valid: r["signature_valid"] as boolean | null,
        attempts: num(r["attempts"]),
        last_error: sanitizeErrorText(r["last_error"]),
        received_at: String(r["received_at"] ?? ""),
      })),
      recent_failed: deliveries
        .filter((d) => d["status"] === "failed")
        .slice(0, 20)
        .map((d) => ({
          id: String(d["id"]),
          workspace_id: String(d["workspace_id"] ?? ""),
          event: String(d["event"] ?? ""),
          attempts: num(d["attempts"]),
          last_error: sanitizeErrorText(d["last_error"]),
          created_at: String(d["created_at"] ?? ""),
        })),
    },
    workspaces: workspaceRows,
    pwa: {
      vapid_configured: vapidConfigured,
      active_subscriptions: pushActive,
      total_subscriptions: pushSubs.length,
      workspaces_with_push: pushWorkspaces,
      sent_24h: pushSent24,
    },
    rate_limit: {
      hits_24h: rateHits.length,
      buckets_24h: rateBuckets,
      top_scopes: rateTop,
    },
  };
}

/** Endpoint administrativo global da Central de Saúde (action = "central-health"). */
export async function handleAdminHealth(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "central-health";

  if (action === "central-health" && req.method === "GET") {
    const payload = await buildPlatformHealth(admin);
    return jsonResponse(req, { data: payload, error: null });
  }

  if (action === "central-health-check" && req.method === "POST") {
    const payload = await buildPlatformHealth(admin);
    const rows = payload.components.map((c) => ({
      scope: "platform",
      workspace_id: null,
      component: c.key,
      status: c.status,
      detail: c.detail.slice(0, 500),
      evidence: c.evidence,
      latency_ms: c.latency_ms ?? null,
      checked_by: userId,
    }));
    if (rows.length) await admin.from("cf_health_snapshots").insert(rows);
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: userId,
      action: "health.check",
      details: { overall: payload.overall, components: payload.components.length },
    });
    return jsonResponse(req, { data: payload, error: null });
  }

  if (action === "central-health-reprocess" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const deliveryId = String(body["delivery_id"] ?? "").trim();
    if (!deliveryId) throw new ResponseError("Informe a entrega de webhook a reprocessar.", 400);
    const { data: delivery } = await admin
      .from("cf_webhook_deliveries")
      .select("id, workspace_id, status, attempts, event")
      .eq("id", deliveryId)
      .maybeSingle();
    if (!delivery) throw new ResponseError("Entrega de webhook não encontrada.", 404);
    if (delivery.status === "delivered")
      throw new ResponseError("Esta entrega já foi concluída; reprocessamento não é necessário.", 409);
    if (num(delivery.attempts) >= 4)
      throw new ResponseError("Limite de tentativas atingido. Revise o endpoint antes de tentar novamente.", 409);
    const workspaceId = String(delivery.workspace_id);
    const { error } = await admin
      .from("cf_webhook_deliveries")
      .update({ status: "pending", next_attempt_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", deliveryId);
    if (error) throw new ResponseError("Não foi possível preparar o reprocessamento.", 500);
    const result = await retryDueWebhookDeliveries({ admin, workspaceId, limit: 5 });
    await recordOpsEvent(admin, {
      workspaceId,
      category: "webhook",
      severity: "info",
      source: "admin.health.reprocess",
      message: `Reprocessamento autorizado pelo administrador global da entrega ${deliveryId}.`,
      context: { delivery_id: deliveryId, actor: userId, ...result },
    });
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: userId,
      action: "health.reprocess_webhook",
      details: { delivery_id: deliveryId, workspace_id: workspaceId, ...result },
    });
    return jsonResponse(req, { data: { delivery_id: deliveryId, ...result }, error: null });
  }

  return jsonResponse(req, { data: null, error: "Recurso de saúde não encontrado." }, 404);
}
