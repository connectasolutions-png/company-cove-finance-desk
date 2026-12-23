import { createFileRoute, Link } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { PublicShell } from "@/components/public/PublicShell";
import { buildSeoHead, organizationJsonLd } from "@/lib/seo";
import { DEFAULT_LEGAL_DOCUMENTS } from "@/lib/legal-content";

export const Route = createFileRoute("/termos")({
  head: () =>
    buildSeoHead({
      title: "Termos de Uso",
      description:
        "Termos de Uso do Connect Finance: objeto, cadastro e acesso, uso adequado, planos e pagamentos, responsabilidades da empresa contratante, disponibilidade e encerramento.",
      path: "/termos",
      keywords: ["termos de uso", "condições de uso", "Connect Finance"],
      jsonLd: [organizationJsonLd()],
    }),
  component: TermsPage,
});

function TermsPage() {
  const doc = DEFAULT_LEGAL_DOCUMENTS["terms_of_use"];
  return (
    <PublicShell currentPath="/termos">
      <nav aria-label="Trilha de navegação" className="text-xs mt-6" style={{ color: "var(--ink-3)" }}>
        <Link to="/" className="hover:underline">
          Início
        </Link>{" "}
        / <span>Termos de Uso</span>
      </nav>

      <section className="cf-public-section">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> CONDIÇÕES DE UTILIZAÇÃO
        </p>
        <h1 className="cf-public-title max-w-3xl">
          Termos de <span>Uso</span>
        </h1>
        <p className="mt-5 max-w-2xl text-base" style={{ color: "var(--ink-2)" }}>
          Condições gerais de acesso e utilização da plataforma Connect Finance. Os planos, limites e
          condições comerciais vigentes são os exibidos na página de planos.
        </p>
      </section>

      <section className="cf-public-section">
        <article className="cf-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: "var(--accent)" }}>
            <FileText className="h-4 w-4" /> Versão {doc?.version ?? "1.0"}
          </div>
          <div className="text-sm whitespace-pre-line leading-relaxed" style={{ color: "var(--ink-2)" }}>
            {doc?.content}
          </div>
        </article>

        <div className="cf-card p-6 mt-4 space-y-2">
          <p className="text-sm font-semibold">Documentos relacionados</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link to="/privacidade" className="cf-btn-secondary px-4 py-2 text-sm">
              Política de Privacidade
            </Link>
            <Link to="/solucoes" className="cf-btn-secondary px-4 py-2 text-sm">
              Soluções
            </Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
