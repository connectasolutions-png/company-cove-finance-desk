import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { centralApi, type FinalAuditItem, type FinalAuditPayload } from "@/services/admin";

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

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <section className="cf-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold mt-1 font-mono-num">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground mt-1">{hint}</p> : null}
    </section>
  );
}

function ItemRow({ item }: { item: FinalAuditItem }) {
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

export function AdminFinalAuditPanel() {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin", "central-final-audit"],
    queryFn: () => centralApi.finalAudit(),
    retry: false,
  });
  const run = useMutation({
    mutationFn: () => centralApi.runFinalAudit(),
    onSuccess: (payload) => {
      qc.setQueryData(["admin", "central-final-audit"], payload);
      setMessage("Auditoria final executada e registrada no histórico.");
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const d: FinalAuditPayload | undefined = q.data;
  const s = d?.summary;
  const areas = Array.from(new Set((d?.items ?? []).map((i) => i.area)));
  const overallLabel =
    d?.overall_status === "approved"
      ? "Aprovada"
      : d?.ready_for_production
        ? "Aprovada com pendências externas"
        : "Reprovada — há bloqueadores";

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5" style={{ color: "var(--accent)" }} />
          <div>
            <p className="text-sm font-semibold">Auditoria final consolidada</p>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {d
                ? `Leitura em ${new Date(d.generated_at).toLocaleString("pt-BR")} · evidências reais do banco, prontidão e checklist de validação.`
                : "Carregando auditoria..."}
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
            <ClipboardCheck className="h-3.5 w-3.5" />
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
        <p role="alert" className="cf-card p-4 text-sm" style={{ color: "var(--bad)" }}>
          {q.error instanceof Error ? q.error.message : "Erro ao carregar a auditoria final."}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          label="Situação geral"
          value={d ? overallLabel : "—"}
          hint={s ? `${s.counts.approved}/${s.total} verificações aprovadas` : undefined}
        />
        <Metric label="Reprovadas" value={s ? String(s.counts.reproved) : "—"} hint="Exigem correção imediata" />
        <Metric
          label="Pendências externas"
          value={s ? String(s.counts.external_pending) : "—"}
          hint="Credenciais, autorização externa ou publicação"
        />
        <Metric
          label="Bloqueadores"
          value={s ? String(s.blocking_pending.length) : "—"}
          hint={s && s.blocking_pending.length > 0 ? s.blocking_pending.slice(0, 4).join(", ") : "Nenhum"}
        />
      </div>

      {s && s.blocking_pending.length > 0 ? (
        <div
          className="cf-card p-4 text-xs"
          style={{ backgroundColor: "var(--warn-soft, var(--surface-2))", color: "var(--ink)" }}
        >
          <p className="font-semibold mb-1">O que ainda impede a finalização</p>
          <p className="text-muted-foreground">
            Resolva os itens bloqueantes abaixo antes de publicar. O sistema não é declarado pronto enquanto
            houver bloqueador crítico.
          </p>
        </div>
      ) : null}

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-1">Relatório consolidado</p>
        <p className="text-xs text-muted-foreground mb-2">
          Estrutura e segurança do banco, integridade financeira, isolamento entre empresas, planos, PWA,
          integrações, backup, privacidade e checklist de validação.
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
          <p className="text-sm font-semibold mb-2">Histórico de auditorias</p>
          <ul className="space-y-1">
            {d.history.map((h) => (
              <li
                key={h.id}
                className="flex items-center justify-between text-xs py-1 border-t"
                style={{ borderColor: "var(--border)" }}
              >
                <span>{new Date(h.executed_at).toLocaleString("pt-BR")}</span>
                <span style={{ color: h.ready_for_production ? "var(--good)" : "var(--warn)" }}>
                  {h.overall_status === "approved"
                    ? "Aprovada"
                    : h.overall_status === "approved_with_pending"
                      ? "Aprovada com pendências"
                      : "Reprovada"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
