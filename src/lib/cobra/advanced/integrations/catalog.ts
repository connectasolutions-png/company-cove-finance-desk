/**
 * Fase 58 — Catálogo consolidado de integrações do Connect Finance.
 * Fonte única para o painel de status: categoria, credenciais exigidas,
 * requisito externo e limitações conhecidas. Não simula conexão.
 */

export type IntegrationCategory =
  | "financeiro"
  | "fiscal"
  | "erp"
  | "comunicacao"
  | "automacao"
  | "produtividade"
  | "crm"
  | "ia";

export type IntegrationStatus =
  | "not_implemented"
  | "not_configured"
  | "incomplete"
  | "awaiting_authorization"
  | "connected"
  | "pending_homologation"
  | "homologated"
  | "auth_error"
  | "unavailable"
  | "disabled";

export const STATUS_LABEL: Record<IntegrationStatus, string> = {
  not_implemented: "Não implementada",
  not_configured: "Não configurada",
  incomplete: "Configuração incompleta",
  awaiting_authorization: "Aguardando autorização",
  connected: "Conectada",
  pending_homologation: "Homologação pendente",
  homologated: "Homologada",
  auth_error: "Erro de autenticação",
  unavailable: "Indisponível",
  disabled: "Desativada",
};

export const CATEGORY_LABEL: Record<IntegrationCategory, string> = {
  financeiro: "Financeiro",
  fiscal: "Fiscal",
  erp: "ERP",
  comunicacao: "Comunicação",
  automacao: "Automação",
  produtividade: "Produtividade",
  crm: "CRM",
  ia: "Inteligência artificial",
};

export interface IntegrationSpec {
  key: string;
  label: string;
  category: IntegrationCategory;
  /** Onde a configuração é feita (tabela/aba do sistema). */
  source: "psp" | "comm" | "fiscal" | "erp" | "open_finance" | "hub" | "ai";
  /** Chave do provedor na tabela de origem (quando diferente de key). */
  providerKey?: string;
  requiredCredentials: string[];
  externalRequirement: string;
  limitations: string;
  docsUrl: string;
  /** Indica se o adaptador está implementado neste código (padrão: true). */
  implemented?: boolean;
}

export const INTEGRATION_SPECS: IntegrationSpec[] = [
  // Financeiro
  { key: "mercadopago", label: "Mercado Pago", category: "financeiro", source: "psp", requiredCredentials: ["access_token"], externalRequirement: "Conta Mercado Pago com credenciais de produção ou teste.", limitations: "PIX, boleto, cartão, assinatura e estorno. PIX Automático não suportado.", docsUrl: "https://www.mercadopago.com.br/developers/pt/reference" },
  { key: "asaas", label: "Asaas", category: "financeiro", source: "psp", requiredCredentials: ["api_key"], externalRequirement: "Conta Asaas com API Key e webhook configurado.", limitations: "PIX Automático e split dependem de habilitação na conta Asaas.", docsUrl: "https://docs.asaas.com/" },
  { key: "efi", label: "Efí Bank", category: "financeiro", source: "psp", requiredCredentials: ["client_id", "client_secret"], externalRequirement: "Aplicação Efí com certificado/chave Pix.", limitations: "PIX Automático depende de habilitação da conta Efí.", docsUrl: "https://dev.efipay.com.br/" },
  { key: "pagbank", label: "PagBank", category: "financeiro", source: "psp", requiredCredentials: ["token"], externalRequirement: "Conta PagBank com token de API.", limitations: "Split disponível apenas para contas habilitadas.", docsUrl: "https://dev.pagbank.uol.com.br/" },
  { key: "open_finance", label: "Open Finance (Pluggy/Belvo/Quanto)", category: "financeiro", source: "open_finance", requiredCredentials: ["client_id/client_secret ou api_key"], externalRequirement: "Credenciais do agregador e consentimento do titular no banco.", limitations: "Depende do consentimento bancário do cliente; nenhuma senha bancária é armazenada.", docsUrl: "https://docs.pluggy.ai/" },
  // Fiscal
  { key: "focus_nfe", label: "Focus NFe", category: "fiscal", source: "fiscal", requiredCredentials: ["token"], externalRequirement: "Token Focus NFe e certificado digital A1 configurado no provedor.", limitations: "Emissão real depende do certificado e da prefeitura/SEFAZ.", docsUrl: "https://focusnfe.com.br/" },
  { key: "plugnotas", label: "PlugNotas", category: "fiscal", source: "fiscal", requiredCredentials: ["api_key"], externalRequirement: "API Key PlugNotas e empresa habilitada.", limitations: "Disponibilidade por município para NFS-e.", docsUrl: "https://docs.plugnotas.com.br/" },
  { key: "enotas", label: "eNotas", category: "fiscal", source: "fiscal", requiredCredentials: ["api_key", "empresa_id"], externalRequirement: "API Key e ID da empresa no eNotas.", limitations: "Suporta NFS-e; NF-e depende do plano contratado.", docsUrl: "https://enotas.com.br/" },
  // ERP
  { key: "omie", label: "Omie", category: "erp", source: "erp", requiredCredentials: ["app_key", "app_secret"], externalRequirement: "App Key e App Secret do Omie.", limitations: "Sincronização de clientes, cobranças e despesas.", docsUrl: "https://developer.omie.com.br/" },
  { key: "conta_azul", label: "Conta Azul", category: "erp", source: "erp", requiredCredentials: ["access_token"], externalRequirement: "Token OAuth do Conta Azul.", limitations: "Token expira e precisa ser renovado.", docsUrl: "https://developers.contaazul.com/" },
  { key: "bling", label: "Bling", category: "erp", source: "erp", requiredCredentials: ["access_token"], externalRequirement: "Token OAuth v3 do Bling.", limitations: "Token expira e precisa ser renovado.", docsUrl: "https://developer.bling.com.br/" },
  { key: "tiny", label: "Tiny", category: "erp", source: "erp", requiredCredentials: ["token"], externalRequirement: "Token da API Tiny.", limitations: "API v2 com limite de requisições.", docsUrl: "https://www.tiny.com.br/developers" },
  { key: "sankhya", label: "Sankhya", category: "erp", source: "erp", requiredCredentials: ["bearer_token"], externalRequirement: "Bearer token do gateway Sankhya.", limitations: "Depende do módulo habilitado no Sankhya.", docsUrl: "https://developer.sankhya.com.br/" },
  // Comunicação
  { key: "email_resend", label: "Resend", category: "comunicacao", source: "comm", requiredCredentials: ["api_key"], externalRequirement: "Domínio verificado no Resend.", limitations: "Envio depende de domínio verificado.", docsUrl: "https://resend.com/docs" },
  { key: "email_ses", label: "Amazon SES", category: "comunicacao", source: "comm", requiredCredentials: ["access_key_id", "secret_access_key", "region", "from_email"], externalRequirement: "Região AWS, credenciais IAM e e-mail verificado no SES.", limitations: "Conta em sandbox só envia para destinatários verificados.", docsUrl: "https://docs.aws.amazon.com/ses/" },
  { key: "email_sendgrid", label: "SendGrid", category: "comunicacao", source: "comm", requiredCredentials: ["api_key"], externalRequirement: "API Key SendGrid e remetente verificado.", limitations: "Depende de domínio autenticado.", docsUrl: "https://docs.sendgrid.com/" },
  { key: "whatsapp_cloud", label: "WhatsApp Cloud API", category: "comunicacao", source: "comm", requiredCredentials: ["access_token", "app_secret", "verify_token"], externalRequirement: "WABA ID, Phone Number ID e templates aprovados pela Meta.", limitations: "Mensagens fora da janela de 24h exigem template aprovado.", docsUrl: "https://developers.facebook.com/docs/whatsapp/cloud-api" },
  { key: "whatsapp_evolution", label: "Evolution API", category: "comunicacao", source: "comm", requiredCredentials: [], externalRequirement: "Instância Evolution conectada por QR Code.", limitations: "Depende da instância conectada e do anti-ban.", docsUrl: "https://doc.evolution-api.com/" },
  { key: "sms_twilio", label: "Twilio (SMS/Voz)", category: "comunicacao", source: "comm", requiredCredentials: ["account_sid", "auth_token", "from_number"], externalRequirement: "Account SID, Auth Token e número remetente Twilio.", limitations: "Envio internacional pode exigir verificação.", docsUrl: "https://www.twilio.com/docs" },
  // Automação
  { key: "n8n", label: "n8n", category: "automacao", source: "hub", requiredCredentials: [], externalRequirement: "URL do webhook do n8n.", limitations: "Depende do workflow configurado no n8n.", docsUrl: "https://docs.n8n.io/" },
  { key: "make", label: "Make", category: "automacao", source: "hub", requiredCredentials: [], externalRequirement: "URL do webhook do Make.", limitations: "Depende do cenário configurado no Make.", docsUrl: "https://www.make.com/en/help" },
  { key: "zapier", label: "Zapier", category: "automacao", source: "hub", requiredCredentials: [], externalRequirement: "URL do Catch Hook do Zapier.", limitations: "Depende do Zap configurado.", docsUrl: "https://zapier.com/help" },
  // Produtividade
  { key: "google_calendar", label: "Google Calendar", category: "produtividade", source: "hub", requiredCredentials: ["access_token"], externalRequirement: "Token OAuth com escopo de calendário.", limitations: "Token expira e precisa ser renovado.", docsUrl: "https://developers.google.com/calendar" },
  { key: "google_sheets", label: "Google Sheets", category: "produtividade", source: "hub", requiredCredentials: ["access_token"], externalRequirement: "Token OAuth e ID da planilha.", limitations: "Token expira e precisa ser renovado.", docsUrl: "https://developers.google.com/sheets" },
  { key: "outlook_calendar", label: "Microsoft Outlook", category: "produtividade", source: "hub", requiredCredentials: ["access_token"], externalRequirement: "Token OAuth Microsoft Graph.", limitations: "Token expira e precisa ser renovado.", docsUrl: "https://learn.microsoft.com/graph" },
  { key: "slack", label: "Slack", category: "produtividade", source: "hub", requiredCredentials: ["bot_token"], externalRequirement: "Bot token xoxb com permissão chat:write.", limitations: "Canal precisa permitir o app.", docsUrl: "https://api.slack.com/" },
  { key: "telegram", label: "Telegram", category: "produtividade", source: "hub", requiredCredentials: ["bot_token"], externalRequirement: "Token do bot e chat_id.", limitations: "Bot precisa estar no grupo/canal.", docsUrl: "https://core.telegram.org/bots/api" },
  // CRM
  { key: "rd_station", label: "RD Station", category: "crm", source: "hub", requiredCredentials: ["api_token"], externalRequirement: "Token da API RD Station.", limitations: "Sincronização de leads e clientes.", docsUrl: "https://developers.rdstation.com/" },
  { key: "pipedrive", label: "Pipedrive", category: "crm", source: "hub", requiredCredentials: ["api_token"], externalRequirement: "API token Pipedrive.", limitations: "Sincronização de leads e clientes.", docsUrl: "https://developers.pipedrive.com/" },
  { key: "hubspot", label: "HubSpot", category: "crm", source: "hub", requiredCredentials: ["access_token"], externalRequirement: "Access token de Private App HubSpot.", limitations: "Escopos de contatos e negócios necessários.", docsUrl: "https://developers.hubspot.com/" },
  // Inteligência artificial
  { key: "openai", label: "OpenAI", category: "ia", source: "ai", requiredCredentials: ["api_key"], externalRequirement: "API Key da OpenAI com créditos ativos.", limitations: "Consumo depende do limite mensal configurado na empresa.", docsUrl: "https://platform.openai.com/docs" },
  { key: "gemini", label: "Google Gemini", category: "ia", source: "ai", requiredCredentials: ["api_key"], externalRequirement: "API Key do Google AI Studio.", limitations: "Cotas por minuto conforme o plano do Google.", docsUrl: "https://ai.google.dev/gemini-api/docs" },
  { key: "anthropic", label: "Anthropic Claude", category: "ia", source: "ai", requiredCredentials: ["api_key"], externalRequirement: "API Key da Anthropic.", limitations: "Consumo conforme créditos da conta.", docsUrl: "https://docs.anthropic.com/" },
];

export function specByKey(key: string): IntegrationSpec | null {
  return INTEGRATION_SPECS.find((s) => s.key === key) ?? null;
}
