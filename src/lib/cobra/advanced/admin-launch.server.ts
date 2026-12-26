import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";

/**
 * Etapa 31 — Prontidão para publicação (go-live).
 * Somente administrador global (validação feita em cf-admin.server.ts).
 * As verificações automáticas leem apenas a EXISTÊNCIA de variáveis de servidor
 * (nunca o valor) e o estado das tabelas de operação. O checklist manual fica em
 * cf_launch_checks e cada alteração é registrada em cf_launch_check_events.
 */

const DAY = 86400_000;

export type LaunchStatus = "ok" | "attention" | "blocked" | "manual";

export interface LaunchItem {
  key: string;
  area: string;
  label: string;
  status: LaunchStatus;
  blocking: boolean;
  detail: string;
  owner: "titular" | "plataforma";
}

interface ManualCheckDef {
  key: string;
  area: string;
  label: string;
  hint: string;
  blocking: boolean;
}

export const MANUAL_CHECKS: ManualCheckDef[] = [
  {
    key: "domain_dns",
    area: "Domínio e SSL",
    label: "Domínio oficial cadastrado e registros DNS publicados",
    hint: "Cadastre o domínio no provedor e publique os registros indicados no painel.",
    blocking: true,
  },
  {
    key: "ssl_issued",
    area: "Domínio e SSL",
    label: "Certificado SSL emitido no domínio oficial",
    hint: "A emissão é feita pelo provedor de hospedagem; registre a situação em White label e domínios.",
    blocking: true,
  },
  {
    key: "mp_production",
    area: "Pagamentos",
    label: "Credenciais de produção do Mercado Pago conferidas",
    hint: "Confirme que o token salvo é de produção (APP_USR-) e que o ambiente está como produção.",
    blocking: true,
  },
  {
    key: "mp_webhook",
    area: "Pagamentos",
    label: "Webhook do Mercado Pago cadastrado no painel",
    hint: "URL /api/public/cf-webhook-mp com o segredo de assinatura configurado.",
    blocking: true,
  },
  {
    key: "evolution_instance",
    area: "WhatsApp",
    label: "Instância da Evolution API conectada (QR lido)",
    hint: "Confirme o estado open na tela de integração antes de ativar a automação.",
    blocking: false,
  },
  {
    key: "cron_scheduler",
    area: "Automação",
    label: "Agendador externo do cron ativo (a cada 10 minutos)",
    hint: "POST /api/public/cf-cron-collection com Authorization: Bearer <LOVABLE_CRON_SECRET>.",
    blocking: true,
  },
  {
    key: "backup_confirmed",
    area: "Backup",
    label: "Backup automático e retenção confirmados no painel do provedor",
    hint: "Registre a conferência em cf_backup_checks (Etapa 28).",
    blocking: false,
  },
  {
    key: "restore_test",
    area: "Backup",
    label: "Teste de restauração executado em ambiente separado",
    hint: "Registre o resultado em cf_backup_restore_tests (Etapa 28).",
    blocking: false,
  },
  {
    key: "legal_review",
    area: "Privacidade",
    label: "Documentos jurídicos revisados por profissional habilitado",
    hint: "Confirme a revisão dos textos de /privacidade e /termos por profissional habilitado e registre a evidência.",
    blocking: false,
  },
  {
    key: "privacy_channel",
    area: "Privacidade",
    label: "Canal do titular (encarregado) publicado",
    hint: "Configure responsável, e-mail e prazo em Observabilidade e Privacidade.",
    blocking: false,
  },
  {
    key: "email_delivery",
    area: "Comunicação",
    label: "Envio de e-mails transacionais conferido",
    hint: "Teste recuperação de senha e confirmação de cadastro com um e-mail real.",
    blocking: false,
  },
  {
    key: "publish",
    area: "Publicação",
    label: "Publicação final no Lovable (Publish → Update)",
    hint: "Mudanças de código só chegam ao domínio público depois de publicar.",
    blocking: true,
  },
];

function envPresent(name: string): boolean {
  return String(process.env[name] ?? "").trim().length > 0;
}

function iso(d: Date): string {
  return d.toISOString();
}

async function loadAutoItems(admin: SupabaseClient): Promise<LaunchItem[]> {
  const now = new Date();
  const since24 = iso(new Date(now.getTime() - DAY));
  const since48 = iso(new Date(now.getTime() - 2 * DAY));

  const [
    mpRes,
    evoRes,
    cronRes,
    backupOkRes,
    restoreRes,
    privacyDocsRes,
    privacySettingsRes,
    webhookFailRes,
    overdueRes,
    alertsRes,
    domainHealthRes,
  ] = await Promise.all([
    admin.from("cf_platform_mp_credentials").select("id, access_token_last4, environment").eq("id", "global").maybeSingle(),
    admin.from("cf_evolution_config").select("id", { count: "exact", head: true }).neq("selected_instance", ""),
    admin
      .from("cf_automation_runs")
      .select("id, created_at")
      .eq("trigger", "cron")
      .gte("created_at", since48)
      .order("created_at", { ascending: false })
      .limit(1),
    admin.from("cf_backup_checks").select("id", { count: "exact", head: true }).eq("status", "ok"),
    admin.from("cf_backup_restore_tests").select("id", { count: "exact", head: true }).eq("status", "passed"),
    admin.from("cf_privacy_documents").select("id", { count: "exact", head: true }).eq("status", "published"),
    admin.from("cf_privacy_settings").select("workspace_id", { count: "exact", head: true }).neq("dpo_email", ""),
    admin
      .from("cf_webhook_deliveries")
      .select("id", { count: "exact", head: true })
      .eq("status", "failed")
      .gte("created_at", since24),
    admin
      .from("cf_scheduled_messages")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .lt("scheduled_for", iso(now)),
    admin.from("cf_admin_alerts").select("id", { count: "exact", head: true }).eq("status", "open"),
    admin.rpc("cf_domain_health"),
  ]);

  const items: LaunchItem[] = [];

  const cronSecret = envPresent("LOVABLE_CRON_SECRET");
  items.push({
    key: "env_cron_secret",
    area: "Segredos",
    label: "LOVABLE_CRON_SECRET configurado no servidor",
    status: cronSecret ? "ok" : "blocked",
    blocking: true,
    detail: cronSecret
      ? "Variável presente no ambiente de servidor (valor não é exibido)."
      : "Sem essa variável o endpoint do cron responde 500 e a automação não roda.",
    owner: "titular",
  });

  const encKey = envPresent("CF_INTEGRATION_ENCRYPTION_KEY");
  items.push({
    key: "env_encryption_key",
    area: "Segredos",
    label: "CF_INTEGRATION_ENCRYPTION_KEY configurada no servidor",
    status: encKey ? "ok" : "blocked",
    blocking: true,
    detail: encKey
      ? "Chave de criptografia das credenciais presente no ambiente de servidor."
      : "Sem essa chave as credenciais de Mercado Pago, Evolution e IA não podem ser decifradas.",
    owner: "titular",
  });

  const publicUrl = envPresent("PUBLIC_APP_URL") || envPresent("VITE_SITE_URL");
  items.push({
    key: "env_public_url",
    area: "Domínio e SSL",
    label: "Endereço público oficial configurado (PUBLIC_APP_URL ou VITE_SITE_URL)",
    status: publicUrl ? "ok" : "attention",
    blocking: false,
    detail: publicUrl
      ? "Endereço oficial presente; usado em canonical, sitemap, robots e links do portal."
      : "Sem o endereço oficial, links do portal e SEO usam a origem da requisição.",
    owner: "titular",
  });

  const mpConfigured = Boolean(mpRes.data && String(mpRes.data["access_token_last4"] ?? "").length > 0);
  const mpEnv = mpRes.data ? String(mpRes.data["environment"] ?? "") : "";
  items.push({
    key: "platform_mp",
    area: "Pagamentos",
    label: "Mercado Pago da plataforma configurado",
    status: mpConfigured ? "ok" : "blocked",
    blocking: true,
    detail: mpConfigured
      ? `Credenciais salvas (ambiente: ${mpEnv || "não informado"}).`
      : "Assinaturas e compras públicas dependem das credenciais da plataforma.",
    owner: "titular",
  });

  const evoCount = evoRes.count ?? 0;
  items.push({
    key: "evolution_configured",
    area: "WhatsApp",
    label: "Empresas com instância da Evolution API selecionada",
    status: evoCount > 0 ? "ok" : "attention",
    blocking: false,
    detail:
      evoCount > 0
        ? `${evoCount} empresa(s) com instância selecionada.`
        : "Nenhuma instância selecionada: a régua e as campanhas não conseguem enviar mensagens.",
    owner: "titular",
  });

  const lastCron = (cronRes.data ?? [])[0] as Record<string, unknown> | undefined;
  items.push({
    key: "cron_recent_run",
    area: "Automação",
    label: "Execução do cron nas últimas 48 horas",
    status: lastCron ? "ok" : "attention",
    blocking: false,
    detail: lastCron
      ? `Última execução registrada em ${String(lastCron["created_at"] ?? "")}.`
      : "Nenhuma execução do cron registrada em 48h. Confirme o agendador externo.",
    owner: "titular",
  });

  // Etapa 45 — Backup: só conta como OK a conferência com evidência recente (cf_backup_readiness).
  const readinessRes = await admin.rpc("cf_backup_readiness");
  const readiness = (readinessRes.data && typeof readinessRes.data === "object"
    ? (readinessRes.data as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const readinessChecks = (readiness["checks"] && typeof readiness["checks"] === "object"
    ? (readiness["checks"] as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const effectiveKind = (k: string) => {
    const row = readinessChecks[k];
    const r = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
    return String(r["effective_status"] ?? "not_confirmed");
  };
  const requiredBackupKinds = ["database", "storage", "secrets", "retention", "frequency", "responsible"];
  const confirmedBackupKinds = requiredBackupKinds.filter((k) => effectiveKind(k) === "ok");
  const backupOk = backupOkRes.count ?? 0;
  items.push({
    key: "backup_checks_ok",
    area: "Backup",
    label: "Conferências de backup comprovadas (banco, Storage, segredos, retenção, frequência e responsável)",
    status: readinessRes.error
      ? "blocked"
      : confirmedBackupKinds.length === requiredBackupKinds.length
        ? "ok"
        : confirmedBackupKinds.length > 0
          ? "attention"
          : "attention",
    blocking: false,
    detail: readinessRes.error
      ? "Não foi possível ler a prontidão de backup (cf_backup_readiness)."
      : confirmedBackupKinds.length === requiredBackupKinds.length
        ? `As seis conferências têm evidência recente registrada (${backupOk} registro(s) OK no histórico).`
        : `Comprovadas: ${confirmedBackupKinds.length ? confirmedBackupKinds.join(", ") : "nenhuma"}. Registre as demais com evidência no painel do provedor.`,
    owner: "titular",
  });

  const restoreTest = (readiness["restore_test"] && typeof readiness["restore_test"] === "object"
    ? (readiness["restore_test"] as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const restoreValid = restoreTest["valid"] === true;
  const restorePassed = restoreRes.count ?? 0;
  items.push({
    key: "restore_tests_passed",
    area: "Backup",
    label: "Teste de restauração válido em ambiente separado",
    status: restoreValid ? "ok" : "attention",
    blocking: false,
    detail: restoreValid
      ? `Teste válido registrado em ${String(restoreTest["executed_at"] ?? "")}, com evidência e ambiente separado.`
      : restorePassed > 0
        ? "Há teste aprovado, mas sem evidência registrada ou com mais de 90 dias. Registre um novo teste com evidência."
        : "Nenhum teste de restauração aprovado registrado em cf_backup_restore_tests.",
    owner: "titular",
  });

  const publishedDocs = privacyDocsRes.count ?? 0;
  items.push({
    key: "privacy_docs_published",
    area: "Privacidade",
    label: "Documentos jurídicos publicados",
    status: publishedDocs > 0 ? "ok" : "attention",
    blocking: false,
    detail:
      publishedDocs > 0
        ? `${publishedDocs} documento(s) publicado(s).`
        : "Nenhum documento publicado no módulo de privacidade; as páginas públicas usam os textos padrão da plataforma.",
    owner: "titular",
  });

  const dpoConfigured = (privacySettingsRes.count ?? 0) > 0;
  items.push({
    key: "privacy_channel_configured",
    area: "Privacidade",
    label: "Canal do titular configurado por empresa",
    status: dpoConfigured ? "ok" : "attention",
    blocking: false,
    detail: dpoConfigured
      ? "Há empresa com responsável e e-mail de privacidade configurados."
      : "Nenhuma empresa configurou responsável e e-mail de privacidade.",
    owner: "titular",
  });

  const webhookFailures = webhookFailRes.count ?? 0;
  items.push({
    key: "webhook_failures_24h",
    area: "Operação",
    label: "Entregas de webhook com falha nas últimas 24h",
    status: webhookFailures === 0 ? "ok" : "attention",
    blocking: false,
    detail:
      webhookFailures === 0
        ? "Nenhuma falha de webhook registrada nas últimas 24h."
        : `${webhookFailures} entrega(s) com falha. Verifique os endpoints e reenvie.`,
    owner: "plataforma",
  });

  const overdue = overdueRes.count ?? 0;
  items.push({
    key: "scheduled_overdue",
    area: "Operação",
    label: "Mensagens agendadas vencidas sem processamento",
    status: overdue === 0 ? "ok" : "attention",
    blocking: false,
    detail:
      overdue === 0
        ? "Nenhuma mensagem vencida na fila."
        : `${overdue} mensagem(ns) vencida(s). Confirme o cron e a pausa da automação.`,
    owner: "plataforma",
  });

  const openAlerts = alertsRes.count ?? 0;
  items.push({
    key: "admin_alerts_open",
    area: "Operação",
    label: "Alertas administrativos abertos",
    status: openAlerts === 0 ? "ok" : "attention",
    blocking: false,
    detail:
      openAlerts === 0
        ? "Nenhum alerta administrativo aberto."
        : `${openAlerts} alerta(s) aberto(s) na Central Administrativa.`,
    owner: "plataforma",
  });

  const health = (domainHealthRes.error ? null : domainHealthRes.data) as Record<string, unknown> | null;
  const pendingDns = Number(health?.["partner_domains_pending_dns"] ?? 0) + Number(health?.["workspace_domains_pending_dns"] ?? 0);
  const pendingSsl = Number(health?.["partner_domains_pending_ssl"] ?? 0) + Number(health?.["workspace_domains_pending_ssl"] ?? 0);
  const totalDomains = Number(health?.["partner_domains_total"] ?? 0) + Number(health?.["workspace_domains_total"] ?? 0);
  items.push({
    key: "domains_pending",
    area: "Domínio e SSL",
    label: "Domínios próprios aguardando DNS ou SSL",
    status: pendingDns + pendingSsl === 0 ? "ok" : "attention",
    blocking: false,
    detail:
      totalDomains === 0
        ? "Nenhum domínio próprio cadastrado (uso do endereço padrão da plataforma)."
        : pendingDns + pendingSsl === 0
          ? `${totalDomains} domínio(s) cadastrado(s), todos ativos.`
          : `${pendingDns} aguardando DNS e ${pendingSsl} aguardando SSL.`,
    owner: "titular",
  });

  return items;
}

async function loadManualChecks(admin: SupabaseClient) {
  const { data } = await admin
    .from("cf_launch_checks")
    .select("check_key, status, notes, evidence, checked_at, updated_at")
    .limit(200);
  const byKey = new Map<string, Record<string, unknown>>();
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    byKey.set(String(row["check_key"]), row);
  }
  return MANUAL_CHECKS.map((def) => {
    const row = byKey.get(def.key);
    return {
      key: def.key,
      area: def.area,
      label: def.label,
      hint: def.hint,
      blocking: def.blocking,
      status: String(row?.["status"] ?? "pending"),
      notes: String(row?.["notes"] ?? ""),
      evidence: String(row?.["evidence"] ?? ""),
      checked_at: row?.["checked_at"] ?? null,
      updated_at: row?.["updated_at"] ?? null,
    };
  });
}

async function loadLaunchPayload(admin: SupabaseClient) {
  const [auto, manual] = await Promise.all([loadAutoItems(admin), loadManualChecks(admin)]);
  const autoOk = auto.filter((i) => i.status === "ok").length;
  const autoAttention = auto.filter((i) => i.status === "attention").length;
  const autoBlocked = auto.filter((i) => i.status === "blocked").length;
  const manualOk = manual.filter((m) => m.status === "ok" || m.status === "not_applicable").length;
  const manualPending = manual.filter((m) => m.status === "pending").length;
  const manualBlocked = manual.filter((m) => m.status === "blocked").length;
  const blockingPending = [
    ...auto.filter((i) => i.blocking && i.status !== "ok").map((i) => i.key),
    ...manual.filter((m) => m.blocking && m.status !== "ok" && m.status !== "not_applicable").map((m) => m.key),
  ];
  return {
    generated_at: new Date().toISOString(),
    auto,
    manual,
    summary: {
      auto_total: auto.length,
      auto_ok: autoOk,
      auto_attention: autoAttention,
      auto_blocked: autoBlocked,
      manual_total: manual.length,
      manual_ok: manualOk,
      manual_pending: manualPending,
      manual_blocked: manualBlocked,
      blocking_pending: blockingPending,
      ready: blockingPending.length === 0,
    },
  };
}

export async function handleAdminLaunch(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "central-launch";

  if (req.method === "GET" && action === "central-launch") {
    return jsonResponse(req, { data: await loadLaunchPayload(admin), error: null });
  }

  if (req.method === "POST" && action === "central-launch-check") {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const checkKey = String(body.check_key ?? "").trim();
    const def = MANUAL_CHECKS.find((c) => c.key === checkKey);
    if (!def) throw new ResponseError("Item do checklist inválido.", 400);
    const allowed = ["pending", "ok", "blocked", "not_applicable"];
    const status = allowed.includes(String(body.status)) ? String(body.status) : "pending";
    const notes = String(body.notes ?? "").slice(0, 1000);
    const evidence = String(body.evidence ?? "").slice(0, 500);
    const nowIso = iso(new Date());

    const { data: previous } = await admin
      .from("cf_launch_checks")
      .select("status")
      .eq("check_key", checkKey)
      .maybeSingle();

    const { error } = await admin.from("cf_launch_checks").upsert(
      {
        check_key: checkKey,
        area: def.area,
        label: def.label,
        status,
        notes,
        evidence,
        checked_by: userId,
        checked_at: status === "pending" ? null : nowIso,
        updated_at: nowIso,
      },
      { onConflict: "check_key" },
    );
    if (error) throw new ResponseError("Não foi possível salvar o item do checklist.", 500);

    await admin.from("cf_launch_check_events").insert({
      check_key: checkKey,
      from_status: String(previous?.["status"] ?? ""),
      to_status: status,
      note: notes.slice(0, 500),
      actor_user_id: userId,
    });
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: userId,
      action: "launch.check_updated",
      details: { check_key: checkKey, status, previous_status: previous?.["status"] ?? null },
    });

    return jsonResponse(req, { data: await loadLaunchPayload(admin), error: null });
  }

  throw new ResponseError("Operação de prontidão inválida.", 400);
}
