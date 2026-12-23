import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { PublicShell } from "@/components/public/PublicShell";
import { SOLUTIONS, getSolution } from "@/lib/seo-solutions";
import {
  breadcrumbJsonLd,
  buildSeoHead,
  faqJsonLd,
  organizationJsonLd,
} from "@/lib/seo";
import { trackEvent } from "@/lib/analytics";

export const Route = createFileRoute("/solucoes/$slug")({
  loader: ({ params }) => {
    const solution = getSolution(params.slug);
    if (!solution) throw notFound();
    return { solution };
  },
  head: ({ loaderData }) => {
    const solution = loaderData?.solution;
    if (!solution) {
      return buildSeoHead({
        title: "Solução não encontrada",
        description: "A página solicitada não existe.",
        path: "/solucoes",
        noindex: true,
      });
    }
    return buildSeoHead({
      title: solution.title,
      description: solution.description,
      path: `/solucoes/${solution.slug}`,
      keywords: solution.keywords,
      jsonLd: [
        organizationJsonLd(),
        breadcrumbJsonLd([
          { name: "Início", path: "/" },
          { name: "Soluções", path: "/solucoes" },
          { name: solution.name, path: `/solucoes/${solution.slug}` },
        ]),
        faqJsonLd(solution.faq),
      ],
    });
  },
  component: SolutionDetailPage,
});

function SolutionDetailPage() {
  const { solution } = Route.useLoaderData();
  const related = solution.related
    .map((slug) => SOLUTIONS.find((s) => s.slug === slug))
    .filter((s): s is (typeof SOLUTIONS)[number] => Boolean(s));

  return (
    <PublicShell currentPath="/solucoes">
      <nav aria-label="Trilha de navegação" className="text-xs mt-6" style={{ color: "var(--ink-3)" }}>
        <Link to="/" className="hover:underline">
          Início
        </Link>{" "}
        /{" "}
        <Link to="/solucoes" className="hover:underline">
          Soluções
        </Link>{" "}
        / <span>{solution.name}</span>
      </nav>

      <section className="cf-public-section">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> {solution.kicker}
        </p>
        <h1 className="cf-public-title max-w-3xl">{solution.h1}</h1>
        <p className="mt-5 max-w-2xl text-base" style={{ color: "var(--ink-2)" }}>
          {solution.intro}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/"
            onClick={() => trackEvent("cta_click", { cta: "trial", page: `/solucoes/${solution.slug}` })}
            className="cf-btn-primary px-5 py-3 text-sm inline-flex items-center gap-2"
          >
            Iniciar teste gratuito <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to="/"
            hash="planos"
            onClick={() => trackEvent("cta_click", { cta: "planos", page: `/solucoes/${solution.slug}` })}
            className="cf-btn-secondary px-5 py-3 text-sm"
          >
            Comparar planos
          </Link>
        </div>
      </section>

      <section className="cf-public-section" aria-labelledby="problema">
        <h2 id="problema" className="font-display text-2xl font-bold">
          O problema que essa solução resolve
        </h2>
        <p className="mt-3 max-w-3xl text-sm" style={{ color: "var(--ink-2)" }}>
          {solution.problem}
        </p>
      </section>

      <section className="cf-public-section" aria-labelledby="recursos">
        <h2 id="recursos" className="font-display text-2xl font-bold mb-6">
          O que está incluído
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {solution.features.map((feature) => (
            <article key={feature.title} className="cf-card p-5">
              <h3 className="font-display text-lg font-bold flex items-start gap-2">
                <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
                {feature.title}
              </h3>
              <p className="mt-2 text-sm" style={{ color: "var(--ink-2)" }}>
                {feature.text}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="cf-public-section" aria-labelledby="como-funciona">
        <h2 id="como-funciona" className="font-display text-2xl font-bold mb-6">
          Como funciona na prática
        </h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {solution.steps.map((step, index) => (
            <li key={step.title} className="cf-card p-5">
              <p className="cf-public-number font-mono-num">0{index + 1}</p>
              <h3 className="font-display text-lg font-bold mt-1">{step.title}</h3>
              <p className="mt-2 text-sm" style={{ color: "var(--ink-2)" }}>
                {step.text}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section className="cf-public-section" aria-labelledby="faq">
        <h2 id="faq" className="font-display text-2xl font-bold mb-4">
          Perguntas frequentes
        </h2>
        <div className="max-w-3xl">
          {solution.faq.map((item) => (
            <details key={item.question} className="cf-public-faq py-4">
              <summary className="font-semibold cursor-pointer">{item.question}</summary>
              <p className="mt-2 text-sm" style={{ color: "var(--ink-2)" }}>
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </section>

      {related.length > 0 && (
        <section className="cf-public-section" aria-labelledby="relacionadas">
          <h2 id="relacionadas" className="font-display text-2xl font-bold mb-4">
            Soluções relacionadas
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {related.map((item) => (
              <Link
                key={item.slug}
                to="/solucoes/$slug"
                params={{ slug: item.slug }}
                className="cf-card cf-card-interactive p-5 block"
              >
                <h3 className="font-display text-lg font-bold">{item.name}</h3>
                <p className="mt-1 text-sm" style={{ color: "var(--ink-2)" }}>
                  {item.description}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </PublicShell>
  );
}
