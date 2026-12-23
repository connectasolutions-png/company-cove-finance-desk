import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { PublicShell } from "@/components/public/PublicShell";
import { buildSeoHead, organizationJsonLd } from "@/lib/seo";
import { DEFAULT_LEGAL_DOCUMENTS } from "@/lib/legal-content";
import { SUPPORT_EMAIL } from "@/components/public/landing/landingData";

export const Route = createFileRoute("/privacidade")({
  head: () =>
    buildSeoHead({
      title: "Política de Privacidade e LGPD",
      description:
        "Política de Privacidade do Connect Finance: dados tratados, finalidades, compartilhamento com integrações, direitos do titular, retenção e canal de contato para solicitações de privacidade.",
      path: "/privacidade",
      keywords: ["política de privacidade", "LGPD", "privacidade", "dados pessoais", "Connect Finance"],
      jsonLd: [organizationJsonLd()],
    }),
  component: PrivacyPolicyPage,
});

function PrivacyPolicyPage() {
  const doc = DEFAULT_LEGAL_DOCUMENTS["privacy_policy"];
  return (
    <PublicShell currentPath="/privacidade">
      <nav aria-label="Trilha de navegação" className="text-xs mt-6" style={{ color: "var(--ink-3)" }}>
        <Link to="/" className="hover:underline">
          Início
        </Link>{" "}
        / <span>Política de Privacidade</span>
      </nav>

      <section className="cf-public-section">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> PRIVACIDADE E PROTEÇÃO DE DADOS
        </p>
        <h1 className="cf-public-title max-w-3xl">
          Política de <span>Privacidade</span>
        </h1>
        <p className="mt-5 max-w-2xl text-base" style={{ color: "var(--ink-2)" }}>
          Esta página apresenta a estrutura da Política de Privacidade do Connect Finance. O texto
          vigente pode ser complementado pela empresa contratante no módulo de privacidade da plataforma.
        </p>
      </section>

      <section className="cf-public-section">
        <article className="cf-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: "var(--accent)" }}>
            <ShieldCheck className="h-4 w-4" /> Versão {doc?.version ?? "1.0"}
          </div>
          <div className="text-sm whitespace-pre-line leading-relaxed" style={{ color: "var(--ink-2)" }}>
            {doc?.content}
          </div>
        </article>

        <div className="cf-card p-6 mt-4 space-y-2">
          <p className="text-sm font-semibold">Canal para solicitações do titular</p>
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            Para solicitar acesso, correção, exportação ou eliminação de dados pessoais, entre em contato
            pelo e-mail{" "}
            <a href={`mailto:${SUPPORT_EMAIL}?subject=Solicita%C3%A7%C3%A3o%20LGPD`} className="font-semibold hover:underline" style={{ color: "var(--accent)" }}>
              {SUPPORT_EMAIL}
            </a>
            . Empresas que utilizam a plataforma também podem registrar a solicitação diretamente no
            módulo de privacidade, com protocolo e prazo de resposta.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Link to="/termos" className="cf-btn-secondary px-4 py-2 text-sm">
              Termos de Uso
            </Link>
            <Link to="/solucoes" className="cf-btn-secondary px-4 py-2 text-sm">
              Conhecer as soluções
            </Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
