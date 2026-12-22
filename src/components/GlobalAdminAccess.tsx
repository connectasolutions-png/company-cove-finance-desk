import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/context/AppContext";
import { adminRequest } from "@/services/admin";
export function useGlobalAdminAccess() {
  const { user, isDemo } = useApp();
  return useQuery({
    queryKey: ["global-admin-access", user?.id, isDemo],
    queryFn: async () => {
      try {
        return await adminRequest<{ global_admin: boolean }>("access");
      } catch {
        return { global_admin: false };
      }
    },
    enabled: Boolean(user && !isDemo),
    retry: false,
    staleTime: 30000,
  });
}
