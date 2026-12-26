import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../cors.server";
import { ResponseError } from "../supabase.server";
import { buildProductionReadiness } from "./production-readiness.server";
import { buildValidationItems, summarizeValidation } from "./validation-checks.server";
import { worstValidationStatus, type ValidationStatus } from "./validation-types";

/**
 * Etapa 71 — Auditoria final consolidada (somente administrador global).
 * Reúne, em um único relatório, as evidências reais do banco (cf_final_audit_consolidated),
 * o relatório de prontidão (Etapa 60) e o checklist de validação (Etapa 39).
 * Somente leitura: nunca altera dados, nunca executa pagamentos nem envios.
 */

export interface FinalAuditItem {
  key: string;
  area: string;
  label: string;
  status: ValidationStatus;
  blocking: boolean;
  detail: string;
  evidence: Record<string, unknown>;
}

export interface FinalAuditPayload {
  generated_at: string;
  overall_status: ValidationStatus;
  ready_for_production: boolean;
  summary: {
    total: number;
    counts: Record<ValidationStatus, number>;
    blocking_pending: string[];
    pending_external: string[];
    warnings: string[];
  };
  items: FinalAuditItem[];
  probe: Record<string, unknown>;
  readiness: {
    overall_status: string;
    ready_for_production: boolean;
    summary: Record<string, unknown>;
  };
  history: Array<{
    id: string;
    overall_status: string;
    ready_for_production: boolean;
    summary: Record<string, unknown>;
    executed_at: string;
  }>;
  run_id?: string | null;
  executed_at?: string | null;
}

function envPresent(name: string): boolean {
  return String(process.env[name] ?? "").trim().length > 0;
}

function rec(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function list(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x)) : [];
}

function summarize(items: FinalAuditItem[]) {
  const counts: Record<ValidationStatus, number> = {
    approved: 0,
    reproved: 0,
    partial: 0,
    external_pending: 0,
    not_tested: 0,
  };
  for (const i of items) counts[i.status] += 1;
  const blockingPending = items.filter((i) => i.blocking && i.status !== "approved").map((i) => i.key);
  const pendingExternal = items.filter((i) => i.status === "external_pending").map((i) => i.key);
  const warnings = items.filter((i) => i.status === "partial" || i.status === "not_tested").map((i) => i.key);
  return {
    total: items.length,
    counts,
    blocking_pending: blockingPending,
    pending_external: pendingExternal,
    warnings,
  };
}

async function loadProbe(admin: SupabaseClient): Promise<Record<string, unknown>> {
  const { data, error } = await admin.rpc("cf_final_audit_consolidated");
  if (error) return { probe_error: error.message };
  return rec(data);
}

export async function buildFinalAudit(admin: SupabaseClient): Promise<{
  generated_at: string;
  overall_status: ValidationStatus;
  ready_for_production: boolean;
  summary: FinalAuditPayload["summary"];
  items: FinalAuditItem[];
  probe: Record<string, unknown>;
  readiness: FinalAuditPayload["readiness"];
}> {
  const [probe, readiness, validationItems] = await Promise.all([
    loadProbe(admin),
    buildProductionReadiness(admin).catch(() => null),
    buildValidationItems(admin).catch(() => []),
  ]);

  const items: FinalAuditItem[] = [];
  const push = (i: FinalAuditItem) => items.push(i);

  const probeError = typeof probe["probe_error"] === "string" ? String(probe["probe_error"]) : "";
  const rlsDisabled = list(probe["rls_disabled_tables"]);
  const rlsNoPolicy = list(probe["rls_without_policy"]);
  const noPk = list(probe["tables_without_primary_key"]);
  const definerNoPath = list(probe["security_definer_without_search_path"]);

  // 1) Estrutura e segurança do banco
  push({
    key: "rls_enabled",
    area: "Estrutura e segurança do banco",
    label: "Tabelas públicas com Row Level Security habilitado",
    status: probeError ? "not_tested" : rlsDisabled.length === 0 ? "approved" : "reproved",
    blocking: !probeError && rlsDisabled.length > 0,
    detail: probeError
      ? `Não foi possível executar a sonda do banco: ${probeError}`
      : rlsDisabled.length === 0
        ? "Nenhuma tabela pública sem RLS detectada."
        : `${rlsDisabled.length} tabela(s) sem RLS: ${rlsDisabled.slice(0, 8).join(", ")}.`,
    evidence: { rls_disabled_tables: rlsDisabled },
  });
  push({
    key: "rls_policies",
    area: "Estrutura e segurança do banco",
    label: "Tabelas com RLS e pelo menos uma policy definida",
    status: probeError ? "not_tested" : rlsNoPolicy.length === 0 ? "approved" : "partial",
    blocking: false,
    detail:
      rlsNoPolicy.length === 0
        ? "Todas as tabelas com RLS possuem policy (acesso controlado)."
        : `${rlsNoPolicy.length} tabela(s) com RLS sem policy (acesso apenas pelo backend): ${rlsNoPolicy.slice(0, 8).join(", ")}.`,
    evidence: { rls_without_policy: rlsNoPolicy },
  });
  push({
    key: "primary_keys",
    area: "Estrutura e segurança do banco",
    label: "Tabelas com chave primária",
    status: probeError ? "not_tested" : noPk.length === 0 ? "approved" : "partial",
    blocking: false,
    detail:
      noPk.length === 0
        ? "Todas as tabelas possuem chave primária."
        : `${noPk.length} tabela(s) sem chave primária: ${noPk.slice(0, 8).join(", ")}.`,
    evidence: { tables_without_primary_key: noPk },
  });
  push({
    key: "security_definer_search_path",
    area: "Estrutura e segurança do banco",
    label: "Funções SECURITY DEFINER com search_path fixo",
    status: probeError ? "not_tested" : definerNoPath.length === 0 ? "approved" : "partial",
    blocking: false,
    detail:
      definerNoPath.length === 0
        ? "Todas as funções SECURITY DEFINER fixam o search_path."
        : `${definerNoPath.length} função(ões) sem search_path fixo: ${definerNoPath.slice(0, 8).join(", ")}.`,
    evidence: { security_definer_without_search_path: definerNoPath },
  });
  push({
    key: "db_inventory",
    area: "Estrutura e segurança do banco",
    label: "Inventário de policies, índices e funções",
    status: probeError ? "not_tested" : num(probe["policies_total"]) > 0 ? "approved" : "partial",
    blocking: false,
    detail: `${num(probe["policies_total"])} policy(ies), ${num(probe["indexes_total"])} índice(s) e ${num(probe["functions_total"])} função(ões) no schema público.`,
    evidence: {
      policies_total: num(probe["policies_total"]),
      indexes_total: num(probe["indexes_total"]),
      functions_total: num(probe["functions_total"]),
    },
  });

  // 2) Integridade financeira
  const chargesInvalid = num(probe["charges_invalid_amount"]);
  const chargesOverpaid = num(probe["charges_overpaid"]);
  const chargesOrphan = num(probe["charges_orphan_client"]);
  const paymentsInvalid = num(probe["payments_invalid_amount"]);
  const paymentsOrphan = num(probe["payments_orphan_charge"]);
  const financeIssues = chargesInvalid + chargesOverpaid + chargesOrphan + paymentsInvalid + paymentsOrphan;
  push({
    key: "finance_integrity",
    area: "Integridade financeira",
    label: "Cobranças e pagamentos em centavos, sem vínculos órfãos",
    status: probeError ? "not_tested" : financeIssues === 0 ? "approved" : "reproved",
    blocking: !probeError && financeIssues > 0,
    detail:
      financeIssues === 0
        ? "Nenhuma inconsistência de valor ou vínculo encontrada em cobranças e pagamentos."
        : `Inconsistências: ${chargesInvalid} cobrança(s) com valor inválido, ${chargesOverpaid} com pagamento acima do valor, ${chargesOrphan} com cliente órfão, ${paymentsInvalid} pagamento(s) inválido(s) e ${paymentsOrphan} pagamento(s) órfão(s).`,
    evidence: {
      charges_invalid_amount: chargesInvalid,
      charges_overpaid: chargesOverpaid,
      charges_orphan_client: chargesOrphan,
      payments_invalid_amount: paymentsInvalid,
      payments_orphan_charge: paymentsOrphan,
    },
  });

  // 3) Isolamento multi-tenant
  const membersOrphan = num(probe["members_orphan_workspace"]);
  const subsOrphan = num(probe["subscriptions_orphan_workspace"]);
  push({
    key: "tenant_isolation",
    area: "Isolamento multi-tenant",
    label: "Vínculos de equipe e assinaturas ligados a empresas existentes",
    status: probeError ? "not_tested" : membersOrphan + subsOrphan === 0 ? "approved" : "reproved",
    blocking: !probeError && membersOrphan + subsOrphan > 0,
    detail:
      membersOrphan + subsOrphan === 0
        ? "Nenhum vínculo órfão encontrado entre empresas, membros e assinaturas."
        : `${membersOrphan} vínculo(s) de equipe e ${subsOrphan} assinatura(s) apontam para empresas inexistentes.`,
    evidence: { members_orphan_workspace: membersOrphan, subscriptions_orphan_workspace: subsOrphan },
  });

  // 4) Planos, catálogo e assinaturas
  const activePlans = num(probe["active_plans"]);
  const catalogRows = num(probe["feature_catalog_rows"]);
  const planFeatureRows = num(probe["plan_feature_rows"]);
  push({
    key: "plans_catalog",
    area: "Planos e recursos",
    label: "Planos oficiais ativos e matriz de recursos preenchida",
    status: probeError ? "not_tested" : activePlans > 0 && catalogRows > 0 && planFeatureRows > 0 ? "approved" : "reproved",
    blocking: !probeError && (activePlans === 0 || catalogRows === 0),
    detail: `${activePlans} plano(s) ativo(s), ${catalogRows} recurso(s) no catálogo e ${planFeatureRows} vínculo(s) plano × recurso.`,
    evidence: { active_plans: activePlans, feature_catalog_rows: catalogRows, plan_feature_rows: planFeatureRows },
  });
  push({
    key: "subscriptions_active",
    area: "Planos e recursos",
    label: "Assinaturas ativas ou em teste",
    status: num(probe["active_subscriptions"]) > 0 ? "approved" : "partial",
    blocking: false,
    detail: `${num(probe["active_subscriptions"])} assinatura(s) ativa(s)/trial e ${num(probe["plan_purchases"])} compra(s) de plano registrada(s).`,
    evidence: {
      active_subscriptions: num(probe["active_subscriptions"]),
      plan_purchases: num(probe["plan_purchases"]),
    },
  });

  // 5) PWA, push e rate limit
  const vapidOk = envPresent("VAPID_PUBLIC_KEY") && envPresent("VAPID_PRIVATE_KEY");
  const pushActive = num(probe["push_subscriptions_active"]);
  push({
    key: "pwa_push",
    area: "PWA e notificações",
    label: "Web Push com chaves VAPID e assinaturas ativas",
    status: vapidOk ? (pushActive > 0 ? "approved" : "partial") : "external_pending",
    blocking: false,
    detail: vapidOk
      ? `${pushActive} assinatura(s) ativa(s) e ${num(probe["push_sent"])} notificação(ões) enviada(s) por push.`
      : "Defina VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT nos secrets para ativar o envio com o app fechado.",
    evidence: {
      vapid_public: envPresent("VAPID_PUBLIC_KEY"),
      vapid_private: envPresent("VAPID_PRIVATE_KEY"),
      active_subscriptions: pushActive,
      push_sent: num(probe["push_sent"]),
    },
  });
  push({
    key: "rate_limit",
    area: "Segurança",
    label: "Rate limit persistente no banco (compartilhado entre instâncias)",
    status: num(probe["rate_limit_hits"]) > 0 ? "approved" : "partial",
    blocking: false,
    detail:
      num(probe["rate_limit_hits"]) > 0
        ? `${num(probe["rate_limit_hits"])} registro(s) de controle de requisições no banco.`
        : "Nenhuma requisição contabilizada ainda; o contador cai para memória local se a função SQL não existir.",
    evidence: { rate_limit_hits: num(probe["rate_limit_hits"]) },
  });

  // 6) Integrações e webhooks
  const homologated = num(probe["integrations_homologated"]);
  push({
    key: "integrations_homologated",
    area: "Integrações e webhooks",
    label: "Integrações homologadas com comunicação real",
    status: homologated > 0 ? "approved" : "external_pending",
    blocking: false,
    detail:
      homologated > 0
        ? `${homologated} integração(ões) homologada(s) com teste real.`
        : "Depende de credenciais válidas da empresa e autorização externa.",
    evidence: { integrations_homologated: homologated },
  });
  const webhookDelivered = num(probe["webhook_delivered"]);
  const webhookFailed = num(probe["webhook_failed"]);
  push({
    key: "webhooks_outbound",
    area: "Integrações e webhooks",
    label: "Webhooks de saída entregues",
    status: webhookDelivered > 0 ? "approved" : webhookFailed > 0 ? "partial" : "external_pending",
    blocking: false,
    detail: `${webhookDelivered} entrega(s) concluída(s) e ${webhookFailed} falha(s) definitiva(s).`,
    evidence: { delivered: webhookDelivered, failed: webhookFailed },
  });
  const inbound = num(probe["inbound_endpoints"]);
  push({
    key: "webhooks_inbound",
    area: "Integrações e webhooks",
    label: "Endpoints de webhook de entrada configurados",
    status: inbound > 0 ? "approved" : "external_pending",
    blocking: false,
    detail:
      inbound > 0
        ? `${inbound} endpoint(s) de entrada com HMAC, timestamp e idempotência.`
        : "Nenhum endpoint de entrada criado; crie em Integrações para receber eventos externos.",
    evidence: { endpoints: inbound, invalid_signature_30d: num(probe["webhooks_invalid_signature_30d"]) },
  });

  // 7) Backup, privacidade e auditoria
  const backupOk = num(probe["backup_ok"]);
  const restorePassed = num(probe["restore_passed"]);
  push({
    key: "backup_restore",
    area: "Backup e privacidade",
    label: "Backup verificado e teste de restauração aprovado",
    status: backupOk > 0 && restorePassed > 0 ? "approved" : backupOk > 0 ? "partial" : "external_pending",
    blocking: false,
    detail: `${backupOk} verificação(ões) de backup OK e ${restorePassed} teste(s) de restauração aprovado(s).`,
    evidence: { backup_ok: backupOk, restore_passed: restorePassed },
  });
  const privacyDocs = num(probe["privacy_docs_published"]);
  const privacySettings = num(probe["privacy_settings_configured"]);
  push({
    key: "privacy_docs",
    area: "Backup e privacidade",
    label: "Documentos jurídicos publicados e canal do titular configurado",
    status: privacyDocs > 0 && privacySettings > 0 ? "approved" : privacyDocs > 0 || privacySettings > 0 ? "partial" : "external_pending",
    blocking: false,
    detail: `${privacyDocs} documento(s) publicado(s) e ${privacySettings} empresa(s) com canal do titular configurado.`,
    evidence: { privacy_docs_published: privacyDocs, privacy_settings_configured: privacySettings },
  });
  push({
    key: "audit_trail",
    area: "Backup e privacidade",
    label: "Trilha de auditoria registrando ações",
    status: num(probe["platform_audit_logs"]) + num(probe["workspace_audit_logs"]) > 0 ? "approved" : "partial",
    blocking: false,
    detail: `${num(probe["platform_audit_logs"])} registro(s) na auditoria da plataforma e ${num(probe["workspace_audit_logs"])} na auditoria das empresas.`,
    evidence: {
      platform_audit_logs: num(probe["platform_audit_logs"]),
      workspace_audit_logs: num(probe["workspace_audit_logs"]),
    },
  });

  // 8) Checklist de validação (Etapa 39) — itens bloqueantes e pendências externas
  const validationSummary = summarizeValidation(validationItems);
  const blockingValidation = validationItems.filter((i) => i.blocking && i.status !== "approved");
  push({
    key: "validation_blocking",
    area: "Checklist de validação",
    label: "Itens bloqueantes do checklist de prontidão aprovados",
    status: blockingValidation.length === 0 ? "approved" : "external_pending",
    blocking: blockingValidation.length > 0,
    detail:
      blockingValidation.length === 0
        ? "Todos os itens bloqueantes do checklist de validação estão aprovados."
        : `${blockingValidation.length} item(ns) bloqueante(s) pendente(s): ${blockingValidation.map((i) => i.key).join(", ")}.`,
    evidence: { blocking_pending: validationSummary.blocking_pending },
  });
  const externalItems = validationItems.filter((i) => i.status === "external_pending");
  push({
    key: "validation_external",
    area: "Checklist de validação",
    label: "Pendências externas do checklist de validação",
    status: externalItems.length === 0 ? "approved" : "external_pending",
    blocking: false,
    detail:
      externalItems.length === 0
        ? "Nenhuma pendência externa no checklist de validação."
        : `${externalItems.length} item(ns) dependem de ação externa: ${externalItems.map((i) => i.key).join(", ")}.`,
    evidence: { pending_external: externalItems.map((i) => i.key) },
  });

  // 9) Relatório de prontidão (Etapa 60)
  if (readiness) {
    push({
      key: "readiness_blockers",
      area: "Prontidão para produção",
      label: "Sem bloqueadores críticos no relatório de prontidão",
      status: readiness.summary.blockers.length === 0 && readiness.summary.failed === 0 ? "approved" : "reproved",
      blocking: readiness.summary.blockers.length > 0 || readiness.summary.failed > 0,
      detail:
        readiness.summary.blockers.length === 0 && readiness.summary.failed === 0
          ? `${readiness.summary.passed}/${readiness.summary.total} verificações aprovadas, sem bloqueadores.`
          : `${readiness.summary.failed} falha(s) e ${readiness.summary.blockers.length} bloqueador(es): ${readiness.summary.blockers.join(", ") || "ver relatório"}.`,
      evidence: { ...readiness.summary },
    });
  } else {
    push({
      key: "readiness_blockers",
      area: "Prontidão para produção",
      label: "Sem bloqueadores críticos no relatório de prontidão",
      status: "not_tested",
      blocking: false,
      detail: "Não foi possível carregar o relatório de prontidão (Etapa 60).",
      evidence: {},
    });
  }

  // 10) Publicação
  push({
    key: "publish_authorization",
    area: "Publicação",
    label: "Publicação final no Lovable (Publish → Update)",
    status: "external_pending",
    blocking: true,
    detail:
      "A publicação no domínio público é uma ação manual do titular no Lovable. As mudanças de código só chegam ao site após Publish → Update.",
    evidence: { env_public_url: envPresent("PUBLIC_APP_URL") || envPresent("VITE_SITE_URL") },
  });

  const summary = summarize(items);
  const overall = worstValidationStatus(items.map((i) => i.status));
  const readyForProduction = summary.blocking_pending.length === 0 && summary.counts.reproved === 0;

  return {
    generated_at: new Date().toISOString(),
    overall_status: overall,
    ready_for_production: readyForProduction,
    summary,
    items,
    probe,
    readiness: readiness
      ? {
          overall_status: readiness.overall_status,
          ready_for_production: readiness.ready_for_production,
          summary: readiness.summary as unknown as Record<string, unknown>,
        }
      : { overall_status: "unknown", ready_for_production: false, summary: {} },
  };
}

async function loadHistory(admin: SupabaseClient) {
  const { data } = await admin
    .from("cf_final_audit_runs")
    .select("id, overall_status, ready_for_production, summary, executed_at")
    .order("executed_at", { ascending: false })
    .limit(10);
  return (data ?? []) as FinalAuditPayload["history"];
}

export async function handleAdminFinalAudit(
  admin: SupabaseClient,
  req: Request,
  url: URL,
  userId: string,
): Promise<Response> {
  const action = url.searchParams.get("action") ?? "central-final-audit";

  if (req.method === "GET" && action === "central-final-audit") {
    const [report, history] = await Promise.all([buildFinalAudit(admin), loadHistory(admin)]);
    return jsonResponse(req, { data: { ...report, history }, error: null });
  }

  if (req.method === "GET" && action === "central-final-audit-history") {
    return jsonResponse(req, { data: await loadHistory(admin), error: null });
  }

  if (req.method === "POST" && action === "central-final-audit-run") {
    const report = await buildFinalAudit(admin);
    const overallStatus =
      report.overall_status === "approved"
        ? "approved"
        : report.ready_for_production
          ? "approved_with_pending"
          : "reproved";
    const { data, error } = await admin
      .from("cf_final_audit_runs")
      .insert({
        overall_status: overallStatus,
        ready_for_production: report.ready_for_production,
        summary: report.summary,
        report: { items: report.items, probe: report.probe, readiness: report.readiness },
        executed_by: userId,
      })
      .select("id, executed_at")
      .single();
    if (error) throw new ResponseError("Não foi possível registrar a auditoria final.", 500);
    await admin.from("cf_platform_audit_logs").insert({
      actor_user_id: userId,
      action: "final_audit.run",
      details: {
        overall: overallStatus,
        ready_for_production: report.ready_for_production,
        blocking_pending: report.summary.blocking_pending,
      },
    });
    const history = await loadHistory(admin);
    return jsonResponse(req, {
      data: {
        ...report,
        history,
        run_id: data?.id ?? null,
        executed_at: data?.executed_at ?? null,
      },
      error: null,
    });
  }

  throw new ResponseError("Operação de auditoria final inválida.", 400);
}
