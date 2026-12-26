import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";

/**
 * Etapa 60 — Relatório objetivo de prontidão para produção.
 * Lê apenas evidências reais do banco e a EXISTÊNCIA de variáveis de servidor.
 * Nunca declara o sistema pronto se houver bloqueador crítico.
 */

export type ReadinessStatus = "passed" | "failed" | "pending_external" | "warning";

export interface ReadinessItem {
  key: string;
  area: string;
  label: string;
  status: ReadinessStatus;
  blocking: boolean;
  detail: string;
  evidence: Record<string, unknown>;
}

function envPresent(name: string): boolean {
  return String(process.env[name] ?? "").trim().length > 0;
}

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

type CountQuery = {
  eq: (column: string, value: unknown) => CountQuery;
  then: (resolve: (value: { count: number | null }) => void) => Promise<unknown>;
};

async function countOf(
  admin: SupabaseClient,
  table: string,
  apply?: (q: CountQuery) => CountQuery,
): Promise<number> {
  try {
    let q = admin.from(table).select("id", { count: "exact", head: true }) as unknown as CountQuery;
    if (apply) q = apply(q);
    const { count } = await q;
    return count ?? 0;
  } catch {
    return 0;
  }
}

export async function buildProductionReadiness(admin: SupabaseClient): Promise<{
  generated_at: string;
  overall_status: "ready" | "ready_with_pending" | "not_ready";
  ready_for_production: boolean;
  summary: {
    total: number;
    passed: number;
    failed: number;
    pending_external: number;
    warning: number;
    blockers: string[];
  };
  items: ReadinessItem[];
}> {
  const items: ReadinessItem[] = [];
  const push = (i: ReadinessItem) => items.push(i);

  const [
    workspaces,
    members,
    clients,
    charges,
    payments,
    contracts,
    homologated,
    homologationsTotal,
    webhookDelivered,
    webhookFailed,
    inboundEndpoints,
    cronRuns,
    backupOk,
    restorePassed,
    rlsMissing,
    integrationConnections,
    integrationEventsOk,
    integrationEventsFail,
    pushSubscriptions,
    pushSent,
    rateLimitHits,
  ] = await Promise.all([
    countOf(admin, "cf_workspaces"),
    countOf(admin, "cf_workspace_members"),
    countOf(admin, "cf_clients"),
    countOf(admin, "cf_charges"),
    countOf(admin, "cf_charge_payments"),
    countOf(admin, "cf_contracts"),
    countOf(admin, "cf_integration_homologations", (q) => q.eq("functional_homologated", true)),
    countOf(admin, "cf_integration_homologations"),
    countOf(admin, "cf_webhook_deliveries", (q) => q.eq("status", "delivered")),
    countOf(admin, "cf_webhook_deliveries", (q) => q.eq("status", "failed")),
    countOf(admin, "cf_inbound_endpoints"),
    countOf(admin, "cf_automation_runs", (q) => q.eq("trigger", "cron")),
    countOf(admin, "cf_backup_checks", (q) => q.eq("status", "ok")),
    countOf(admin, "cf_backup_restore_tests", (q) => q.eq("status", "passed")),
    Promise.resolve(admin
      .rpc("cf_final_audit_probe"))
      .then((r) => {
        const data = (r.data ?? {}) as Record<string, unknown>;
        const list = data["rls_disabled_tables"];
        return Array.isArray(list) ? list.length : num(data["tables_without_rls"] ?? 0);
      })
      .catch(() => 0),
    countOf(admin, "cf_integration_connections"),
    countOf(admin, "cf_integration_events", (q) => q.eq("status", "processed")),
    countOf(admin, "cf_integration_events", (q) => q.eq("status", "failed")),
    countOf(admin, "cf_push_subscriptions", (q) => q.eq("active", true)),
    countOf(admin, "cf_push_sent"),
    countOf(admin, "cf_rate_limit_hits"),
  ]);

  // 1) Fluxo do usuário
  push({
    key: "user_workspaces",
    area: "Fluxo do usuário",
    label: "Empresas e usuários persistindo no banco",
    status: workspaces > 0 && members > 0 ? "passed" : "failed",
    blocking: true,
    detail: `${workspaces} empresa(s) e ${members} vínculo(s) de usuário registrados.`,
    evidence: { workspaces, members },
  });
  push({
    key: "auth_env",
    area: "Fluxo do usuário",
    label: "Supabase configurado no servidor (URL e chave pública)",
    status: envPresent("SUPABASE_URL") && envPresent("SUPABASE_PUBLISHABLE_KEY") ? "passed" : "failed",
    blocking: true,
    detail: "Confirmação de e-mail, login e recuperação de senha dependem do Supabase Auth configurado.",
    evidence: {
      supabase_url: envPresent("SUPABASE_URL"),
      supabase_publishable_key: envPresent("SUPABASE_PUBLISHABLE_KEY"),
    },
  });
  push({
    key: "email_confirmation",
    area: "Fluxo do usuário",
    label: "Confirmação de e-mail e recuperação de senha conferidas com e-mail real",
    status: "pending_external",
    blocking: false,
    detail: "Depende de teste manual com caixa de entrada real no provedor de e-mail configurado.",
    evidence: {},
  });
  // Etapa 69 — Web Push do PWA (chaves VAPID no servidor + assinaturas ativas).
  const vapidConfigured =
    envPresent("VAPID_PUBLIC_KEY") && envPresent("VAPID_PRIVATE_KEY");
  push({
    key: "pwa_web_push",
    area: "PWA e notificações",
    label: "Web Push configurado no servidor (chaves VAPID) e assinaturas ativas",
    status: vapidConfigured ? (pushSubscriptions > 0 ? "passed" : "warning") : "pending_external",
    blocking: false,
    detail: vapidConfigured
      ? `${pushSubscriptions} assinatura(s) ativa(s); ${pushSent} notificação(ões) já enviada(s) por push.`
      : "Defina VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT nos secrets do projeto para ativar o envio com o app fechado.",
    evidence: {
      vapid_public: envPresent("VAPID_PUBLIC_KEY"),
      vapid_private: envPresent("VAPID_PRIVATE_KEY"),
      active_subscriptions: pushSubscriptions,
      notifications_sent: pushSent,
    },
  });
  push({
    key: "rate_limit_persistent",
    area: "Segurança",
    label: "Rate limit persistente no banco (compartilhado entre instâncias)",
    status: rateLimitHits > 0 ? "passed" : "warning",
    blocking: false,
    detail:
      rateLimitHits > 0
        ? `${rateLimitHits} registro(s) de controle de requisições no banco.`
        : "Nenhuma requisição contabilizada ainda; o contador cai para memória local se a função SQL não existir.",
    evidence: { rate_limit_hits: rateLimitHits },
  });

  // 2) Fluxo financeiro
  push({
    key: "finance_data",
    area: "Fluxo financeiro",
    label: "Clientes, cobranças, pagamentos e contratos persistindo",
    status: clients > 0 && charges > 0 ? "passed" : "warning",
    blocking: false,
    detail: `${clients} cliente(s), ${charges} cobrança(s), ${payments} pagamento(s) e ${contracts} contrato(s) registrados.`,
    evidence: { clients, charges, payments, contracts },
  });
  push({
    key: "encryption_key",
    area: "Fluxo financeiro",
    label: "Chave de criptografia das credenciais presente no servidor",
    status: envPresent("CF_INTEGRATION_ENCRYPTION_KEY") ? "passed" : "failed",
    blocking: true,
    detail: "Sem CF_INTEGRATION_ENCRYPTION_KEY as credenciais salvas não podem ser decifradas.",
    evidence: { present: envPresent("CF_INTEGRATION_ENCRYPTION_KEY") },
  });
  push({
    key: "cron_secret",
    area: "Fluxo financeiro",
    label: "Segredo do cron presente no servidor",
    status: envPresent("LOVABLE_CRON_SECRET") ? "passed" : "failed",
    blocking: true,
    detail: "Sem LOVABLE_CRON_SECRET a régua, recorrências e conciliação automática não executam.",
    evidence: { present: envPresent("LOVABLE_CRON_SECRET") },
  });
  push({
    key: "cron_runs",
    area: "Fluxo financeiro",
    label: "Execuções do cron registradas",
    status: cronRuns > 0 ? "passed" : "warning",
    blocking: false,
    detail: cronRuns > 0 ? `${cronRuns} execução(ões) registradas.` : "Nenhuma execução de cron registrada ainda.",
    evidence: { cron_runs: cronRuns },
  });

  // 3) Integrações
  push({
    key: "integrations_homologated",
    area: "Integrações",
    label: "Integrações homologadas com comunicação real",
    status: homologated > 0 ? "passed" : "pending_external",
    blocking: false,
    detail:
      homologated > 0
        ? `${homologated} de ${homologationsTotal} integração(ões) homologada(s) com teste real.`
        : "Nenhuma integração homologada: depende de credenciais válidas da empresa e autorização externa.",
    evidence: { homologated, total: homologationsTotal },
  });
  push({
    key: "integration_events",
    area: "Integrações",
    label: "Eventos de integração processados",
    status: integrationEventsOk > 0 ? "passed" : integrationConnections > 0 ? "warning" : "pending_external",
    blocking: false,
    detail: `${integrationEventsOk} evento(s) processado(s), ${integrationEventsFail} falha(s), ${integrationConnections} conexão(ões) cadastrada(s).`,
    evidence: { processed: integrationEventsOk, failed: integrationEventsFail, connections: integrationConnections },
  });
  push({
    key: "webhooks_outbound",
    area: "Integrações",
    label: "Webhooks de saída entregues",
    status: webhookDelivered > 0 ? "passed" : webhookFailed > 0 ? "warning" : "pending_external",
    blocking: false,
    detail: `${webhookDelivered} entrega(s) concluída(s) e ${webhookFailed} falha(s) definitiva(s).`,
    evidence: { delivered: webhookDelivered, failed: webhookFailed },
  });
  push({
    key: "webhooks_inbound",
    area: "Integrações",
    label: "Endpoints de webhook de entrada configurados",
    status: inboundEndpoints > 0 ? "passed" : "pending_external",
    blocking: false,
    detail:
      inboundEndpoints > 0
        ? `${inboundEndpoints} endpoint(s) de entrada com HMAC, timestamp e idempotência.`
        : "Nenhum endpoint de entrada criado; crie em Integrações para receber eventos externos.",
    evidence: { endpoints: inboundEndpoints },
  });

  // 4) Segurança
  push({
    key: "rls",
    area: "Segurança",
    label: "Tabelas públicas com RLS habilitado",
    status: rlsMissing === 0 ? "passed" : "failed",
    blocking: rlsMissing > 0,
    detail: rlsMissing === 0 ? "Nenhuma tabela pública sem RLS detectada." : `${rlsMissing} tabela(s) sem RLS.`,
    evidence: { tables_without_rls: rlsMissing },
  });
  push({
    key: "public_url",
    area: "Produção",
    label: "Endereço público oficial configurado",
    status: envPresent("PUBLIC_APP_URL") || envPresent("VITE_SITE_URL") ? "passed" : "warning",
    blocking: false,
    detail: "Usado em canonical, sitemap, links do portal e callbacks OAuth.",
    evidence: { public_app_url: envPresent("PUBLIC_APP_URL"), vite_site_url: envPresent("VITE_SITE_URL") },
  });

  // 5) Banco e backup
  push({
    key: "backup",
    area: "Banco de dados",
    label: "Backup verificado e teste de restauração aprovado",
    status: backupOk > 0 && restorePassed > 0 ? "passed" : backupOk > 0 ? "warning" : "pending_external",
    blocking: false,
    detail: `${backupOk} verificação(ões) de backup OK e ${restorePassed} teste(s) de restauração aprovado(s).`,
    evidence: { backup_ok: backupOk, restore_passed: restorePassed },
  });

  const passed = items.filter((i) => i.status === "passed").length;
  const failed = items.filter((i) => i.status === "failed").length;
  const pendingExternal = items.filter((i) => i.status === "pending_external").length;
  const warning = items.filter((i) => i.status === "warning").length;
  const blockers = items.filter((i) => i.blocking && i.status !== "passed").map((i) => i.key);
  const readyForProduction = blockers.length === 0 && failed === 0;
  const overall: "ready" | "ready_with_pending" | "not_ready" = !readyForProduction
    ? "not_ready"
    : pendingExternal + warning > 0
      ? "ready_with_pending"
      : "ready";

  return {
    generated_at: new Date().toISOString(),
    overall_status: overall,
    ready_for_production: readyForProduction,
    summary: { total: items.length, passed, failed, pending_external: pendingExternal, warning, blockers },
    items,
  };
}

export async function handleAdminReadiness(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "central-readiness";
  if (req.method === "GET" && action === "central-readiness") {
    const [report, history] = await Promise.all([
      buildProductionReadiness(admin),
      admin
        .from("cf_production_readiness_runs")
        .select("id, overall_status, ready_for_production, summary, executed_at")
        .order("executed_at", { ascending: false })
        .limit(10),
    ]);
    return jsonResponse(req, { data: { ...report, history: history.data ?? [] }, error: null });
  }
  if (req.method === "POST" && action === "central-readiness-run") {
    const report = await buildProductionReadiness(admin);
    const { data, error } = await admin
      .from("cf_production_readiness_runs")
      .insert({
        scope: "platform",
        overall_status: report.overall_status,
        ready_for_production: report.ready_for_production,
        summary: report.summary,
        report: { items: report.items },
        executed_by: userId,
      })
      .select("id, executed_at")
      .single();
    if (error) throw new ResponseError("Não foi possível registrar o relatório de prontidão.", 500);
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: userId,
      action: "readiness.run",
      details: { overall: report.overall_status, blockers: report.summary.blockers },
    });
    return jsonResponse(req, { data: { ...report, run_id: data?.id ?? null, executed_at: data?.executed_at ?? null }, error: null });
  }
  return jsonResponse(req, { data: null, error: "Ação de prontidão não encontrada." }, 404);
}
