import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/context/AppContext";
import { adminRequest } from "@/services/admin";
import type { AdminTier } from "@/lib/adminTiers";

export interface AdminAccessInfo {
  global_admin: boolean;
  admin_tier: AdminTier;
  white_label_active: boolean;
  allowed_sections: string[] | "all";
}

export function useGlobalAdminAccess() {
  const { user, isDemo } = useApp();
  return useQuery({
    queryKey: ["global-admin-access", user?.id, isDemo],
    queryFn: async (): Promise<AdminAccessInfo> => {
      try {
        const data = await adminRequest<Partial<AdminAccessInfo>>("access");
        const tier: AdminTier =
          data.admin_tier === "full" || data.admin_tier === "basic"
            ? data.admin_tier
            : data.global_admin
              ? "full"
              : "none";
        return {
          global_admin: Boolean(data.global_admin),
          admin_tier: tier,
          white_label_active: Boolean(data.white_label_active),
          allowed_sections: data.allowed_sections ?? (tier === "full" ? "all" : []),
        };
      } catch {
        return { global_admin: false, admin_tier: "none", white_label_active: false, allowed_sections: [] };
      }
    },
    enabled: Boolean(user && !isDemo),
    retry: false,
    staleTime: 30000,
  });
}
