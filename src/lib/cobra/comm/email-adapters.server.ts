/**
 * Fase 53 — Adaptadores reais de e-mail: Resend, Amazon SES (SigV4) e SendGrid.
 * Nenhum envio é simulado: sem credenciais válidas o adaptador retorna ok=false com o motivo.
 */
import type { CommAdapter, CommSendInput, CommSendResult } from "./types";

function timeout(ms = 15_000): AbortSignal {
  return AbortSignal.timeout(ms);
}

function errText(err: unknown): string {
  return err instanceof Error ? err.message : "Falha de rede ao contatar o provedor.";
}

function fromHeader(input: CommSendInput, config: Record<string, unknown>): string {
  const email = String(config["from_email"] ?? "").trim();
  const name = String(input.fromName ?? config["from_name"] ?? "").trim();
  if (!email) return "";
  return name ? `${name} <${email}>` : email;
}

// ── Resend ───────────────────────────────────────────────────────────────────
const resendAdapter: CommAdapter = {
  key: "email_resend",
  channel: "email",
  async send(input, creds, config): Promise<CommSendResult> {
    const apiKey = String(creds["api_key"] ?? "").trim();
    const from = fromHeader(input, config);
    if (!apiKey) return { ok: false, providerMessageId: "", status: "failed", error: "API Key do Resend não configurada." };
    if (!from) return { ok: false, providerMessageId: "", status: "failed", error: "E-mail remetente não configurado." };
    try {
      const body: Record<string, unknown> = {
        from,
        to: [input.to],
        subject: input.subject ?? "(sem assunto)",
        html: input.html ?? undefined,
        text: input.html ? undefined : input.text,
      };
      const replyTo = String(config["reply_to"] ?? "").trim();
      if (replyTo) body["reply_to"] = replyTo;
      if (input.metadata) body["tags"] = [{ name: "workspace", value: String(input.metadata["workspace_id"] ?? "") }];
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: timeout(),
      });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        return {
          ok: false,
          providerMessageId: "",
          status: "failed",
          error: `Resend HTTP ${resp.status}: ${String(payload["message"] ?? payload["error"] ?? "").slice(0, 240)}`,
          raw: payload,
        };
      }
      return { ok: true, providerMessageId: String(payload["id"] ?? ""), status: "sent", raw: payload };
    } catch (err) {
      return { ok: false, providerMessageId: "", status: "failed", error: errText(err) };
    }
  },
  async verify(creds) {
    const apiKey = String(creds["api_key"] ?? "").trim();
    if (!apiKey) return { ok: false, message: "Informe a API Key do Resend." };
    try {
      const resp = await fetch("https://api.resend.com/domains", {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: timeout(10_000),
      });
      if (resp.ok) return { ok: true, message: "Credencial Resend válida." };
      return { ok: false, message: `Resend retornou HTTP ${resp.status}. Verifique a API Key.` };
    } catch (err) {
      return { ok: false, message: errText(err) };
    }
  },
};

// ── SendGrid ─────────────────────────────────────────────────────────────────
const sendgridAdapter: CommAdapter = {
  key: "email_sendgrid",
  channel: "email",
  async send(input, creds, config): Promise<CommSendResult> {
    const apiKey = String(creds["api_key"] ?? "").trim();
    const fromEmail = String(config["from_email"] ?? "").trim();
    if (!apiKey) return { ok: false, providerMessageId: "", status: "failed", error: "API Key do SendGrid não configurada." };
    if (!fromEmail) return { ok: false, providerMessageId: "", status: "failed", error: "E-mail remetente não configurado." };
    try {
      const body: Record<string, unknown> = {
        personalizations: [{ to: [{ email: input.to }] }],
        from: { email: fromEmail, name: String(input.fromName ?? config["from_name"] ?? "").trim() || undefined },
        subject: input.subject ?? "(sem assunto)",
        content: input.html
          ? [
              { type: "text/plain", value: input.text },
              { type: "text/html", value: input.html },
            ]
          : [{ type: "text/plain", value: input.text }],
        tracking_settings: {
          click_tracking: { enable: true },
          open_tracking: { enable: true },
        },
      };
      const replyTo = String(config["reply_to"] ?? "").trim();
      if (replyTo) body["reply_to"] = { email: replyTo };
      const resp = await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: timeout(),
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => "");
        return {
          ok: false,
          providerMessageId: "",
          status: "failed",
          error: `SendGrid HTTP ${resp.status}: ${text.slice(0, 240)}`,
        };
      }
      return {
        ok: true,
        providerMessageId: resp.headers.get("x-message-id") ?? "",
        status: "sent",
      };
    } catch (err) {
      return { ok: false, providerMessageId: "", status: "failed", error: errText(err) };
    }
  },
  async verify(creds) {
    const apiKey = String(creds["api_key"] ?? "").trim();
    if (!apiKey) return { ok: false, message: "Informe a API Key do SendGrid." };
    try {
      const resp = await fetch("https://api.sendgrid.com/v3/scopes", {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: timeout(10_000),
      });
      if (resp.ok) return { ok: true, message: "Credencial SendGrid válida." };
      return { ok: false, message: `SendGrid retornou HTTP ${resp.status}. Verifique a API Key.` };
    } catch (err) {
      return { ok: false, message: errText(err) };
    }
  },
};

// ── Amazon SES v2 (AWS Signature V4) ─────────────────────────────────────────
const encoder = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const raw = key instanceof Uint8Array ? key : new Uint8Array(key);
  const cryptoKey = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(data));
}

async function sesSignedFetch(params: {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  body: string;
}): Promise<Response> {
  const host = `email.${params.region}.amazonaws.com`;
  const endpoint = `https://${host}/v2/email/outbound-emails`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256Hex(params.body);
  const canonicalHeaders =
    `content-type:application/json\nhost:${host}\nx-amz-date:${amzDate}\n` +
    (params.sessionToken ? `x-amz-security-token:${params.sessionToken}\n` : "");
  const signedHeaders = params.sessionToken
    ? "content-type;host;x-amz-date;x-amz-security-token"
    : "content-type;host;x-amz-date";
  const canonicalRequest = `POST\n/v2/email/outbound-emails\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const credentialScope = `${dateStamp}/${params.region}/ses/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${await sha256Hex(canonicalRequest)}`;
  const kDate = await hmac(encoder.encode(`AWS4${params.secretAccessKey}`), dateStamp);
  const kRegion = await hmac(kDate, params.region);
  const kService = await hmac(kRegion, "ses");
  const kSigning = await hmac(kService, "aws4_request");
  const signature = toHex(await hmac(kSigning, stringToSign));
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Amz-Date": amzDate,
    Authorization: authorization,
  };
  if (params.sessionToken) headers["X-Amz-Security-Token"] = params.sessionToken;
  return fetch(endpoint, { method: "POST", headers, body: params.body, signal: timeout() });
}

const sesAdapter: CommAdapter = {
  key: "email_ses",
  channel: "email",
  async send(input, creds, config): Promise<CommSendResult> {
    const accessKeyId = String(creds["access_key_id"] ?? "").trim();
    const secretAccessKey = String(creds["secret_access_key"] ?? "").trim();
    const sessionToken = String(creds["session_token"] ?? "").trim();
    const region = String(config["region"] ?? "us-east-1").trim() || "us-east-1";
    const fromEmail = String(config["from_email"] ?? "").trim();
    if (!accessKeyId || !secretAccessKey) {
      return { ok: false, providerMessageId: "", status: "failed", error: "Credenciais AWS do SES não configuradas." };
    }
    if (!fromEmail) return { ok: false, providerMessageId: "", status: "failed", error: "E-mail remetente do SES não configurado." };
    const fromName = String(input.fromName ?? config["from_name"] ?? "").trim();
    const body = JSON.stringify({
      FromEmailAddress: fromName ? `${fromName} <${fromEmail}>` : fromEmail,
      Destination: { ToAddresses: [input.to] },
      Content: {
        Simple: {
          Subject: { Data: input.subject ?? "(sem assunto)", Charset: "UTF-8" },
          Body: input.html
            ? { Html: { Data: input.html, Charset: "UTF-8" }, Text: { Data: input.text, Charset: "UTF-8" } }
            : { Text: { Data: input.text, Charset: "UTF-8" } },
        },
      },
      ...(String(config["configuration_set"] ?? "").trim()
        ? { ConfigurationSetName: String(config["configuration_set"]).trim() }
        : {}),
    });
    try {
      const resp = await sesSignedFetch({ region, accessKeyId, secretAccessKey, sessionToken, body });
      const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        return {
          ok: false,
          providerMessageId: "",
          status: "failed",
          error: `SES HTTP ${resp.status}: ${String(payload["message"] ?? payload["Message"] ?? "").slice(0, 240)}`,
          raw: payload,
        };
      }
      return { ok: true, providerMessageId: String(payload["MessageId"] ?? ""), status: "sent", raw: payload };
    } catch (err) {
      return { ok: false, providerMessageId: "", status: "failed", error: errText(err) };
    }
  },
  async verify(creds, config) {
    const accessKeyId = String(creds["access_key_id"] ?? "").trim();
    const secretAccessKey = String(creds["secret_access_key"] ?? "").trim();
    if (!accessKeyId || !secretAccessKey) return { ok: false, message: "Informe Access Key ID e Secret Access Key." };
    const region = String(config["region"] ?? "us-east-1").trim() || "us-east-1";
    try {
      const resp = await sesSignedFetch({
        region,
        accessKeyId,
        secretAccessKey,
        sessionToken: String(creds["session_token"] ?? "").trim(),
        body: JSON.stringify({}),
      });
      // 400 com credencial válida indica apenas payload vazio; 403 indica credencial inválida.
      if (resp.status === 403) return { ok: false, message: "AWS recusou as credenciais (HTTP 403)." };
      return { ok: true, message: "Credenciais AWS aceitas pelo SES." };
    } catch (err) {
      return { ok: false, message: errText(err) };
    }
  },
};

export const EMAIL_ADAPTERS: Record<string, CommAdapter> = {
  email_resend: resendAdapter,
  email_ses: sesAdapter,
  email_sendgrid: sendgridAdapter,
};
