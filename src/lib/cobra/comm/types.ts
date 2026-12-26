/**
 * Fase 53 — Central inteligente de cobrança multicanal.
 * Tipos e contratos da arquitetura de adaptadores de canal.
 */

export type CommChannel = "whatsapp" | "email" | "sms" | "voice";

export type CommProviderKey =
  | "whatsapp_evolution"
  | "whatsapp_cloud"
  | "email_resend"
  | "email_ses"
  | "email_sendgrid"
  | "sms_twilio"
  | "voice_twilio";

export interface CommProviderMeta {
  key: CommProviderKey;
  channel: CommChannel;
  label: string;
  description: string;
  /** Campos de credencial exigidos (armazenados criptografados). */
  credentialFields: Array<{ key: string; label: string; secret?: boolean; placeholder?: string }>;
  /** Campos de configuração não sensíveis. */
  configFields: Array<{ key: string; label: string; placeholder?: string }>;
  /** Custo estimado por mensagem em centavos (referência; pode ser sobrescrito). */
  defaultCostCents: number;
  /** Indica se o provedor suporta status de entrega por webhook. */
  supportsDeliveryStatus: boolean;
  /** Indica se o provedor suporta abertura/clique (e-mail). */
  supportsOpenTracking: boolean;
  docsUrl: string;
}

export interface CommCredentials {
  [key: string]: string;
}

export interface CommSendInput {
  to: string;
  subject?: string;
  text: string;
  html?: string;
  /** Nome do remetente (e-mail). */
  fromName?: string;
  /** Número remetente (SMS/WhatsApp Cloud). */
  fromNumber?: string;
  /** Template aprovado da Meta (WhatsApp Cloud). */
  templateName?: string;
  templateLanguage?: string;
  templateParams?: string[];
  /** Anexo de imagem em base64 (QR Code PIX). */
  imageBase64?: string;
  imageCaption?: string;
  /** Link de rastreamento de clique. */
  clickUrl?: string;
  /** Metadados para correlação. */
  metadata?: Record<string, unknown>;
}

export interface CommSendResult {
  ok: boolean;
  providerMessageId: string;
  status: "sent" | "queued" | "failed";
  error?: string;
  costCents?: number;
  raw?: Record<string, unknown>;
}

export interface CommAdapter {
  key: CommProviderKey;
  channel: CommChannel;
  send(input: CommSendInput, creds: CommCredentials, config: Record<string, unknown>): Promise<CommSendResult>;
  verify?(creds: CommCredentials, config: Record<string, unknown>): Promise<{ ok: boolean; message: string }>;
}

export const COMM_PROVIDERS: CommProviderMeta[] = [
  {
    key: "whatsapp_evolution",
    channel: "whatsapp",
    label: "WhatsApp — Evolution API",
    description:
      "Integração já existente do Connect Finance. Usa a instância conectada da empresa, com anti-ban, opt-out e fila.",
    credentialFields: [],
    configFields: [],
    defaultCostCents: 0,
    supportsDeliveryStatus: false,
    supportsOpenTracking: false,
    docsUrl: "https://doc.evolution-api.com/",
  },
  {
    key: "whatsapp_cloud",
    channel: "whatsapp",
    label: "WhatsApp — Cloud API oficial (Meta)",
    description:
      "API oficial da Meta. Exige WABA ID, Phone Number ID e token permanente. Mensagens fora da janela de 24h usam templates aprovados.",
    credentialFields: [
      { key: "access_token", label: "Token de acesso (permanente)", secret: true },
      { key: "app_secret", label: "App Secret (validação do webhook)", secret: true },
      { key: "verify_token", label: "Verify Token do webhook", secret: true },
    ],
    configFields: [
      { key: "waba_id", label: "WABA ID", placeholder: "123456789012345" },
      { key: "phone_number_id", label: "Phone Number ID", placeholder: "123456789012345" },
      { key: "api_version", label: "Versão da Graph API", placeholder: "v20.0" },
      { key: "default_template", label: "Template padrão", placeholder: "cobranca_lembrete" },
      { key: "template_language", label: "Idioma do template", placeholder: "pt_BR" },
    ],
    defaultCostCents: 8,
    supportsDeliveryStatus: true,
    supportsOpenTracking: false,
    docsUrl: "https://developers.facebook.com/docs/whatsapp/cloud-api",
  },
  {
    key: "email_resend",
    channel: "email",
    label: "E-mail — Resend",
    description: "Envio transacional via API Resend com rastreamento de abertura e clique.",
    credentialFields: [{ key: "api_key", label: "API Key (re_...)", secret: true }, { key: "webhook_secret", label: "Segredo de assinatura do webhook (whsec_...)", secret: true }],
    configFields: [
      { key: "from_email", label: "E-mail remetente", placeholder: "cobrancas@suaempresa.com.br" },
      { key: "from_name", label: "Nome do remetente", placeholder: "Sua Empresa" },
      { key: "reply_to", label: "Responder para", placeholder: "suporte@suaempresa.com.br" },
    ],
    defaultCostCents: 1,
    supportsDeliveryStatus: true,
    supportsOpenTracking: true,
    docsUrl: "https://resend.com/docs/api-reference/emails/send-email",
  },
  {
    key: "email_ses",
    channel: "email",
    label: "E-mail — Amazon SES",
    description: "Envio via Amazon SES v2 com assinatura AWS Signature V4.",
    credentialFields: [
      { key: "access_key_id", label: "AWS Access Key ID", secret: true },
      { key: "secret_access_key", label: "AWS Secret Access Key", secret: true },
      { key: "session_token", label: "Session Token (opcional)", secret: true },
    ],
    configFields: [
      { key: "region", label: "Região AWS", placeholder: "us-east-1" },
      { key: "from_email", label: "E-mail remetente verificado", placeholder: "cobrancas@suaempresa.com.br" },
      { key: "from_name", label: "Nome do remetente", placeholder: "Sua Empresa" },
      { key: "configuration_set", label: "Configuration Set (opcional)", placeholder: "cobrancas" },
    ],
    defaultCostCents: 1,
    supportsDeliveryStatus: true,
    supportsOpenTracking: false,
    docsUrl: "https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html",
  },
  {
    key: "email_sendgrid",
    channel: "email",
    label: "E-mail — SendGrid",
    description: "Envio via API v3 do SendGrid com rastreamento de abertura e clique.",
    credentialFields: [{ key: "api_key", label: "API Key (SG....)", secret: true }, { key: "webhook_public_key", label: "Chave pública de verificação do webhook", secret: false }],
    configFields: [
      { key: "from_email", label: "E-mail remetente verificado", placeholder: "cobrancas@suaempresa.com.br" },
      { key: "from_name", label: "Nome do remetente", placeholder: "Sua Empresa" },
      { key: "reply_to", label: "Responder para", placeholder: "suporte@suaempresa.com.br" },
    ],
    defaultCostCents: 1,
    supportsDeliveryStatus: true,
    supportsOpenTracking: true,
    docsUrl: "https://docs.sendgrid.com/api-reference/mail-send/mail-send",
  },
  {
    key: "sms_twilio",
    channel: "sms",
    label: "SMS — Twilio",
    description: "Envio de SMS via Twilio com status de entrega por webhook.",
    credentialFields: [{ key: "auth_token", label: "Auth Token", secret: true }],
    configFields: [
      { key: "account_sid", label: "Account SID", placeholder: "ACxxxxxxxxxxxxxxxx" },
      { key: "from_number", label: "Número remetente", placeholder: "+15551234567" },
      { key: "messaging_service_sid", label: "Messaging Service SID (opcional)", placeholder: "MGxxxxxxxx" },
    ],
    defaultCostCents: 12,
    supportsDeliveryStatus: true,
    supportsOpenTracking: false,
    docsUrl: "https://www.twilio.com/docs/messaging/api/message-resource",
  },
  {
    key: "voice_twilio",
    channel: "voice",
    label: "Voz — Twilio (preparado)",
    description:
      "Arquitetura preparada para chamadas automatizadas. Só é ativado com configuração explícita e autorização da empresa.",
    credentialFields: [{ key: "auth_token", label: "Auth Token", secret: true }],
    configFields: [
      { key: "account_sid", label: "Account SID", placeholder: "ACxxxxxxxxxxxxxxxx" },
      { key: "from_number", label: "Número remetente", placeholder: "+15551234567" },
      { key: "twiml_url", label: "URL do TwiML", placeholder: "https://suaempresa.com.br/twiml" },
    ],
    defaultCostCents: 25,
    supportsDeliveryStatus: true,
    supportsOpenTracking: false,
    docsUrl: "https://www.twilio.com/docs/voice/api/call-resource",
  },
];

export function providerMeta(key: string): CommProviderMeta | null {
  return COMM_PROVIDERS.find((p) => p.key === key) ?? null;
}

export function providersByChannel(channel: CommChannel): CommProviderMeta[] {
  return COMM_PROVIDERS.filter((p) => p.channel === channel);
}
