/**
 * Etapa 33 — Catálogo central de funcionalidades (compartilhado entre cliente e servidor).
 * Identificadores permanentes. A matriz efetiva é calculada no servidor a partir de:
 * (1) plano contratado, (2) liberações/restrições por empresa, (3) permissões do usuário.
 */

export type FeatureState = "included" | "blocked" | "admin_only";
export type FeatureOverrideState = "granted" | "revoked";
export type FeatureCategory =
  | "Financeiro"
  | "Cobranças e automação"
  | "Comunicação"
  | "Integrações"
  | "Inteligência artificial"
  | "Portal do Cliente"
  | "White Label e parceiros"
  | "Administração";

export interface FeatureDef {
  key: string;
  category: FeatureCategory;
  label: string;
  description: string;
  special: boolean;
  dependsOn: string[];
}

export const FEATURE_CATEGORIES: FeatureCategory[] = [
  "Financeiro",
  "Cobranças e automação",
  "Comunicação",
  "Integrações",
  "Inteligência artificial",
  "Portal do Cliente",
  "White Label e parceiros",
  "Administração",
];

export const FEATURE_CATALOG: FeatureDef[] = [
  { key: "fin_dashboard", category: "Financeiro", label: "Dashboard financeiro", description: "Visão consolidada de recebimentos, em aberto e vencidos.", special: false, dependsOn: [] },
  { key: "fin_clients", category: "Financeiro", label: "Gestão de clientes", description: "Cadastro e manutenção da base de clientes.", special: false, dependsOn: [] },
  { key: "fin_charges", category: "Financeiro", label: "Gestão de cobranças", description: "Criação, edição e acompanhamento de cobranças.", special: false, dependsOn: [] },
  { key: "fin_receipts", category: "Financeiro", label: "Gestão de recebimentos", description: "Registro e baixa de pagamentos recebidos.", special: false, dependsOn: [] },
  { key: "fin_payables", category: "Financeiro", label: "Contas a pagar", description: "Lançamento e controle de despesas e contas a pagar.", special: false, dependsOn: [] },
  { key: "fin_cashflow", category: "Financeiro", label: "Fluxo de caixa", description: "Projeção e acompanhamento do fluxo de caixa.", special: false, dependsOn: [] },
  { key: "fin_dre", category: "Financeiro", label: "DRE gerencial", description: "Demonstrativo de resultado gerencial por período.", special: false, dependsOn: ["fin_cashflow"] },
  { key: "fin_reconciliation", category: "Financeiro", label: "Conciliação financeira", description: "Confronto entre extratos, transações e cobranças.", special: false, dependsOn: [] },
  { key: "fin_reports_advanced", category: "Financeiro", label: "Relatórios financeiros avançados", description: "Relatórios gerenciais e exportações consolidadas.", special: false, dependsOn: ["fin_dashboard"] },
  { key: "fin_export", category: "Financeiro", label: "Exportação de dados", description: "Exportação de dados financeiros em planilha e PDF.", special: false, dependsOn: [] },

  { key: "col_manual_charges", category: "Cobranças e automação", label: "Cobranças manuais", description: "Emissão manual de cobranças com PIX.", special: false, dependsOn: [] },
  { key: "col_dunning", category: "Cobranças e automação", label: "Régua de cobrança", description: "Régua automática de lembretes por vencimento.", special: false, dependsOn: [] },
  { key: "col_auto_reminders", category: "Cobranças e automação", label: "Lembretes automáticos", description: "Lembretes programados antes e depois do vencimento.", special: false, dependsOn: ["col_dunning"] },
  { key: "col_campaigns", category: "Cobranças e automação", label: "Campanhas", description: "Campanhas de mensagens segmentadas para clientes.", special: false, dependsOn: ["col_dunning"] },
  { key: "col_recovery", category: "Cobranças e automação", label: "Recuperação de inadimplência", description: "Fluxos de recuperação de clientes em atraso.", special: false, dependsOn: ["col_dunning"] },
  { key: "col_negotiations", category: "Cobranças e automação", label: "Negociações e acordos", description: "Propostas de acordo, descontos e parcelamentos.", special: false, dependsOn: [] },
  { key: "col_contracts", category: "Cobranças e automação", label: "Contratos", description: "Contratos de serviço com documentos e assinatura.", special: false, dependsOn: [] },
  { key: "col_recurrence", category: "Cobranças e automação", label: "Recorrência automática", description: "Geração recorrente de cobranças a partir de contratos.", special: false, dependsOn: ["col_contracts"] },
  { key: "col_scheduling", category: "Cobranças e automação", label: "Agendamento de mensagens", description: "Agendamento e fila de envio de mensagens.", special: false, dependsOn: ["col_dunning"] },
  { key: "col_notifications", category: "Comunicação", label: "Notificações", description: "Notificações e avisos automáticos para clientes e equipe.", special: false, dependsOn: [] },

  { key: "int_mercadopago", category: "Integrações", label: "Mercado Pago", description: "Geração de PIX e baixa automática via Mercado Pago.", special: false, dependsOn: [] },
  { key: "int_evolution", category: "Integrações", label: "Evolution API", description: "Conexão de instância WhatsApp pela Evolution API.", special: false, dependsOn: [] },
  { key: "int_whatsapp", category: "Integrações", label: "WhatsApp", description: "Envio de mensagens de cobrança pelo WhatsApp.", special: false, dependsOn: [] },
  { key: "int_public_api", category: "Integrações", label: "API pública", description: "Chaves de API e endpoints versionados /api/v1.", special: false, dependsOn: [] },
  { key: "int_webhooks", category: "Integrações", label: "Webhooks", description: "Webhooks de saída para eventos da empresa.", special: false, dependsOn: [] },
  { key: "int_external", category: "Integrações", label: "Integrações externas", description: "Conectores e integrações adicionais de terceiros.", special: false, dependsOn: [] },
  { key: "int_ai", category: "Integrações", label: "Inteligência artificial", description: "Análises, previsões e assistente com IA.", special: false, dependsOn: [] },
  { key: "int_ai_delinquency", category: "Inteligência artificial", label: "Previsão de inadimplência", description: "Estimativa de risco de atraso por cliente.", special: false, dependsOn: ["int_ai"] },
  { key: "int_ai_receipts", category: "Inteligência artificial", label: "Análise de recebimentos", description: "Padrões e melhores horários de recebimento.", special: false, dependsOn: ["int_ai"] },
  { key: "int_ai_reports", category: "Inteligência artificial", label: "Relatórios inteligentes", description: "Relatórios gerenciais gerados com apoio de IA.", special: false, dependsOn: ["int_ai"] },

  { key: "portal_basic", category: "Portal do Cliente", label: "Portal básico", description: "Link público do Portal do Cliente por cliente.", special: false, dependsOn: [] },
  { key: "portal_charges", category: "Portal do Cliente", label: "Consulta de cobranças", description: "Cliente consulta cobranças em aberto e histórico.", special: false, dependsOn: ["portal_basic"] },
  { key: "portal_payments", category: "Portal do Cliente", label: "Pagamentos", description: "Pagamento de cobranças pelo Portal do Cliente.", special: false, dependsOn: ["portal_basic"] },
  { key: "portal_discount_requests", category: "Portal do Cliente", label: "Solicitação de descontos", description: "Pedido de desconto enviado pelo cliente.", special: false, dependsOn: ["portal_basic"] },
  { key: "portal_due_date_requests", category: "Portal do Cliente", label: "Solicitação de alteração de vencimento", description: "Pedido de mudança de data de vencimento.", special: false, dependsOn: ["portal_basic"] },
  { key: "portal_installment_requests", category: "Portal do Cliente", label: "Solicitação de parcelamento", description: "Pedido de parcelamento de débitos.", special: false, dependsOn: ["portal_basic"] },
  { key: "portal_support", category: "Portal do Cliente", label: "Atendimento", description: "Canal de atendimento e solicitações pelo portal.", special: false, dependsOn: ["portal_basic"] },
  { key: "portal_customization", category: "Portal do Cliente", label: "Personalização do portal", description: "Marca, cores e textos próprios no Portal do Cliente.", special: false, dependsOn: ["portal_basic"] },
  { key: "portal_contracts", category: "Portal do Cliente", label: "Contratos no portal", description: "Consulta de contratos e documentos pelo Portal do Cliente.", special: false, dependsOn: ["portal_basic"] },
  { key: "portal_receipts", category: "Portal do Cliente", label: "Comprovantes", description: "Emissão e consulta de comprovantes de pagamento no portal.", special: false, dependsOn: ["portal_basic"] },

  { key: "wl_logo", category: "White Label e parceiros", label: "Personalização de logotipo", description: "Logotipo próprio na plataforma e no portal.", special: true, dependsOn: [] },
  { key: "wl_colors", category: "White Label e parceiros", label: "Personalização de cores", description: "Paleta de cores própria na interface.", special: true, dependsOn: [] },
  { key: "wl_custom_domain", category: "White Label e parceiros", label: "Domínio próprio", description: "Domínio próprio com verificação de propriedade e SSL.", special: true, dependsOn: ["wl_white_label"] },
  { key: "wl_white_label", category: "White Label e parceiros", label: "White Label", description: "Operação com marca própria em toda a experiência.", special: true, dependsOn: ["wl_logo", "wl_colors"] },
  { key: "pt_program", category: "White Label e parceiros", label: "Programa de parceiros", description: "Participação no programa de parceiros e indicações.", special: true, dependsOn: [] },
  { key: "pt_reseller", category: "White Label e parceiros", label: "Revenda", description: "Revenda de assinaturas do Connect Finance.", special: true, dependsOn: ["pt_program"] },
  { key: "pt_sub_reseller", category: "White Label e parceiros", label: "Sub-revenda", description: "Criação de sub-revendedores vinculados.", special: true, dependsOn: ["pt_reseller"] },
  { key: "pt_managed_companies", category: "White Label e parceiros", label: "Gestão de clientes de parceiros", description: "Carteira de empresas vinculadas ao parceiro.", special: true, dependsOn: ["pt_program"] },
  { key: "pt_commissions", category: "White Label e parceiros", label: "Gestão de comissões", description: "Cálculo e acompanhamento de comissões.", special: true, dependsOn: ["pt_program"] },
  { key: "pt_payouts", category: "White Label e parceiros", label: "Solicitação de repasses", description: "Solicitação e acompanhamento de repasses.", special: true, dependsOn: ["pt_commissions"] },
  { key: "pt_panel", category: "White Label e parceiros", label: "Painel de parceiros", description: "Painel próprio do parceiro e sub-revendedor.", special: true, dependsOn: ["pt_program"] },

  { key: "adm_users", category: "Administração", label: "Gestão de usuários", description: "Convites, perfis e situação dos usuários da empresa.", special: false, dependsOn: [] },
  { key: "adm_advanced_permissions", category: "Administração", label: "Permissões avançadas", description: "Permissões individuais por módulo e ação.", special: false, dependsOn: ["adm_users"] },
  { key: "adm_audit", category: "Administração", label: "Auditoria", description: "Histórico de ações e acessos da empresa.", special: false, dependsOn: [] },
  { key: "adm_exports", category: "Administração", label: "Exportações", description: "Exportação de relatórios e dados da empresa.", special: false, dependsOn: [] },
  { key: "adm_advanced_settings", category: "Administração", label: "Configurações avançadas", description: "Configurações avançadas de operação da empresa.", special: false, dependsOn: [] },

  // Etapa 69 — PWA, segurança e API v2.
  { key: "pwa_push", category: "Comunicação", label: "Notificações push (PWA)", description: "Avisos de cobrança, vencimento e mensagens no aplicativo instalado, mesmo com o app fechado.", special: false, dependsOn: [] },
  { key: "pwa_offline", category: "Cobranças e automação", label: "Modo offline (PWA)", description: "Registro de ações sem internet com sincronização automática ao reconectar.", special: false, dependsOn: [] },
  { key: "sec_2fa", category: "Administração", label: "Autenticação em dois fatores (2FA)", description: "Proteção adicional por código TOTP para administradores e donos de empresa.", special: false, dependsOn: [] },
  { key: "int_api_v2", category: "Integrações", label: "API pública v2", description: "Acesso programático à API pública v2 com chaves e limites por plano.", special: false, dependsOn: [] },
];

export const FEATURE_KEYS: string[] = FEATURE_CATALOG.map((f) => f.key);

export const FEATURE_LABEL: Record<string, string> = Object.fromEntries(
  FEATURE_CATALOG.map((f) => [f.key, f.label]),
);

export const FEATURE_STATE_LABEL: Record<FeatureState, string> = {
  included: "Incluído no plano",
  blocked: "Bloqueado no plano",
  admin_only: "Somente com liberação administrativa",
};

export const FEATURE_OVERRIDE_LABEL: Record<FeatureOverrideState, string> = {
  granted: "Liberado manualmente",
  revoked: "Bloqueado manualmente",
};

export const OFFICIAL_PLAN_SLUGS = ["gratuito", "basico", "pro", "business", "vitalicio"] as const;

export function featureLabel(key: string): string {
  return FEATURE_LABEL[key] ?? key;
}

export function isFeatureKey(value: unknown): value is string {
  return typeof value === "string" && FEATURE_KEYS.includes(value);
}

export function isFeatureState(value: unknown): value is FeatureState {
  return value === "included" || value === "blocked" || value === "admin_only";
}
