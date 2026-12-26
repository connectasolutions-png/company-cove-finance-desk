/**
 * Etapa 77/78 — Diferença de acesso entre planos na Administração da plataforma.
 *  - "full"  (White Label ativo ou administrador global): acesso a TODAS as configurações.
 *  - "basic" (demais contas administrativas): acesso somente à configuração básica da plataforma.
 * Regras puras compartilhadas entre servidor e interface. A ocultação visual não é controle de
 * acesso: o servidor valida o nível em cada requisição.
 */
export type AdminTier = "full" | "basic" | "none";

/** Seções da Central Administrativa liberadas no acesso básico (configuração da plataforma). */
export const BASIC_ADMIN_SECTIONS: string[] = [
  "overview",
  "settings",
  "integrations",
  "support",
  "audit",
  "access",
  "health",
  "diagnostics",
];

/** Seções exclusivas de contas com White Label ativo (acesso completo). */
export const FULL_ONLY_SECTIONS: string[] = [
  "users",
  "companies",
  "plans",
  "subscriptions",
  "payments",
  "finance",
  "usage",
  "ai",
  "commercial",
  "campaigns",
  "messages",
  "partners",
  "whitelabel",
  "wlmodules",
  "wllicensing",
  "opshub",
  "launch",
  "finalaudit",
  "readiness",
  "validation",
  "functional",
  "backup",
  "seo",
  "ops",
];

/** Ações da API administrativa liberadas no acesso básico. */
export const BASIC_ADMIN_ACTIONS: string[] = [
  "access",
  "overview",
  "settings",
  "companies",
  "audit",
  "support",
  "support-reply",
  "usage",
  "evolution",
  "verify",
  "status",
  "disconnect",
  "qr",
  "configure_webhook",
  "central-diagnostics",
  "central-diagnostics-history",
  "ops",
  "ops-alert",
];

export const ADMIN_TIER_LABEL: Record<AdminTier, string> = {
  full: "White Label · acesso completo",
  basic: "Acesso básico · configuração da plataforma",
  none: "Sem acesso administrativo",
};

export const ADMIN_TIER_SHORT: Record<AdminTier, string> = {
  full: "Acesso completo",
  basic: "Acesso básico",
  none: "Sem acesso",
};

export const ADMIN_TIER_DESCRIPTION: Record<AdminTier, string> = {
  full: "Conta com licença White Label ativa ou administrador global: libera usuários, planos, assinaturas, parceiros, campanhas, White Label, backup, publicação e todas as configurações da plataforma.",
  basic:
    "Conta sem licença White Label ativa: libera apenas a configuração básica da plataforma (visão geral, configurações gerais, integrações, suporte, auditoria, acessos, saúde e diagnóstico).",
  none: "Conta sem vínculo administrativo com a plataforma.",
};

/** O que cada nível libera, em linguagem para a interface. */
export const ADMIN_TIER_CAPABILITIES: Record<AdminTier, string[]> = {
  full: [
    "Todas as seções da Central Administrativa",
    "Usuários, empresas, planos e assinaturas",
    "Financeiro da plataforma e pagamentos",
    "Parceiros, revenda, campanhas e recompensas",
    "White Label, domínios e licenciamento",
    "Backup, publicação, SEO e auditoria final",
  ],
  basic: [
    "Visão geral e configurações gerais",
    "Integrações e conexão do WhatsApp institucional",
    "Suporte, acessos e auditoria",
    "Saúde da plataforma e diagnóstico",
  ],
  none: [],
};

export function canAccessAdminSection(tier: AdminTier, section: string): boolean {
  if (tier === "full") return true;
  if (tier === "basic") return BASIC_ADMIN_SECTIONS.includes(section);
  return false;
}

export function canRunAdminAction(tier: AdminTier, action: string): boolean {
  if (tier === "full") return true;
  if (tier === "basic") return BASIC_ADMIN_ACTIONS.includes(action);
  return false;
}

/** Seções que o nível atual não pode abrir (usado para explicar o upgrade). */
export function lockedSectionsFor(tier: AdminTier): string[] {
  if (tier === "full") return [];
  return FULL_ONLY_SECTIONS.filter((section) => !canAccessAdminSection(tier, section));
}

export const FULL_ACCESS_REQUIRED_MESSAGE =
  "Recurso exclusivo de contas com licença White Label ativa. Faça upgrade para o White Label para liberar todas as configurações da plataforma.";
