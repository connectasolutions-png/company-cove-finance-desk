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
        <p>
          A Administração é exclusiva de administradores da plataforma. Contas com licença White
          Label ativa têm acesso completo; as demais contas têm acesso básico à configuração da
          plataforma.
        </p>
      </section>
    );
  if (access.isPending) return <p role="status">Verificando acesso administrativo...</p>;
  const tier = access.data?.admin_tier ?? "none";
  if (tier === "none")
    return (
      <section className="cf-card p-6 space-y-2">
        <h1 className="text-xl font-bold">Acesso restrito</h1>
        <p>
          A Administração é exclusiva de administradores da plataforma. Contas com licença White
          Label ativa têm acesso completo; as demais contas têm acesso básico à configuração da
          plataforma.
        </p>
      </section>
    );
  return <Outlet />;
}
