export type ThemeMode = "light" | "dark";

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  document_cnpj: string;
  phone: string;
  email: string;
  address: string;
  logo_url: string;
  pix_key_label: string;
  webhook_secret: string;
  auto_remind_days_before: number;
  auto_remind_on_due: boolean;
  auto_remind_days_after: number;
}

export interface UserProfile {
  id: string;
  email: string;
  role: "owner" | "admin" | "operator";
  display_name: string;
}

export interface Client {
  id: string;
  workspace_id: string;
  name: string;
  email: string;
  cpf_masked: string;
  has_cpf?: boolean;
  phone_raw: string;
  phone_sanitized: string;
  company_name: string;
  address: string;
  city: string;
  notes: string;
  tags: string[];
  avatar_url: string;
  document_url: string;
  status: "active" | "inactive" | "delinquent";
  total_billed_cents: number;
  total_paid_cents: number;
  created_at: string;
  person_type?: "pf" | "pj";
  cnpj_masked?: string;
  has_cnpj?: boolean;
  state?: string;
  postal_code?: string;
  neighborhood?: string;
  complement?: string;
}

export interface Contract {
  id: string;
  workspace_id: string;
  client_id: string;
  name: string;
  description: string;
  amount_cents: number;
  periodicity: "monthly" | "bimonthly" | "quarterly" | "semiannual" | "annual";
  start_date: string;
  end_date: string | null;
  due_day: number;
  next_billing_date: string | null;
  status: "active" | "paused" | "finished" | "cancelled";
  auto_generate: boolean;
  created_at: string;
  updated_at: string;
  cf_clients?: { id?: string; name: string; phone_sanitized?: string; email?: string } | null;
}

export interface ChargePayment {
  id: string;
  workspace_id: string;
  charge_id: string;
  client_id: string | null;
  amount_cents: number;
  paid_at: string;
  method: string;
  source: "manual" | "mercadopago" | "portal_receipt";
  status: "confirmed" | "pending_review" | "rejected";
  receipt_path: string;
  receipt_url: string;
  notes: string;
  created_at: string;
  cf_charges?: { charge_code?: string; title?: string; cf_clients?: { name?: string } | null } | null;
}

export interface MessageTemplate {
  id: string;
  workspace_id: string;
  template_key: string;
  name: string;
  event_type: string;
  content: string;
  is_active: boolean;
  is_default: boolean;
  updated_at: string;
}

export interface CollectionRule {
  id: string;
  workspace_id: string;
  name: string;
  offset_days: number;
  send_time: string;
  template_key: string;
  channel: string;
  is_active: boolean;
  sort_order: number;
}

export interface ScheduledMessage {
  id: string;
  workspace_id: string;
  charge_id: string;
  client_id: string | null;
  rule_id: string | null;
  template_key: string;
  scheduled_for: string;
  status: "pending" | "sent" | "failed" | "cancelled" | "skipped";
  attempts: number;
  last_error: string | null;
  sent_at: string | null;
  cf_charges?: {
    charge_code?: string;
    title?: string;
    due_date?: string;
    status?: string;
    cf_clients?: { name?: string } | null;
  } | null;
}

export interface SupportRequest {
  id: string;
  workspace_id: string | null;
  protocol: string;
  request_type: "duvida" | "sugestao" | "melhoria" | "problema" | "elogio";
  subject: string;
  description: string;
  requester_name: string;
  requester_email: string;
  attachment_url: string;
  status: "received" | "in_review" | "answered" | "completed";
  email_notified: boolean;
  email_error: string;
  created_at: string;
  updated_at: string;
}

export interface SupportReply {
  id: string;
  request_id: string;
  author_name: string;
  message: string;
  status_after: string;
  created_at: string;
}

export type ChargeStatus = "pending" | "paid" | "overdue" | "cancelled" | "refunded";

export interface Charge {
  id: string;
  workspace_id: string;
  client_id: string;
  charge_code: string;
  title: string;
  description: string;
  amount_cents: number;
  due_date: string;
  status: ChargeStatus;
  payment_method: "pix" | "boleto" | "cartao" | "dinheiro";
  installment_number: number;
  installment_total: number;
  mp_payment_id: string | null;
  mp_external_reference: string | null;
  mp_status_detail: string | null;
  mp_last_checked_at: string | null;
  pix_qr_code: string;
  pix_qr_code_base64: string;
  pix_ticket_url: string;
  pix_expires_at: string | null;
  paid_at: string | null;
  whatsapp_sent_at: string | null;
  whatsapp_send_count: number;
  auto_send_whatsapp: boolean;
  attachment_url: string;
  notes: string;
  created_at: string;
  contract_id?: string | null;
  paid_amount_cents?: number;
  cancelled_at?: string | null;
  cancel_reason?: string;
  receipt_url?: string;
  receipt_path?: string;
  confirmation_source?: string;
  confirmation_date?: string | null;
  confirmation_method?: string;
  fine_pct?: number;
  interest_pct_month?: number;
  discount_pct?: number;
  discount_until?: string | null;
  cf_clients?: {
    id?: string;
    name: string;
    email?: string;
    phone_sanitized: string;
    cpf_masked?: string;
    has_cpf?: boolean;
    company_name?: string;
  } | null;
}

export interface FinancialTransaction {
  id: string;
  workspace_id: string;
  charge_id: string | null;
  client_id: string | null;
  type: "income" | "expense";
  category: string;
  description: string;
  amount_cents: number;
  status: "confirmed" | "pending" | "cancelled";
  occurred_at: string;
  payment_method: string;
  attachment_url: string;
  notes: string;
  created_at: string;
  cf_clients?: { name: string } | null;
}

export type LeadStage = "novo" | "contato" | "proposta" | "negociacao" | "ganho" | "perdido";

export interface Lead {
  id: string;
  workspace_id: string;
  client_id: string | null;
  name: string;
  company: string;
  email: string;
  phone_raw: string;
  phone_sanitized: string;
  stage: LeadStage;
  estimated_value_cents: number;
  source: "whatsapp_ia" | "site" | "indicacao" | "campanha" | "manual";
  temperature: "frio" | "morno" | "quente";
  next_follow_up: string | null;
  notes: string;
  created_at: string;
}

export interface Appointment {
  id: string;
  workspace_id: string;
  lead_id: string | null;
  client_id: string | null;
  title: string;
  description: string;
  scheduled_at: string;
  duration_minutes: number;
  type: "reuniao" | "retorno" | "cobranca" | "demonstracao";
  status: "agendado" | "concluido" | "cancelado" | "remarcado";
  reminder_whatsapp: boolean;
  reminder_sent_at: string | null;
  location: string;
  created_at: string;
  cf_leads?: { id: string; name: string; phone_sanitized: string } | null;
  cf_clients?: { id: string; name: string; phone_sanitized: string } | null;
}

export interface AntiBanSettings {
  antiban_enabled: boolean;
  delay_min_sec: number;
  delay_max_sec: number;
  batch_size: number;
  batch_pause_sec: number;
  hourly_limit: number;
  daily_limit: number;
  quiet_hours_enabled: boolean;
  quiet_start_hour: number;
  quiet_end_hour: number;
  simulate_typing: boolean;
  spintax_enabled: boolean;
  dedup_window_hours: number;
}

export interface EvolutionConfig extends AntiBanSettings {
  has_auth_token?: boolean;
  revision?: number;
  workspace_id?: string;
  global_config_available?: boolean;
  /** Etapa 67 — empresa cliente de comprador White Label com Evolution API própria. */
  partner_managed?: boolean;
  partner_instance_status?: string;
  partner_phone?: string;
  connection_status?: string;
  last_checked_at?: string | null;
  last_error?: string | null;
  base_url: string;
  has_api_key: boolean;
  api_key_masked: string;
  selected_instance: string;
  auto_on_charge_created: boolean;
  auto_on_due_reminder: boolean;
  auto_on_overdue: boolean;
  auto_on_payment_confirmed: boolean;
  auto_on_appointment_reminder: boolean;
  tpl_charge_pix: string;
  tpl_due_reminder: string;
  tpl_overdue_notice: string;
  tpl_payment_confirmed: string;
  tpl_appointment_reminder: string;
  webhook_url: string;
  usage: {
    sent_last_hour: number;
    sent_today: number;
  };
}

export interface EvolutionInstance {
  instanceName: string;
  status: string;
  ownerJid: string;
  profileName: string;
}

export interface MercadoPagoConfig {
  public_key: string;
  has_access_token: boolean;
  access_token_masked: string;
  has_webhook_secret: boolean;
  webhook_secret_masked: string;
  environment: "sandbox" | "production";
  pix_enabled: boolean;
  webhook_url: string;
  updated_at: string | null;
}

export interface AiAgentConfig {
  enabled: boolean;
  has_openai_key: boolean;
  openai_key_masked: string;
  model: "gpt-4o-mini" | "gpt-4o" | "gpt-4.1-mini" | "gpt-4.1";
  agent_name: string;
  tone: string;
  temperature: number;
  greeting_message: string;
  system_prompt: string;
  auto_sync_context: boolean;
  auto_create_leads: boolean;
  auto_send_pix_copy: boolean;
  fallback_human_message: string;
}

export interface KnowledgeArticle {
  id: string;
  title: string;
  category: "cobranca" | "pix" | "servicos" | "agenda" | "faq";
  content: string;
  is_active: boolean;
  created_at: string;
}

export interface WorkflowNode {
  id: string;
  type: "trigger" | "context" | "ai" | "action" | "reply";
  title: string;
  subtitle: string;
  enabled: boolean;
  config: Record<string, unknown>;
}

export interface WorkflowConfig {
  name: string;
  is_active: boolean;
  nodes: WorkflowNode[];
  edges: Array<{ from: string; to: string }>;
}

export interface MessageLog {
  id: string;
  client_id: string | null;
  charge_id: string | null;
  direction: "outbound" | "inbound";
  event_type:
    | "manual"
    | "bulk"
    | "charge_pix"
    | "due_reminder"
    | "overdue_notice"
    | "payment_confirmed"
    | "appointment_reminder"
    | "ai_reply"
    | "inbound_webhook";
  message: string;
  media_sent: boolean;
  phone_sanitized: string;
  instance_name: string;
  status: "sent" | "failed" | "queued" | "received" | "skipped_antiban";
  error_detail: string | null;
  delay_applied_ms: number;
  antiban_reason: string | null;
  attempts: number;
  created_at: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
