import { createFileRoute, Link } from "@tanstack/react-router";
import { BellRing, Download, Smartphone, WifiOff, Zap } from "lucide-react";
import { PublicShell } from "@/components/public/PublicShell";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { breadcrumbJsonLd, buildSeoHead, organizationJsonLd } from "@/lib/seo";

/**
 * Página pública do aplicativo Connect Finance (PWA instalável).
 * Base do app mobile: instalação na tela inicial, atalhos rápidos, modo offline e notificações.
 */
export const Route = createFileRoute("/app")({
  head: () =>
    buildSeoHead({
      title: "Aplicativo Connect Finance para celular e computador",
      description:
        "Instale o Connect Finance como aplicativo no celular ou computador: cobranças PIX, clientes, financeiro e notificações de pagamento com acesso rápido pela tela inicial.",
      path: "/app",
      keywords: ["aplicativo Connect Finance", "app de cobrança", "PWA", "cobrança PIX no celular"],
      jsonLd: [
        organizationJsonLd(),
        breadcrumbJsonLd([
          { name: "Início", path: "/" },
          { name: "Aplicativo", path: "/app" },
        ]),
      ],
    }),
  component: MobileAppPage,
});

const HIGHLIGHTS = [
  {
    icon: Smartphone,
    title: "Instale em segundos",
    text: "Adicione o Connect Finance à tela inicial do Android, iPhone ou computador, sem passar por loja de aplicativos.",
  },
  {
    icon: Zap,
    title: "Atalhos rápidos",
    text: "Cobranças, Clientes, Financeiro e Relatórios abrem direto pelo ícone do app, com um toque.",
  },
  {
    icon: BellRing,
    title: "Notificações",
    text: "Receba avisos de cobrança paga, vencimento próximo e mensagens recebidas mesmo com o app fechado.",
  },
  {
    icon: WifiOff,
    title: "Sem conexão",
    text: "Se a internet cair, o app mostra uma tela de apoio e retoma o carregamento assim que a rede voltar.",
  },
];

function MobileAppPage() {
  return (
    <PublicShell currentPath="/app">
      <nav aria-label="Trilha de navegação" className="text-xs mt-6" style={{ color: "var(--ink-3)" }}>
        <Link to="/" className="hover:underline">
          Início
        </Link>{" "}
        / <span>Aplicativo</span>
      </nav>

      <section className="cf-public-section">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> APLICATIVO CONNECT FINANCE
        </p>
        <h1 className="cf-public-title max-w-3xl">
          Seu financeiro no <span>celular</span>
        </h1>
        <p className="mt-5 max-w-2xl text-base" style={{ color: "var(--ink-2)" }}>
          O Connect Finance funciona como aplicativo instalável no celular e no computador. Acesse
          cobranças, clientes e relatórios com um toque, receba notificações e continue de onde parou.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <PwaInstallButton variant="banner" className="max-w-sm" />
          <Link to="/" className="cf-btn-primary px-4 py-2 text-sm inline-flex items-center gap-2">
            <Download className="w-4 h-4" /> Acessar a plataforma
          </Link>
        </div>
      </section>

      <section className="cf-public-section">
        <div className="grid gap-4 sm:grid-cols-2">
          {HIGHLIGHTS.map((item) => (
            <article key={item.title} className="cf-card p-5">
              <span
                className="w-10 h-10 rounded-xl flex items-center justify-center"
                style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
              >
                <item.icon className="w-5 h-5" />
              </span>
              <h2 className="mt-3 font-display text-lg font-bold">{item.title}</h2>
              <p className="mt-1 text-sm" style={{ color: "var(--ink-2)" }}>
                {item.text}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="cf-public-section">
        <article className="cf-card p-6 space-y-3">
          <h2 className="font-display text-xl font-bold">Como instalar</h2>
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            <strong>Android (Chrome/Edge):</strong> toque no botão de instalação no topo da página ou no
            menu do navegador e escolha “Instalar aplicativo”.
          </p>
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            <strong>iPhone (Safari):</strong> toque em Compartilhar e depois em “Adicionar à Tela de
            Início”.
          </p>
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            <strong>Computador (Chrome/Edge):</strong> clique no ícone de instalação na barra de
            endereço ou no botão de instalação do Connect Finance.
          </p>
        </article>
      </section>
    </PublicShell>
  );
}
