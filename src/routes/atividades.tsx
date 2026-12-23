import { createFileRoute } from "@tanstack/react-router";
import { ActivityPanel } from "@/components/engagement/ActivityPanel";

function ActivitiesPage() {
  return <ActivityPanel />;
}

export const Route = createFileRoute("/atividades")({
  head: () => ({
    meta: [
      { title: "Histórico de atividades | Connect Finance 2.0" },
      {
        name: "description",
        content:
          "Registro de atividades da empresa: autor, data, ação e entidade relacionada em clientes, cobranças, contratos e permissões.",
      },
      { property: "og:title", content: "Histórico de atividades | Connect Finance 2.0" },
      { property: "og:description", content: "Rastreabilidade das ações realizadas na empresa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ActivitiesPage,
});
