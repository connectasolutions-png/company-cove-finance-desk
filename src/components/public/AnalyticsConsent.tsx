import React, { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { getAnalyticsConsent, setAnalyticsConsent } from "@/lib/analytics";

/**
 * Etapa 42 — aviso de privacidade e consentimento de analytics.
 * Nenhum dado pessoal é coletado: apenas caminho, origem, UTMs e sessão anônima.
 * O envio para endpoint externo só ocorre após o visitante aceitar.
 */
export const AnalyticsConsent: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (getAnalyticsConsent() === "unknown") {
      const timer = window.setTimeout(() => setVisible(true), 1200);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, []);

  if (!visible) return null;

  const decide = (value: "granted" | "denied") => {
    setAnalyticsConsent(value);
    setVisible(false);
  };

  return (
    <div
      role="region"
      aria-label="Aviso de privacidade e cookies"
      className="fixed left-3 right-3 bottom-3 z-40 mx-auto max-w-3xl rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3"
      style={{
        backgroundColor: "var(--card)",
        borderColor: "var(--line-2)",
        boxShadow: "var(--shadow-md)",
        color: "var(--ink)",
      }}
    >
      <p className="text-xs leading-relaxed flex-1" style={{ color: "var(--ink-2)" }}>
        Usamos medição anônima de navegação (página, origem e campanha), sem dados pessoais, para
        entender o uso do site. Você pode aceitar ou recusar o envio dessas métricas. Saiba mais na{" "}
        <Link to="/privacidade" className="font-semibold hover:underline" style={{ color: "var(--accent)" }}>
          Política de Privacidade
        </Link>
        .
      </p>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => decide("denied")}
          className="cf-btn-secondary px-3 py-2 text-xs"
        >
          Recusar
        </button>
        <button
          type="button"
          onClick={() => decide("granted")}
          className="cf-btn-primary px-3 py-2 text-xs"
        >
          Aceitar
        </button>
      </div>
    </div>
  );
};
