import type { SupabaseClient } from "@supabase/supabase-js";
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
): Promise<EvolutionCredentials | null> {
  const { data } = await admin
    .from("cf_evolution_config")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!data || !data.base_url || !(data.auth_token_ciphertext || data.api_key_ciphertext)) return null;
  const apiKey = await openIntegration(String(data.auth_token_ciphertext || data.api_key_ciphertext));
  if (!apiKey) return null;

  return {
    baseUrl: String(data.base_url).replace(/\/+$/, ""),
    apiKey,
    selectedInstance: String(data.selected_instance ?? ""),
    settings: clampAntiBanSettings(data as Partial<AntiBanSettings>),
    rawRow: data as Record<string, unknown>,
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
  const urlCheck = validateSafeExternalUrl(baseUrl);
  if (!urlCheck.valid) {
    throw new Error(urlCheck.error || "URL Evolution inválida.");
  }
  const resp = await fetch(`${urlCheck.normalized}/instance/fetchInstances`, {
    method: "GET",
    redirect: "error",
    headers: { apikey: apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!resp.ok) {
    throw new Error(`Evolution API retornou HTTP ${resp.status}. Verifique as credenciais e a instância.`);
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

  const creds = await loadEvolutionCredentials(params.admin, params.workspaceId);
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
          mediaError = `sendMedia HTTP ${mediaResp.status}: ${errBody.slice(0, 140)}`;
        }
      }

      if (mediaResp.ok) {
        mediaSent = true;
        mediaError = "";
      } else if (!mediaError) {
        const errTxt = await mediaResp.text().catch(() => "");
        mediaError = `sendMedia HTTP ${mediaResp.status}: ${errTxt.slice(0, 140)}`;
      }
    } catch (err) {
      mediaError =
        err instanceof Error
          ? `sendMedia: ${err.message.slice(0, 140)}`
          : "Falha de rede no sendMedia";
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
        headers: { "Content-Type": "application/json", apikey: creds.apiKey },
        body: JSON.stringify(v2Payload),
        signal: AbortSignal.timeout(12_000),
      });

      if (!resp.ok) {
        const errBody = await resp.text().catch(() => "");
        if (resp.status === 400 && /textMessage|options|property/i.test(errBody)) {
          resp = await fetch(textEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", apikey: creds.apiKey },
            body: JSON.stringify({
              number: phoneCheck.sanitized,
              options: { delay: typingMs > 0 ? typingMs : 1200, presence: "composing" },
              textMessage: { text: finalMessage },
            }),
            signal: AbortSignal.timeout(12_000),
          });
        } else {
          lastError = `HTTP ${resp.status}: ${errBody.slice(0, 140)}`;
        }
      }

      if (resp.ok) {
        sentOk = true;
      } else if (!lastError) {
        const errTxt = await resp.text().catch(() => "");
        lastError = `HTTP ${resp.status}: ${errTxt.slice(0, 140)}`;
      }
    } catch (err) {
      lastError =
        err instanceof Error ? err.message.slice(0, 140) : "Falha de rede na Evolution API";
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
