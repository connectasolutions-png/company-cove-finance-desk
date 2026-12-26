import React, { Suspense } from "react";

/**
 * Etapa 76 — carregamento sob demanda dos painéis pesados.
 * Mantém o esqueleto visual do Connect Finance enquanto o chunk da aba é baixado.
 */
export const PanelFallback: React.FC<{ label?: string }> = ({ label }) => (
  <div className="cf-card p-6 space-y-3" role="status" aria-live="polite">
    <div
      className="h-4 w-40 rounded animate-pulse"
      style={{ backgroundColor: "var(--card-3)" }}
    />
    <div
      className="h-24 rounded-xl animate-pulse"
      style={{ backgroundColor: "var(--card-3)" }}
    />
    <span className="sr-only">{label ?? "Carregando painel..."}</span>
  </div>
);

export const LazyBoundary: React.FC<{ children: React.ReactNode; label?: string }> = ({
  children,
  label,
}) => <Suspense fallback={<PanelFallback label={label} />}>{children}</Suspense>;
