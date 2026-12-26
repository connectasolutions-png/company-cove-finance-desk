import type { SupabaseClient } from "@supabase/supabase-js";
import { verifyMercadoPagoSignature } from "../crypto.server";
import { loadPlatformMercadoPagoCredentials } from "../subscription.server";
import { sanitizeErrorText } from "./health-utils";
import type { ValidationStatus } from "./validation-types";

/**
 * Etapa 39 — Testes controlados (sem pagamentos reais, sem mensagens a clientes reais).
 * Cada teste é executado sob demanda pelo administrador global e registrado em cf_controlled_test_runs.
 */

export interface ControlledTestResult {
  test_key: string;
  area: string;
  status: ValidationStatus;
  detail: string;
  evidence: Record<string, unknown>;
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Autoteste local do HMAC-SHA256 do Mercado Pago (não chama a API externa). */
export async function mpSignatureSelfTest(): Promise<ControlledTestResult> {
  const secret = `test-secret-${Date.now()}`;
  const dataId = "1234567890";
  const requestId = "req-selftest";
  const ts = String(Math.floor(Date.now() / 1000));
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest));
  const v1 = hex(new Uint8Array(sig));
  const valid = await verifyMercadoPagoSignature({
    xSignature: `ts=${ts},v1=${v1}`,
    xRequestId: requestId,
    dataId,
    webhookSecret: secret,
  });
  const tampered = await verifyMercadoPagoSignature({
    xSignature: `ts=${ts},v1=${v1.replace(/^./, (c) => (c === "a" ? "b" : "a"))}`,
    xRequestId: requestId,
    dataId,
    webhookSecret: secret,
  });
  // Etapa 44 — replay: assinatura válida com timestamp antigo (2h) deve ser rejeitada.
  const oldTs = String(Math.floor(Date.now() / 1000) - 7200);
  const oldManifest = `id:${dataId};request-id:${requestId};ts:${oldTs};`;
  const oldSig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(oldManifest));
  const replayRejected = !(await verifyMercadoPagoSignature({
    xSignature: `ts=${oldTs},v1=${hex(new Uint8Array(oldSig))}`,
    xRequestId: requestId,
    dataId,
    webhookSecret: secret,
  }));
  const ok = valid && !tampered && replayRejected;
  return {
    test_key: "mp_signature_selftest",
    area: "Mercado Pago",
    status: ok ? "approved" : "reproved",
    detail: ok
      ? "HMAC-SHA256 aceita assinatura válida, rejeita assinatura adulterada e bloqueia replay com timestamp antigo (teste local, sem chamada externa)."
      : "Falha no autoteste de assinatura HMAC do Mercado Pago.",
    evidence: {
      valid_accepted: valid,
      tampered_rejected: !tampered,
      replay_rejected: replayRejected,
    },
  };
}

/** Consulta somente leitura das credenciais da plataforma no Mercado Pago (GET /users/me). */
export async function mpCredentialsCheck(admin: SupabaseClient): Promise<ControlledTestResult> {
  const creds = await loadPlatformMercadoPagoCredentials(admin);
  if (!creds) {
    return {
      test_key: "mp_credentials_check",
      area: "Mercado Pago",
      status: "external_pending",
      detail: "Credenciais da plataforma não configuradas.",
      evidence: { configured: false },
    };
  }
  try {
    const resp = await fetch("https://api.mercadopago.com/users/me", {
      method: "GET",
      headers: { Authorization: `Bearer ${creds.accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    const body = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) {
      return {
        test_key: "mp_credentials_check",
        area: "Mercado Pago",
        status: "reproved",
        detail: `Mercado Pago recusou a consulta (HTTP ${resp.status}): ${sanitizeErrorText(body["message"] ?? "sem detalhe")}`,
        evidence: { http_status: resp.status, environment: creds.environment },
      };
    }
    const isTestUser = String(body["email"] ?? "").includes("test_user");
    const envMatches = creds.environment === "sandbox" ? isTestUser : !isTestUser;
    return {
      test_key: "mp_credentials_check",
      area: "Mercado Pago",
      status: envMatches ? "approved" : "partial",
      detail: envMatches
        ? `Credenciais válidas no Mercado Pago (ambiente ${creds.environment}).`
        : `Credenciais válidas, mas o ambiente declarado (${creds.environment}) não corresponde ao tipo de conta retornado.`,
      evidence: {
        http_status: resp.status,
        environment: creds.environment,
        webhook_secret_configured: Boolean(creds.webhookSecret),
        test_account: isTestUser,
      },
    };
  } catch (err) {
    return {
      test_key: "mp_credentials_check",
      area: "Mercado Pago",
      status: "reproved",
      detail: `Falha de rede ao consultar o Mercado Pago: ${sanitizeErrorText(err instanceof Error ? err.message : err)}`,
      evidence: { environment: creds.environment },
    };
  }
}

/** Verifica a configuração global da Evolution API (sem enviar mensagens). */
export async function evolutionConfigCheck(admin: SupabaseClient): Promise<ControlledTestResult> {
  const { data } = await admin
    .from("cf_platform_evolution_config")
    .select("*")
    .eq("id", "global")
    .maybeSingle();
  const row = (data ?? {}) as Record<string, unknown>;
  const { fixedCentralEvolution } = await import("../evolution-central.server");
  const fixedEvo = fixedCentralEvolution();
  const baseUrl = String(row["base_url"] ?? "").trim() || fixedEvo?.baseUrl || "";
  const instance = String(row["selected_instance"] ?? "").trim() || (fixedEvo ? "platform" : "");
  const status = String(row["connection_status"] ?? "not_verified");
  const httpsOk = baseUrl.startsWith("https://");
  if (!baseUrl || !instance) {
    return {
      test_key: "evolution_config_check",
      area: "Evolution API",
      status: "external_pending",
      detail: "Configuração global da Evolution API não cadastrada.",
      evidence: { configured: false },
    };
  }
  const ok = httpsOk && status === "open";
  return {
    test_key: "evolution_config_check",
    area: "Evolution API",
    status: ok ? "approved" : httpsOk ? "partial" : "reproved",
    detail: !httpsOk
      ? "A URL configurada não usa HTTPS."
      : status === "open"
        ? "URL HTTPS e instância conectada (estado open)."
        : `URL HTTPS válida, mas a instância está em estado "${status}".`,
    evidence: {
      https: httpsOk,
      connection_status: status,
      last_checked_at: row["last_checked_at"] ?? null,
      last_error: sanitizeErrorText(row["last_error"]),
    },
  };
}

/** Envio controlado da Evolution apenas para número previamente autorizado em cf_test_recipients. */
export async function evolutionControlledSend(params: {
  admin: SupabaseClient;
  workspaceId: string;
  phone: string;
}): Promise<ControlledTestResult> {
  const { admin, workspaceId } = params;
  const phone = params.phone.replace(/\D/g, "");
  const { data: recipient } = await admin
    .from("cf_test_recipients")
    .select("id, phone, consent_confirmed, active")
    .eq("workspace_id", workspaceId)
    .eq("phone", phone)
    .maybeSingle();
  if (!recipient) {
    return {
      test_key: "evolution_send_test",
      area: "Evolution API",
      status: "reproved",
      detail: "Número não está na lista de destinatários de teste autorizados desta empresa.",
      evidence: { workspace_id: workspaceId, authorized: false },
    };
  }
  if (recipient.consent_confirmed !== true || recipient.active !== true) {
    return {
      test_key: "evolution_send_test",
      area: "Evolution API",
      status: "reproved",
      detail: "Destinatário de teste sem consentimento confirmado ou inativo.",
      evidence: { workspace_id: workspaceId, authorized: false },
    };
  }
  const { dispatchEvolutionMessage } = await import("../evolution.server");
  const res = await dispatchEvolutionMessage({
    admin,
    workspaceId,
    phoneRaw: phone,
    message: "Teste controlado do Connect Finance (Etapa 39). Nenhuma ação é necessária.",
    eventType: "manual",
    maxRetries: 1,
  });
  return {
    test_key: "evolution_send_test",
    area: "Evolution API",
    status: res.ok ? "approved" : res.status === "skipped_antiban" ? "partial" : "reproved",
    detail: res.ok
      ? "Mensagem de teste enviada ao número autorizado."
      : `Envio não concluído: ${sanitizeErrorText(res.error ?? res.antibanReason ?? "erro")}`,
    evidence: {
      workspace_id: workspaceId,
      status: res.status,
      attempts: res.attempts,
      message_id: res.messageId,
    },
  };
}

/** Verifica proteção do endpoint do cron (segredo presente e rejeição sem token). */
export async function cronAuthCheck(): Promise<ControlledTestResult> {
  const secret = String(process.env["LOVABLE_CRON_SECRET"] ?? "").trim();
  if (!secret) {
    return {
      test_key: "cron_auth_check",
      area: "Cron",
      status: "reproved",
      detail: "LOVABLE_CRON_SECRET ausente: o endpoint responde 500 e não há autenticação possível.",
      evidence: { secret_present: false },
    };
  }
  const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
  const noToken = await authenticateCronRequest(new Request("https://local.test/api/public/cf-cron-collection"));
  const badToken = await authenticateCronRequest(
    new Request("https://local.test/api/public/cf-cron-collection", {
      headers: { authorization: "Bearer token-invalido" },
    }),
  );
  const ok = noToken?.status === 401 && badToken?.status === 401;
  return {
    test_key: "cron_auth_check",
    area: "Cron",
    status: ok ? "approved" : "reproved",
    detail: ok
      ? "Endpoint rejeita requisição sem token e com token inválido (HTTP 401)."
      : "Endpoint não rejeitou corretamente requisições sem token válido.",
    evidence: { secret_present: true, no_token_status: noToken?.status ?? 200, bad_token_status: badToken?.status ?? 200 },
  };
}

/** Integridade dos dados via função cf_backup_integrity_checks (Etapa 28). */
export async function backupIntegrityCheck(admin: SupabaseClient): Promise<ControlledTestResult> {
  const { data, error } = await admin.rpc("cf_backup_integrity_checks");
  if (error) {
    return {
      test_key: "backup_integrity_check",
      area: "Backup",
      status: "reproved",
      detail: `Não foi possível executar a verificação de integridade: ${sanitizeErrorText(error.message)}`,
      evidence: {},
    };
  }
  const rows = Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
  const failed = rows.filter((r) => Number(r["mismatch_count"] ?? 0) > 0);
  return {
    test_key: "backup_integrity_check",
    area: "Backup",
    status: failed.length === 0 ? "approved" : "reproved",
    detail:
      failed.length === 0
        ? `${rows.length} verificação(ões) de integridade sem divergências entre empresas.`
        : `${failed.length} verificação(ões) com divergência de vínculo entre empresas.`,
    evidence: {
      checks: rows.length,
      failed: failed.length,
      failed_checks: failed.map((r) => String(r["check_name"] ?? "")),
    },
  };
}

/** Resolução de domínio próprio por Host (sem alterar DNS nem publicar certificados). */
export async function domainResolutionCheck(
  admin: SupabaseClient,
  domain: string,
): Promise<ControlledTestResult> {
  const clean = domain.trim().toLowerCase();
  if (!clean) {
    return {
      test_key: "domain_resolution_check",
      area: "White label",
      status: "not_tested",
      detail: "Informe um domínio para verificar.",
      evidence: {},
    };
  }
  const { data: wsDomain } = await admin
    .from("cf_workspace_domains")
    .select("domain, status, ssl_status, ownership_verified, last_checked_at")
    .eq("domain", clean)
    .maybeSingle();
  const { data: partnerResolved, error: partnerErr } = await admin.rpc("cf_resolve_partner_domain_strict", {
    p_domain: clean,
  });
  const partnerRow = Array.isArray(partnerResolved)
    ? (partnerResolved[0] as Record<string, unknown> | undefined)
    : (partnerResolved as Record<string, unknown> | null);
  const wsRow = (wsDomain ?? null) as Record<string, unknown> | null;
  const wsActive =
    wsRow !== null &&
    wsRow["status"] === "verified" &&
    wsRow["ssl_status"] === "issued" &&
    wsRow["ownership_verified"] === true;
  const partnerActive = Boolean(partnerRow && partnerRow["partner_id"]);
  const resolved = wsActive || partnerActive;
  return {
    test_key: "domain_resolution_check",
    area: "White label",
    status: resolved ? "approved" : wsRow ? "partial" : "external_pending",
    detail: resolved
      ? "Domínio próprio resolvido com propriedade verificada e SSL emitido."
      : wsRow
        ? `Domínio cadastrado, porém ainda não ativo (status ${String(wsRow["status"])}, SSL ${String(wsRow["ssl_status"])}).`
        : partnerErr
          ? `Domínio não encontrado e verificação de parceiro indisponível: ${sanitizeErrorText(partnerErr.message)}`
          : "Domínio não cadastrado como domínio próprio de empresa ou parceiro.",
    evidence: {
      domain: clean,
      workspace_domain: wsRow
        ? {
            status: wsRow["status"],
            ssl_status: wsRow["ssl_status"],
            ownership_verified: wsRow["ownership_verified"],
          }
        : null,
      partner_domain_resolved: partnerActive,
    },
  };
}
