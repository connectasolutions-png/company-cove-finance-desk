import { createFileRoute } from "@tanstack/react-router";
import { SecurityPrivacyPanel } from "@/components/SecurityPrivacyPanel";

function SecurityPage() {
  return <SecurityPrivacyPanel />;
}

export const Route = createFileRoute("/seguranca")({
  head: () => ({
    meta: [
      { title: "Segurança e privacidade | Connect Finance 2.0" },
      {
        name: "description",
        content:
          "Ative a autenticação em dois fatores (2FA) e exerça seus direitos de titular da LGPD: baixe seus dados ou solicite a exclusão com protocolo.",
      },
      { property: "og:title", content: "Segurança e privacidade | Connect Finance 2.0" },
      { property: "og:description", content: "2FA e direitos LGPD self-service no Connect Finance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SecurityPage,
});
