import type { SupabaseClient } from "@supabase/supabase-js";
import { sanitizeErrorText } from "./health-utils";
import { worstValidationStatus, type ValidationItem, type ValidationStatus } from "./validation-types";
import { cronAuthCheck, mpSignatureSelfTest } from "./validation-tests.server";

/**
 * Etapa 39 — Monta o checklist de prontidão para produção a partir de dados reais:
 * variáveis de servidor (somente existência), tabelas de operação, checklist da Etapa 31
 * e resultados de testes controlados registrados em cf_controlled_test_runs.
 */

function envPresent(name: string): boolean {
  return String(process.env[name] ?? "").trim().length > 0;
}

function rec(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

function latestByKey(rows: Array<Record<string, unknown>>): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  for (const r of rows) {
    const k = String(r["test_key"] ?? "");
    if (k && !map.has(k)) map.set(k, r);
  }
  return map;
}

function fromTest(
  tests: Map<string, Record<string, unknown>>,
  testKey: string,
  fallback: { key: string; area: string; label: string; blocking: boolean; detail: string; status: ValidationStatus },
): ValidationItem {
  const row = tests.get(testKey);
  if (!row) {
    return {
      key: fallback.key,
      area: fallback.area,
      label: fallback.label,
      status: fallback.status,
      blocking: fallback.blocking,
      detail: fallback.detail,
      evidence: { recorded_test: null },
    };
  }
  const status = String(row["status"] ?? "not_tested") as ValidationStatus;
  return {
    key: fallback.key,
    area: fallback.area,
    label: fallback.label,
    status,
    blocking: fallback.blocking,
    detail: String(row["detail"] ?? ""),
    evidence: { ...rec(row["evidence"]), executed_at: row["executed_at"] ?? null },
  };
}

export async function buildValidationItems(admin: SupabaseClient): Promise<ValidationItem[]> {
  const now = Date.now();
  const since7 = new Date(now - 7 * 86400_000).toISOString();
  const [
    mpRes,
    evoRes,
    launchRes,
    testsRes,
    cronRes,
    locksRes,
    backupRes,
    restoreRes,
    privacyDocsRes,
    privacySettingsRes,
    privacyReqRes,
    wsDomRes,
    partnerDomRes,
    partnerWlRes,
    clientsRes,
  ] = await Promise.all([
    admin
      .from("cf_platform_mp_credentials")
      .select("access_token_last4, environment, webhook_secret_last4, updated_at")
      .eq("id", "global")
      .maybeSingle(),
    admin
      .from("cf_platform_evolution_config")
      .select("*")
      .eq("id", "global")
      .maybeSingle(),
    admin.from("cf_launch_checks").select("check_key, status").limit(200),
    admin
      .from("cf_controlled_test_runs")
      .select("test_key, status, detail, evidence, executed_at")
      .order("executed_at", { ascending: false })
      .limit(200),
    admin
      .from("cf_automation_runs")
      .select("id, created_at")
      .eq("trigger", "cron")
      .gte("created_at", since7)
      .order("created_at", { ascending: false })
      .limit(1),
    admin.from("cf_cron_locks").select("workspace_id", { count: "exact", head: true }),
    admin
      .from("cf_backup_checks")
      .select("check_kind, status, checked_at")
      .order("checked_at", { ascending: false })
      .limit(60),
    admin
      .from("cf_backup_restore_tests")
      .select("id, status, environment, executed_at")
      .eq("status", "passed")
      .order("executed_at", { ascending: false })
      .limit(5),
    admin.from("cf_privacy_documents").select("id", { count: "exact", head: true }).eq("status", "published"),
    admin.from("cf_privacy_settings").select("workspace_id", { count: "exact", head: true }).neq("dpo_email", ""),
    admin.from("cf_privacy_requests").select("id", { count: "exact", head: true }),
    admin.from("cf_workspace_domains").select("status, ssl_status, ownership_verified").limit(500),
    admin.from("cf_partner_domains").select("status, ssl_status, ownership_verified").limit(500),
    admin.from("cf_partner_white_label_approvals").select("id", { count: "exact", head: true }).eq("status", "approved"),
    admin.from("cf_clients").select("whatsapp_opt_out, contact_consent").limit(1),
  ]);

  const tests = latestByKey((testsRes.data ?? []) as Array<Record<string, unknown>>);
  const launch = new Map<string, string>();
  for (const r of (launchRes.data ?? []) as Array<Record<string, unknown>>) {
    launch.set(String(r["check_key"] ?? ""), String(r["status"] ?? ""));
  }
  const items: ValidationItem[] = [];
  const push = (i: ValidationItem) => items.push(i);

  // 1) Validação técnica (executada no CI/ambiente local — registrada manualmente ou pelo pipeline)
  const techDefs: Array<[string, string, boolean]> = [
    ["ci_typecheck", "TypeScript (tsc --noEmit)", true],
    ["ci_lint", "Lint (ESLint)", true],
    ["ci_build", "Build de produção", true],
    ["ci_vitest", "Testes automatizados (Vitest)", true],
    ["ci_routes", "Testes de rotas", false],
    ["ci_auth", "Testes de autenticação", true],
    ["ci_authz", "Testes de autorização", true],
    ["ci_tenant_isolation", "Testes de isolamento multi-tenant", true],
  ];
  for (const [key, label, blocking] of techDefs) {
    push(
      fromTest(tests, key, {
        key,
        area: "Validação técnica",
        label,
        blocking,
        status: "not_tested",
        detail:
          "Execução ocorre no CI (.github/workflows/ci.yml) ou no ambiente local; registre o resultado com a evidência (commit, data, saída).",
      }),
    );
  }

  // 2) Mercado Pago
  const mp = rec(mpRes.data);
  const mpConfigured = Boolean(mpRes.data && String(mp["access_token_last4"] ?? "").length > 0);
  const mpEnv = String(mp["environment"] ?? "não informado");
  const mpSecret = Boolean(mpRes.data && String(mp["webhook_secret_last4"] ?? "").length > 0);
  push({
    key: "mp_credentials",
    area: "Mercado Pago",
    label: "Credenciais da plataforma configuradas",
    status: mpConfigured ? "approved" : "reproved",
    blocking: true,
    detail: mpConfigured
      ? `Credenciais salvas (ambiente ${mpEnv}).`
      : "Credenciais da plataforma não cadastradas.",
    evidence: { configured: mpConfigured, environment: mpEnv },
  });
  push({
    key: "mp_webhook_secret",
    area: "Mercado Pago",
    label: "Segredo de assinatura do webhook configurado",
    status: mpSecret ? "approved" : "reproved",
    blocking: true,
    detail: mpSecret
      ? "Segredo salvo; assinatura HMAC validada nos fluxos de cobrança, compra pública e assinatura."
      : "Sem segredo de assinatura, os webhooks não podem ser validados.",
    evidence: { webhook_secret_configured: mpSecret },
  });
  const sigSelf = await mpSignatureSelfTest();
  push({
    key: sigSelf.test_key,
    area: "Mercado Pago",
    label: "Autoteste de assinatura HMAC-SHA256",
    status: sigSelf.status,
    blocking: true,
    detail: sigSelf.detail,
    evidence: sigSelf.evidence,
  });
  push(
    fromTest(tests, "mp_credentials_check", {
      key: "mp_credentials_check",
      area: "Mercado Pago",
      label: "Consulta oficial /users/me no Mercado Pago",
      blocking: false,
      status: "not_tested",
      detail: "Execute o teste controlado de credenciais para confirmar o ambiente (sandbox/produção).",
    }),
  );
  push(
    fromTest(tests, "mp_sandbox_pix", {
      key: "mp_sandbox_pix",
      area: "Mercado Pago",
      label: "Criação de cobrança PIX e consulta oficial em sandbox",
      blocking: false,
      status: mpEnv === "production" ? "external_pending" : "not_tested",
      detail:
        mpEnv === "production"
          ? "Ambiente em produção: teste de criação de PIX deve ser feito em sandbox separado, sem pagamentos reais."
          : "Registre o teste controlado de criação/consulta de PIX em sandbox (valor, moeda, recebedor, referência, idempotência).",
    }),
  );
  push(
    fromTest(tests, "mp_webhook_flows", {
      key: "mp_webhook_flows",
      area: "Mercado Pago",
      label: "Webhook, reembolso e estorno validados em sandbox",
      blocking: false,
      status: "not_tested",
      detail:
        "Registre o teste controlado de webhook (assinatura válida/inválida, duplicidade) e de reembolso/estorno em sandbox.",
    }),
  );

  // 3) Evolution API
  const evo = rec(evoRes.data);
  const { fixedCentralEvolution } = await import("../evolution-central.server");
  const fixedEvo = fixedCentralEvolution();
  const evoUrl = String(evo["base_url"] ?? "").trim() || fixedEvo?.baseUrl || "";
  const evoInst = String(evo["selected_instance"] ?? "").trim() || (fixedEvo ? "platform" : "");
  const evoState = String(evo["connection_status"] ?? "not_verified");
  push({
    key: "evolution_config",
    area: "Evolution API",
    label: "URL HTTPS, token e instância configurados",
    status: !evoUrl || !evoInst ? "external_pending" : evoUrl.startsWith("https://") ? (evoState === "open" ? "approved" : "partial") : "reproved",
    blocking: false,
    detail: !evoUrl || !evoInst
      ? "Configuração global da Evolution API não cadastrada."
      : !evoUrl.startsWith("https://")
        ? "A URL configurada não usa HTTPS."
        : `URL HTTPS e instância selecionada; estado da conexão: ${evoState}.`,
    evidence: { https: evoUrl.startsWith("https://"), connection_status: evoState, last_checked_at: evo["last_checked_at"] ?? null },
  });
  push(
    fromTest(tests, "evolution_send_test", {
      key: "evolution_send_test",
      area: "Evolution API",
      label: "Envio controlado para número de teste autorizado",
      blocking: false,
      status: "not_tested",
      detail: "Cadastre um destinatário autorizado e execute o envio controlado (nunca clientes reais).",
    }),
  );
  const consentSchemaOk = !clientsRes.error;
  push({
    key: "evolution_consent_optout",
    area: "Evolution API",
    label: "Consentimento, opt-out, deduplicação e limites no schema",
    status: consentSchemaOk ? "partial" : "reproved",
    blocking: false,
    detail: consentSchemaOk
      ? "Campos de consentimento e opt-out presentes em cf_clients; deduplicação e limites aplicados pelo Anti-Ban. Confirme com envio controlado."
      : `Não foi possível confirmar os campos de consentimento: ${sanitizeErrorText(clientsRes.error?.message)}`,
    evidence: { consent_columns_present: consentSchemaOk },
  });

  // 4) Cron e automações
  const cronAuth = await cronAuthCheck();
  push({
    key: cronAuth.test_key,
    area: "Cron e automações",
    label: "Endpoint protegido por segredo (rejeita sem token)",
    status: cronAuth.status,
    blocking: true,
    detail: cronAuth.detail,
    evidence: cronAuth.evidence,
  });
  const scheduleConfirmed = launch.get("cron_scheduler") === "ok";
  push({
    key: "cron_schedule",
    area: "Cron e automações",
    label: "Agendador externo confirmado",
    status: scheduleConfirmed ? "approved" : "external_pending",
    blocking: true,
    detail: scheduleConfirmed
      ? "Agendamento externo confirmado no checklist de prontidão (Etapa 31)."
      : "Agendador externo não confirmado: o cron não pode ser declarado ativo.",
    evidence: { launch_check: launch.get("cron_scheduler") ?? "pending" },
  });
  const lastCron = ((cronRes.data ?? []) as Array<Record<string, unknown>>)[0];
  push({
    key: "cron_recent_run",
    area: "Cron e automações",
    label: "Execução do cron nos últimos 7 dias",
    status: lastCron ? "approved" : "not_tested",
    blocking: false,
    detail: lastCron
      ? `Última execução registrada em ${String(lastCron["created_at"] ?? "")}.`
      : "Nenhuma execução do cron registrada nos últimos 7 dias.",
    evidence: { last_run: lastCron?.["created_at"] ?? null },
  });
  push({
    key: "cron_locks",
    area: "Cron e automações",
    label: "Trava de concorrência (cf_cron_locks) disponível",
    status: locksRes.error ? "reproved" : "approved",
    blocking: true,
    detail: locksRes.error
      ? `Tabela de travas indisponível: ${sanitizeErrorText(locksRes.error.message)}`
      : `Tabela de travas acessível (${locksRes.count ?? 0} registro(s) de trava).`,
    evidence: { locks_rows: locksRes.count ?? 0 },
  });

  // 5) Backup e recuperação (Etapa 45) — usa a prontidão real: conferência só vale com evidência recente.
  const backups = (backupRes.data ?? []) as Array<Record<string, unknown>>;
  const kinds = new Map<string, string>();
  for (const b of backups) {
    const k = String(b["check_kind"] ?? "");
    if (k && !kinds.has(k)) kinds.set(k, String(b["status"] ?? ""));
  }
  const readinessRes = await admin.rpc("cf_backup_readiness");
  const readiness = rec(readinessRes.data);
  const readinessChecks = rec(readiness["checks"]);
  const effectiveKind = (k: string) => String(rec(readinessChecks[k])["effective_status"] ?? "not_confirmed");
  const requiredBackupKinds = ["database", "storage", "secrets", "retention", "frequency", "responsible"];
  const backupOkKinds = requiredBackupKinds.filter((k) => effectiveKind(k) === "ok");
  const backupFailedKinds = Object.keys(readinessChecks).filter((k) => effectiveKind(k) === "failed");
  push({
    key: "backup_confirmed_kinds",
    area: "Backup e recuperação",
    label: "Backups de banco, Storage, segredos, retenção, frequência e responsável confirmados",
    status: readinessRes.error
      ? "reproved"
      : backupFailedKinds.length > 0
        ? "reproved"
        : backupOkKinds.length === requiredBackupKinds.length
          ? "approved"
          : backupOkKinds.length > 0
            ? "partial"
            : "external_pending",
    blocking: false,
    detail: readinessRes.error
      ? `Não foi possível ler a prontidão de backup: ${sanitizeErrorText(readinessRes.error.message)}`
      : backupOkKinds.length === requiredBackupKinds.length
        ? "As seis conferências (banco, Storage, segredos, retenção, frequência e responsável) têm evidência recente registrada."
        : `Conferências comprovadas: ${backupOkKinds.length ? backupOkKinds.join(", ") : "nenhuma"}. Registre as demais com evidência no painel do provedor.`,
    evidence: {
      ok_kinds: backupOkKinds,
      failed_kinds: backupFailedKinds,
      pitr: effectiveKind("pitr"),
      storage_objects: effectiveKind("storage_objects"),
      rpo_rto: effectiveKind("rpo_rto"),
    },
  });
  const restoreTest = rec(readiness["restore_test"]);
  const restoreValid = restoreTest["valid"] === true;
  const restorePassed = ((restoreRes.data ?? []) as Array<Record<string, unknown>>)[0];
  push({
    key: "restore_test",
    area: "Backup e recuperação",
    label: "Restauração testada em ambiente separado",
    status: restoreValid ? "approved" : restorePassed ? "partial" : "external_pending",
    blocking: false,
    detail: restoreValid
      ? `Teste de restauração válido em ${String(restoreTest["executed_at"] ?? "")} (ambiente separado, evidência registrada).`
      : restorePassed
        ? "Há teste aprovado, mas sem evidência registrada ou com mais de 90 dias. Registre um novo teste com evidência."
        : "Nenhum teste de restauração aprovado registrado em cf_backup_restore_tests.",
    evidence: { restore_test: restoreTest["id"] ? restoreTest : (restorePassed ?? null) },
  });
  const integrityRows = Array.isArray(readiness["integrity"]) ? (readiness["integrity"] as Array<Record<string, unknown>>) : [];
  const refRows = Array.isArray(readiness["storage_references"]) ? (readiness["storage_references"] as Array<Record<string, unknown>>) : [];
  const integrityMismatches = integrityRows.reduce((acc, r) => acc + (Number(r["mismatch_count"] ?? 0) || 0), 0);
  const missingObjects = refRows.reduce((acc, r) => acc + (Number(r["missing_count"] ?? 0) || 0), 0);
  push({
    key: "backup_storage_references",
    area: "Backup e recuperação",
    label: "Referências de arquivos do Storage íntegras (banco x cf-media)",
    status: readinessRes.error
      ? "reproved"
      : refRows.length === 0
        ? "not_tested"
        : missingObjects === 0
          ? "approved"
          : "reproved",
    blocking: false,
    detail: readinessRes.error
      ? `Não foi possível verificar as referências do Storage: ${sanitizeErrorText(readinessRes.error.message)}`
      : refRows.length === 0
        ? "Verificação de referências do Storage não executada."
        : missingObjects === 0
          ? `${refRows.length} verificação(ões) de referências sem arquivos ausentes no bucket cf-media.`
          : `${missingObjects} arquivo(s) referenciado(s) no banco não foram encontrados no bucket cf-media.`,
    evidence: { storage_references: refRows, integrity_mismatches: integrityMismatches },
  });
  push(
    fromTest(tests, "backup_integrity_check", {
      key: "backup_integrity_check",
      area: "Backup e recuperação",
      label: "Integridade dos dados (cf_backup_integrity_checks)",
      blocking: false,
      status: "not_tested",
      detail: "Execute a verificação de integridade para confirmar vínculos e isolamento por empresa.",
    }),
  );

  // 6) White label
  const wsDomains = (wsDomRes.data ?? []) as Array<Record<string, unknown>>;
  const partnerDomains = (partnerDomRes.data ?? []) as Array<Record<string, unknown>>;
  const allDomains = [...wsDomains, ...partnerDomains];
  const activeDomains = allDomains.filter(
    (d) => d["status"] === "verified" && d["ssl_status"] === "issued" && d["ownership_verified"] === true,
  ).length;
  const pendingDomains = allDomains.filter(
    (d) => d["status"] === "pending" || d["ssl_status"] === "pending" || d["ssl_status"] === "not_configured",
  ).length;
  const failedDomains = allDomains.filter((d) => d["status"] === "failed" || d["ssl_status"] === "failed").length;
  push({
    key: "whitelabel_domains",
    area: "White label",
    label: "Domínios próprios com DNS, propriedade e SSL verificados",
    status:
      allDomains.length === 0
        ? "not_tested"
        : failedDomains > 0
          ? "reproved"
          : pendingDomains > 0
            ? "partial"
            : "approved",
    blocking: false,
    detail:
      allDomains.length === 0
        ? "Nenhum domínio próprio cadastrado (uso do endereço padrão da plataforma)."
        : `${activeDomains} ativo(s) · ${pendingDomains} pendente(s) · ${failedDomains} com falha. Nenhum DNS ou certificado é alterado por esta validação.`,
    evidence: { total: allDomains.length, active: activeDomains, pending: pendingDomains, failed: failedDomains },
  });
  push({
    key: "whitelabel_partner_approvals",
    area: "White label",
    label: "Aprovações administrativas de White Label de parceiros",
    status: (partnerWlRes.count ?? 0) > 0 ? "approved" : "not_tested",
    blocking: false,
    detail:
      (partnerWlRes.count ?? 0) > 0
        ? `${partnerWlRes.count} aprovação(ões) registrada(s) em cf_partner_white_label_approvals.`
        : "Nenhuma aprovação de White Label de parceiro registrada.",
    evidence: { approved: partnerWlRes.count ?? 0 },
  });
  push(
    fromTest(tests, "domain_resolution_check", {
      key: "domain_resolution_check",
      area: "White label",
      label: "Resolução por Host e isolamento entre empresas",
      blocking: false,
      status: "not_tested",
      detail: "Informe um domínio próprio para verificar a resolução por Host (sem alterar DNS).",
    }),
  );

  // 7) E-mail e LGPD
  const emailConfirmed = launch.get("email_delivery") === "ok";
  push({
    key: "email_delivery",
    area: "E-mail e LGPD",
    label: "E-mails transacionais (cadastro e recuperação de senha) conferidos",
    status: emailConfirmed ? "approved" : "not_tested",
    blocking: false,
    detail: emailConfirmed
      ? "Envio de e-mails transacionais conferido no checklist de prontidão."
      : "Sem confirmação registrada: teste recuperação de senha e confirmação de cadastro com um e-mail real.",
    evidence: { launch_check: launch.get("email_delivery") ?? "pending" },
  });
  const publishedDocs = privacyDocsRes.count ?? 0;
  const dpoConfigured = (privacySettingsRes.count ?? 0) > 0;
  const privacyRequests = privacyReqRes.count ?? 0;
  const legalReviewed = launch.get("legal_review") === "ok";
  push({
    key: "lgpd_documents",
    area: "E-mail e LGPD",
    label: "Política de privacidade, termos e canal do titular",
    status: publishedDocs > 0 && dpoConfigured ? (legalReviewed ? "approved" : "partial") : publishedDocs > 0 || dpoConfigured ? "partial" : "external_pending",
    blocking: false,
    detail: `${publishedDocs} documento(s) publicado(s) · canal do titular ${dpoConfigured ? "configurado" : "não configurado"} · revisão jurídica ${legalReviewed ? "registrada" : "pendente"}. Registre a revisão profissional no checklist de prontidão.`,
    evidence: { published_docs: publishedDocs, dpo_configured: dpoConfigured, legal_review: legalReviewed },
  });
  push({
    key: "lgpd_requests",
    area: "E-mail e LGPD",
    label: "Solicitações de privacidade e exportação de dados",
    status: privacyRequests > 0 ? "partial" : "not_tested",
    blocking: false,
    detail:
      privacyRequests > 0
        ? `${privacyRequests} solicitação(ões) registrada(s) em cf_privacy_requests; confira o atendimento e a exportação.`
        : "Nenhuma solicitação de privacidade registrada até o momento.",
    evidence: { privacy_requests: privacyRequests },
  });

  // 8) Publicação (ação manual do titular no Lovable)
  push({
    key: "publish_authorization",
    area: "Publicação",
    label: "Publicação final no Lovable (Publish → Update)",
    status: "external_pending",
    blocking: true,
    detail: "A publicação é uma ação manual do titular no Lovable. Publique somente após aprovar todos os itens bloqueantes.",
    evidence: { env_public_url: envPresent("PUBLIC_APP_URL") || envPresent("VITE_SITE_URL") },
  });

  return items;
}

export function summarizeValidation(items: ValidationItem[]) {
  const counts: Record<ValidationStatus, number> = {
    approved: 0,
    reproved: 0,
    partial: 0,
    external_pending: 0,
    not_tested: 0,
  };
  for (const i of items) counts[i.status] += 1;
  const blockingPending = items.filter((i) => i.blocking && i.status !== "approved").map((i) => i.key);
  return {
    total: items.length,
    counts,
    blocking_pending: blockingPending,
    overall: worstValidationStatus(items.map((i) => i.status)),
    ready_for_publish: blockingPending.length === 0 && counts.reproved === 0,
  };
}
