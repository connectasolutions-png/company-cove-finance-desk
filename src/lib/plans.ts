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
    isUnlimited: false,
    description: "Teste gratuito de 7 dias para conhecer o Connect Finance com até 10 clientes.",
    features: [
      "7 dias de teste gratuito",
      "Até 10 clientes",
      "50 cobranças",
      "100 mensagens",
      "1 usuário (proprietário)",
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
    isUnlimited: false,
    description: "Para quem está organizando a cobrança e o financeiro da empresa.",
    features: [
      "Até 100 clientes",
      "100 cobranças por mês",
      "300 mensagens por mês",
      "1 usuário",
      "Cobranças PIX com Mercado Pago",
      "Financeiro, CRM e agenda",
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
    isUnlimited: false,
    description: "Para operações em crescimento que já usam automação no WhatsApp.",
    features: [
      "Até 300 clientes",
      "500 cobranças por mês",
      "1.500 mensagens por mês",
      "2 usuários",
      "Tudo do Básico",
      "Automação WhatsApp e Agente IA",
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
    isUnlimited: false,
    description: "Para equipes com volume maior de clientes, cobranças e mensagens.",
    features: [
      "Até 500 clientes",
      "2.000 cobranças por mês",
      "5.000 mensagens por mês",
      "5 usuários",
      "Tudo do Pro",
      "Atendimento prioritário",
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
    isUnlimited: true,
    description:
      "Pagamento único de R$ 99,90 com usuários, clientes, cobranças e mensagens ilimitados. Sem mensalidade, renovação ou cobrança recorrente.",
    features: [
      "Usuários ilimitados",
      "Clientes ilimitados",
      "Cobranças ilimitadas",
      "Mensagens ilimitadas",
      "Pagamento único de R$ 99,90",
      "Sem mensalidade e sem renovação",
    ],
    ctaLabel: "Garantir Vitalício",
  },
];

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
