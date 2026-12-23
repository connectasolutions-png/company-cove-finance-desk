import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/context/AppContext";
import { partnerApi } from "@/services/partner";

/** Fase 14 — verifica se o usuário autenticado é membro de um parceiro/revendedor ativo. */
export function usePartnerAccess() {
  const { user, isDemo } = useApp();
  return useQuery({
    queryKey: ["partner-access", user?.id, isDemo],
    queryFn: async () => {
      try {
        return await partnerApi.access();
      } catch {
        return null;
      }
    },
    enabled: Boolean(user && !isDemo),
    retry: false,
    staleTime: 30000,
  });
}
