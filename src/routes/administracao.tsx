import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useGlobalAdminAccess } from "@/components/GlobalAdminAccess";
import { useApp } from "@/context/AppContext";
export const Route = createFileRoute("/administracao")({ component: AdminGuard });
function AdminGuard() {
  const { user, isDemo } = useApp();
  const access = useGlobalAdminAccess();
  // Etapa 40 — no modo demonstração a consulta administrativa fica desativada;
  // sem esta checagem a tela ficava presa em "Verificando acesso administrativo...".
  if (!user || isDemo)
    return (
      <section className="cf-card p-6">
        <h1 className="text-xl font-bold">Acesso restrito</h1>
        <p>A Administração é exclusiva do administrador global da plataforma.</p>
      </section>
    );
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
