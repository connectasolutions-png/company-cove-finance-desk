import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { centralApi } from "@/services/admin";

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <section className="cf-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold mt-1 font-mono-num">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground mt-1">{hint}</p> : null}
    </section>
  );
}

const LINKS: Array<{ label: string; section: string; description: string }> = [
  {
    label: "Observabilidade e alertas",
    section: "ops",
    description: "Eventos operacionais, alertas, webhooks com falha, filas e consumo de IA (Fase 11).",
  },
  {
    label: "Sugestões e atendimento",
    section: "support",
    description: "Solicitações de suporte das empresas e respostas administrativas.",
  },
  {
    label: "SEO e aquisição orgânica",
    section: "seo",
    description: "Visitas, origem de tráfego, campanhas e funil de conversão.",
  },
  {
    label: "Integrações",
    section: "integrations",
    description: "Evolution API e configurações globais de integração.",
  },
  {
    label: "Histórico administrativo",
    section: "audit",
    description: "Registro de ações administrativas globais com responsável e data.",
  },
];

export function AdminOpsHubPanel() {
  const q = useQuery({
    queryKey: ["admin", "central-ops-hub"],
    queryFn: () => centralApi.opsHub(),
    retry: false,
  });
  const d = q.data;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Operações e suporte</p>
        <p className="text-xs text-muted-foreground mt-1">
          Visão consolidada que integra as telas existentes da Central Administrativa, sem duplicar
          o módulo de observabilidade da Fase 11.
        </p>
      </div>

      {q.isError ? (
        <p role="alert" className="cf-card p-4 text-sm">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar o painel de operações."}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Alertas abertos" value={d ? String(d.alerts_open) : "—"} />
        <Metric label="Falhas de webhook (24h)" value={d ? String(d.webhook_failures_24h) : "—"} />
        <Metric label="Mensagens agendadas atrasadas" value={d ? String(d.scheduled_overdue) : "—"} />
        <Metric label="Erros de IA (24h)" value={d ? String(d.ai_errors_24h) : "—"} />
        <Metric label="Solicitações de suporte abertas" value={d ? String(d.support_open) : "—"} />
        <Metric label="Solicitações LGPD abertas" value={d ? String(d.privacy_open) : "—"} />
        <Metric label="Solicitações do portal em análise" value={d ? String(d.portal_requests_open) : "—"} />
        <Metric
          label="Evolution API"
          value={d ? `${d.evolution_configured} empresa(s)` : "—"}
          hint="Empresas com instância selecionada"
        />
        <Metric
          label="Mercado Pago da plataforma"
          value={d ? (d.mercadopago_configured ? "Configurado" : "Não configurado") : "—"}
          hint={d?.mercadopago_environment ? `Ambiente: ${d.mercadopago_environment}` : undefined}
        />
        <Metric label="Webhooks ativos" value={d ? String(d.active_webhooks) : "—"} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {LINKS.map((item) => (
          <Link
            key={item.section}
            to="/administracao"
            search={{ section: item.section, page: 1 }}
            className="cf-card p-4 block hover:opacity-90 transition-opacity"
          >
            <p className="font-semibold text-sm">{item.label}</p>
            <p className="text-xs text-muted-foreground mt-1">{item.description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
