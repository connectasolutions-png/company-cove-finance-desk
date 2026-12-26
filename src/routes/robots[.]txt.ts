import { createFileRoute } from "@tanstack/react-router";

/**
 * Etapa 29 — robots.txt gerado no servidor com a URL absoluta do sitemap.
 * Mantém as áreas públicas indexáveis e bloqueia todas as áreas privadas/autenticadas.
 */
const DISALLOW = [
  "/administracao",
  "/portal/",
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
  "/assinatura",
  "/auditoria",
  "/comercial",
  "/desenvolvedor",
  "/recuperacao",
  "/relacionamento",
  "/sugestoes",
  "/parceiro",
  "/convite-parceiro",
  "/solicitacoes-portal",
  "/atividades",
  "/seguranca",
  "/executivo",
  "/financeiro",
  "/planejamento",
  "/api/",
];

function renderRobots(origin: string): string {
  const base = origin.replace(/\/+$/, "");
  const lines = [
    "# Connect Finance — robots.txt",
    "# Áreas públicas indexáveis",
    "User-agent: *",
    "Allow: /",
    "Allow: /vendas",
    "Allow: /site",
    "Allow: /solucoes",
    "Allow: /blog",
    "Allow: /privacidade",
    "Allow: /termos",
    "Allow: /contato",
    "Allow: /guia.html",
    "Allow: /cadastro",
    "Allow: /app",
    "",
    "# Áreas privadas e autenticadas — nunca indexar",
    ...DISALLOW.map((path) => `Disallow: ${path}`),
    "",
    `Sitemap: ${base}/sitemap.xml`,
    "",
  ];
  return lines.join("\n");
}

async function handle({ request }: { request: Request }) {
  const { getSiteUrl } = await import("@/lib/seo");
  const origin = getSiteUrl() || new URL(request.url).origin;
  return new Response(renderRobots(origin), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}

export const Route = createFileRoute("/robots.txt")({
  server: { handlers: { GET: handle } },
});
