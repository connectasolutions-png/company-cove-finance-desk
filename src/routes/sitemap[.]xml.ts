import { createFileRoute } from "@tanstack/react-router";
import { SOLUTIONS } from "@/lib/seo-solutions";
import { BLOG_CATEGORIES, BLOG_POSTS } from "@/lib/seo-blog";

interface SitemapEntry {
  path: string;
  lastmod?: string;
  changefreq: "daily" | "weekly" | "monthly";
  priority: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildEntries(): SitemapEntry[] {
  const today = new Date().toISOString().slice(0, 10);
  const entries: SitemapEntry[] = [
    { path: "/", lastmod: today, changefreq: "weekly", priority: "1.0" },
    { path: "/vendas", lastmod: today, changefreq: "weekly", priority: "0.9" },
    { path: "/site", lastmod: today, changefreq: "weekly", priority: "0.9" },
    { path: "/solucoes", lastmod: today, changefreq: "weekly", priority: "0.9" },
    { path: "/blog", lastmod: today, changefreq: "weekly", priority: "0.8" },
    { path: "/privacidade", lastmod: today, changefreq: "monthly", priority: "0.4" },
    { path: "/termos", lastmod: today, changefreq: "monthly", priority: "0.4" },
    { path: "/contato", lastmod: today, changefreq: "monthly", priority: "0.5" },
    { path: "/cadastro", lastmod: today, changefreq: "monthly", priority: "0.6" },
    { path: "/app", lastmod: today, changefreq: "monthly", priority: "0.5" },
    { path: "/guia.html", lastmod: today, changefreq: "monthly", priority: "0.3" },
  ];
  for (const solution of SOLUTIONS) {
    entries.push({
      path: `/solucoes/${solution.slug}`,
      lastmod: today,
      changefreq: "monthly",
      priority: "0.8",
    });
  }
  for (const category of BLOG_CATEGORIES) {
    entries.push({
      path: `/blog/categoria/${category.slug}`,
      lastmod: today,
      changefreq: "weekly",
      priority: "0.6",
    });
  }
  for (const post of BLOG_POSTS) {
    entries.push({
      path: `/blog/${post.slug}`,
      lastmod: post.updatedAt ?? post.publishedAt,
      changefreq: "monthly",
      priority: "0.7",
    });
  }
  return entries;
}

function renderSitemap(origin: string): string {
  const base = origin.replace(/\/+$/, "");
  const urls = buildEntries()
    .map(
      (entry) =>
        `  <url>\n    <loc>${escapeXml(`${base}${entry.path}`)}</loc>` +
        (entry.lastmod ? `\n    <lastmod>${entry.lastmod}</lastmod>` : "") +
        `\n    <changefreq>${entry.changefreq}</changefreq>` +
        `\n    <priority>${entry.priority}</priority>\n  </url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

async function handle({ request }: { request: Request }) {
  // Etapa 23 — usa a URL canônica configurada (VITE_SITE_URL) quando existir.
  const { getSiteUrl } = await import("@/lib/seo");
  const origin = getSiteUrl() || new URL(request.url).origin;
  return new Response(renderSitemap(origin), {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}

export const Route = createFileRoute("/sitemap.xml")({
  server: { handlers: { GET: handle } },
});
