import { createFileRoute } from "@tanstack/react-router";
import { SalesPage } from "@/components/public/sales/SalesPage";
import { buildSeoHead, faqJsonLd, organizationJsonLd, softwareApplicationJsonLd } from "@/lib/seo";
import { FAQ_ITEMS } from "@/components/public/landing/landingData";

/**
 * Página de vendas pública do Connect Finance — primeira camada antes do site institucional (/site).
 */
export const Route = createFileRoute("/vendas")({
  head: () =>
    buildSeoHead({
      title: "Sistema de cobrança PIX e gestão financeira para empresas",
      description:
        "Pare de perder dinheiro com cobrança atrasada: cobranças PIX com baixa automática, régua de cobrança no WhatsApp, contratos recorrentes, portal do cliente e relatórios. Teste grátis por 7 dias.",
      path: "/vendas",
      keywords: [
        "sistema de cobrança",
        "cobrança PIX",
        "gestão financeira",
        "software de cobrança",
        "automação de cobrança WhatsApp",
        "controle de inadimplência",
      ],
      jsonLd: [organizationJsonLd(), softwareApplicationJsonLd(), faqJsonLd(FAQ_ITEMS)],
    }),
  component: SalesPage,
});
