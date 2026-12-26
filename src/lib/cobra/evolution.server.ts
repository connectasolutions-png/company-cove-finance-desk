import type { SupabaseClient } from "@supabase/supabase-js";
import { validateEvolutionConfiguration } from "./evolution-config.server";
import { ResponseError } from "./supabase.server";
import { evolutionApiBaseUrl } from "./evolution-control.server";
import { openIntegration } from "./integration-secrets.server";
import {
  clampAntiBanSettings,
  computeTypingDelayMs,
  evaluateAntiBanGuard,
  resolveSpintax,
  sanitizePhoneNumber,
  validateSafeExternalUrl,
  type AntiBanSettings,
} from "./validators.server";

export interface EvolutionCredentials {
  baseUrl: string;
  apiKey: string;
  selectedInstance: string;
  settings: AntiBanSettings;
  rawRow: Record<string, unknown>;
}

export async function loadEvolutionCredentials(
  admin: SupabaseClient,
  workspaceId: string,
  requireInstance = true,
): Promise<EvolutionCredentials | null> {
  const { data, error } = await admin
    .from("cf_evolution_config")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (error)
    throw new ResponseError(
      "Não foi possível consultar a configuração Evolution desta empresa. Tente novamente.",
      500,
    );

  // Etapa 67 — quando a empresa pertence a um comprador White Label com Evolution API própria
  // e ainda não tem configuração individual, usa a infraestrutura do parceiro + instância lógica
  // exclusiva da empresa (isolamento multiempresa). Nada é compartilhado entre empresas.
  if (!data?.base_url) {
    const partnerCreds = await loadPartnerEvolutionForWorkspace(admin, workspaceId);
    if (partnerCreds) return partnerCreds;
  }

  validateEvolutionConfiguration(
    requireInstance ? data : { ...data, selected_instance: "discovery" },
  );
  let apiKey: string;
  try {
    apiKey = await openIntegration(String(data.auth_token_ciphertext || data.api_key_ciphertext));
  } catch {
    throw new ResponseError(
      "Não foi possível recuperar a credencial protegida. Salve novamente o token ou a API Key desta empresa.",
      400,
    );
  }
  if (!apiKey) throw new ResponseError("Salve novamente o token ou a API Key desta empresa.", 400);

  return {
    baseUrl: evolutionApiBaseUrl(String(data.base_url)),
    apiKey,
    selectedInstance: String(data.selected_instance ?? ""),
    settings: clampAntiBanSettings(data as Partial<AntiBanSettings>),
    rawRow: data as Record<string, unknown>,
  };
}

/**
 * Etapa 67 — credenciais da Evolution API do comprador White Label para uma empresa cliente.
 * Retorna null quando a empresa não pertence a um parceiro com infraestrutura própria configurada.
 */
async function loadPartnerEvolutionForWorkspace(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<EvolutionCredentials | null> {
  const { data: link } = await admin
    .from("cf_partner_workspaces")
    .select("partner_id")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const partnerId = String(link?.partner_id ?? "");
  if (!partnerId) return null;
  const { data: cfg } = await admin
    .from("cf_partner_evolution_config")
    .select("mode, base_url, api_key_ciphertext, active")
    .eq("partner_id", partnerId)
    .maybeSingle();
  if (cfg && cfg.active === false) return null;
  const { data: inst } = await admin
    .from("cf_evolution_instances")
    .select("instance_name, suspended, status")
    .eq("workspace_id", workspaceId)
    .eq("partner_id", partnerId)
    .maybeSingle();
  if (!inst || inst.suspended === true) return null;
  const mode = cfg?.mode === "own" ? "own" : "platform";
  let baseUrl = "";
  let apiKey = "";
  if (mode === "own") {
    if (!cfg?.base_url) return null;
    try {
      apiKey = await openIntegration(String(cfg.api_key_ciphertext ?? ""));
    } catch {
      return null;
    }
    baseUrl = String(cfg.base_url);
  } else {
    // Modo plataforma (padrão): infraestrutura central da plataforma + instância lógica da empresa.
    const { loadCentralEvolutionCredentials } = await import("./advanced/partner-evolution.server");
    const central = await loadCentralEvolutionCredentials(admin);
    if (!central) return null;
    baseUrl = central.baseUrl;
    apiKey = central.apiKey;
  }
  if (!apiKey || !baseUrl) return null;
  return {
    baseUrl: evolutionApiBaseUrl(baseUrl),
    apiKey,
    selectedInstance: String(inst.instance_name ?? ""),
    settings: clampAntiBanSettings({}),
    rawRow: { ...(cfg ?? {}), ...inst, partner_id: partnerId },
  };
}

export async function getEvolutionQuotaUsage(
  admin: SupabaseClient,
  workspaceId: string,
): Promise<{ sentLastHour: number; sentToday: number }> {
  const now = Date.now();
  const oneHourAgo = new Date(now - 60 * 60 * 1000).toISOString();
  const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();

  const [hourRes, dayRes] = await Promise.all([
    admin
      .from("cf_messages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("direction", "outbound")
      .eq("status", "sent")
      .gte("created_at", oneHourAgo),
    admin
      .from("cf_messages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("direction", "outbound")
      .eq("status", "sent")
      .gte("created_at", oneDayAgo),
  ]);

  return {
    sentLastHour: hourRes.count ?? 0,
    sentToday: dayRes.count ?? 0,
  };
}

export async function listEvolutionInstances(
  baseUrl: string,
  apiKey: string,
): Promise<
  Array<{
    instanceName: string;
    status: string;
    ownerJid: string;
    profileName: string;
  }>
> {
  const base = evolutionApiBaseUrl(baseUrl);
  const resp = await fetch(`${base}/instance/fetchInstances`, {
    method: "GET",
    redirect: "error",
    headers: { apikey: apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!resp.ok) {
    throw new ResponseError(
      `Evolution API retornou HTTP ${resp.status}. Verifique as credenciais e a instância.`,
      502,
    );
  }
  const rawJson = await resp.json();
  const rawList = Array.isArray(rawJson)
    ? rawJson
    : Array.isArray(rawJson?.instances)
      ? rawJson.instances
      : [];

  return rawList
    .map((item: Record<string, unknown>) => {
      const inst = (item?.instance as Record<string, unknown>) ?? item;
      return {
        instanceName: String(inst?.instanceName ?? inst?.name ?? "").trim(),
        status: String(inst?.status ?? inst?.connectionStatus ?? "unknown"),
        ownerJid: String(inst?.owner ?? inst?.ownerJid ?? ""),
        profileName: String(inst?.profileName ?? ""),
      };
    })
    .filter((i: { instanceName: string }) => i.instanceName.length > 0);
}

export async function dispatchEvolutionMessage(params: {
  admin: SupabaseClient;
  workspaceId: string;
  phoneRaw: string;
  message: string;
  eventType:
    | "manual"
    | "bulk"
    | "charge_pix"
    | "due_reminder"
    | "overdue_notice"
    | "payment_confirmed"
    | "appointment_reminder"
    | "ai_reply";
  clientId?: string | null;
  chargeId?: string | null;
  isBulk?: boolean;
  delayAppliedMs?: number;
  maxRetries?: number;
  qrCodeBase64?: string | null;
  qrCaption?: string | null;
  followUpText?: string | null;
  /** Etapa 44 — permite enviar apenas a confirmação de descadastro (opt-out). */
  allowOptOut?: boolean;
}): Promise<{
  ok: boolean;
  status: "sent" | "failed" | "skipped_antiban";
  messageId: string | null;
  phoneSanitized: string | null;
  attempts: number;
  mediaSent?: boolean;
  mediaError?: string;
  error?: string;
  antibanReason?: string;
}> {
  const phoneCheck = sanitizePhoneNumber(params.phoneRaw);
  if (!phoneCheck.valid || !phoneCheck.sanitized) {
    return {
      ok: false,
      status: "failed",
      messageId: null,
      phoneSanitized: null,
      attempts: 0,
      error: phoneCheck.error || "Número de WhatsApp inválido.",
    };
  }

  let creds: EvolutionCredentials | null;
  try {
    creds = await loadEvolutionCredentials(params.admin, params.workspaceId);
  } catch (err) {
    return {
      ok: false,
      status: "failed",
      messageId: null,
      phoneSanitized: phoneCheck.sanitized,
      attempts: 0,
      error:
        err instanceof ResponseError
          ? err.message
          : "Não foi possível recuperar a configuração da empresa.",
    };
  }
  if (!creds || !creds.selectedInstance) {
    return {
      ok: false,
      status: "failed",
      messageId: null,
      phoneSanitized: phoneCheck.sanitized,
      attempts: 0,
      error: "Configure a Evolution API e selecione uma instância ativa em Integrações.",
    };
  }

  const urlCheck = validateSafeExternalUrl(creds.baseUrl);
  if (!urlCheck.valid) {
    return {
      ok: false,
      status: "failed",
      messageId: null,
      phoneSanitized: phoneCheck.sanitized,
      attempts: 0,
      error: urlCheck.error,
    };
  }

  const isBulk = Boolean(params.isBulk || params.eventType === "bulk");

  // Etapa 44 — consentimento e opt-out (LGPD) aplicados no ponto único de envio:
  // nenhuma mensagem automática sai para contato descadastrado ou sem consentimento.
  if (!params.allowOptOut) {
    let clientRow: { whatsapp_opt_out?: boolean | null; contact_consent?: boolean | null } | null = null;
    if (params.clientId) {
      const { data } = await params.admin
        .from("cf_clients")
        .select("whatsapp_opt_out, contact_consent")
        .eq("id", params.clientId)
        .eq("workspace_id", params.workspaceId)
        .maybeSingle();
      clientRow = data;
    } else {
      const { data } = await params.admin
        .from("cf_clients")
        .select("whatsapp_opt_out, contact_consent")
        .eq("workspace_id", params.workspaceId)
        .eq("phone_sanitized", phoneCheck.sanitized)
        .maybeSingle();
      clientRow = data;
    }
    if (clientRow && (clientRow.whatsapp_opt_out === true || clientRow.contact_consent === false)) {
      const { data: logged } = await params.admin
        .from("cf_messages")
        .insert({
          workspace_id: params.workspaceId,
          client_id: params.clientId ?? null,
          charge_id: params.chargeId ?? null,
          direction: "outbound",
          event_type: params.eventType,
          message: params.message,
          media_sent: false,
          phone_sanitized: phoneCheck.sanitized,
          instance_name: creds.selectedInstance,
          status: "skipped_antiban",
          antiban_reason: "Contato com opt-out ou sem consentimento (LGPD).",
          delay_applied_ms: 0,
          attempts: 0,
        })
        .select("id")
        .single();
      return {
        ok: false,
        status: "skipped_antiban",
        messageId: logged?.id ?? null,
        phoneSanitized: phoneCheck.sanitized,
        attempts: 0,
        antibanReason: "Contato com opt-out ou sem consentimento (LGPD).",
        error: "Contato com opt-out ou sem consentimento (LGPD).",
      };
    }
  }

  const usage = await getEvolutionQuotaUsage(params.admin, params.workspaceId);

  let alreadySentRecently = false;
  if (isBulk && creds.settings.dedup_window_hours > 0) {
    const windowIso = new Date(
      Date.now() - creds.settings.dedup_window_hours * 60 * 60 * 1000,
    ).toISOString();
    const { count } = await params.admin
      .from("cf_messages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", params.workspaceId)
      .eq("phone_sanitized", phoneCheck.sanitized)
      .eq("event_type", "bulk")
      .eq("status", "sent")
      .gte("created_at", windowIso);
    alreadySentRecently = (count ?? 0) > 0;
  }

  const guard = evaluateAntiBanGuard({
    settings: creds.settings,
    isBulk,
    sentLastHour: usage.sentLastHour,
    sentToday: usage.sentToday,
    alreadySentRecently,
  });

  const finalMessage = creds.settings.spintax_enabled
    ? resolveSpintax(params.message)
    : params.message;

  if (!guard.allowed) {
    const { data: logged } = await params.admin
      .from("cf_messages")
      .insert({
        workspace_id: params.workspaceId,
        client_id: params.clientId ?? null,
        charge_id: params.chargeId ?? null,
        direction: "outbound",
        event_type: params.eventType,
        message: finalMessage,
        media_sent: false,
        phone_sanitized: phoneCheck.sanitized,
        instance_name: creds.selectedInstance,
        status: "skipped_antiban",
        antiban_reason: guard.reason ?? "Bloqueado pelo Anti-Ban",
        delay_applied_ms: params.delayAppliedMs ?? 0,
        attempts: 0,
      })
      .select("id")
      .single();

    return {
      ok: false,
      status: "skipped_antiban",
      messageId: logged?.id ?? null,
      phoneSanitized: phoneCheck.sanitized,
      attempts: 0,
      antibanReason: guard.reason,
      error: guard.reason,
    };
  }

  const typingMs = creds.settings.simulate_typing ? computeTypingDelayMs(finalMessage) : 0;
  const maxRetries = Math.min(3, Math.max(1, params.maxRetries ?? 2));
  const instEncoded = encodeURIComponent(creds.selectedInstance);
  let mediaSent = false;
  let mediaError = "";

  // 1. Se houver QR Code PIX em Base64, envia primeiro a imagem do QR Code via sendMedia (v2 + fallback v1)
  const cleanB64 = (params.qrCodeBase64 ?? "")
    .replace(/^data:image\/[a-z+]+;base64,/i, "")
    .replace(/\s+/g, "")
    .trim();
  if (cleanB64 && /^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
    const mediaUrl = `${urlCheck.normalized}/message/sendMedia/${instEncoded}`;
    const caption = params.qrCaption || "QR Code PIX para pagamento";
    try {
      let mediaResp = await fetch(mediaUrl, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", apikey: creds.apiKey },
        body: JSON.stringify({
          number: phoneCheck.sanitized,
          mediatype: "image",
          mimetype: "image/png",
          caption,
          media: cleanB64,
          fileName: "qrcode-pix.png",
        }),
        signal: AbortSignal.timeout(12_000),
      });

      if (!mediaResp.ok) {
        const errBody = await mediaResp.text().catch(() => "");
        if (mediaResp.status === 400 && /mediaMessage|options|property/i.test(errBody)) {
          mediaResp = await fetch(mediaUrl, {
            method: "POST",
            redirect: "error",
            headers: { "Content-Type": "application/json", apikey: creds.apiKey },
            body: JSON.stringify({
              number: phoneCheck.sanitized,
              options: { delay: 1200, presence: "composing" },
              mediaMessage: {
                mediatype: "image",
                mimetype: "image/png",
                caption,
                media: cleanB64,
                fileName: "qrcode-pix.png",
              },
            }),
            signal: AbortSignal.timeout(12_000),
          });
        } else {
          mediaError = `Falha no envio de imagem (HTTP ${mediaResp.status}). Verifique a instância e a credencial.`;
        }
      }

      if (mediaResp.ok) {
        mediaSent = true;
        mediaError = "";
      } else if (!mediaError) {
        mediaError = `Falha no envio de imagem (HTTP ${mediaResp.status}). Verifique a instância e a credencial.`;
      }
    } catch (err) {
      mediaError =
        err instanceof Error ? "Falha de rede no envio de imagem." : "Falha de rede no sendMedia";
    }
  }

  // 2. Envia mensagem de texto (v2 nativo + fallback v1) com retry linear
  const textEndpoint = `${urlCheck.normalized}/message/sendText/${instEncoded}`;
  let attempts = 0;
  let lastError = "";
  let sentOk = false;

  while (attempts < maxRetries && !sentOk) {
    attempts += 1;
    try {
      const v2Payload: Record<string, unknown> = {
        number: phoneCheck.sanitized,
        text: finalMessage,
      };
      if (typingMs > 0) v2Payload.delay = typingMs;

      let resp = await fetch(textEndpoint, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", apikey: creds.apiKey },
        body: JSON.stringify(v2Payload),
        signal: AbortSignal.timeout(12_000),
      });

      if (!resp.ok) {
        const errBody = await resp.text().catch(() => "");
        if (resp.status === 400 && /textMessage|options|property/i.test(errBody)) {
          resp = await fetch(textEndpoint, {
            method: "POST",
            redirect: "error",
            headers: { "Content-Type": "application/json", apikey: creds.apiKey },
            body: JSON.stringify({
              number: phoneCheck.sanitized,
              options: { delay: typingMs > 0 ? typingMs : 1200, presence: "composing" },
              textMessage: { text: finalMessage },
            }),
            signal: AbortSignal.timeout(12_000),
          });
        } else {
          lastError = `Evolution API retornou HTTP ${resp.status}. Verifique a instância e a credencial.`;
        }
      }

      if (resp.ok) {
        sentOk = true;
      } else if (!lastError) {
        lastError = `Evolution API retornou HTTP ${resp.status}. Verifique a instância e a credencial.`;
      }
    } catch (err) {
      lastError =
        err instanceof Error
          ? "Falha de rede na Evolution API. Verifique o servidor."
          : "Falha de rede na Evolution API";
    }

    if (!sentOk && attempts < maxRetries) {
      await new Promise((r) => setTimeout(r, 400 * attempts));
    }
  }

  // 3. Se houver texto de continuação (ex.: chave PIX Copia e Cola isolada para facilitar cópia),
  // envia como mensagem separada logo após o texto principal
  const followUp = (params.followUpText ?? "").trim();
  if (sentOk && followUp) {
    await new Promise((r) => setTimeout(r, 350));
    try {
      const followResp = await fetch(textEndpoint, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", apikey: creds.apiKey },
        body: JSON.stringify({
          number: phoneCheck.sanitized,
          text: followUp,
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!followResp.ok) {
        const errBody = await followResp.text().catch(() => "");
        if (followResp.status === 400 && /textMessage|options|property/i.test(errBody)) {
          await fetch(textEndpoint, {
            method: "POST",
            redirect: "error",
            headers: { "Content-Type": "application/json", apikey: creds.apiKey },
            body: JSON.stringify({
              number: phoneCheck.sanitized,
              options: { delay: 600, presence: "composing" },
              textMessage: { text: followUp },
            }),
            signal: AbortSignal.timeout(12_000),
          });
        }
      }
    } catch {
      // Mensagem principal já foi entregue
    }
  }

  const loggedMessage = followUp ? `${finalMessage}\n\n${followUp}` : finalMessage;

  const { data: logged } = await params.admin
    .from("cf_messages")
    .insert({
      workspace_id: params.workspaceId,
      client_id: params.clientId ?? null,
      charge_id: params.chargeId ?? null,
      direction: "outbound",
      event_type: params.eventType,
      message: loggedMessage,
      media_sent: mediaSent,
      phone_sanitized: phoneCheck.sanitized,
      instance_name: creds.selectedInstance,
      status: sentOk ? "sent" : "failed",
      error_detail: sentOk ? null : lastError,
      delay_applied_ms: params.delayAppliedMs ?? typingMs,
      attempts,
    })
    .select("id")
    .single();

  return {
    ok: sentOk,
    status: sentOk ? "sent" : "failed",
    messageId: logged?.id ?? null,
    phoneSanitized: phoneCheck.sanitized,
    attempts,
    mediaSent,
    mediaError: mediaError || undefined,
    error: sentOk ? undefined : lastError,
  };
}
