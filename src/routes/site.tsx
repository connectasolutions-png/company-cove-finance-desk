import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/components/public/landing/LandingPage";
import { buildSeoHead, faqJsonLd, organizationJsonLd, softwareApplicationJsonLd, websiteJsonLd } from "@/lib/seo";
import { FAQ_ITEMS } from "@/components/public/landing/landingData";

/**
 * Site institucional completo do Connect Finance (landing original), acessível em /site.
 * A página de vendas (/vendas) é a primeira camada pública exibida em "/" para visitantes.
 */
export const Route = createFileRoute("/site")({
  head: () =>
    buildSeoHead({
      title: "Connect Finance | Gestão financeira, cobranças PIX e automação",
      description:
        "Conheça o Connect Finance: sistema de cobrança PIX, gestão financeira, automação de cobrança no WhatsApp, controle de inadimplência, portal do cliente, contratos recorrentes e inteligência financeira com IA.",
      path: "/site",
      keywords: [
        "Connect Finance",
        "gestão financeira",
        "cobrança PIX",
        "automação de cobrança",
        "portal do cliente",
        "inteligência financeira",
      ],
      jsonLd: [organizationJsonLd(), websiteJsonLd(), softwareApplicationJsonLd(), faqJsonLd(FAQ_ITEMS)],
    }),
  component: LandingPage,
});
