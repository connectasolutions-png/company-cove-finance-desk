export type PlanBillingType = "trial" | "monthly" | "lifetime";

export interface OfficialPlan {
  slug: string;
  name: string;
  priceCents: number;
  priceLabel: string;
  periodLabel: string;
  billingType: PlanBillingType;
  trialDays: number;
  memberLimit: number | null;
  clientLimit: number | null;
  chargeLimit: number | null;
  messageLimit: number | null;
  /** Etapa 67 — instâncias WhatsApp incluídas (null = ilimitado). */
  whatsappInstances?: number | null;
  /** Etapa 67 — permite configurar Evolution API própria do comprador. */
  allowOwnEvolution?: boolean;
  /** Etapa 78 — diferenças comerciais explícitas entre os planos. */
  aiLimitMonth?: number;
  allowWhiteLabel?: boolean;
  allowCustomDomain?: boolean;
  /** Frase curta de posicionamento exibida no topo do cartão. */
  tagline?: string;
  /** Para quem o plano é indicado. */
  audience?: string;
  /** Selo curto exibido no cartão (ex.: "Mais vendido"). */
  badge?: string;
  /** Plano imediatamente inferior cujos recursos estão incluídos. */
  inheritsFrom?: string;
  isUnlimited: boolean;
  description: string;
  features: string[];
  ctaLabel: string;
}

export const OFFICIAL_PLANS: OfficialPlan[] = [
  {
    slug: "gratuito",
    name: "Gratuito",
    priceCents: 0,
    priceLabel: "R$ 0,00",
    periodLabel: "Trial de 7 dias",
    billingType: "trial",
    trialDays: 7,
    memberLimit: 1,
    clientLimit: 10,
    chargeLimit: 50,
    messageLimit: 100,
    whatsappInstances: 1,
    allowOwnEvolution: false,
    aiLimitMonth: 0,
    allowWhiteLabel: false,
    allowCustomDomain: false,
    tagline: "Conheça a plataforma sem cartão",
    audience: "Para testar a emissão de cobranças PIX e o painel financeiro antes de assinar.",
    badge: "Teste grátis",
    isUnlimited: false,
    description:
      "Teste gratuito de 7 dias para conhecer o Connect Finance com até 10 clientes, 50 cobranças e 100 mensagens.",
    features: [
      "7 dias de teste gratuito, sem cartão",
      "Até 10 clientes",
      "50 cobranças",
      "100 mensagens",
      "1 usuário (proprietário)",
      "Portal do Cliente básico",
    ],
    ctaLabel: "Começar teste grátis",
  },
  {
    slug: "basico",
    name: "Básico",
    priceCents: 2990,
    priceLabel: "R$ 29,90",
    periodLabel: "Mensal",
    billingType: "monthly",
    trialDays: 0,
    memberLimit: 1,
    clientLimit: 100,
    chargeLimit: 100,
    messageLimit: 300,
    whatsappInstances: 1,
    allowOwnEvolution: false,
    aiLimitMonth: 0,
    allowWhiteLabel: false,
    allowCustomDomain: false,
    tagline: "Organize a cobrança do dia a dia",
    audience: "Para autônomos e pequenos negócios que estão saindo da planilha.",
    isUnlimited: false,
    description:
      "Para quem está organizando a cobrança e o financeiro da empresa, com PIX, régua de lembretes e portal do cliente.",
    features: [
      "Até 100 clientes",
      "100 cobranças por mês",
      "300 mensagens por mês",
      "1 usuário",
      "Cobranças PIX com Mercado Pago",
      "Financeiro, CRM e agenda",
      "Régua de cobrança e contratos recorrentes",
    ],
    ctaLabel: "Contratar Básico",
  },
  {
    slug: "pro",
    name: "Pro",
    priceCents: 3990,
    priceLabel: "R$ 39,90",
    periodLabel: "Mensal",
    billingType: "monthly",
    trialDays: 0,
    memberLimit: 2,
    clientLimit: 300,
    chargeLimit: 500,
    messageLimit: 1500,
    whatsappInstances: 2,
    allowOwnEvolution: true,
    aiLimitMonth: 500,
    allowWhiteLabel: false,
    allowCustomDomain: false,
    tagline: "Automação no WhatsApp e IA",
    audience: "Para operações em crescimento que já cobram por WhatsApp e querem automatizar.",
    badge: "Mais vendido",
    inheritsFrom: "basico",
    isUnlimited: false,
    description:
      "Para operações em crescimento que já usam automação no WhatsApp, campanhas de cobrança e inteligência artificial.",
    features: [
      "Até 300 clientes",
      "500 cobranças por mês",
      "1.500 mensagens por mês",
      "2 usuários",
      "2 instâncias de WhatsApp",
      "Tudo do Básico",
      "Campanhas, recuperação de inadimplência e acordos",
      "Agente de IA e relatórios avançados",
    ],
    ctaLabel: "Contratar Pro",
  },
  {
    slug: "business",
    name: "Business",
    priceCents: 6990,
    priceLabel: "R$ 69,90",
    periodLabel: "Mensal",
    billingType: "monthly",
    trialDays: 0,
    memberLimit: 5,
    clientLimit: 500,
    chargeLimit: 2000,
    messageLimit: 5000,
    whatsappInstances: 5,
    allowOwnEvolution: true,
    aiLimitMonth: 2000,
    allowWhiteLabel: true,
    allowCustomDomain: true,
    tagline: "Equipe, API e marca própria",
    audience: "Para equipes com volume maior, integrações com ERP e operação com marca própria.",
    inheritsFrom: "pro",
    isUnlimited: false,
    description:
      "Para equipes com volume maior de clientes, cobranças e mensagens, com API pública, webhooks e White Label mediante liberação.",
    features: [
      "Até 500 clientes",
      "2.000 cobranças por mês",
      "5.000 mensagens por mês",
      "5 usuários",
      "5 instâncias de WhatsApp",
      "Tudo do Pro",
      "API pública v1 e v2, webhooks e integrações externas",
      "White Label, domínio próprio e parceiros mediante liberação",
    ],
    ctaLabel: "Contratar Business",
  },
  {
    slug: "vitalicio",
    name: "Vitalício",
    priceCents: 9990,
    priceLabel: "R$ 99,90",
    periodLabel: "Pagamento único",
    billingType: "lifetime",
    trialDays: 0,
    memberLimit: null,
    clientLimit: null,
    chargeLimit: null,
    messageLimit: null,
    whatsappInstances: null,
    allowOwnEvolution: true,
    aiLimitMonth: 0,
    allowWhiteLabel: true,
    allowCustomDomain: true,
    tagline: "Pague uma vez, use sem mensalidade",
    audience: "Para quem quer todos os recursos sem renovação e sem cobrança recorrente.",
    badge: "Sem mensalidade",
    inheritsFrom: "business",
    isUnlimited: true,
    description:
      "Pagamento único de R$ 99,90 com usuários, clientes, cobranças e mensagens ilimitados. Sem mensalidade, renovação ou cobrança recorrente.",
    features: [
      "Usuários ilimitados",
      "Clientes ilimitados",
      "Cobranças ilimitadas",
      "Mensagens ilimitadas",
      "Instâncias de WhatsApp ilimitadas",
      "Tudo do Business",
      "Pagamento único de R$ 99,90",
      "Sem mensalidade e sem renovação",
    ],
    ctaLabel: "Garantir Vitalício",
  },
];

/** Ordem comercial dos planos (do menor para o maior). */
export const PLAN_ORDER: string[] = OFFICIAL_PLANS.map((plan) => plan.slug);

export function planRank(slug: string | null | undefined): number {
  if (!slug) return -1;
  return PLAN_ORDER.indexOf(slug);
}

export function isUpgrade(currentSlug: string | null | undefined, targetSlug: string): boolean {
  return planRank(targetSlug) > planRank(currentSlug);
}

export const SELECTED_PLAN_STORAGE_KEY = "cf_selected_plan";
export const SELECTED_PLAN_EVENT = "cf:select-plan";

export function getOfficialPlan(slug: string | null | undefined): OfficialPlan | null {
  if (!slug) return null;
  return OFFICIAL_PLANS.find((plan) => plan.slug === slug) ?? null;
}

export function formatPlanLimit(value: number | null | undefined, unlimitedLabel = "Ilimitado") {
  if (value === null || value === undefined) return unlimitedLabel;
  return new Intl.NumberFormat("pt-BR").format(value);
}

export function storeSelectedPlan(slug: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SELECTED_PLAN_STORAGE_KEY, slug);
  } catch {
    // ignore storage failures
  }
}

export function readSelectedPlan(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(SELECTED_PLAN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearSelectedPlan() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SELECTED_PLAN_STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
}

export function requestPlanCheckout(slug: string) {
  storeSelectedPlan(slug);
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(SELECTED_PLAN_EVENT, { detail: slug }));
}
