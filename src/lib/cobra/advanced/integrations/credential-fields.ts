/**
 * Etapa 59 — Campos de configuração por integração (módulo puro, seguro para o frontend).
 * Nenhum valor secreto é definido aqui: apenas rótulos, dicas e URLs de documentação.
 * Os campos de PSP e de comunicação são derivados dos catálogos já existentes.
 */
import { PSP_PROVIDERS } from "../../psp/types";
import { COMM_PROVIDERS } from "../../comm/types";

export interface CredentialField {
  key: string;
  label: string;
  secret?: boolean;
  placeholder?: string;
}

export interface ProviderFieldSpec {
  provider: string;
  credentialFields: CredentialField[];
  configFields: CredentialField[];
  environmentOptions: string[];
  oauthAuthorizeUrl: string;
  oauthCallbackHint: string;
  notes: string;
}

const OAUTH_GOOGLE = "https://accounts.google.com/o/oauth2/v2/auth";
const OAUTH_MICROSOFT = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
const OAUTH_CONTA_AZUL = "https://auth.contaazul.com/login";
const OAUTH_BLING = "https://www.bling.com.br/Api/v3/oauth/authorize";

const SPECS: Record<string, ProviderFieldSpec> = {};

for (const p of PSP_PROVIDERS) {
  SPECS[p.key] = {
    provider: p.key,
    credentialFields: p.credentialFields.map((f) => ({ key: f.key, label: f.label, secret: f.secret, placeholder: f.placeholder })),
    configFields: p.configFields.map((f) => ({ key: f.key, label: f.label, placeholder: f.placeholder })),
    environmentOptions: ["sandbox", "production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: p.implemented
      ? `Adaptador implementado. Operações: ${p.operations.join(", ")}.`
      : "Adaptador previsto na arquitetura, ainda não implementado.",
  };
}

for (const p of COMM_PROVIDERS) {
  SPECS[p.key] = {
    provider: p.key,
    credentialFields: p.credentialFields.map((f) => ({ key: f.key, label: f.label, secret: f.secret, placeholder: f.placeholder })),
    configFields: p.configFields.map((f) => ({ key: f.key, label: f.label, placeholder: f.placeholder })),
    environmentOptions: ["sandbox", "production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: p.description,
  };
}

Object.assign(SPECS, {
  open_finance: {
    provider: "open_finance",
    credentialFields: [
      { key: "client_id", label: "Client ID (Pluggy)", secret: true },
      { key: "client_secret", label: "Client Secret (Pluggy)", secret: true },
      { key: "secret_id", label: "Secret ID (Belvo)", secret: true },
      { key: "secret_password", label: "Secret Password (Belvo)", secret: true },
      { key: "api_key", label: "API Key (Quanto)", secret: true },
    ],
    configFields: [
      { key: "aggregator", label: "Agregador", placeholder: "pluggy | belvo | quanto" },
      { key: "item_id", label: "Item/Link ID (após consentimento)", placeholder: "retornado pelo agregador" },
    ],
    environmentOptions: ["sandbox", "production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "O consentimento é gerado pelo agregador (widget/connect token) e vinculado ao item_id.",
    notes: "Nenhuma senha bancária é armazenada. O consentimento do titular é obrigatório.",
  },
  focus_nfe: {
    provider: "focus_nfe",
    credentialFields: [{ key: "token", label: "Token da API Focus NFe", secret: true }],
    configFields: [],
    environmentOptions: ["homologation", "production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "O certificado digital A1 e a habilitação municipal/SEFAZ são configurados no painel do provedor.",
  },
  plugnotas: {
    provider: "plugnotas",
    credentialFields: [{ key: "api_key", label: "API Key PlugNotas", secret: true }],
    configFields: [],
    environmentOptions: ["homologation", "production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "Disponibilidade de NFS-e depende do município habilitado no provedor.",
  },
  enotas: {
    provider: "enotas",
    credentialFields: [
      { key: "api_key", label: "Token da API eNotas", secret: true },
      { key: "empresa_id", label: "ID da empresa no eNotas", secret: false },
    ],
    configFields: [],
    environmentOptions: ["homologation", "production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "NF-e depende do plano contratado no eNotas.",
  },
  omie: {
    provider: "omie",
    credentialFields: [
      { key: "app_key", label: "App Key", secret: true },
      { key: "app_secret", label: "App Secret", secret: true },
    ],
    configFields: [],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "Credenciais geradas no Omie em Configurações → API.",
  },
  conta_azul: {
    provider: "conta_azul",
    credentialFields: [
      { key: "access_token", label: "Access Token OAuth", secret: true },
      { key: "refresh_token", label: "Refresh Token", secret: true },
      { key: "client_id", label: "Client ID", secret: true },
      { key: "client_secret", label: "Client Secret", secret: true },
    ],
    configFields: [],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: OAUTH_CONTA_AZUL,
    oauthCallbackHint: "Cadastre a URL de callback do Connect Finance no aplicativo OAuth do Conta Azul.",
    notes: "O access token expira e precisa ser renovado com o refresh token.",
  },
  bling: {
    provider: "bling",
    credentialFields: [
      { key: "access_token", label: "Access Token OAuth v3", secret: true },
      { key: "refresh_token", label: "Refresh Token", secret: true },
      { key: "client_id", label: "Client ID", secret: true },
      { key: "client_secret", label: "Client Secret", secret: true },
    ],
    configFields: [],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: OAUTH_BLING,
    oauthCallbackHint: "Cadastre a URL de callback do Connect Finance no aplicativo do Bling.",
    notes: "O access token expira e precisa ser renovado com o refresh token.",
  },
  tiny: {
    provider: "tiny",
    credentialFields: [{ key: "token", label: "Token da API Tiny", secret: true }],
    configFields: [],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "API v2 com limite de requisições por minuto.",
  },
  sankhya: {
    provider: "sankhya",
    credentialFields: [{ key: "bearer_token", label: "Bearer Token do gateway Sankhya", secret: true }],
    configFields: [],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "Depende do módulo habilitado no Sankhya.",
  },
  n8n: {
    provider: "n8n",
    credentialFields: [{ key: "secret", label: "Segredo do webhook (opcional)", secret: true }],
    configFields: [{ key: "url", label: "URL do webhook do n8n", placeholder: "https://seu-n8n/webhook/..." }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "A URL precisa ser HTTPS pública e responder ao evento de teste.",
  },
  make: {
    provider: "make",
    credentialFields: [{ key: "secret", label: "Segredo do webhook (opcional)", secret: true }],
    configFields: [{ key: "url", label: "URL do webhook do Make", placeholder: "https://hook.make.com/..." }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "Use o módulo Webhooks → Custom webhook no Make.",
  },
  zapier: {
    provider: "zapier",
    credentialFields: [{ key: "secret", label: "Segredo do webhook (opcional)", secret: true }],
    configFields: [{ key: "url", label: "URL do Catch Hook do Zapier", placeholder: "https://hooks.zapier.com/..." }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "Use Webhooks by Zapier → Catch Hook.",
  },
  google_calendar: {
    provider: "google_calendar",
    credentialFields: [
      { key: "access_token", label: "Access Token OAuth", secret: true },
      { key: "refresh_token", label: "Refresh Token", secret: true },
      { key: "client_id", label: "Client ID OAuth", secret: true },
      { key: "client_secret", label: "Client Secret OAuth", secret: true },
    ],
    configFields: [{ key: "calendar_id", label: "ID do calendário", placeholder: "primary" }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: OAUTH_GOOGLE,
    oauthCallbackHint: "Cadastre a URL de callback do Connect Finance no Google Cloud Console.",
    notes: "Escopo necessário: https://www.googleapis.com/auth/calendar.",
  },
  google_sheets: {
    provider: "google_sheets",
    credentialFields: [
      { key: "access_token", label: "Access Token OAuth", secret: true },
      { key: "refresh_token", label: "Refresh Token", secret: true },
      { key: "client_id", label: "Client ID OAuth", secret: true },
      { key: "client_secret", label: "Client Secret OAuth", secret: true },
    ],
    configFields: [{ key: "spreadsheet_id", label: "ID da planilha", placeholder: "1AbC..." }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: OAUTH_GOOGLE,
    oauthCallbackHint: "Cadastre a URL de callback do Connect Finance no Google Cloud Console.",
    notes: "Escopo necessário: https://www.googleapis.com/auth/spreadsheets.",
  },
  outlook_calendar: {
    provider: "outlook_calendar",
    credentialFields: [
      { key: "access_token", label: "Access Token Microsoft Graph", secret: true },
      { key: "refresh_token", label: "Refresh Token", secret: true },
      { key: "client_id", label: "Client ID (Azure App)", secret: true },
      { key: "client_secret", label: "Client Secret (Azure App)", secret: true },
    ],
    configFields: [{ key: "calendar_id", label: "ID do calendário", placeholder: "opcional" }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: OAUTH_MICROSOFT,
    oauthCallbackHint: "Cadastre a URL de callback do Connect Finance no registro do app no Azure.",
    notes: "Escopo necessário: Calendars.ReadWrite.",
  },
  slack: {
    provider: "slack",
    credentialFields: [{ key: "bot_token", label: "Bot Token (xoxb-...)", secret: true }],
    configFields: [{ key: "channel", label: "Canal padrão", placeholder: "#financeiro" }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "O bot precisa da permissão chat:write e estar no canal.",
  },
  telegram: {
    provider: "telegram",
    credentialFields: [{ key: "bot_token", label: "Token do bot (BotFather)", secret: true }],
    configFields: [{ key: "chat_id", label: "Chat ID", placeholder: "-1001234567890" }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "O bot precisa estar no grupo ou canal informado.",
  },
  rd_station: {
    provider: "rd_station",
    credentialFields: [{ key: "api_token", label: "Token da API RD Station", secret: true }],
    configFields: [],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "Token gerado em Integrações → API no RD Station.",
  },
  pipedrive: {
    provider: "pipedrive",
    credentialFields: [{ key: "api_token", label: "API Token Pipedrive", secret: true }],
    configFields: [{ key: "company_domain", label: "Domínio da empresa", placeholder: "suaempresa.pipedrive.com" }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "Token em Configurações pessoais → API.",
  },
  hubspot: {
    provider: "hubspot",
    credentialFields: [{ key: "access_token", label: "Access Token (Private App)", secret: true }],
    configFields: [],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "Escopos necessários: crm.objects.contacts e crm.objects.deals.",
  },
  openai: {
    provider: "openai",
    credentialFields: [{ key: "api_key", label: "API Key OpenAI (sk-...)", secret: true }],
    configFields: [{ key: "model", label: "Modelo", placeholder: "gpt-4o-mini" }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "A chave é cifrada no backend e usada pelo gateway de IA da empresa.",
  },
  gemini: {
    provider: "gemini",
    credentialFields: [{ key: "api_key", label: "API Key Google AI Studio", secret: true }],
    configFields: [{ key: "model", label: "Modelo", placeholder: "gemini-2.0-flash" }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "A chave é cifrada no backend e usada pelo gateway de IA da empresa.",
  },
  anthropic: {
    provider: "anthropic",
    credentialFields: [{ key: "api_key", label: "API Key Anthropic (sk-ant-...)", secret: true }],
    configFields: [{ key: "model", label: "Modelo", placeholder: "claude-sonnet-5-5" }],
    environmentOptions: ["production"],
    oauthAuthorizeUrl: "",
    oauthCallbackHint: "",
    notes: "A chave é cifrada no backend e usada pelo gateway de IA da empresa.",
  },
});

export function fieldsForProvider(provider: string): ProviderFieldSpec | null {
  return SPECS[provider] ?? null;
}

export function allProviderFields(): ProviderFieldSpec[] {
  return Object.values(SPECS);
}
