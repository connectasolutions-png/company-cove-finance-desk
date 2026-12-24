import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { PublicShell } from "@/components/public/PublicShell";
import { BLOG_CATEGORIES, BLOG_POSTS, formatPostDate, getBlogCategory } from "@/lib/seo-blog";
import { breadcrumbJsonLd, buildSeoHead, itemListJsonLd, organizationJsonLd } from "@/lib/seo";

export const Route = createFileRoute("/blog/categoria/$slug")({
  loader: ({ params }) => {
    const category = getBlogCategory(params.slug);
    if (!category) throw notFound();
    return { category };
  },
  head: ({ loaderData }) => {
    const category = loaderData?.category;
    if (!category) {
      return buildSeoHead({
        title: "Categoria não encontrada",
        description: "A categoria solicitada não existe.",
        path: "/blog",
        noindex: true,
      });
    }
    return buildSeoHead({
      title: `${category.name} — artigos do blog`,
      description: category.description,
      path: `/blog/categoria/${category.slug}`,
      jsonLd: [
        organizationJsonLd(),
        breadcrumbJsonLd([
          { name: "Início", path: "/" },
          { name: "Blog", path: "/blog" },
          { name: category.name, path: `/blog/categoria/${category.slug}` },
        ]),
        itemListJsonLd(
          BLOG_POSTS.filter((post) => post.category === category.slug)
            .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
            .map((post) => ({ name: post.title, path: `/blog/${post.slug}` })),
        ),
      ],
    });
  },
  component: BlogCategoryPage,
});

function BlogCategoryPage() {
  const { category } = Route.useLoaderData();
  const posts = BLOG_POSTS.filter((post) => post.category === category.slug).sort((a, b) =>
    b.publishedAt.localeCompare(a.publishedAt),
  );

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
        / <span>{category.name}</span>
      </nav>

      <section className="cf-public-section">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> CATEGORIA
        </p>
        <h1 className="cf-public-title max-w-3xl">{category.name}</h1>
        <p className="mt-5 max-w-2xl text-base" style={{ color: "var(--ink-2)" }}>
          {category.description}
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          {BLOG_CATEGORIES.map((cat) => (
            <Link
              key={cat.slug}
              to="/blog/categoria/$slug"
              params={{ slug: cat.slug }}
              className={cat.slug === category.slug ? "cf-btn-primary px-3 py-1.5 text-xs" : "cf-btn-secondary px-3 py-1.5 text-xs"}
            >
              {cat.name}
            </Link>
          ))}
        </div>
      </section>

      <section className="cf-public-section" aria-labelledby="artigos-categoria">
        <h2 id="artigos-categoria" className="font-display text-2xl font-bold mb-6">
          Artigos em {category.name}
        </h2>
        {posts.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            Ainda não há artigos publicados nesta categoria.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {posts.map((post) => (
              <article key={post.slug} className="cf-card p-6 flex flex-col gap-2">
                <h3 className="font-display text-xl font-bold">
                  <Link to="/blog/$slug" params={{ slug: post.slug }} className="hover:underline">
                    {post.title}
                  </Link>
                </h3>
                <p className="text-sm" style={{ color: "var(--ink-2)" }}>
                  {post.description}
                </p>
                <p className="text-xs mt-auto pt-2" style={{ color: "var(--ink-3)" }}>
                  {post.author.name} · {formatPostDate(post.publishedAt)} · {post.readingMinutes} min
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </PublicShell>
  );
}
