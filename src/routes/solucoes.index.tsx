import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { PublicShell } from "@/components/public/PublicShell";
import { SOLUTIONS } from "@/lib/seo-solutions";
import { breadcrumbJsonLd, buildSeoHead, itemListJsonLd, organizationJsonLd } from "@/lib/seo";
import { trackEvent } from "@/lib/analytics";

export const Route = createFileRoute("/solucoes/")({
  head: () =>
    buildSeoHead({
      title: "Soluções para cobrança, gestão financeira e automação",
      description:
        "Conheça as soluções do Connect Finance: sistema de cobrança PIX, gestão financeira, automação no WhatsApp, controle de inadimplência, portal do cliente, contratos recorrentes e inteligência financeira com IA.",
      path: "/solucoes",
      keywords: ["soluções financeiras", "sistema de cobrança", "gestão financeira", "automação de cobrança"],
      jsonLd: [
        organizationJsonLd(),
        breadcrumbJsonLd([
          { name: "Início", path: "/" },
          { name: "Soluções", path: "/solucoes" },
        ]),
        itemListJsonLd(
          SOLUTIONS.map((solution) => ({
            name: solution.name,
            path: `/solucoes/${solution.slug}`,
          })),
        ),
      ],
    }),
  component: SolutionsIndexPage,
});

function SolutionsIndexPage() {
  return (
    <PublicShell currentPath="/solucoes">
      <nav aria-label="Trilha de navegação" className="text-xs mt-6" style={{ color: "var(--ink-3)" }}>
        <Link to="/" className="hover:underline">
          Início
        </Link>{" "}
        / <span>Soluções</span>
      </nav>

      <section className="cf-public-section">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> SOLUÇÕES CONNECT FINANCE
        </p>
        <h1 className="cf-public-title max-w-3xl">
          Um sistema para <span>cobrar, controlar e crescer</span>
        </h1>
        <p className="mt-5 max-w-2xl text-base" style={{ color: "var(--ink-2)" }}>
          Cada solução abaixo resolve uma etapa do ciclo financeiro. Elas funcionam juntas, no mesmo
          ambiente, com os dados da sua empresa isolados dos demais clientes.
        </p>
      </section>

      <section className="cf-public-section" aria-labelledby="lista-solucoes">
        <h2 id="lista-solucoes" className="font-display text-2xl font-bold mb-6">
          Áreas de atuação
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {SOLUTIONS.map((solution) => (
            <article key={solution.slug} className="cf-card p-6 flex flex-col gap-3">
              <p className="cf-public-number font-mono-num">{solution.kicker}</p>
              <h3 className="font-display text-xl font-bold">
                <Link to="/solucoes/$slug" params={{ slug: solution.slug }} className="hover:underline">
                  {solution.name}
                </Link>
              </h3>
              <p className="text-sm" style={{ color: "var(--ink-2)" }}>
                {solution.description}
              </p>
              <ul className="text-sm space-y-1.5 mt-1" style={{ color: "var(--ink-2)" }}>
                {solution.features.slice(0, 2).map((f) => (
                  <li key={f.title} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
                    <span>{f.title}</span>
                  </li>
                ))}
              </ul>
              <Link
                to="/solucoes/$slug"
                params={{ slug: solution.slug }}
                className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
                style={{ color: "var(--accent)" }}
              >
                Ver detalhes <ArrowRight className="w-4 h-4" />
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="cf-public-section text-center">
        <h2 className="font-display text-2xl font-bold">Pronto para organizar a cobrança?</h2>
        <p className="mt-2 text-sm" style={{ color: "var(--ink-2)" }}>
          Comece pelo teste gratuito de 7 dias ou compare os planos oficiais.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link
            to="/"
            onClick={() => trackEvent("cta_click", { cta: "trial", page: "/solucoes" })}
            className="cf-btn-primary px-5 py-3 text-sm inline-flex items-center gap-2"
          >
            Iniciar teste gratuito <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to="/"
            hash="planos"
            onClick={() => trackEvent("cta_click", { cta: "planos", page: "/solucoes" })}
            className="cf-btn-secondary px-5 py-3 text-sm"
          >
            Comparar planos
          </Link>
        </div>
      </section>
    </PublicShell>
  );
}
