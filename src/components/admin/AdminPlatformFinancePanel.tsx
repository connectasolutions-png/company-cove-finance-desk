import { useQuery } from "@tanstack/react-query";
import { centralApi } from "@/services/admin";

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dateBR(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("pt-BR");
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <section className="cf-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold mt-1 font-mono-num">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground mt-1">{hint}</p> : null}
    </section>
  );
}

export function AdminPlatformFinancePanel() {
  const q = useQuery({
    queryKey: ["admin", "central-finance"],
    queryFn: () => centralApi.finance(),
    retry: false,
  });
  const d = q.data;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Financeiro da plataforma</p>
        <p className="text-xs text-muted-foreground mt-1">
          Receita de assinaturas e compras de planos oficiais do Connect Finance, receita por
          parceiro, comissões e inadimplência da plataforma. O dinheiro recebido pelas empresas
          clientes não entra neste relatório.
        </p>
      </div>

      {q.isError ? (
        <p role="alert" className="cf-card p-4 text-sm">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar o financeiro."}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Metric
          label="Receita de assinaturas (total)"
          value={d ? money(d.subscription_revenue_cents) : "—"}
          hint={d ? `${d.subscription_revenue_count} pagamento(s) aprovado(s)` : undefined}
        />
        <Metric
          label="Comissões a pagar"
          value={d ? money(d.commissions_pending_cents) : "—"}
          hint="Pendentes e aprovadas ainda não repassadas"
        />
        <Metric
          label="Comissões pagas"
          value={d ? money(d.commissions_paid_cents) : "—"}
          hint="Repasses registrados"
        />
        <Metric
          label="Cancelamentos"
          value={d ? String(d.cancellations_count) : "—"}
          hint="Assinaturas canceladas"
        />
        <Metric
          label="Inadimplência da plataforma"
          value={d ? String(d.platform_delinquency_count) : "—"}
          hint={d ? `${money(d.platform_delinquency_cents)} em assinaturas vencidas` : undefined}
        />
      </div>

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-2">Receita e comissões por parceiro</p>
        {(d?.revenue_by_partner ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma receita vinculada a parceiros.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-1 pr-3">Parceiro</th>
                  <th className="py-1 pr-3">Receita gerada</th>
                  <th className="py-1 pr-3">Comissões a pagar</th>
                  <th className="py-1">Comissões pagas</th>
                </tr>
              </thead>
              <tbody>
                {(d?.revenue_by_partner ?? []).map((row) => (
                  <tr key={row.partner_id} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="py-1.5 pr-3">{row.partner_name}</td>
                    <td className="py-1.5 pr-3 font-mono-num">{money(row.revenue_cents)}</td>
                    <td className="py-1.5 pr-3 font-mono-num">{money(row.commissions_pending_cents)}</td>
                    <td className="py-1.5 font-mono-num">{money(row.commissions_paid_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-2">Histórico de repasses de comissão</p>
        {(d?.payouts ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum repasse registrado.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {(d?.payouts ?? []).map((p) => (
              <li key={String(p["id"])}>
                {dateBR(p["paid_at"])} · {String(p["partner_name"] ?? "Parceiro")} ·{" "}
                <strong>{money(Number(p["amount_cents"] ?? 0))}</strong> ·{" "}
                {String(p["commissions_count"] ?? 0)} comissão(ões) · {String(p["method"] ?? "manual")}
                {p["reference"] ? ` · ${String(p["reference"])}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
