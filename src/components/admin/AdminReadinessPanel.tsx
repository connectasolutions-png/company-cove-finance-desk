import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { centralApi, type ReadinessItem } from "@/services/admin";

const STATUS_LABEL: Record<string, string> = {
  passed: "Passou",
  failed: "Falhou",
  pending_external: "Depende do cliente",
  warning: "Atenção",
};

function statusColor(status: string): string {
  if (status === "passed") return "var(--good)";
  if (status === "failed") return "var(--bad)";
  if (status === "pending_external" || status === "warning") return "var(--warn)";
  return "var(--ink-3)";
}

function StatusIcon({ status }: { status: string }) {
  if (status === "passed") return <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: statusColor(status) }} />;
  if (status === "failed") return <XCircle className="h-4 w-4 shrink-0" style={{ color: statusColor(status) }} />;
  if (status === "pending_external") return <Clock className="h-4 w-4 shrink-0" style={{ color: statusColor(status) }} />;
  return <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: statusColor(status) }} />;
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

function ItemRow({ item }: { item: ReadinessItem }) {
  return (
    <li className="flex items-start gap-2 py-2 border-t" style={{ borderColor: "var(--border)" }}>
      <StatusIcon status={item.status} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">
          {item.label}
          {item.blocking ? (
            <span className="ml-2 text-[10px] uppercase tracking-wide" style={{ color: "var(--bad)" }}>
              bloqueante
            </span>
          ) : null}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">{item.detail}</p>
        <p className="text-[11px] mt-1" style={{ color: statusColor(item.status) }}>
          {STATUS_LABEL[item.status] ?? item.status}
        </p>
      </div>
    </li>
  );
}

export function AdminReadinessPanel() {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin", "central-readiness"],
    queryFn: () => centralApi.readiness(),
    retry: false,
  });
  const run = useMutation({
    mutationFn: () => centralApi.runReadiness(),
    onSuccess: (payload) => {
      qc.setQueryData(["admin", "central-readiness"], payload);
      setMessage("Relatório de prontidão executado e registrado no histórico.");
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const d = q.data;
  const s = d?.summary;
  const areas = Array.from(new Set((d?.items ?? []).map((i) => i.area)));
  const overallLabel =
    d?.overall_status === "ready"
      ? "Pronto para produção"
      : d?.overall_status === "ready_with_pending"
        ? "Pronto com pendências externas"
        : "Não pronto";

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5" style={{ color: "var(--accent)" }} />
          <div>
            <p className="text-sm font-semibold">Homologação final e prontidão para produção</p>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {d
                ? `Leitura em ${new Date(d.generated_at).toLocaleString("pt-BR")} · evidências reais do banco e do servidor.`
                : "Carregando relatório..."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void q.refetch()}
            className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            disabled={q.isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} /> Atualizar
          </button>
          <button
            type="button"
            onClick={() => void run.mutate()}
            className="cf-btn-primary px-3 py-1.5 text-xs"
            disabled={run.isPending}
          >
            {run.isPending ? "Executando..." : "Executar e registrar"}
          </button>
        </div>
      </div>

      {message ? (
        <p role="status" className="cf-card p-3 text-xs" style={{ color: "var(--ink-2)" }}>
          {message}
        </p>
      ) : null}
      {q.isError ? (
        <p role="alert" className="cf-card p-4 text-sm">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar o relatório de prontidão."}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          label="Situação geral"
          value={d ? overallLabel : "—"}
          hint={s ? `${s.passed}/${s.total} verificações aprovadas` : undefined}
        />
        <Metric label="Falhas" value={s ? String(s.failed) : "—"} hint="Itens que exigem correção" />
        <Metric
          label="Dependem do cliente"
          value={s ? String(s.pending_external) : "—"}
          hint="Credenciais, autorização externa ou teste manual"
        />
        <Metric
          label="Bloqueadores"
          value={s ? String(s.blockers.length) : "—"}
          hint={s && s.blockers.length > 0 ? s.blockers.slice(0, 4).join(", ") : "Nenhum"}
        />
      </div>

      {s && s.blockers.length > 0 ? (
        <div
          className="cf-card p-4 text-xs"
          style={{ backgroundColor: "var(--warn-soft, var(--surface-2))", color: "var(--ink)" }}
        >
          <p className="font-semibold mb-1">O que ainda impede a publicação</p>
          <p className="text-muted-foreground">
            Resolva os itens bloqueantes abaixo antes de publicar. O sistema não é declarado pronto enquanto
            houver bloqueador crítico.
          </p>
        </div>
      ) : null}

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-1">Relatório objetivo</p>
        <p className="text-xs text-muted-foreground mb-2">
          O que foi testado, o que passou, o que falhou e o que depende do cliente.
        </p>
        {q.isLoading ? (
          <p className="text-xs text-muted-foreground">Carregando verificações...</p>
        ) : (
          <div className="space-y-4">
            {areas.map((area) => (
              <div key={area}>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{area}</p>
                <ul>
                  {(d?.items ?? [])
                    .filter((i) => i.area === area)
                    .map((item) => (
                      <ItemRow key={item.key} item={item} />
                    ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {d?.history && d.history.length > 0 ? (
        <section className="cf-card p-4">
          <p className="text-sm font-semibold mb-2">Histórico de execuções</p>
          <ul className="space-y-1">
            {d.history.map((h) => (
              <li key={h.id} className="flex items-center justify-between text-xs py-1 border-t" style={{ borderColor: "var(--border)" }}>
                <span>{new Date(h.executed_at).toLocaleString("pt-BR")}</span>
                <span style={{ color: h.ready_for_production ? "var(--good)" : "var(--warn)" }}>
                  {h.overall_status === "ready"
                    ? "Pronto"
                    : h.overall_status === "ready_with_pending"
                      ? "Pronto com pendências"
                      : "Não pronto"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
