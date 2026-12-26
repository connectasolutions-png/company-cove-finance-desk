/**
 * Fase 13 — SEO técnico do Connect Finance.
 * Helpers puros (sem DOM) usados pelas rotas públicas para montar
 * title, description, canonical, Open Graph, Twitter Cards e JSON-LD.
 */

export const SITE_NAME = "Connect Finance";
export const SITE_TAGLINE = "Gestão financeira, cobranças PIX e automação";
export const SITE_DEFAULT_DESCRIPTION =
  "Connect Finance: sistema de cobrança PIX, gestão financeira, automação de cobrança no WhatsApp, controle de inadimplência, portal do cliente, contratos recorrentes e inteligência financeira com IA.";
export const SITE_LOCALE = "pt_BR";
export const SITE_TWITTER = "@connectfinance";
export const SITE_THEME_COLOR = "#0b0f14";
export const SITE_CONTACT_EMAIL = "suporteconnectasolutions@gmail.com";

/**
 * Etapa 42 — domínio público oficial usado como fallback quando VITE_SITE_URL /
 * PUBLIC_APP_URL não estão definidos, evitando canonical e Open Graph relativos.
 */
export const DEFAULT_SITE_URL = "https://connectafinance.sysconnecta.com.br";

/** Etapa 42 — imagem institucional de compartilhamento (Open Graph / Twitter). */
export const DEFAULT_OG_IMAGE = "https://054b8bb7.sslip.io/uploads/og_brand_3a65be215f.png";

/** Imagem padrão de compartilhamento (Open Graph / Twitter) — 1200×630. */
export const DEFAULT_OG_IMAGE_WIDTH = "1200";
export const DEFAULT_OG_IMAGE_HEIGHT = "630";
export const DEFAULT_OG_IMAGE_ALT = "Connect Finance — gestão financeira, cobranças PIX e automação";

/**
 * URL pública canônica configurável por ambiente (sem credenciais fictícias).
 * Etapa 29 — ordem: VITE_SITE_URL (navegador e servidor) → PUBLIC_APP_URL (servidor) → SITE_URL.
 * Etapa 42 — fallback para o domínio oficial publicado.
 */
export function getSiteUrl(): string {
  const raw =
    (typeof import.meta !== "undefined" && (import.meta.env?.["VITE_SITE_URL"] as string | undefined)) ||
    (typeof process !== "undefined" ? process.env?.["PUBLIC_APP_URL"] : undefined) ||
    (typeof process !== "undefined" ? process.env?.["SITE_URL"] : undefined) ||
    DEFAULT_SITE_URL;
  return raw.replace(/\/+$/, "");
}

/** Resolve URLs absolutas (CDN) sem prefixar o domínio do site. */
export function resolveAssetUrl(value: string, base?: string): string {
  if (/^https?:\/\//i.test(value)) return value;
  return absoluteUrl(value, base);
}

export function absoluteUrl(path: string, base?: string): string {
  const root = (base ?? getSiteUrl()).replace(/\/+$/, "");
  const clean = path.startsWith("/") ? path : `/${path}`;
  return root ? `${root}${clean}` : clean;
}

export interface SeoInput {
  title: string;
  description: string;
  /** Caminho canônico, ex.: "/solucoes/sistema-de-cobranca". */
  path: string;
  /** Quando true, não emite canonical (ex.: 404). */
  noindex?: boolean;
  type?: "website" | "article";
  image?: string;
  imageAlt?: string;
  publishedTime?: string;
  modifiedTime?: string;
  author?: string;
  section?: string;
  keywords?: string[];
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}

type HeadMeta = Record<string, string>;
type HeadLink = Record<string, string>;

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface SeoHead {
  meta: any[];
  links: any[];
  scripts: any[];
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Monta o objeto `head()` esperado pelo TanStack Router. */
export function buildSeoHead(input: SeoInput): SeoHead {
  const url = absoluteUrl(input.path);
  const fullTitle = input.title.includes(SITE_NAME) ? input.title : `${input.title} | ${SITE_NAME}`;
  const meta: HeadMeta[] = [
    { title: fullTitle },
    { name: "description", content: input.description },
    { name: "robots", content: input.noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large" },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:locale", content: SITE_LOCALE },
    { property: "og:type", content: input.type ?? "website" },
    { property: "og:title", content: fullTitle },
    { property: "og:description", content: input.description },
    { property: "og:url", content: url },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:site", content: SITE_TWITTER },
    { name: "twitter:title", content: fullTitle },
    { name: "twitter:description", content: input.description },
  ];
  if (input.keywords?.length) meta.push({ name: "keywords", content: input.keywords.join(", ") });
  // Etapa 42 — toda página pública recebe imagem de compartilhamento (própria ou institucional).
  const imageUrl = resolveAssetUrl(input.image ?? DEFAULT_OG_IMAGE);
  const imageAlt = input.imageAlt ?? DEFAULT_OG_IMAGE_ALT;
  meta.push({ property: "og:image", content: imageUrl });
  meta.push({ property: "og:image:alt", content: imageAlt });
  meta.push({ property: "og:image:width", content: DEFAULT_OG_IMAGE_WIDTH });
  meta.push({ property: "og:image:height", content: DEFAULT_OG_IMAGE_HEIGHT });
  meta.push({ name: "twitter:image", content: imageUrl });
  meta.push({ name: "twitter:image:alt", content: imageAlt });
  if (input.type === "article") {
    if (input.publishedTime) meta.push({ property: "article:published_time", content: input.publishedTime });
    if (input.modifiedTime) meta.push({ property: "article:modified_time", content: input.modifiedTime });
    if (input.author) meta.push({ property: "article:author", content: input.author });
    if (input.section) meta.push({ property: "article:section", content: input.section });
  }
  const links: HeadLink[] = input.noindex ? [] : [{ rel: "canonical", href: url }];
  const scripts: Array<{ type: string; children: string }> = [];
  if (input.jsonLd) {
    const blocks = Array.isArray(input.jsonLd) ? input.jsonLd : [input.jsonLd];
    for (const block of blocks) {
      scripts.push({ type: "application/ld+json", children: JSON.stringify(block) });
    }
  }
  return { meta, links, scripts };
}

/** Dados estruturados reutilizáveis (Schema.org). */
export function organizationJsonLd(base?: string): Record<string, unknown> {
  const root = (base ?? getSiteUrl()).replace(/\/+$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: root || "/",
    logo: absoluteUrl("/favicon.svg", base),
    image: DEFAULT_OG_IMAGE,
    description: SITE_DEFAULT_DESCRIPTION,
    email: SITE_CONTACT_EMAIL,
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: SITE_CONTACT_EMAIL,
      availableLanguage: ["pt-BR"],
    },
    sameAs: [] as string[],
  };
}

export function websiteJsonLd(base?: string): Record<string, unknown> {
  const root = (base ?? getSiteUrl()).replace(/\/+$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: root || "/",
    inLanguage: "pt-BR",
    description: SITE_DEFAULT_DESCRIPTION,
  };
}

/** Etapa 42 — lista estruturada de páginas públicas (soluções, artigos, categorias). */
export function itemListJsonLd(
  items: Array<{ name: string; path: string }>,
  base?: string,
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: absoluteUrl(item.path, base),
    })),
  };
}

export function softwareApplicationJsonLd(base?: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE_NAME,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: absoluteUrl("/", base),
    description: SITE_DEFAULT_DESCRIPTION,
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "BRL",
      lowPrice: "0.00",
      highPrice: "99.90",
      offerCount: 5,
    },
  };
}

export function breadcrumbJsonLd(
  items: Array<{ name: string; path: string }>,
  base?: string,
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path, base),
    })),
  };
}

export function faqJsonLd(faq: Array<{ question: string; answer: string }>): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

export function articleJsonLd(input: {
  title: string;
  description: string;
  path: string;
  datePublished: string;
  dateModified?: string;
  author: string;
  section: string;
  base?: string;
}): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: input.title,
    description: input.description,
    datePublished: input.datePublished,
    dateModified: input.dateModified ?? input.datePublished,
    author: { "@type": "Person", name: input.author },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      logo: { "@type": "ImageObject", url: absoluteUrl("/favicon.svg", input.base) },
    },
    image: [DEFAULT_OG_IMAGE],
    articleSection: input.section,
    inLanguage: "pt-BR",
    mainEntityOfPage: absoluteUrl(input.path, input.base),
  };
}

/** Rotas privadas que nunca devem ser indexadas. */
export const PRIVATE_ROUTE_PREFIXES = [
  "/administracao",
  "/portal",
  "/convite",
  "/reset-password",
  "/cobrancas",
  "/clientes",
  "/financeiro",
  "/automacao",
  "/crm",
  "/contratos",
  "/relatorios",
  "/inteligencia",
  "/planejamento",
  "/conciliacao",
  "/despesas",
  "/equipe",
  "/integracoes",
  "/mensagens",
  "/agenda",
  "/acordos",
  "/solicitacoes-portal",
  "/assinatura",
  "/auditoria",
  "/atividades",
  "/comercial",
  "/desenvolvedor",
  "/recuperacao",
  "/relacionamento",
  "/sugestoes",
  "/parceiro",
  "/convite-parceiro",
  "/seguranca",
  "/executivo",
  "/api",
];

export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
