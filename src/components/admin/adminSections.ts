import {
  Activity,
  Building2,
  Users,
  ShieldCheck,
  Plug,
  Settings,
  CreditCard,
  Gauge,
  LifeBuoy,
  Gift,
  MessageSquareText,
  Layers,
  Rocket,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export interface AdminSectionDef {
  key: string;
  label: string;
  hint: string;
  icon: LucideIcon;
}

export interface AdminGroupDef {
  key: string;
  label: string;
  icon: LucideIcon;
  sections: AdminSectionDef[];
}

export const ADMIN_GROUPS: AdminGroupDef[] = [
  {
    key: "visao",
    label: "Visão geral",
    icon: Gauge,
    sections: [
      { key: "overview", label: "Dashboard global", hint: "Empresas, receita e parceiros", icon: Activity },
      { key: "finance", label: "Financeiro da plataforma", hint: "Receita das assinaturas", icon: Gauge },
      { key: "usage", label: "Utilização dos limites", hint: "Consumo por empresa", icon: Gauge },
      { key: "ai", label: "Consumo de IA", hint: "Uso de inteligência artificial", icon: Activity },
    ],
  },
  {
    key: "clientes",
    label: "Clientes e planos",
    icon: Users,
    sections: [
      { key: "users", label: "Usuários e planos", hint: "Cadastrar pessoas e definir plano", icon: Users },
      { key: "companies", label: "Empresas", hint: "Situação e detalhes das empresas", icon: Building2 },
      { key: "plans", label: "Planos e funcionalidades", hint: "Preços, limites e recursos", icon: Layers },
      { key: "subscriptions", label: "Assinaturas", hint: "Plano, renovação e inadimplência", icon: CreditCard },
      { key: "payments", label: "Pagamentos das assinaturas", hint: "Histórico de cobranças", icon: CreditCard },
    ],
  },
  {
    key: "comercial",
    label: "Comercial e parceiros",
    icon: Gift,
    sections: [
      { key: "commercial", label: "Comercial, cupons e indicações", hint: "Descontos e programa de indicação", icon: Gift },
      { key: "campaigns", label: "Campanhas e recompensas", hint: "Campanhas promocionais", icon: Gift },
      { key: "messages", label: "Mensagens de envio", hint: "Modelos de e-mail e WhatsApp", icon: MessageSquareText },
      { key: "partners", label: "Parceiros e revendedores", hint: "Carteira, comissões e repasses", icon: Building2 },
    ],
  },
  {
    key: "whitelabel",
    label: "White Label",
    icon: Layers,
    sections: [
      { key: "whitelabel", label: "White label e domínios", hint: "Marca própria e domínios", icon: Building2 },
      { key: "wlmodules", label: "Licenças e módulos", hint: "Gestão de módulos White Label", icon: ShieldCheck },
      { key: "wllicensing", label: "Catálogo e planos WL", hint: "Planos e licenças White Label", icon: Layers },
    ],
  },
  {
    key: "operacao",
    label: "Operação e suporte",
    icon: LifeBuoy,
    sections: [
      { key: "support", label: "Sugestões e atendimento", hint: "Solicitações das empresas", icon: LifeBuoy },
      { key: "opshub", label: "Operações e suporte", hint: "Central de operações", icon: LifeBuoy },
      { key: "health", label: "Saúde das integrações", hint: "Status de conexões e serviços", icon: ShieldCheck },
      { key: "backup", label: "Backup e recuperação", hint: "Integridade e restauração", icon: ShieldCheck },
      { key: "ops", label: "Observabilidade e alertas", hint: "Monitoramento da plataforma", icon: Activity },
    ],
  },
  {
    key: "publicacao",
    label: "Publicação e qualidade",
    icon: Rocket,
    sections: [
      { key: "launch", label: "Prontidão para publicação", hint: "Checklist de go-live", icon: Rocket },
      { key: "finalaudit", label: "Auditoria final", hint: "Consolidação de todas as evidências", icon: ShieldCheck },
      { key: "readiness", label: "Homologação final", hint: "Evidências de produção", icon: ShieldCheck },
      { key: "validation", label: "Validação de produção", hint: "Verificações automáticas", icon: ShieldCheck },
      { key: "functional", label: "Testes funcionais", hint: "Testes controlados", icon: ShieldCheck },
      { key: "diagnostics", label: "Diagnóstico da versão", hint: "Versão publicada", icon: Activity },
      { key: "seo", label: "SEO e aquisição orgânica", hint: "Indexação e conteúdo", icon: Activity },
    ],
  },
  {
    key: "sistema",
    label: "Sistema",
    icon: Wrench,
    sections: [
      { key: "integrations", label: "Integrações", hint: "Evolution API e conectores", icon: Plug },
      { key: "settings", label: "Configurações gerais", hint: "Suporte e avisos da plataforma", icon: Settings },
      { key: "audit", label: "Histórico administrativo", hint: "Ações registradas", icon: ShieldCheck },
      { key: "access", label: "Acessos a dados de clientes", hint: "Consultas justificadas", icon: ShieldCheck },
    ],
  },
];

export const ALL_ADMIN_SECTIONS: AdminSectionDef[] = ADMIN_GROUPS.flatMap((g) => g.sections);

export function findAdminSection(key: string): AdminSectionDef | undefined {
  return ALL_ADMIN_SECTIONS.find((s) => s.key === key);
}
