import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bot,
  Building2,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  Database,
  FileText,
  FlaskConical,
  Gift,
  Globe,
  HandCoins,
  HeartHandshake,
  Kanban,
  Landmark,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  Megaphone,
  MessageSquareText,
  Package,
  Plug,
  Receipt,
  Scale,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  Target,
  Users,
  UsersRound,
  Wallet,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import type { ModuleKey } from "@/services/advanced";

/**
 * Etapa 46.5 — Configuração única da navegação lateral.
 * A organização visual não altera permissões: cada item mantém o módulo (perfil do usuário)
 * e o recurso (plano/liberação da empresa) já usados pelo servidor.
 */
export interface NavItem {
  id: string;
  label: string;
  /** Rota de destino. Pode conter query string (ex.: /administracao?section=companies). */
  to: string;
  icon: LucideIcon;
  module?: ModuleKey;
  feature?: string;
  /** Seção da Central Administrativa (somente administrador global). */
  adminSection?: string;
}

export interface NavGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  items: NavItem[];
  adminOnly?: boolean;
  partnerOnly?: boolean;
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "overview",
    label: "Visão geral",
    icon: LayoutDashboard,
    items: [
      {
        id: "dashboard",
        label: "Dashboard",
        to: "/",
        icon: LayoutDashboard,
        module: "dashboard",
        feature: "fin_dashboard",
      },
      {
        id: "executivo",
        label: "Dashboard executivo e BI",
        to: "/executivo",
        icon: BarChart3,
        module: "reports",
        feature: "fin_dashboard",
      },
    ],
  },
  {
    id: "finance",
    label: "Financeiro",
    icon: Wallet,
    items: [
      {
        id: "cobrancas",
        label: "Cobranças e PIX",
        to: "/cobrancas",
        icon: CreditCard,
        module: "charges",
        feature: "fin_charges",
      },
      {
        id: "financeiro",
        label: "Pagamentos e recebimentos",
        to: "/financeiro",
        icon: ArrowLeftRight,
        module: "finance",
        feature: "fin_receipts",
      },
      {
        id: "conciliacao",
        label: "Conciliação financeira",
        to: "/conciliacao",
        icon: Scale,
        module: "finance",
        feature: "fin_reconciliation",
      },
      {
        id: "despesas",
        label: "Contas a pagar",
        to: "/despesas",
        icon: Receipt,
        module: "finance",
        feature: "fin_payables",
      },
      {
        id: "planejamento",
        label: "Planejamento financeiro",
        to: "/planejamento",
        icon: Target,
        module: "finance",
        feature: "fin_cashflow",
      },
      {
        id: "relatorios",
        label: "Relatórios, fluxo de caixa e DRE",
        to: "/relatorios",
        icon: BarChart3,
        module: "reports",
        feature: "fin_reports_advanced",
      },
    ],
  },
  {
    id: "clients",
    label: "Clientes",
    icon: Users,
    items: [
      {
        id: "clientes",
        label: "Clientes",
        to: "/clientes",
        icon: Users,
        module: "clients",
        feature: "fin_clients",
      },
      {
        id: "contratos",
        label: "Contratos",
        to: "/contratos",
        icon: FileText,
        module: "contracts",
      },
      {
        id: "relacionamento",
        label: "CRM e relacionamento",
        to: "/relacionamento",
        icon: HeartHandshake,
        module: "clients",
        feature: "fin_clients",
      },
      {
        id: "crm",
        label: "CRM e leads",
        to: "/crm",
        icon: Kanban,
        module: "clients",
        feature: "fin_clients",
      },
      {
        id: "agenda",
        label: "Agenda e retornos",
        to: "/agenda",
        icon: CalendarDays,
        module: "clients",
        feature: "fin_clients",
      },
      {
        id: "solicitacoes-portal",
        label: "Solicitações do portal",
        to: "/solicitacoes-portal",
        icon: LifeBuoy,
        module: "charges",
        feature: "portal_support",
      },
    ],
  },
  {
    id: "collection",
    label: "Cobrança e automação",
    icon: Megaphone,
    items: [
      {
        id: "mensagens",
        label: "Régua e mensagens",
        to: "/mensagens",
        icon: MessageSquareText,
        module: "charges",
      },
      {
        id: "recuperacao",
        label: "Recuperação inteligente",
        to: "/recuperacao",
        icon: Sparkles,
        module: "charges",
        feature: "col_recovery",
      },
      {
        id: "acordos",
        label: "Acordos e negociações",
        to: "/acordos",
        icon: HandCoins,
        module: "charges",
        feature: "col_negotiations",
      },
      {
        id: "automacao",
        label: "WhatsApp e agente IA",
        to: "/automacao",
        icon: Bot,
        module: "charges",
        feature: "int_whatsapp",
      },
    ],
  },
  {
    id: "intelligence",
    label: "Inteligência",
    icon: Sparkles,
    items: [
      {
        id: "inteligencia",
        label: "Inteligência artificial",
        to: "/inteligencia",
        icon: Sparkles,
        module: "ai",
        feature: "int_ai",
      },
    ],
  },
  {
    id: "integrations",
    label: "Comunicação e integrações",
    icon: Plug,
    items: [
      {
        id: "integracoes",
        label: "Integrações",
        to: "/integracoes",
        icon: Settings,
        module: "developer",
      },
      {
        id: "desenvolvedor",
        label: "API e webhooks",
        to: "/desenvolvedor",
        icon: Webhook,
        module: "developer",
        feature: "int_public_api",
      },
      {
        id: "auditoria",
        label: "Saúde e privacidade",
        to: "/auditoria",
        icon: ShieldCheck,
        module: "reports",
        feature: "adm_audit",
      },
    ],
  },
  {
    id: "company",
    label: "Gestão da empresa",
    icon: Building2,
    items: [
      {
        id: "equipe",
        label: "Equipe e permissões",
        to: "/equipe",
        icon: UsersRound,
        module: "team",
        feature: "adm_users",
      },
      { id: "assinatura", label: "Minha assinatura", to: "/assinatura", icon: CreditCard },
      { id: "comercial", label: "Central comercial", to: "/comercial", icon: Gift },
      {
        id: "atividades",
        label: "Histórico de atividades",
        to: "/atividades",
        icon: Activity,
        module: "reports",
        feature: "adm_audit",
      },
      { id: "sugestoes", label: "Ajuda e suporte", to: "/sugestoes", icon: LifeBuoy },
      { id: "seguranca", label: "Segurança e privacidade", to: "/seguranca", icon: ShieldCheck },
    ],
  },
  {
    id: "partner",
    label: "Parceiros",
    icon: Store,
    partnerOnly: true,
    items: [
      {
        id: "parceiro",
        label: "Painel do parceiro",
        to: "/parceiro?tab=portfolio",
        icon: Building2,
      },
      {
        id: "parceiro-wallet",
        label: "Comissões e repasses",
        to: "/parceiro?tab=wallet",
        icon: Wallet,
      },
      {
        id: "parceiro-hierarchy",
        label: "Sub-revendedores",
        to: "/parceiro?tab=hierarchy",
        icon: UsersRound,
      },
      {
        id: "parceiro-branding",
        label: "White label e domínios",
        to: "/parceiro?tab=branding",
        icon: Globe,
      },
      {
        id: "parceiro-offers",
        label: "Ofertas de revenda",
        to: "/parceiro?tab=offers",
        icon: Package,
      },
      {
        id: "parceiro-modules",
        label: "Módulos e licença",
        to: "/parceiro?tab=modules",
        icon: Layers,
      },
    ],
  },
  {
    id: "admin",
    label: "Administração da plataforma",
    icon: ShieldCheck,
    adminOnly: true,
    items: [
      {
        id: "admin-overview",
        label: "Visão geral da plataforma",
        to: "/administracao?section=overview",
        icon: LayoutDashboard,
        adminSection: "overview",
      },
      {
        id: "admin-users",
        label: "Usuários e planos",
        to: "/administracao?section=users",
        icon: Users,
        adminSection: "users",
      },
      {
        id: "admin-companies",
        label: "Empresas",
        to: "/administracao?section=companies",
        icon: Building2,
        adminSection: "companies",
      },
      {
        id: "admin-subscriptions",
        label: "Assinaturas e planos",
        to: "/administracao?section=subscriptions",
        icon: CreditCard,
        adminSection: "subscriptions",
      },
      {
        id: "admin-features",
        label: "Planos e funcionalidades",
        to: "/administracao?section=plans",
        icon: ShieldCheck,
        adminSection: "plans",
      },
      {
        id: "admin-partners",
        label: "Parceiros",
        to: "/administracao?section=partners",
        icon: Store,
        adminSection: "partners",
      },
      {
        id: "admin-campaigns",
        label: "Campanhas e indicações",
        to: "/administracao?section=campaigns",
        icon: Gift,
        adminSection: "campaigns",
      },
      {
        id: "admin-finance",
        label: "Financeiro da plataforma",
        to: "/administracao?section=finance",
        icon: Landmark,
        adminSection: "finance",
      },
      {
        id: "admin-messages",
        label: "Mensagens de envio",
        to: "/administracao?section=messages",
        icon: MessageSquareText,
        adminSection: "messages",
      },
      {
        id: "admin-whitelabel",
        label: "White label",
        to: "/administracao?section=whitelabel",
        icon: Globe,
        adminSection: "whitelabel",
      },
      {
        id: "admin-wlmodules",
        label: "Licenças White Label",
        to: "/administracao?section=wlmodules",
        icon: Layers,
        adminSection: "wlmodules",
      },
      {
        id: "admin-wllicensing",
        label: "Catálogo, planos e licenças WL",
        to: "/administracao?section=wllicensing",
        icon: Layers,
        adminSection: "wllicensing",
      },
      {
        id: "admin-health",
        label: "Saúde e operações",
        to: "/administracao?section=health",
        icon: Activity,
        adminSection: "health",
      },
      {
        id: "admin-backup",
        label: "Backup e recuperação",
        to: "/administracao?section=backup",
        icon: Database,
        adminSection: "backup",
      },
      {
        id: "admin-validation",
        label: "Validação de produção",
        to: "/administracao?section=validation",
        icon: ClipboardCheck,
        adminSection: "validation",
      },
      {
        id: "admin-functional",
        label: "Testes funcionais",
        to: "/administracao?section=functional",
        icon: FlaskConical,
        adminSection: "functional",
      },
      {
        id: "admin-access",
        label: "Privacidade e acessos",
        to: "/administracao?section=access",
        icon: Lock,
        adminSection: "access",
      },
      {
        id: "admin-audit",
        label: "Auditoria",
        to: "/administracao?section=audit",
        icon: ScrollText,
        adminSection: "audit",
      },
    ],
  },
];

/**
 * Etapa 67 — Navegação por perfil de acesso.
 *  admin   → administrador principal da plataforma (acesso completo, organizado por grupos).
 *  partner → proprietário White Label (navegação administrativa enxuta, sem configurações globais).
 *  client  → cliente final / usuário (barra lateral simplificada, orientada a tarefas).
 * A ocultação visual não é controle de acesso: o servidor continua validando permissões e RLS.
 */
export type NavProfile = "admin" | "partner" | "client";

export const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    id: "admin-overview",
    label: "Visão geral",
    icon: LayoutDashboard,
    adminOnly: true,
    items: [
      { id: "admin-dashboard", label: "Dashboard", to: "/", icon: LayoutDashboard },
      {
        id: "admin-platform-overview",
        label: "Indicadores da plataforma",
        to: "/administracao?section=overview",
        icon: BarChart3,
        adminSection: "overview",
      },
    ],
  },
  {
    id: "admin-commercial",
    label: "Comercial",
    icon: Store,
    adminOnly: true,
    items: [
      {
        id: "admin-plans",
        label: "Planos",
        to: "/administracao?section=subscriptions",
        icon: CreditCard,
        adminSection: "subscriptions",
      },
      {
        id: "admin-wl-licenses",
        label: "Licenças White Label",
        to: "/administracao?section=wlmodules",
        icon: Layers,
        adminSection: "wlmodules",
      },
      {
        id: "admin-wl-catalog",
        label: "Catálogo e planos WL",
        to: "/administracao?section=wllicensing",
        icon: Package,
        adminSection: "wllicensing",
      },
      {
        id: "admin-wl-buyers",
        label: "Compradores White Label",
        to: "/administracao?section=partners",
        icon: Store,
        adminSection: "partners",
      },
      {
        id: "admin-subscriptions",
        label: "Assinaturas",
        to: "/administracao?section=finance",
        icon: Receipt,
        adminSection: "finance",
      },
    ],
  },
  {
    id: "admin-operation",
    label: "Operação",
    icon: Building2,
    adminOnly: true,
    items: [
      {
        id: "admin-companies",
        label: "Empresas",
        to: "/administracao?section=companies",
        icon: Building2,
        adminSection: "companies",
      },
      {
        id: "admin-users",
        label: "Usuários e planos",
        to: "/administracao?section=users",
        icon: Users,
        adminSection: "users",
      },
      {
        id: "admin-modules",
        label: "Módulos",
        to: "/administracao?section=whitelabel",
        icon: Package,
        adminSection: "whitelabel",
      },
      { id: "admin-charges", label: "Cobranças", to: "/cobrancas", icon: CreditCard },
      { id: "admin-finance", label: "Financeiro", to: "/financeiro", icon: Wallet },
    ],
  },
  {
    id: "admin-integrations",
    label: "Integrações",
    icon: Plug,
    adminOnly: true,
    items: [
      {
        id: "admin-evolution",
        label: "Evolution API",
        to: "/administracao/integracoes/evolution",
        icon: Plug,
      },
      { id: "admin-whatsapp", label: "WhatsApp", to: "/automacao", icon: Bot },
      { id: "admin-mercadopago", label: "Mercado Pago", to: "/integracoes", icon: CreditCard },
      { id: "admin-openfinance", label: "Open Finance", to: "/integracoes", icon: Landmark },
      { id: "admin-erp", label: "ERP", to: "/integracoes", icon: Database },
      { id: "admin-fiscal", label: "Fiscal", to: "/integracoes", icon: Receipt },
      { id: "admin-ai", label: "Inteligência artificial", to: "/inteligencia", icon: Sparkles },
      { id: "admin-apis", label: "APIs e webhooks", to: "/desenvolvedor", icon: Webhook },
    ],
  },
  {
    id: "admin-intelligence",
    label: "Inteligência",
    icon: Sparkles,
    adminOnly: true,
    items: [
      { id: "admin-fin-intel", label: "Inteligência financeira", to: "/inteligencia", icon: Sparkles },
      { id: "admin-command", label: "Centro de comando", to: "/executivo", icon: LayoutDashboard },
      { id: "admin-smart-collection", label: "Cobrança inteligente", to: "/recuperacao", icon: Megaphone },
      {
        id: "admin-audit",
        label: "Auditoria",
        to: "/administracao?section=audit",
        icon: ScrollText,
        adminSection: "audit",
      },
      { id: "admin-reports", label: "Relatórios", to: "/relatorios", icon: BarChart3 },
    ],
  },
  {
    id: "admin-system",
    label: "Sistema",
    icon: Settings,
    adminOnly: true,
    items: [
      {
        id: "admin-global-settings",
        label: "Configurações globais",
        to: "/administracao?section=whitelabel",
        icon: Settings,
        adminSection: "whitelabel",
      },
      {
        id: "admin-security",
        label: "Segurança",
        to: "/administracao?section=access",
        icon: Lock,
        adminSection: "access",
      },
      {
        id: "admin-logs",
        label: "Logs",
        to: "/administracao?section=audit",
        icon: ScrollText,
        adminSection: "audit",
      },
      {
        id: "admin-admin-audit",
        label: "Auditoria administrativa",
        to: "/administracao?section=audit",
        icon: ShieldCheck,
        adminSection: "audit",
      },
      {
        id: "admin-health",
        label: "Saúde e operações",
        to: "/administracao?section=health",
        icon: Activity,
        adminSection: "health",
      },
      {
        id: "admin-backup",
        label: "Backup e recuperação",
        to: "/administracao?section=backup",
        icon: Database,
        adminSection: "backup",
      },
      {
        id: "admin-validation",
        label: "Validação de produção",
        to: "/administracao?section=validation",
        icon: ClipboardCheck,
        adminSection: "validation",
      },
      {
        id: "admin-functional",
        label: "Testes funcionais",
        to: "/administracao?section=functional",
        icon: FlaskConical,
        adminSection: "functional",
      },
      {
        id: "admin-campaigns",
        label: "Campanhas e indicações",
        to: "/administracao?section=campaigns",
        icon: Gift,
        adminSection: "campaigns",
      },
      {
        id: "admin-messages",
        label: "Mensagens de envio",
        to: "/administracao?section=messages",
        icon: MessageSquareText,
        adminSection: "messages",
      },
    ],
  },
];

export const PARTNER_NAV_GROUPS: NavGroup[] = [
  {
    id: "partner-overview",
    label: "Visão geral",
    icon: LayoutDashboard,
    partnerOnly: true,
    items: [
      { id: "partner-dashboard", label: "Dashboard", to: "/", icon: LayoutDashboard, feature: "fin_dashboard" },
      { id: "partner-indicators", label: "Indicadores", to: "/executivo", icon: BarChart3, feature: "fin_dashboard" },
    ],
  },
  {
    id: "partner-management",
    label: "Gestão",
    icon: Building2,
    partnerOnly: true,
    items: [
      { id: "partner-companies", label: "Empresas", to: "/parceiro?tab=portfolio", icon: Building2, feature: "pt_managed_companies" },
      { id: "partner-users", label: "Usuários", to: "/equipe", icon: Users, feature: "adm_users" },
      { id: "partner-clients", label: "Clientes", to: "/clientes", icon: UsersRound, feature: "fin_clients" },
      { id: "partner-teams", label: "Equipes", to: "/equipe", icon: UsersRound, feature: "adm_users" },
    ],
  },
  {
    id: "partner-finance",
    label: "Financeiro",
    icon: Wallet,
    partnerOnly: true,
    items: [
      { id: "partner-charges", label: "Cobranças", to: "/cobrancas", icon: CreditCard, feature: "fin_charges" },
      { id: "partner-receipts", label: "Recebimentos", to: "/financeiro", icon: ArrowLeftRight, feature: "fin_receipts" },
      { id: "partner-payables", label: "Contas a pagar", to: "/despesas", icon: Receipt, feature: "fin_payables" },
      { id: "partner-receivables", label: "Contas a receber", to: "/financeiro", icon: HandCoins, feature: "fin_receipts" },
      { id: "partner-reconciliation", label: "Conciliação", to: "/conciliacao", icon: Scale, feature: "fin_reconciliation" },
    ],
  },
  {
    id: "partner-intelligence",
    label: "Inteligência",
    icon: Sparkles,
    partnerOnly: true,
    items: [
      { id: "partner-cashflow", label: "Fluxo de caixa", to: "/relatorios", icon: BarChart3, feature: "fin_cashflow" },
      { id: "partner-smart-collection", label: "Cobrança inteligente", to: "/recuperacao", icon: Megaphone, feature: "col_recovery" },
      { id: "partner-kpis", label: "Indicadores", to: "/executivo", icon: Target, feature: "fin_dashboard" },
      { id: "partner-reports", label: "Relatórios", to: "/relatorios", icon: FileText, feature: "fin_reports_advanced" },
    ],
  },
  {
    id: "partner-communication",
    label: "Comunicação",
    icon: MessageSquareText,
    partnerOnly: true,
    items: [
      { id: "partner-whatsapp", label: "WhatsApp", to: "/parceiro?tab=evolution", icon: Bot, feature: "int_whatsapp" },
      { id: "partner-notifications", label: "Notificações", to: "/mensagens", icon: MessageSquareText, feature: "col_notifications" },
    ],
  },
  {
    id: "partner-settings",
    label: "Configurações",
    icon: Settings,
    partnerOnly: true,
    items: [
      { id: "partner-brand", label: "Minha marca", to: "/parceiro?tab=branding", icon: Globe, feature: "wl_white_label" },
      { id: "partner-domain", label: "Meu domínio", to: "/parceiro?tab=branding", icon: Globe, feature: "wl_custom_domain" },
      { id: "partner-integrations", label: "Integrações permitidas", to: "/integracoes", icon: Plug, feature: "int_external" },
      { id: "partner-permissions", label: "Permissões", to: "/equipe", icon: ShieldCheck, feature: "adm_users" },
      { id: "partner-plan", label: "Plano e utilização", to: "/parceiro?tab=modules", icon: Layers, feature: "pt_panel" },
      { id: "partner-wallet", label: "Comissões e repasses", to: "/parceiro?tab=wallet", icon: Wallet, feature: "pt_payouts" },
      { id: "partner-offers", label: "Ofertas de revenda", to: "/parceiro?tab=offers", icon: Package, feature: "pt_reseller" },
      { id: "partner-hierarchy", label: "Sub-revendedores", to: "/parceiro?tab=hierarchy", icon: UsersRound, feature: "pt_sub_reseller" },
    ],
  },
];

export const CLIENT_NAV_GROUPS: NavGroup[] = [
  {
    id: "client-overview",
    label: "Visão geral",
    icon: LayoutDashboard,
    items: [
      { id: "client-home", label: "Início", to: "/", icon: LayoutDashboard, module: "dashboard", feature: "fin_dashboard" },
    ],
  },
  {
    id: "client-finance",
    label: "Financeiro",
    icon: Wallet,
    items: [
      { id: "client-charges", label: "Minhas cobranças", to: "/cobrancas", icon: CreditCard, module: "charges", feature: "fin_charges" },
      { id: "client-receipts", label: "Recebimentos", to: "/financeiro", icon: ArrowLeftRight, module: "finance", feature: "fin_receipts" },
      { id: "client-payables", label: "Contas a pagar", to: "/despesas", icon: Receipt, module: "finance", feature: "fin_payables" },
      { id: "client-receivables", label: "Contas a receber", to: "/financeiro", icon: HandCoins, module: "finance", feature: "fin_receipts" },
      { id: "client-movements", label: "Movimentações", to: "/financeiro", icon: Wallet, module: "finance", feature: "fin_receipts" },
      { id: "client-reconciliation", label: "Conciliação", to: "/conciliacao", icon: Scale, module: "finance", feature: "fin_reconciliation" },
    ],
  },
  {
    id: "client-reports",
    label: "Relatórios",
    icon: BarChart3,
    items: [
      { id: "client-summary", label: "Resumo financeiro", to: "/relatorios", icon: BarChart3, module: "reports", feature: "fin_reports_advanced" },
      { id: "client-authorized-reports", label: "Relatórios autorizados", to: "/relatorios", icon: FileText, module: "reports", feature: "fin_reports_advanced" },
      { id: "client-planning", label: "Planejamento financeiro", to: "/planejamento", icon: Target, module: "finance", feature: "fin_cashflow" },
    ],
  },
  {
    id: "client-communication",
    label: "Comunicação",
    icon: MessageSquareText,
    items: [
      { id: "client-notifications", label: "Notificações", to: "/mensagens", icon: MessageSquareText, module: "charges" },
      { id: "client-whatsapp", label: "WhatsApp", to: "/automacao", icon: Bot, module: "charges", feature: "int_whatsapp" },
    ],
  },
  {
    id: "client-account",
    label: "Minha conta",
    icon: Users,
    items: [
      { id: "client-profile", label: "Meu perfil", to: "/assinatura", icon: Users },
      { id: "client-security", label: "Segurança", to: "/auditoria", icon: Lock, module: "reports", feature: "adm_audit" },
      { id: "client-team", label: "Equipe e permissões", to: "/equipe", icon: UsersRound, module: "team", feature: "adm_users" },
    ],
  },
  {
    id: "client-more",
    label: "Mais módulos",
    icon: Package,
    items: [
      { id: "client-clients", label: "Clientes", to: "/clientes", icon: Users, module: "clients", feature: "fin_clients" },
      { id: "client-contracts", label: "Contratos", to: "/contratos", icon: FileText, module: "contracts" },
      { id: "client-relationship", label: "CRM e relacionamento", to: "/relacionamento", icon: HeartHandshake, module: "clients", feature: "fin_clients" },
      { id: "client-crm", label: "CRM e leads", to: "/crm", icon: Kanban, module: "clients", feature: "fin_clients" },
      { id: "client-agenda", label: "Agenda e retornos", to: "/agenda", icon: CalendarDays, module: "clients", feature: "fin_clients" },
      { id: "client-recovery", label: "Recuperação inteligente", to: "/recuperacao", icon: Sparkles, module: "charges", feature: "col_recovery" },
      { id: "client-agreements", label: "Acordos e negociações", to: "/acordos", icon: HandCoins, module: "charges", feature: "col_negotiations" },
      { id: "client-ai", label: "Inteligência artificial", to: "/inteligencia", icon: Sparkles, module: "ai", feature: "int_ai" },
      { id: "client-integrations", label: "Integrações", to: "/integracoes", icon: Settings, module: "developer" },
      { id: "client-developer", label: "API e webhooks", to: "/desenvolvedor", icon: Webhook, module: "developer", feature: "int_public_api" },
      { id: "client-portal-requests", label: "Solicitações do portal", to: "/solicitacoes-portal", icon: LifeBuoy, module: "charges", feature: "portal_support" },
      { id: "client-activity", label: "Histórico de atividades", to: "/atividades", icon: Activity, module: "reports", feature: "adm_audit" },
      { id: "client-commercial", label: "Central comercial", to: "/comercial", icon: Gift },
      { id: "client-support", label: "Ajuda e suporte", to: "/sugestoes", icon: LifeBuoy },
      { id: "client-security", label: "Segurança e privacidade", to: "/seguranca", icon: ShieldCheck },
    ],
  },
];

export function navGroupsForProfile(profile: NavProfile): NavGroup[] {
  if (profile === "admin") return ADMIN_NAV_GROUPS;
  if (profile === "partner") return PARTNER_NAV_GROUPS;
  return CLIENT_NAV_GROUPS;
}

export const PAGE_TITLES: Record<string, string> = {
  "/": "Visão Geral",
  "/cobrancas": "Cobranças & PIX Automático",
  "/clientes": "Gestão de Clientes",
  "/contratos": "Contratos e Serviços",
  "/mensagens": "Mensagens e Régua de Cobrança",
  "/sugestoes": "Sugestões e Atendimento",
  "/seguranca": "Segurança e Privacidade",
  "/auditoria": "Observabilidade e Privacidade",
  "/atividades": "Histórico de Atividades",
  "/parceiro": "Painel do Parceiro",
  "/financeiro": "Financeiro · Entradas e Saídas",
  "/conciliacao": "Conciliação Financeira",
  "/acordos": "Recuperação de Inadimplência",
  "/solicitacoes-portal": "Solicitações do Portal do Cliente",
  "/recuperacao": "Automação Inteligente e Recuperação Financeira",
  "/despesas": "Contas a Pagar",
  "/relatorios": "Relatórios, Fluxo de Caixa e DRE Gerencial",
  "/inteligencia": "Inteligência Artificial Consultiva",
  "/equipe": "Equipe e Permissões",
  "/desenvolvedor": "API e Webhooks",
  "/comercial": "Central Comercial",
  "/convite": "Convite de Equipe",
  "/crm": "CRM & Gestão de Leads",
  "/agenda": "Agenda & Retornos",
  "/automacao": "Automação WhatsApp & Agente IA",
  "/integracoes": "Integrações & Configurações",
  "/assinatura": "Minha Assinatura",
  "/administracao": "Administração",
  "/administracao/": "Administração",
  "/administracao/integracoes/evolution": "Administração · Evolution API",
};

/** Normaliza texto para busca (sem acentos, minúsculo). */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function parseSearch(search: string): URLSearchParams {
  return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
}

/** Retorna o grupo que contém o item ativo da rota atual. */
export function findActiveGroupId(groups: NavGroup[], pathname: string, search: string): string | null {
  for (const group of groups) {
    if (group.items.some((item) => isItemActive(item, pathname, search))) return group.id;
  }
  return null;
}

/** Verifica se o item corresponde à rota atual (incluindo query string, quando houver). */
export function isItemActive(item: NavItem, pathname: string, search: string): boolean {
  const params = parseSearch(search);
  if (item.adminSection) {
    if (pathname !== "/administracao" && pathname !== "/administracao/") return false;
    const section = params.get("section") ?? "overview";
    return section === item.adminSection;
  }
  const [rawPath, rawQuery] = item.to.split("?");
  const base = rawPath || "/";
  const pathOk =
    base === "/" ? pathname === "/" : pathname === base || pathname.startsWith(`${base}/`);
  if (!pathOk) return false;
  if (!rawQuery) return true;
  const expected = new URLSearchParams(rawQuery);
  for (const [key, value] of expected.entries()) {
    const actual = params.get(key) ?? (key === "tab" && base === "/parceiro" ? "portfolio" : "");
    if (actual !== value) return false;
  }
  return true;
}
