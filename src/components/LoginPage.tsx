import React from "react";
import { SalesPage } from "@/components/public/sales/SalesPage";

/**
 * Página pública exibida para visitantes não autenticados em "/".
 * Renderiza a página de vendas do Connect Finance; o site institucional completo
 * continua disponível em "/site" e o dashboard autenticado em src/routes/index.tsx.
 */
export const LoginPage: React.FC = () => {
  return <SalesPage />;
};
