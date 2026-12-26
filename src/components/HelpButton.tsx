import React from "react";
import { useLocation } from "@/lib/router-compat";
import { Bot, HelpCircle } from "lucide-react";

/**
 * Etapa 73 — Central de ajuda contextual.
 * Abre o guia do usuário já na seção correspondente ao módulo atual.
 */
const SECTION_BY_PATH: Array<{ prefix: string; anchor: string; label: string }> = [
  { prefix: "/cobrancas", anchor: "cobrancas-pix", label: "Cobranças e PIX" },
  { prefix: "/clientes", anchor: "clientes-financeiro", label: "Clientes e financeiro" },
  { prefix: "/financeiro", anchor: "clientes-financeiro", label: "Clientes e financeiro" },
  { prefix: "/despesas", anchor: "clientes-financeiro", label: "Clientes e financeiro" },
  { prefix: "/conciliacao", anchor: "clientes-financeiro", label: "Clientes e financeiro" },
  { prefix: "/planejamento", anchor: "regra-50-30-20", label: "Regra 50/30/20 e planejamento" },
  { prefix: "/crm", anchor: "crm-agenda", label: "CRM e agenda" },
  { prefix: "/agenda", anchor: "crm-agenda", label: "CRM e agenda" },
  { prefix: "/automacao", anchor: "automacao-ia", label: "Automação e IA" },
  { prefix: "/recuperacao", anchor: "automacao-ia", label: "Automação e IA" },
  { prefix: "/mensagens", anchor: "automacao-ia", label: "Automação e IA" },
  { prefix: "/integracoes", anchor: "integracoes", label: "Integrações" },
  { prefix: "/desenvolvedor", anchor: "integracoes", label: "Integrações" },
  { prefix: "/seguranca", anchor: "seguranca", label: "Segurança" },
  { prefix: "/auditoria", anchor: "seguranca", label: "Segurança" },
  { prefix: "/administracao", anchor: "seguranca", label: "Segurança" },
];

function resolveAnchor(pathname: string): { anchor: string; label: string } {
  const match = SECTION_BY_PATH.find(
    (item) => pathname === item.prefix || pathname.startsWith(`${item.prefix}/`),
  );
  if (match) return { anchor: match.anchor, label: match.label };
  return { anchor: "primeiros-passos", label: "Primeiros passos" };
}

export const HelpButton: React.FC = () => {
  const { pathname } = useLocation();
  const { anchor, label } = resolveAnchor(pathname);

  const openAgent = () => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event("cf:open-help-agent"));
  };

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={openAgent}
        aria-label="Abrir agente de ajuda com IA"
        title="Agente de ajuda com IA"
        className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
        style={{
          backgroundColor: "var(--card)",
          boxShadow: "inset 0 0 0 1px var(--line-2)",
          color: "var(--accent)",
        }}
      >
        <Bot className="w-4 h-4" />
      </button>
      <a
        href={`/guia.html#${anchor}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Abrir ajuda: ${label}`}
        title={`Ajuda: ${label}`}
        className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
        style={{
          backgroundColor: "var(--card)",
          boxShadow: "inset 0 0 0 1px var(--line-2)",
          color: "var(--ink-2)",
        }}
      >
        <HelpCircle className="w-4 h-4" />
      </a>
    </div>
  );
};
