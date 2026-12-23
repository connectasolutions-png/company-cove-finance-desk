import React from "react";
import { LandingPage } from "@/components/public/landing/LandingPage";

/**
 * Etapa 24 — página institucional pública do Connect Finance.
 * Renderizada para visitantes não autenticados em "/" (ver AccessGate em __root.tsx).
 * O dashboard autenticado continua em src/routes/index.tsx, sem alterações.
 */
export const LoginPage: React.FC = () => {
  return <LandingPage />;
};
