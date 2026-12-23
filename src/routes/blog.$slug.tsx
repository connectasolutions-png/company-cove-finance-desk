import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { PublicShell } from "@/components/public/PublicShell";
import { BLOG_CATEGORIES, getBlogPost, formatPostDate } from "@/lib/seo-blog";
import { SOLUTIONS } from "@/lib/seo-solutions";
import {
  articleJsonLd,
  breadcrumbJsonLd,
  buildSeoHead,
  organizationJsonLd,
} from "@/lib/seo";
import { trackEvent } from "@/lib/analytics";

export const Route = createFileRoute("/blog/$slug")({
  loader: ({ params }) => {
    const post = getBlogPost(params.slug);
    if (!post) throw notFound();
    return { post };
  },
  head: ({ loaderData }) => {
    const post = loaderData?.post;
    if (!post) {
      return buildSeoHead({
        title: "Artigo não encontrado",
        description: "O artigo solicitado não existe.",
        path: "/blog",
        noindex: true,
      });
    }
    const category = BLOG_CATEGORIES.find((c) => c.slug === post.category);
    return buildSeoHead({
      title: post.title,
      description: post.description,
      path: `/blog/${post.slug}`,
      type: "article",
      keywords: post.keywords,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt ?? post.publishedAt,
      author: post.author.name,
      section: category?.name ?? post.category,
      jsonLd: [
        organizationJsonLd(),
        breadcrumbJsonLd([
          { name: "Início", path: "/" },
          { name: "Blog", path: "/blog" },
          { name: post.title, path: `/blog/${post.slug}` },
        ]),
        articleJsonLd({
          title: post.title,
          description: post.description,
          path: `/blog/${post.slug}`,
          datePublished: post.publishedAt,
          dateModified: post.updatedAt ?? post.publishedAt,
          author: post.author.name,
          section: category?.name ?? post.category,
        }),
      ],
    });
  },
  component: BlogPostPage,
});

function BlogPostPage() {
  const { post } = Route.useLoaderData();
  const category = BLOG_CATEGORIES.find((c) => c.slug === post.category);
  const related = post.relatedSolutions
    .map((slug) => SOLUTIONS.find((s) => s.slug === slug))
    .filter((s): s is (typeof SOLUTIONS)[number] => Boolean(s));

  return (
    <PublicShell currentPath="/blog">
      <nav aria-label="Trilha de navegação" className="text-xs mt-6" style={{ color: "var(--ink-3)" }}>
        <Link to="/" className="hover:underline">
          Início
        </Link>{" "}
        /{" "}
        <Link to="/blog" className="hover:underline">
          Blog
        </Link>{" "}
        / <span>{post.title}</span>
      </nav>

      <article className="cf-public-section max-w-3xl">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> {category?.name ?? post.category}
        </p>
        <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight leading-tight">
          {post.title}
        </h1>
        <p className="mt-4 text-base" style={{ color: "var(--ink-2)" }}>
          {post.description}
        </p>
        <p className="mt-4 text-xs" style={{ color: "var(--ink-3)" }}>
          Por <strong>{post.author.name}</strong> · {post.author.role} · Publicado em{" "}
          <time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt)}</time> ·{" "}
          {post.readingMinutes} min de leitura
        </p>

        <div className="mt-8 space-y-5">
          {post.body.map((block, index) => {
            if (block.type === "h2") {
              return (
                <h2 key={index} className="font-display text-2xl font-bold pt-2">
                  {block.text}
                </h2>
              );
            }
            if (block.type === "ul") {
              return (
                <ul key={index} className="list-disc pl-5 space-y-2 text-sm" style={{ color: "var(--ink-2)" }}>
                  {block.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              );
            }
            return (
              <p key={index} className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                {block.text}
              </p>
            );
          })}
        </div>
      </article>

      {related.length > 0 && (
        <section className="cf-public-section" aria-labelledby="solucoes-relacionadas">
          <h2 id="solucoes-relacionadas" className="font-display text-2xl font-bold mb-4">
            Soluções relacionadas
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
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

      <section className="cf-public-section text-center">
        <h2 className="font-display text-2xl font-bold">Quer aplicar isso na sua empresa?</h2>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link
            to="/"
            onClick={() => trackEvent("cta_click", { cta: "trial", page: `/blog/${post.slug}` })}
            className="cf-btn-primary px-5 py-3 text-sm inline-flex items-center gap-2"
          >
            Iniciar teste gratuito <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to="/"
            hash="planos"
            onClick={() => trackEvent("cta_click", { cta: "planos", page: `/blog/${post.slug}` })}
            className="cf-btn-secondary px-5 py-3 text-sm"
          >
            Comparar planos
          </Link>
        </div>
      </section>
    </PublicShell>
  );
}
