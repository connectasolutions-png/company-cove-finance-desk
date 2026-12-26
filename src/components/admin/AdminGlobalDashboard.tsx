import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { UserPlus, Building2, CreditCard, Layers } from "lucide-react";
import { centralApi } from "@/services/admin";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <section className="cf-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold mt-1 font-mono-num">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground mt-1">{hint}</p> : null}
    </section>
  );
}

export function AdminGlobalDashboard() {
  const q = useQuery({
    queryKey: ["admin", "central-dashboard"],
    queryFn: () => centralApi.dashboard(),
    retry: false,
  });
  const d = q.data;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Dashboard global da plataforma</p>
        <p className="text-xs text-muted-foreground mt-1">
          Receita da plataforma = assinaturas e compras dos planos oficiais do Connect Finance. A
          movimentação financeira das empresas clientes não é somada aqui.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            to="/administracao/"
            search={{ section: "users", page: 1 }}
            className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <UserPlus className="h-3.5 w-3.5" /> Cadastrar usuário
          </Link>
          <Link
            to="/administracao/"
            search={{ section: "companies", page: 1 }}
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <Building2 className="h-3.5 w-3.5" /> Empresas
          </Link>
          <Link
            to="/administracao/"
            search={{ section: "plans", page: 1 }}
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <Layers className="h-3.5 w-3.5" /> Planos e funcionalidades
          </Link>
          <Link
            to="/administracao/"
            search={{ section: "subscriptions", page: 1 }}
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <CreditCard className="h-3.5 w-3.5" /> Assinaturas
          </Link>
        </div>
      </div>

      {q.isError ? (
        <div className="cf-card p-4 text-sm">
          <p className="font-semibold">Não foi possível carregar o dashboard</p>
          <p className="text-xs text-muted-foreground mt-1">
            {q.error instanceof Error ? q.error.message : "Erro desconhecido."}
          </p>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Total de empresas" value={d ? String(d.total_companies) : "—"} />
        <Metric
          label="Empresas ativas"
          value={d ? String(d.active_companies) : "—"}
          hint={d ? `${d.suspended_companies} suspensa(s) administrativamente` : undefined}
        />
        <Metric
          label="Parceiros ativos"
          value={d ? String(d.partners_active) : "—"}
          hint={d ? `${d.partners_pending} aguardando aprovação` : undefined}
        />
        <Metric
          label="Assinaturas ativas"
          value={d ? String(d.active_subscriptions) : "—"}
          hint={d ? `${d.trial_subscriptions} em teste` : undefined}
        />
        <Metric
          label="Assinaturas vencidas"
          value={d ? String(d.overdue_subscriptions) : "—"}
          hint="Assinaturas ativas/teste com próximo vencimento no passado"
        />
        <Metric
          label="Receita recorrente (MRR)"
          value={d ? money(d.mrr_cents) : "—"}
          hint="Soma das assinaturas ativas mensais"
        />
        <Metric
          label="Receita da plataforma (30 dias)"
          value={d ? money(d.platform_revenue_30d_cents) : "—"}
          hint={d ? `Total histórico: ${money(d.platform_revenue_cents)}` : undefined}
        />
        <Metric
          label="Novas empresas (30 dias)"
          value={d ? String(d.new_companies_30d) : "—"}
          hint={d ? `Mês atual: ${d.new_companies_month} · Mês anterior: ${d.new_companies_prev_month}` : undefined}
        />
        <Metric
          label="Cancelamentos (30 dias)"
          value={d ? String(d.cancellations_30d) : "—"}
        />
        <Metric
          label="Taxa de conversão"
          value={d ? `${(d.conversion_rate * 100).toFixed(1)}%` : "—"}
          hint="Empresas com assinatura ativa ou teste / total de empresas"
        />
        <Metric
          label="Crescimento mensal"
          value={d ? `${d.monthly_growth_pct > 0 ? "+" : ""}${d.monthly_growth_pct.toFixed(1)}%` : "—"}
          hint="Novas empresas do mês atual vs. mês anterior"
        />
        <Metric
          label="Assinaturas canceladas"
          value={d ? String(d.cancelled_subscriptions) : "—"}
        />
      </div>

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-2">Receita recorrente por plano</p>
        {(d?.revenue_by_plan ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma assinatura ativa registrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-1 pr-3">Plano</th>
                  <th className="py-1 pr-3">Assinaturas ativas</th>
                  <th className="py-1">MRR</th>
                </tr>
              </thead>
              <tbody>
                {(d?.revenue_by_plan ?? []).map((row) => (
                  <tr key={row.plan} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="py-1.5 pr-3">{row.plan}</td>
                    <td className="py-1.5 pr-3 font-mono-num">{row.active}</td>
                    <td className="py-1.5 font-mono-num">{money(row.mrr_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
