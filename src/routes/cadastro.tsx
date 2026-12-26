import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { LandingPage } from "@/components/public/landing/LandingPage";
import { captureReferralCodeFromUrl, registerReferralVisitor } from "@/services/promo";
import { buildSeoHead, organizationJsonLd } from "@/lib/seo";

/**
 * Etapa 50 — rota pública de cadastro com indicação (/cadastro?ref=CODIGO).
 * Preserva o código de indicação, registra o visitante identificado no servidor
 * e apresenta a página institucional com o formulário de criação de conta.
 */
function CadastroPage() {
  useEffect(() => {
    const code = captureReferralCodeFromUrl();
    if (code) void registerReferralVisitor(code);
  }, []);
  return <LandingPage />;
}

export const Route = createFileRoute("/cadastro")({
  head: () =>
    buildSeoHead({
      title: "Criar conta e começar o teste grátis",
      description:
        "Crie sua conta no Connect Finance e comece a cobrar com PIX, automatizar cobranças no WhatsApp e acompanhar seu financeiro. Teste gratuito de 7 dias.",
      path: "/cadastro",
      keywords: ["criar conta Connect Finance", "cadastro", "teste grátis", "sistema de cobrança"],
      jsonLd: [organizationJsonLd()],
    }),
  component: CadastroPage,
});
