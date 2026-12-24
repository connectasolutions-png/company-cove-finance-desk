import { createFileRoute, Link } from "@tanstack/react-router";
import { Clock, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import { PublicShell } from "@/components/public/PublicShell";
import { breadcrumbJsonLd, buildSeoHead, organizationJsonLd, SITE_CONTACT_EMAIL } from "@/lib/seo";
import { SUPPORT_EMAIL } from "@/components/public/landing/landingData";

export const Route = createFileRoute("/contato")({
  head: () =>
    buildSeoHead({
      title: "Contato e suporte",
      description:
        "Fale com a equipe do Connect Finance: suporte por e-mail, dúvidas sobre planos, programa de parceiros, white label e solicitações de privacidade e LGPD.",
      path: "/contato",
      keywords: ["contato Connect Finance", "suporte", "atendimento", "parceiros", "LGPD"],
      jsonLd: [
        organizationJsonLd(),
        breadcrumbJsonLd([
          { name: "Início", path: "/" },
          { name: "Contato", path: "/contato" },
        ]),
      ],
    }),
  component: ContactPage,
});

const CHANNELS = [
  {
    icon: Mail,
    title: "Suporte e dúvidas sobre planos",
    text: "Atendimento por e-mail para dúvidas sobre recursos, limites dos planos, cobrança e ativação.",
    subject: "Dúvida sobre o Connect Finance",
    action: "Enviar e-mail",
  },
  {
    icon: MessageCircle,
    title: "Programa de parceiros e white label",
    text: "Quer revender a plataforma com marca própria ou atuar como parceiro? Fale com a equipe comercial.",
    subject: "Quero ser parceiro Connect Finance",
    action: "Falar com a equipe",
  },
  {
    icon: ShieldCheck,
    title: "Privacidade e LGPD",
    text: "Solicitações de acesso, correção, exportação ou eliminação de dados pessoais do titular.",
    subject: "Solicitação LGPD",
    action: "Solicitar privacidade",
  },
];

function ContactPage() {
  return (
    <PublicShell currentPath="/contato">
      <nav aria-label="Trilha de navegação" className="text-xs mt-6" style={{ color: "var(--ink-3)" }}>
        <Link to="/" className="hover:underline">
          Início
        </Link>{" "}
        / <span>Contato</span>
      </nav>

      <section className="cf-public-section">
        <p className="cf-public-kicker">
          <span aria-hidden="true" /> ATENDIMENTO CONNECT FINANCE
        </p>
        <h1 className="cf-public-title max-w-3xl">
          Fale com a <span>nossa equipe</span>
        </h1>
        <p className="mt-5 max-w-2xl text-base" style={{ color: "var(--ink-2)" }}>
          Escolha o assunto abaixo e envie sua mensagem pelo e-mail de atendimento. Respondemos em
          horário comercial, de segunda a sexta.
        </p>
        <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--accent)" }}>
          <Clock className="size-4" /> Segunda a sexta, das 9h às 18h (horário de Brasília)
        </p>
      </section>

      <section className="cf-public-section" aria-labelledby="canais-contato">
        <h2 id="canais-contato" className="font-display text-2xl font-bold mb-6">
          Canais de atendimento
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {CHANNELS.map((channel) => {
            const Icon = channel.icon;
            return (
              <article key={channel.title} className="cf-card p-6 flex flex-col gap-3">
                <div className="cf-public-icon">
                  <Icon className="size-5" />
                </div>
                <h3 className="font-display text-lg font-bold">{channel.title}</h3>
                <p className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                  {channel.text}
                </p>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(channel.subject)}`}
                  className="mt-auto inline-flex items-center gap-2 text-sm font-semibold hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  {channel.action}
                </a>
              </article>
            );
          })}
        </div>
      </section>

      <section className="cf-public-section">
        <div className="cf-card p-6 space-y-2">
          <p className="text-sm font-semibold">E-mail oficial de atendimento</p>
          <p className="text-sm" style={{ color: "var(--ink-2)" }}>
            <a
              href={`mailto:${SITE_CONTACT_EMAIL}`}
              className="font-semibold hover:underline"
              style={{ color: "var(--accent)" }}
            >
              {SITE_CONTACT_EMAIL}
            </a>
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Link to="/privacidade" className="cf-btn-secondary px-4 py-2 text-sm">
              Política de Privacidade
            </Link>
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
