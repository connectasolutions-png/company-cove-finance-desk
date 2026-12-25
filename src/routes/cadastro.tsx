import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { LandingPage } from "@/components/public/landing/LandingPage";
import { captureReferralCodeFromUrl, registerReferralVisitor } from "@/services/promo";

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
  head: () => ({
    meta: [
      { title: "Criar conta | Connect Finance" },
      {
        name: "description",
        content:
          "Crie sua conta no Connect Finance e comece a cobrar com PIX, automatizar cobranças no WhatsApp e acompanhar seu financeiro.",
      },
      { property: "og:title", content: "Criar conta | Connect Finance" },
      { property: "og:description", content: "Crie sua conta e comece a usar o Connect Finance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CadastroPage,
});
