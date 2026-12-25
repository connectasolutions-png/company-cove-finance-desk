/**
 * Fase 53 — Adaptadores reais de WhatsApp Cloud API (Meta), SMS Twilio e Voz Twilio.
 * A Evolution API continua sendo usada pelo fluxo existente (evolution.server.ts).
 */
import type { CommAdapter, CommSendInput, CommSendResult } from "./types";

function timeout(ms = 15_000): AbortSignal {
  return AbortSignal.timeout(ms);
}

function errText(err: unknown): string {
  return err instanceof Error ? err.message : "Falha de rede ao contatar o provedor.";
}

function digitsOnly(value: string): string {
  return value.replace(/\D+/g, "");
}

function e164(value: string, defaultCountry = "55"): string {
  const digits = digitsOnly(value);
  if (!digits) return "";
  if (digits.startsWith(defaultCountry) && digits.length >= 12) return `+${digits}`;
  if (digits.length >= 10 && digits.length <= 11) return `+${defaultCountry}${digits}`;
  return `+${digits}`;
}

// ── WhatsApp Cloud API oficial (Meta) ────────────────────────────────────────
const whatsappCloudAdapter: CommAdapter = {
  key: "whatsapp_cloud",
  channel: "whatsapp",
  async send(input, creds, config): Promise<CommSendResult> {
    const token = String(creds["access_token"] ?? "").trim();
    const phoneNumberId = String(config["phone_number_id"] ?? "").trim();
    const apiVersion = String(config["api_version"] ?? "v20.0").trim() || "v20.0";
    if (!token) return { ok: false, providerMessageId: "", status: "failed", error: "Token da Cloud API não configurado." };
    if (!phoneNumberId) {
      return { ok: false, providerMessageId: "", status: "failed", error: "Phone Number ID não configurado." };
    }
    const to = e164(input.to);
    if (!to) return { ok: false, providerMessageId: "", status: "failed", error: "Telefone do destinatário inválido." };

    const templateName = String(input.templateName ?? config["default_template"] ?? "").trim();
    const templateLanguage = String(input.templateLanguage ?? config["template_language"] ?? "pt_BR").trim() || "pt_BR";

    // Regra da Meta: fora da janela de 24h só é permitido enviar templates aprovados.
    // Quando há template configurado, ele é usado; caso contrário envia texto livre.
    const body: Record<string, unknown> = templateName
      ? {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "template",
          template: {
            name: templateName,
            language: { code: templateLanguage },
            components: input.templateParams?.length
              ? [
                  {
                    type: "body",
                    parameters: input.templateParams.map((text) => ({ type: "text", text })),
                  },
                ]
              : undefined,
          },
        }
      : {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { preview_url: true, body: input.text.slice(0, 4096) },
        };

    try {
      const resp = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        const errorObj = (payload["error"] ?? {}) as Record<string, unknown>;
        return {
          ok: false,
          providerMessageId: "",
          status: "failed",
          error: `Meta HTTP ${resp.status}: ${String(errorObj["message"] ?? "").slice(0, 240)}`,
          raw: payload,
        };
      }
      const messages = (payload["messages"] ?? []) as Array<Record<string, unknown>>;
      return {
        ok: true,
        providerMessageId: String(messages[0]?.["id"] ?? ""),
        status: "sent",
        raw: payload,
      };
    } catch (err) {
      return { ok: false, providerMessageId: "", status: "failed", error: errText(err) };
    }
  },
  async verify(creds, config) {
    const token = String(creds["access_token"] ?? "").trim();
    const phoneNumberId = String(config["phone_number_id"] ?? "").trim();
    const apiVersion = String(config["api_version"] ?? "v20.0").trim() || "v20.0";
    if (!token || !phoneNumberId) return { ok: false, message: "Informe o token e o Phone Number ID." };
    try {
      const resp = await fetch(
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`,
        { headers: { Authorization: `Bearer ${token}` }, signal: timeout(10_000) },
      );
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        const errorObj = (payload["error"] ?? {}) as Record<string, unknown>;
        return { ok: false, message: `Meta HTTP ${resp.status}: ${String(errorObj["message"] ?? "").slice(0, 200)}` };
      }
      return {
        ok: true,
        message: `Número verificado: ${String(payload["display_phone_number"] ?? phoneNumberId)} (${String(payload["verified_name"] ?? "")})`,
      };
    } catch (err) {
      return { ok: false, message: errText(err) };
    }
  },
};

// ── Twilio (SMS e Voz) ───────────────────────────────────────────────────────
function twilioAuth(creds: Record<string, string>): string {
  const sid = String(creds["account_sid"] ?? "").trim();
  const token = String(creds["auth_token"] ?? "").trim();
  return `Basic ${btoa(`${sid}:${token}`)}`;
}

const smsTwilioAdapter: CommAdapter = {
  key: "sms_twilio",
  channel: "sms",
  async send(input, creds, config): Promise<CommSendResult> {
    const sid = String(creds["account_sid"] ?? "").trim();
    const token = String(creds["auth_token"] ?? "").trim();
    const from = String(config["from_number"] ?? "").trim();
    const messagingService = String(config["messaging_service_sid"] ?? "").trim();
    if (!sid || !token) return { ok: false, providerMessageId: "", status: "failed", error: "Credenciais Twilio não configuradas." };
    if (!from && !messagingService) {
      return { ok: false, providerMessageId: "", status: "failed", error: "Número remetente ou Messaging Service SID não configurado." };
    }
    const to = e164(input.to);
    if (!to) return { ok: false, providerMessageId: "", status: "failed", error: "Telefone do destinatário inválido." };
    const form = new URLSearchParams();
    form.set("To", to);
    form.set("Body", input.text.slice(0, 1600));
    if (messagingService) form.set("MessagingServiceSid", messagingService);
    else form.set("From", from);
    if (input.metadata?.["status_callback"]) form.set("StatusCallback", String(input.metadata["status_callback"]));
    try {
      const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: "POST",
        headers: {
          Authorization: twilioAuth(creds),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        return {
          ok: false,
          providerMessageId: "",
          status: "failed",
          error: `Twilio HTTP ${resp.status}: ${String(payload["message"] ?? "").slice(0, 240)}`,
          raw: payload,
        };
      }
      const price = Number(payload["price"] ?? 0);
      return {
        ok: true,
        providerMessageId: String(payload["sid"] ?? ""),
        status: String(payload["status"] ?? "queued") === "failed" ? "failed" : "queued",
        costCents: Number.isFinite(price) ? Math.round(Math.abs(price) * 100) : undefined,
        raw: payload,
      };
    } catch (err) {
      return { ok: false, providerMessageId: "", status: "failed", error: errText(err) };
    }
  },
  async verify(creds, config) {
    const sid = String(creds["account_sid"] ?? "").trim();
    const token = String(creds["auth_token"] ?? "").trim();
    if (!sid || !token) return { ok: false, message: "Informe Account SID e Auth Token." };
    try {
      const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}.json`, {
        headers: { Authorization: twilioAuth(creds) },
        signal: timeout(10_000),
      });
      if (resp.ok) {
        const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        return { ok: true, message: `Conta Twilio verificada: ${String(payload["friendly_name"] ?? sid)}` };
      }
      return { ok: false, message: `Twilio retornou HTTP ${resp.status}. Verifique as credenciais.` };
    } catch (err) {
      return { ok: false, message: errText(err) };
    }
  },
};

const voiceTwilioAdapter: CommAdapter = {
  key: "voice_twilio",
  channel: "voice",
  async send(input, creds, config): Promise<CommSendResult> {
    const sid = String(creds["account_sid"] ?? "").trim();
    const token = String(creds["auth_token"] ?? "").trim();
    const from = String(config["from_number"] ?? "").trim();
    const twimlUrl = String(config["twiml_url"] ?? "").trim();
    if (!sid || !token || !from || !twimlUrl) {
      return {
        ok: false,
        providerMessageId: "",
        status: "failed",
        error: "Chamadas automatizadas exigem Account SID, Auth Token, número remetente e URL do TwiML.",
      };
    }
    const to = e164(input.to);
    if (!to) return { ok: false, providerMessageId: "", status: "failed", error: "Telefone do destinatário inválido." };
    const form = new URLSearchParams({ To: to, From: from, Url: twimlUrl });
    try {
      const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
        method: "POST",
        headers: { Authorization: twilioAuth(creds), "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        return {
          ok: false,
          providerMessageId: "",
          status: "failed",
          error: `Twilio Voz HTTP ${resp.status}: ${String(payload["message"] ?? "").slice(0, 240)}`,
          raw: payload,
        };
      }
      return { ok: true, providerMessageId: String(payload["sid"] ?? ""), status: "queued", raw: payload };
    } catch (err) {
      return { ok: false, providerMessageId: "", status: "failed", error: errText(err) };
    }
  },
};

export const MESSAGING_ADAPTERS: Record<string, CommAdapter> = {
  whatsapp_cloud: whatsappCloudAdapter,
  sms_twilio: smsTwilioAdapter,
  voice_twilio: voiceTwilioAdapter,
};

export function normalizeE164(value: string): string {
  return e164(value);
}
