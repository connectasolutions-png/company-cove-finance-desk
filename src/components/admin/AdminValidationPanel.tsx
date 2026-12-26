import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock, Play, RefreshCw, XCircle } from "lucide-react";
import { centralApi, type ValidationItem, type ValidationPayload } from "@/services/admin";
import { AdminValidationTests } from "@/components/admin/AdminValidationTests";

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

function ItemRow({ item }: { item: ValidationItem }) {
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

export function AdminValidationPanel() {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin", "central-validation"],
    queryFn: () => centralApi.validation(),
    retry: false,
  });

  const run = useMutation({
    mutationFn: () => centralApi.runValidation(),
    onSuccess: (payload) => {
      qc.setQueryData(["admin", "central-validation"], payload);
      setMessage("Validação executada e registrada no histórico.");
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const data: ValidationPayload | undefined = q.data;
  const summary = data?.summary;
  const areas = Array.from(new Set((data?.items ?? []).map((i) => i.area)));
  const counts = summary?.counts;

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ClipboardCheck className="h-5 w-5" style={{ color: "var(--accent)" }} />
          <div>
            <p className="text-sm font-semibold">Checklist de prontidão para produção</p>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {data
                ? `Leitura em ${new Date(data.generated_at).toLocaleString("pt-BR")} · a publicação é uma ação manual do titular no Lovable.`
                : "Carregando verificações..."}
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
            className="cf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            disabled={run.isPending}
          >
            <Play className="h-3.5 w-3.5" /> Executar testes controlados
          </button>
        </div>
      </div>

      {message ? (
        <p role="status" className="cf-card p-3 text-xs" style={{ color: "var(--ink-2)" }}>
          {message}
        </p>
      ) : null}
      {q.isError ? (
        <p role="alert" className="cf-card p-3 text-xs" style={{ color: "var(--bad)" }}>
          {q.error instanceof Error ? q.error.message : "Erro ao carregar a validação."}
        </p>
      ) : null}

      {counts ? (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
          {(["approved", "partial", "external_pending", "not_tested", "reproved"] as const).map((k) => (
            <section key={k} className="cf-card p-3">
              <p className="text-[11px] text-muted-foreground">{STATUS_LABEL[k]}</p>
              <p className="text-2xl font-bold font-mono-num" style={{ color: statusColor(k) }}>
                {counts[k]}
              </p>
            </section>
          ))}
        </div>
      ) : null}

      {summary ? (
        <section
          className="cf-card p-4"
          style={{ borderColor: summary.ready_for_publish ? "var(--good)" : "var(--warn)" }}
        >
          <p className="text-sm font-semibold" style={{ color: summary.ready_for_publish ? "var(--good)" : "var(--warn)" }}>
            {summary.ready_for_publish
              ? "Todos os itens bloqueantes aprovados — publicação ainda depende de autorização do titular."
              : `${summary.blocking_pending.length} item(ns) bloqueante(s) pendente(s) antes de publicar.`}
          </p>
          {summary.blocking_pending.length > 0 ? (
            <p className="text-xs text-muted-foreground mt-1">
              Pendências bloqueantes: {summary.blocking_pending.join(", ")}
            </p>
          ) : null}
        </section>
      ) : null}

      {q.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Carregando checklist...
        </p>
      ) : (
        areas.map((area) => (
          <section key={area} className="cf-card p-4">
            <h3 className="text-sm font-semibold mb-1">{area}</h3>
            <ul>
              {(data?.items ?? [])
                .filter((i) => i.area === area)
                .map((item) => (
                  <ItemRow key={item.key} item={item} />
                ))}
            </ul>
          </section>
        ))
      )}

      <AdminValidationTests data={data} />
    </div>
  );
}
