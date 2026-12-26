import React from "react";
import { Link } from "@tanstack/react-router";
import { Mail } from "lucide-react";
import { SOLUTIONS } from "@/lib/seo-solutions";
import { SUPPORT_EMAIL } from "./landingData";

interface LandingFooterProps {
  brandName: string;
  brandInitials: string;
  logoUrl?: string;
  institutionalText?: string;
  onLogin: () => void;
}

export const LandingFooter: React.FC<LandingFooterProps> = ({
  brandName,
  brandInitials,
  logoUrl,
  institutionalText,
  onLogin,
}) => {
  const year = new Date().getFullYear();
  return (
    <footer id="contato" className="cf-landing-footer">
      <div className="cf-landing-container">
        <div className="grid gap-8 md:grid-cols-4">
          <div>
            <div className="flex items-center gap-2.5">
              {logoUrl ? (
                <img src={logoUrl} alt={`Logotipo ${brandName}`} className="w-8 h-8 rounded-lg object-contain" />
              ) : (
                <span
                  className="w-8 h-8 rounded-lg flex items-center justify-center font-display font-extrabold text-xs"
                  style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
                >
                  {brandInitials}
                </span>
              )}
              <strong className="font-display text-lg">{brandName}</strong>
            </div>
            <p className="text-xs mt-3 leading-relaxed" style={{ color: "var(--ink-3)" }}>
              {institutionalText ||
                "Plataforma de gestão financeira, cobranças, automação, portal do cliente e parceiros."}
            </p>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="mt-4 inline-flex items-center gap-2 text-xs font-semibold hover:underline"
              style={{ color: "var(--accent)" }}
            >
              <Mail className="size-3.5" /> {SUPPORT_EMAIL}
            </a>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: "var(--ink-3)" }}>
              Navegação
            </p>
            <ul className="space-y-2 text-sm">
              <li><a href="#visao-geral" className="hover:underline">Visão geral</a></li>
              <li><a href="#funcionalidades" className="hover:underline">Funcionalidades</a></li>
              <li><a href="#ia" className="hover:underline">IA no sistema</a></li>
              <li><a href="#regra-50-30-20" className="hover:underline">Regra 50/30/20</a></li>
              <li><a href="#planos" className="hover:underline">Planos</a></li>
              <li><a href="#parceiros" className="hover:underline">Para parceiros</a></li>
              <li><a href="#perguntas" className="hover:underline">Perguntas frequentes</a></li>
              <li>
                <button type="button" onClick={onLogin} className="hover:underline">
                  Entrar
                </button>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: "var(--ink-3)" }}>
              Soluções
            </p>
            <ul className="space-y-2 text-sm">
              {SOLUTIONS.slice(0, 6).map((s) => (
                <li key={s.slug}>
                  <Link to="/solucoes/$slug" params={{ slug: s.slug }} className="hover:underline">
                    {s.name}
                  </Link>
                </li>
              ))}
              <li>
                <Link to="/solucoes" className="hover:underline font-semibold" style={{ color: "var(--accent)" }}>
                  Ver todas
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: "var(--ink-3)" }}>
              Institucional
            </p>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/vendas" className="hover:underline font-semibold" style={{ color: "var(--accent)" }}>
                  Página de vendas
                </Link>
              </li>
              <li>
                <Link to="/blog" className="hover:underline">Blog</Link>
              </li>
              <li>
                <Link to="/app" className="hover:underline">Aplicativo (PWA)</Link>
              </li>
              <li>
                <a href="/guia.html" target="_blank" rel="noopener noreferrer" className="hover:underline">
                  Guia de uso
                </a>
              </li>
              <li>
                <Link to="/privacidade" className="hover:underline">
                  Política de Privacidade
                </Link>
              </li>
              <li>
                <Link to="/termos" className="hover:underline">
                  Termos de Uso
                </Link>
              </li>
              <li>
                <Link to="/contato" className="hover:underline">
                  Contato e suporte
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div
          className="mt-8 pt-6 border-t flex flex-col sm:flex-row items-center justify-between gap-2 text-xs"
          style={{ color: "var(--ink-3)", borderColor: "var(--line)" }}
        >
          <p>
            © {year} {brandName}. Todos os direitos reservados. Preços e limites dos planos podem ser
            consultados na seção Planos desta página.
          </p>
          <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <span>
              Desenvolvido por{" "}
              <strong className="font-semibold" style={{ color: "var(--ink-2)" }}>
                Thiago Souza Dev
              </strong>
            </span>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="inline-flex items-center gap-1.5 font-semibold hover:underline"
              style={{ color: "var(--accent)" }}
            >
              <Mail className="size-3.5" /> {SUPPORT_EMAIL}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
};
