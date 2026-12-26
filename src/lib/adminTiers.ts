/**
 * Etapa 77 — Diferença de acesso entre planos na Administração da plataforma.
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

export const FULL_ACCESS_REQUIRED_MESSAGE =
  "Recurso exclusivo de contas com licença White Label ativa. Faça upgrade para o White Label para liberar todas as configurações da plataforma.";
