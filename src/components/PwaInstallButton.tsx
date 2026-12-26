import React, { useState } from "react";
import { Download, Share, Smartphone, X } from "lucide-react";
import { usePwaInstall } from "@/hooks/usePwaInstall";

interface PwaInstallButtonProps {
  /** "icon" mostra apenas o botão compacto do cabeçalho; "banner" mostra o cartão completo. */
  variant?: "icon" | "banner";
  className?: string;
}

/**
 * Botão de instalação do PWA do Connect Finance.
 * - Chrome/Edge/Android: usa o prompt nativo (beforeinstallprompt).
 * - iOS/Safari: exibe instruções "Compartilhar → Adicionar à Tela de Início".
 * - Quando já está instalado (standalone), não renderiza nada.
 */
export const PwaInstallButton: React.FC<PwaInstallButtonProps> = ({ variant = "icon", className = "" }) => {
  const { canInstall, installed, isIos, install, dismiss, dismissed } = usePwaInstall();
  const [showIosHelp, setShowIosHelp] = useState(false);

  if (installed) return null;

  const iosAvailable = isIos && !dismissed;
  if (!canInstall && !iosAvailable) return null;

  const handleClick = async () => {
    if (canInstall) {
      await install();
      return;
    }
    setShowIosHelp((prev) => !prev);
  };

  if (variant === "banner") {
    if (dismissed) return null;
    return (
      <div
        className={`relative flex flex-col gap-3 rounded-2xl border p-4 ${className}`}
        style={{ backgroundColor: "var(--card)", borderColor: "var(--line-2)", color: "var(--ink)" }}
      >
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dispensar aviso de instalação"
          className="absolute right-3 top-3 opacity-60 hover:opacity-100"
          style={{ color: "var(--ink-3)" }}
        >
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-start gap-3 pr-6">
          <span
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
          >
            <Smartphone className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="font-display font-bold text-sm leading-tight">Instale o Connect Finance</p>
            <p className="text-xs mt-1" style={{ color: "var(--ink-3)" }}>
              Acesso rápido pela tela inicial, em tela cheia e com ícone próprio — como um aplicativo.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleClick()}
          className="cf-btn-primary px-4 py-2 text-xs inline-flex items-center justify-center gap-1.5"
        >
          {canInstall ? (
            <>
              <Download className="w-3.5 h-3.5" /> Instalar aplicativo
            </>
          ) : (
            <>
              <Share className="w-3.5 h-3.5" /> Como instalar no iPhone
            </>
          )}
        </button>
        {showIosHelp && (
          <p className="text-xs leading-relaxed" style={{ color: "var(--ink-2)" }}>
            No Safari, toque em <strong>Compartilhar</strong> (ícone de quadrado com seta) e depois em{" "}
            <strong>Adicionar à Tela de Início</strong>.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="Instalar aplicativo Connect Finance"
        title="Instalar aplicativo"
        className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10 ${className}`}
        style={{
          backgroundColor: "var(--card)",
          boxShadow: "inset 0 0 0 1px var(--line-2)",
          color: "var(--ink-2)",
        }}
      >
        <Download className="w-4 h-4" />
      </button>
      {showIosHelp && (
        <div
          role="dialog"
          aria-label="Instruções para instalar no iPhone"
          className="absolute right-0 top-11 z-50 w-64 rounded-xl border p-3 text-xs leading-relaxed shadow-lg"
          style={{
            backgroundColor: "var(--card)",
            borderColor: "var(--line-2)",
            color: "var(--ink-2)",
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <strong className="font-display text-sm" style={{ color: "var(--ink)" }}>
              Instalar no iPhone
            </strong>
            <button
              type="button"
              onClick={() => setShowIosHelp(false)}
              aria-label="Fechar instruções"
              className="opacity-60 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="mt-1.5">
            No Safari, toque em <strong>Compartilhar</strong> e escolha{" "}
            <strong>Adicionar à Tela de Início</strong>.
          </p>
        </div>
      )}
    </div>
  );
};
