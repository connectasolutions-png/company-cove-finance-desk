import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, Play, RefreshCw, XCircle } from "lucide-react";
import { centralApi, type FunctionalPayload, type FunctionalTestItem } from "@/services/admin";

const STATUS_LABEL: Record<string, string> = {
  approved: "Aprovado",
  reproved: "Reprovado",
  partial: "Parcial",
  external_pending: "Pendente externo",
  not_tested: "Não testado",
};

function statusColor(status: string): string {
  if (status === "approved") return "var(--good)";
  if (status === "reproved") return "var(--bad)";
  if (status === "partial" || status === "external_pending") return "var(--warn)";
  return "var(--ink-3)";
}

function StatusIcon({ status }: { status: string }) {
  if (status === "approved") return <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: statusColor(status) }} />;
  if (status === "reproved") return <XCircle className="h-4 w-4 shrink-0" style={{ color: statusColor(status) }} />;
  if (status === "not_tested") return <Clock className="h-4 w-4 shrink-0" style={{ color: statusColor(status) }} />;
  return <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: statusColor(status) }} />;
}

function ItemCard({ item }: { item: FunctionalTestItem }) {
  return (
    <li className="cf-card p-4 space-y-2">
      <div className="flex items-start gap-2">
        <StatusIcon status={item.status} />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>
            {item.module}
          </p>
          <p className="text-sm font-semibold">{item.scenario}</p>
        </div>
        <span className="text-[11px] font-semibold shrink-0" style={{ color: statusColor(item.status) }}>
          {STATUS_LABEL[item.status] ?? item.status}
        </span>
      </div>
      <dl className="grid gap-1 text-xs">
        <div>
          <dt className="inline font-semibold">Esperado: </dt>
          <dd className="inline" style={{ color: "var(--ink-2)" }}>{item.expected}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">Encontrado: </dt>
          <dd className="inline" style={{ color: "var(--ink-2)" }}>{item.found}</dd>
        </div>
        {item.fix ? (
          <div>
            <dt className="inline font-semibold">Correção / próximo passo: </dt>
            <dd className="inline" style={{ color: "var(--ink-2)" }}>{item.fix}</dd>
          </div>
        ) : null}
      </dl>
    </li>
  );
}

export function AdminFunctionalTestsPanel() {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin", "central-functional"],
    queryFn: () => centralApi.functionalTests(),
    retry: false,
  });
  const run = useMutation({
    mutationFn: () => centralApi.runFunctionalTests(),
    onSuccess: (payload: FunctionalPayload) => {
      qc.setQueryData(["admin", "central-functional"], payload);
      setMessage("Execução registrada. Nenhuma operação destrutiva, pagamento ou envio real foi realizado.");
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const data = q.data;
  const modules = Array.from(new Set((data?.items ?? []).map((i) => i.module)));

  return (
    <section className="space-y-4">
      <div className="cf-card p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Testes funcionais completos</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Verificações reais de planos, matriz de recursos, RLS, isolamento entre empresas, portal e
              parceiros. Fluxos que dependem de sessão real de cada perfil ficam como parciais até a
              confirmação em ambiente de homologação.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="cf-btn-secondary px-3 py-2 text-sm inline-flex items-center gap-2"
              onClick={() => q.refetch()}
              disabled={q.isFetching}
            >
              <RefreshCw className={`h-4 w-4 ${q.isFetching ? "animate-spin" : ""}`} />
              Atualizar
            </button>
            <button
              type="button"
              className="cf-btn-primary px-3 py-2 text-sm inline-flex items-center gap-2"
              onClick={() => run.mutate()}
              disabled={run.isPending}
            >
              <Play className="h-4 w-4" />
              {run.isPending ? "Executando..." : "Executar testes"}
            </button>
          </div>
        </div>
        {message ? <p className="text-xs" style={{ color: "var(--ink-2)" }}>{message}</p> : null}
        {q.error ? (
          <p className="text-xs" style={{ color: "var(--bad)" }}>
            {(q.error as Error).message}
          </p>
        ) : null}
        {data ? (
          <div className="flex flex-wrap gap-2 text-xs">
            <span
              className="rounded-full border px-2.5 py-1 font-medium"
              style={{ borderColor: "var(--border)", color: "var(--ink-2)" }}
            >
              Total: {data.summary.total}
            </span>
            {Object.entries(data.summary.counts).map(([status, count]) => (
              <span
                key={status}
                className="rounded-full border px-2.5 py-1 font-medium"
                style={{ borderColor: "var(--border)", color: statusColor(status) }}
              >
                {STATUS_LABEL[status] ?? status}: {count}
              </span>
            ))}
            <span
              className="rounded-full border px-2.5 py-1 font-semibold"
              style={{ borderColor: "var(--border)", color: statusColor(data.overall) }}
            >
              Resultado geral: {STATUS_LABEL[data.overall] ?? data.overall}
            </span>
          </div>
        ) : null}
        {data?.executed_at ? (
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            Última execução registrada em {new Date(data.executed_at).toLocaleString("pt-BR")}.
          </p>
        ) : (
          <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
            Nenhuma execução registrada ainda. Clique em "Executar testes" para gerar a matriz.
          </p>
        )}
      </div>

      {q.isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando matriz de testes...</p>
      ) : null}

      {modules.map((module) => (
        <div key={module} className="space-y-2">
          <h3 className="text-sm font-bold uppercase tracking-wide" style={{ color: "var(--ink-2)" }}>
            {module}
          </h3>
          <ul className="space-y-2">
            {(data?.items ?? [])
              .filter((i) => i.module === module)
              .map((item, idx) => (
                <ItemCard key={`${module}-${idx}`} item={item} />
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
