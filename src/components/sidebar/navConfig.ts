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
        label: "Recursos e permissões",
        to: "/administracao?section=features",
        icon: ShieldCheck,
        adminSection: "features",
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

export const PAGE_TITLES: Record<string, string> = {
  "/": "Visão Geral",
  "/cobrancas": "Cobranças & PIX Automático",
  "/clientes": "Gestão de Clientes",
  "/contratos": "Contratos e Serviços",
  "/mensagens": "Mensagens e Régua de Cobrança",
  "/sugestoes": "Sugestões e Atendimento",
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
