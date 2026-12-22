import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useGlobalAdminAccess } from "@/components/GlobalAdminAccess";
export const Route = createFileRoute("/administracao")({ component: AdminGuard });
function AdminGuard() {
  const access = useGlobalAdminAccess();
  if (access.isPending) return <p role="status">Verificando acesso administrativo...</p>;
  if (!access.data?.global_admin)
    return (
      <section className="cf-card p-6">
        <h1 className="text-xl font-bold">Acesso restrito</h1>
        <p>A Administração é exclusiva do administrador global da plataforma.</p>
      </section>
    );
  return <Outlet />;
}
