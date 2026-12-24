import { createFileRoute, Link } from "@tanstack/react-router";
import { PublicShell } from "@/components/public/PublicShell";
import { BLOG_CATEGORIES, BLOG_POSTS, formatPostDate } from "@/lib/seo-blog";
import { breadcrumbJsonLd, buildSeoHead, itemListJsonLd, organizationJsonLd } from "@/lib/seo";

export const Route = createFileRoute("/blog/")({
  head: () =>
    buildSeoHead({
      title: "Blog sobre cobrança, gestão financeira e automação",
      description:
        "Artigos práticos sobre régua de cobrança, fluxo de caixa, WhatsApp na cobrança, inadimplência e gestão financeira para pequenas e médias empresas.",
      path: "/blog",
      keywords: ["blog financeiro", "cobrança", "fluxo de caixa", "automação de cobrança"],
      jsonLd: [
        organizationJsonLd(),
        breadcrumbJsonLd([
          { name: "Início", path: "/" },
          { name: "Blog", path: "/blog" },
        ]),
        itemListJsonLd(
          [...BLOG_POSTS]
            .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
            .map((post) => ({ name: post.title, path: `/blog/${post.slug}` })),
        ),
      ],
    }),
  component: BlogIndexPage,
});

function BlogIndexPage() {
  const posts = [...BLOG_POSTS].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return (
    <PublicShell currentPath="/blog">
      <nav aria-label="Trilha de navegação" className="text-xs mt-6" style={{ color: "var(--ink-3)" }}>
        <Link to="/" className="hover:underline">
          Início
        </Link>{" "}
        / <span>Blog</span>
      </nav>

      <section className="cf-public-section">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> BLOG CONNECT FINANCE
        </p>
        <h1 className="cf-public-title max-w-3xl">
          Conteúdo prático sobre <span>cobrança e financeiro</span>
        </h1>
        <p className="mt-5 max-w-2xl text-base" style={{ color: "var(--ink-2)" }}>
          Artigos escritos pela equipe do Connect Finance para ajudar sua empresa a receber melhor e
          decidir com números.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          {BLOG_CATEGORIES.map((cat) => (
            <Link
              key={cat.slug}
              to="/blog/categoria/$slug"
              params={{ slug: cat.slug }}
              className="cf-btn-secondary px-3 py-1.5 text-xs"
            >
              {cat.name}
            </Link>
          ))}
        </div>
      </section>

      <section className="cf-public-section" aria-labelledby="artigos">
        <h2 id="artigos" className="font-display text-2xl font-bold mb-6">
          Últimos artigos
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {posts.map((post) => (
            <article key={post.slug} className="cf-card p-6 flex flex-col gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
                {BLOG_CATEGORIES.find((c) => c.slug === post.category)?.name ?? post.category}
              </p>
              <h3 className="font-display text-xl font-bold">
                <Link to="/blog/$slug" params={{ slug: post.slug }} className="hover:underline">
                  {post.title}
                </Link>
              </h3>
              <p className="text-sm" style={{ color: "var(--ink-2)" }}>
                {post.description}
              </p>
              <p className="text-xs mt-auto pt-2" style={{ color: "var(--ink-3)" }}>
                {post.author.name} · {formatPostDate(post.publishedAt)} · {post.readingMinutes} min de leitura
              </p>
            </article>
          ))}
        </div>
      </section>
    </PublicShell>
  );
}
