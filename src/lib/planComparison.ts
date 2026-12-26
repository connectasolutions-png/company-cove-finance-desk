/**
 * Etapa 34 — Apresentação pública comparativa dos planos.
 * A matriz efetiva vem do servidor (/api/public/cf-plans), que lê o catálogo
 * central (cf_feature_catalog) e a matriz por plano (cf_plan_features) da Etapa 33.
 * O fallback abaixo apenas espelha a matriz inicial da migração e só é usado
 * quando a matriz administrativa ainda não está disponível no banco.
 */
import { FEATURE_CATALOG, type FeatureState } from "@/lib/features";

export interface PlanFeatureMatrixEntry {
  included: string[];
  admin_only: string[];
}

export interface PlanFeatureMatrix {
  configured: boolean;
  plans: Record<string, PlanFeatureMatrixEntry>;
}

/** Item do catálogo público devolvido por /api/public/cf-plans (somente recursos ativos). */
export interface PublicCatalogEntry {
  key: string;
  label: string;
  description: string;
  special: boolean;
}

export const COMPARISON_CATEGORIES = [
  "Financeiro",
  "Clientes e cobranças",
  "Contratos e recorrência",
  "Automação e campanhas",
  "Integrações",
  "Portal do Cliente",
  "Relatórios",
  "Inteligência artificial",
  "White Label",
  "Parceiros e revenda",
  "API e Webhooks",
  "Administração",
] as const;

export type ComparisonCategory = (typeof COMPARISON_CATEGORIES)[number];

export const FEATURE_COMPARISON_CATEGORY: Record<string, ComparisonCategory> = {
  fin_dashboard: "Financeiro",
  fin_receipts: "Financeiro",
  fin_payables: "Financeiro",
  fin_cashflow: "Financeiro",
  fin_dre: "Financeiro",
  fin_reconciliation: "Financeiro",
  fin_export: "Financeiro",
  fin_clients: "Clientes e cobranças",
  fin_charges: "Clientes e cobranças",
  col_manual_charges: "Clientes e cobranças",
  col_negotiations: "Clientes e cobranças",
  col_contracts: "Contratos e recorrência",
  col_recurrence: "Contratos e recorrência",
  col_dunning: "Automação e campanhas",
  col_auto_reminders: "Automação e campanhas",
  col_campaigns: "Automação e campanhas",
  col_recovery: "Automação e campanhas",
  col_scheduling: "Automação e campanhas",
  col_notifications: "Automação e campanhas",
  int_mercadopago: "Integrações",
  int_evolution: "Integrações",
  int_whatsapp: "Integrações",
  int_external: "Integrações",
  portal_basic: "Portal do Cliente",
  portal_charges: "Portal do Cliente",
  portal_payments: "Portal do Cliente",
  portal_discount_requests: "Portal do Cliente",
  portal_due_date_requests: "Portal do Cliente",
  portal_installment_requests: "Portal do Cliente",
  portal_support: "Portal do Cliente",
  portal_customization: "Portal do Cliente",
  portal_contracts: "Portal do Cliente",
  portal_receipts: "Portal do Cliente",
  fin_reports_advanced: "Relatórios",
  adm_exports: "Relatórios",
  int_ai: "Inteligência artificial",
  int_ai_delinquency: "Inteligência artificial",
  int_ai_receipts: "Inteligência artificial",
  int_ai_reports: "Inteligência artificial",
  wl_logo: "White Label",
  wl_colors: "White Label",
  wl_white_label: "White Label",
  wl_custom_domain: "White Label",
  pt_program: "Parceiros e revenda",
  pt_reseller: "Parceiros e revenda",
  pt_sub_reseller: "Parceiros e revenda",
  pt_managed_companies: "Parceiros e revenda",
  pt_commissions: "Parceiros e revenda",
  pt_payouts: "Parceiros e revenda",
  pt_panel: "Parceiros e revenda",
  int_public_api: "API e Webhooks",
  int_webhooks: "API e Webhooks",
  int_api_v2: "API e Webhooks",
  adm_users: "Administração",
  adm_advanced_permissions: "Administração",
  adm_audit: "Administração",
  adm_advanced_settings: "Administração",
  // Etapa 72 — novos recursos do catálogo (PWA, offline e 2FA) na comparação pública.
  pwa_push: "Automação e campanhas",
  pwa_offline: "Automação e campanhas",
  sec_2fa: "Administração",
};

export interface ComparisonFeatureRow {
  key: string;
  label: string;
  description: string;
  special: boolean;
}

export interface ComparisonGroup {
  category: ComparisonCategory;
  features: ComparisonFeatureRow[];
}

export const COMPARISON_GROUPS: ComparisonGroup[] = COMPARISON_CATEGORIES.map((category) => ({
  category,
  features: FEATURE_CATALOG.filter((f) => FEATURE_COMPARISON_CATEGORY[f.key] === category).map((f) => ({
    key: f.key,
    label: f.label,
    description: f.description,
    special: f.special,
  })),
})).filter((group) => group.features.length > 0);

/**
 * Etapa 32 — monta o quadro comparativo a partir do catálogo público vindo do servidor
 * (cf_feature_catalog, somente recursos ativos). Rótulos e descrições editados pelo
 * administrador geral passam a valer na página pública; recursos desativados somem.
 */
export function buildComparisonGroups(catalog: PublicCatalogEntry[] | null): ComparisonGroup[] {
  if (!catalog || catalog.length === 0) return COMPARISON_GROUPS;
  const byKey = new Map(catalog.map((item) => [item.key, item]));
  return COMPARISON_CATEGORIES.map((category) => ({
    category,
    features: FEATURE_CATALOG.filter(
      (f) => FEATURE_COMPARISON_CATEGORY[f.key] === category && byKey.has(f.key),
    ).map((f) => {
      const remote = byKey.get(f.key)!;
      return {
        key: f.key,
        label: remote.label || f.label,
        description: remote.description || f.description,
        special: remote.special,
      };
    }),
  })).filter((group) => group.features.length > 0);
}

const GRATUITO_INCLUDED = [
  "fin_dashboard", "fin_clients", "fin_charges", "fin_receipts", "col_manual_charges",
  "portal_basic", "portal_charges", "portal_payments", "adm_users", "adm_audit",
  "pwa_push", "pwa_offline", "sec_2fa",
];

const BASICO_INCLUDED = [
  "fin_dashboard", "fin_clients", "fin_charges", "fin_receipts", "fin_payables", "fin_cashflow",
  "fin_reconciliation", "fin_export", "col_manual_charges", "col_dunning", "col_auto_reminders",
  "col_contracts", "col_recurrence", "int_mercadopago", "int_whatsapp", "portal_basic",
  "portal_charges", "portal_payments", "portal_support", "portal_receipts", "adm_users", "adm_audit",
  "pwa_push", "pwa_offline", "sec_2fa",
];

const PRO_INCLUDED = [
  "fin_dashboard", "fin_clients", "fin_charges", "fin_receipts", "fin_payables", "fin_cashflow",
  "fin_dre", "fin_reconciliation", "fin_reports_advanced", "fin_export", "col_manual_charges",
  "col_dunning", "col_auto_reminders", "col_campaigns", "col_recovery", "col_negotiations",
  "col_contracts", "col_recurrence", "col_scheduling", "col_notifications", "int_mercadopago",
  "int_evolution", "int_whatsapp", "int_ai", "int_ai_delinquency", "int_ai_receipts",
  "int_ai_reports", "portal_basic", "portal_charges", "portal_payments",
  "portal_discount_requests", "portal_due_date_requests", "portal_installment_requests",
  "portal_support", "portal_contracts", "portal_receipts", "adm_users", "adm_audit", "adm_exports",
  "pwa_push", "pwa_offline", "sec_2fa",
];

const BUSINESS_INCLUDED = [
  ...PRO_INCLUDED,
  "int_public_api", "int_webhooks", "int_api_v2", "int_external", "portal_customization",
  "adm_advanced_permissions", "adm_advanced_settings",
];

const SPECIAL_KEYS = [
  "wl_logo", "wl_colors", "wl_white_label", "wl_custom_domain", "pt_program", "pt_reseller",
  "pt_sub_reseller", "pt_managed_companies", "pt_commissions", "pt_payouts", "pt_panel",
];

export const DEFAULT_PLAN_FEATURE_MATRIX: PlanFeatureMatrix = {
  configured: true,
  plans: {
    gratuito: { included: GRATUITO_INCLUDED, admin_only: [] },
    basico: { included: BASICO_INCLUDED, admin_only: [] },
    pro: { included: PRO_INCLUDED, admin_only: [] },
    business: { included: BUSINESS_INCLUDED, admin_only: SPECIAL_KEYS },
    vitalicio: { included: [...BUSINESS_INCLUDED, ...SPECIAL_KEYS], admin_only: [] },
  },
};

export function planFeatureState(
  matrix: PlanFeatureMatrix,
  planSlug: string,
  featureKey: string,
): FeatureState {
  const entry = matrix.plans[planSlug];
  if (!entry) return "blocked";
  if (entry.included.includes(featureKey)) return "included";
  if (entry.admin_only.includes(featureKey)) return "admin_only";
  return "blocked";
}

export interface PlanHighlight {
  key: string;
  text: string;
}

/** Destaques comerciais dos cartões — exibidos somente quando o recurso está habilitado na matriz. */
export const PLAN_HIGHLIGHTS: Record<string, PlanHighlight[]> = {
  gratuito: [
    { key: "fin_dashboard", text: "Dashboard financeiro básico" },
    { key: "fin_clients", text: "Cadastro de clientes" },
    { key: "col_manual_charges", text: "Cobranças manuais" },
    { key: "fin_receipts", text: "Consulta de pagamentos" },
    { key: "portal_basic", text: "Portal do Cliente básico" },
    { key: "adm_users", text: "Usuário proprietário com acesso completo" },
  ],
  basico: [
    { key: "fin_charges", text: "Gestão de cobranças" },
    { key: "fin_receipts", text: "Recebimentos e pagamentos" },
    { key: "int_mercadopago", text: "Integração de pagamento conforme configuração" },
    { key: "col_auto_reminders", text: "Lembretes básicos" },
    { key: "portal_basic", text: "Portal do Cliente" },
    { key: "fin_dashboard", text: "Relatórios financeiros básicos" },
  ],
  pro: [
    { key: "col_contracts", text: "Contratos e mensalidades recorrentes" },
    { key: "col_dunning", text: "Régua automática de cobrança" },
    { key: "col_campaigns", text: "Campanhas de cobrança" },
    { key: "fin_reconciliation", text: "Conciliação financeira" },
    { key: "col_recovery", text: "Negociação de inadimplência" },
    { key: "col_negotiations", text: "Acordos e parcelamentos" },
    { key: "fin_reports_advanced", text: "Relatórios avançados" },
    { key: "int_whatsapp", text: "Integração com WhatsApp" },
    { key: "int_ai", text: "Recursos de inteligência artificial, quando configurados" },
    { key: "col_scheduling", text: "Recursos de automação avançada" },
  ],
  business: [
    { key: "fin_cashflow", text: "Fluxo de caixa" },
    { key: "fin_dre", text: "DRE gerencial" },
    { key: "int_public_api", text: "API pública" },
    { key: "int_webhooks", text: "Webhooks" },
    { key: "int_external", text: "Integrações avançadas" },
    { key: "col_scheduling", text: "Recursos avançados de automação" },
    { key: "int_ai", text: "Inteligência artificial avançada, quando configurada" },
    { key: "portal_customization", text: "Personalização da identidade visual do portal" },
    { key: "adm_advanced_permissions", text: "Recursos avançados de administração da empresa" },
    { key: "wl_white_label", text: "White Label, quando autorizado" },
    { key: "pt_program", text: "Gestão de parceiros e revendedores, quando autorizada" },
  ],
  vitalicio: [
    { key: "fin_dashboard", text: "Pagamento único, sem mensalidade e sem renovação" },
    { key: "fin_dashboard", text: "Usuários, clientes, cobranças e mensagens ilimitados" },
    { key: "fin_dashboard", text: "Recursos financeiros conforme a matriz de funcionalidades" },
    { key: "adm_advanced_settings", text: "Recursos administrativos conforme a matriz de funcionalidades" },
    { key: "wl_white_label", text: "White Label, revenda e sub-revenda incluídos" },
    { key: "pt_program", text: "Programa de parceiros e comissões incluído" },
  ],
};

export const PLAN_NOTES: Record<string, string> = {
  gratuito: "Sem White Label, revenda, sub-revenda, IA ou API pública.",
  basico: "Sem White Label, gestão de parceiros, IA ou API pública.",
  pro: "Sem White Label, parceiros ou API pública. IA incluída até o limite mensal do plano.",
  business: "White Label, parceiros e revenda somente quando autorizados pelo administrador.",
  vitalicio: "White Label, revenda e sub-revenda incluídos, sem mensalidade e sem renovação.",
};

/** Recursos de maior apelo comercial usados para listar o que não está incluído no plano. */
export const NOTABLE_BLOCKED_KEYS = [
  "wl_white_label", "pt_reseller", "pt_sub_reseller", "pt_program", "int_public_api",
  "int_webhooks", "int_ai", "col_campaigns", "col_recovery", "fin_dre", "fin_cashflow",
  "fin_reconciliation", "col_contracts", "col_recurrence", "col_dunning", "int_whatsapp",
  "int_mercadopago", "portal_support", "fin_payables", "fin_export", "adm_advanced_permissions",
  "portal_customization",
];

export function planHighlightsFor(
  matrix: PlanFeatureMatrix,
  planSlug: string,
): { included: PlanHighlight[]; conditional: PlanHighlight[] } {
  const list = PLAN_HIGHLIGHTS[planSlug] ?? [];
  const included: PlanHighlight[] = [];
  const conditional: PlanHighlight[] = [];
  for (const item of list) {
    const state = planFeatureState(matrix, planSlug, item.key);
    if (state === "included") included.push(item);
    else if (state === "admin_only") conditional.push(item);
  }
  return { included, conditional };
}

/**
 * Etapa 34 — Resumo dos recursos não incluídos no plano.
 * Usa os rótulos do catálogo público (editáveis pelo administrador) quando disponíveis
 * e prioriza os recursos de maior apelo comercial. Retorna também o total de bloqueados
 * para o cartão indicar quantos outros recursos ficaram de fora.
 */
export function planBlockedSummary(
  matrix: PlanFeatureMatrix,
  planSlug: string,
  limit = 4,
  catalog?: PublicCatalogEntry[] | null,
): { labels: string[]; total: number } {
  const remote = catalog && catalog.length > 0 ? new Map(catalog.map((item) => [item.key, item])) : null;
  const allKeys = remote ? catalog!.map((item) => item.key) : FEATURE_CATALOG.map((f) => f.key);
  const ordered: string[] = [];
  for (const key of NOTABLE_BLOCKED_KEYS) {
    if (allKeys.includes(key)) ordered.push(key);
  }
  for (const key of allKeys) {
    if (!ordered.includes(key)) ordered.push(key);
  }
  const labels: string[] = [];
  let total = 0;
  for (const key of ordered) {
    if (planFeatureState(matrix, planSlug, key) !== "blocked") continue;
    total += 1;
    if (labels.length < limit) {
      const label =
        remote?.get(key)?.label || FEATURE_CATALOG.find((f) => f.key === key)?.label || key;
      labels.push(label);
    }
  }
  return { labels, total };
}
