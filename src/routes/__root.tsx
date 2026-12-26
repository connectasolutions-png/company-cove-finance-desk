import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  useLocation,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import { AppProvider, useApp } from "@/context/AppContext";
import { Layout } from "@/components/Layout";
import { LoginPage } from "@/components/LoginPage";
import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { isPrivatePath } from "@/lib/seo";

/** Etapa 42 — rotas de conteúdo público que devem ser renderizadas no servidor (SSR). */
function isPublicContentPath(pathname: string): boolean {
  return (
    pathname === "/solucoes" ||
    pathname.startsWith("/solucoes/") ||
    pathname === "/blog" ||
    pathname.startsWith("/blog/") ||
    pathname === "/privacidade" ||
    pathname === "/termos" ||
    pathname === "/contato" ||
    pathname === "/app" ||
    pathname === "/site" ||
    pathname === "/vendas"
  );
}

/** Etapa 42 — garante meta robots noindex em páginas que não devem ser indexadas. */
function useNoIndexMeta(active: boolean) {
  useEffect(() => {
    if (typeof document === "undefined") return;
    const selector = 'meta[name="robots"][data-cf-private="true"]';
    const existing = document.head.querySelector(selector);
    if (active) {
      if (!existing) {
        const meta = document.createElement("meta");
        meta.setAttribute("name", "robots");
        meta.setAttribute("content", "noindex, nofollow");
        meta.setAttribute("data-cf-private", "true");
        document.head.appendChild(meta);
      }
    } else if (existing) {
      existing.remove();
    }
  }, [active]);
}

function NotFoundComponent() {
  useNoIndexMeta(true);
  return (
    <div
      className="flex min-h-screen items-center justify-center px-4"
      style={{ backgroundColor: "var(--bg)", color: "var(--ink)" }}
    >
      <div className="max-w-lg text-center">
        <p className="cf-eyebrow">ERRO 404</p>
        <h1 className="text-6xl font-display font-extrabold tracking-tight">Página não encontrada</h1>
        <p className="mt-4 text-sm" style={{ color: "var(--ink-2)" }}>
          O endereço que você abriu não existe, foi movido ou o link está incompleto. Você pode voltar
          ao início, conhecer as soluções do Connect Finance ou ler os artigos do blog.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link to="/" className="cf-btn-primary px-4 py-2 text-sm">
            Ir para o início
          </Link>
          <Link to="/solucoes" className="cf-btn-secondary px-4 py-2 text-sm">
            Ver soluções
          </Link>
          <Link to="/blog" className="cf-btn-secondary px-4 py-2 text-sm">
            Abrir o blog
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Não foi possível carregar esta página
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Algo deu errado do nosso lado. Tente recarregar ou voltar para o início.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Tentar novamente
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ir para o início
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      { name: "theme-color", content: "#0b0f14" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "Connect Finance" },
      { title: "Connect Finance | Gestão financeira, cobranças PIX e automação" },
      {
        name: "description",
        content:
          "Connect Finance: sistema de cobrança PIX, gestão financeira, automação de cobrança no WhatsApp, controle de inadimplência, portal do cliente, contratos recorrentes e inteligência financeira com IA.",
      },
      { name: "author", content: "Connect Finance" },
      { name: "robots", content: "index, follow, max-image-preview:large" },
      { property: "og:site_name", content: "Connect Finance" },
      { property: "og:locale", content: "pt_BR" },
      { property: "og:title", content: "Connect Finance | Gestão financeira, cobranças PIX e automação" },
      {
        property: "og:description",
        content:
          "Sistema de cobrança PIX, gestão financeira, automação no WhatsApp, portal do cliente e inteligência financeira com IA.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@connectfinance" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/icon-192.svg", type: "image/svg+xml", sizes: "192x192" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icon-192.svg", sizes: "192x192" },
      { rel: "apple-touch-icon", href: "/icon-512.svg", sizes: "512x512" },
      { rel: "preconnect", href: "https://054b8bb7.sslip.io", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Outfit:wght@500;600;700;800&family=Urbanist:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;
    if (window.location.protocol !== "https:" && window.location.hostname !== "localhost") return;
    const timer = window.setTimeout(() => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((registration) => {
          // Atualiza o service worker assim que uma nova versão é publicada.
          registration.addEventListener("updatefound", () => {
            const installing = registration.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              if (installing.state === "installed" && navigator.serviceWorker.controller) {
                installing.postMessage({ type: "SKIP_WAITING" });
              }
            });
          });
          void registration.update().catch(() => undefined);
        })
        .catch(() => undefined);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <AppProvider>
        <AccessGate />
      </AppProvider>
    </QueryClientProvider>
  );
}

function AccessGate() {
  const { loadingAuth, authenticated } = useApp();
  const { pathname } = useLocation();
  // Etapa 42 — detecta sessão salva no navegador para não exibir a página pública
  // a usuários já autenticados enquanto a sessão é restaurada.
  const [hasStoredSession, setHasStoredSession] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const keys = Object.keys(window.localStorage);
      setHasStoredSession(keys.some((k) => k.startsWith("sb-") && k.endsWith("-auth-token")));
    } catch {
      setHasStoredSession(false);
    }
  }, []);

  // Fase 13 — áreas privadas nunca devem ser indexadas por mecanismos de busca.
  useNoIndexMeta(isPrivatePath(pathname));

  if (pathname === "/reset-password") return <Outlet />;
  if (pathname.startsWith("/portal/")) return <Outlet />;
  // Etapa 50 — rota pública de cadastro com indicação (/cadastro?ref=CODIGO).
  if (pathname === "/cadastro") return <Outlet />;
  // Fase 13 — páginas públicas de SEO (soluções e blog) acessíveis sem login.
  // Etapa 30 — documentos jurídicos públicos (Política de Privacidade e Termos de Uso).
  // Etapa 42 — renderizadas no servidor para indexação e compartilhamento.
  if (isPublicContentPath(pathname)) return <Outlet />;

  // Etapa 42 — página inicial pública: renderiza a landing no SSR (conteúdo indexável).
  if (pathname === "/") {
    if (loadingAuth && hasStoredSession) {
      return (
        <div className="min-h-screen flex items-center justify-center">
          Carregando seu ambiente...
        </div>
      );
    }
    if (authenticated) {
      return (
        <Layout>
          <Outlet />
        </Layout>
      );
    }
    return <LoginPage />;
  }

  if (loadingAuth)
    return (
      <div className="min-h-screen flex items-center justify-center">
        Carregando seu ambiente...
      </div>
    );
  if (!authenticated) return <LoginPage />;
  // Fase 14 — aceite de convite de parceiro (exige sessão autenticada).
  if (pathname === "/convite-parceiro") return <Outlet />;
  return (
    <Layout>
      <Outlet />
    </Layout>
  );
}
