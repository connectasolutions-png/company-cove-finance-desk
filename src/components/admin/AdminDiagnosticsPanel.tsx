import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, XCircle } from "lucide-react";
import {
  centralApi,
  type DiagnosticsCheckStatus,
  type DiagnosticsPayload,
} from "@/services/admin";

const STATUS_LABEL: Record<DiagnosticsCheckStatus, string> = {
  ok: "Aprovado",
  attention: "Atenção",
  blocked: "Bloqueado",
  external: "Dependência externa",
};

const STATUS_COLOR: Record<DiagnosticsCheckStatus, string> = {
  ok: "var(--good)",
  attention: "var(--warn)",
  blocked: "var(--bad)",
  external: "var(--info)",
};

function StatusIcon({ status }: { status: DiagnosticsCheckStatus }) {
  if (status === "ok") return <CheckCircle2 className="w-4 h-4" />;
  if (status === "blocked") return <XCircle className="w-4 h-4" />;
  if (status === "external") return <Clock className="w-4 h-4" />;
  return <AlertTriangle className="w-4 h-4" />;
}

/**
 * Etapa 40 — Diagnóstico da versão publicada.
 * Somente leitura: verifica ambiente, banco e pendências externas sem expor segredos.
 */
export function AdminDiagnosticsPanel() {
  const q = useQuery<DiagnosticsPayload>({
    queryKey: ["admin", "diagnostics"],
    queryFn: () => centralApi.diagnostics(),
    retry: false,
  });

  const history = useQuery({
    queryKey: ["admin", "diagnostics-history"],
    queryFn: () => centralApi.diagnosticsHistory(),
    retry: false,
  });

  if (q.isPending) {
    return (
      <section className="cf-card p-6 text-sm" role="status">
        Executando diagnóstico da versão publicada...
      </section>
    );
  }

  if (q.isError || !q.data) {
    return (
      <section className="cf-card p-6 space-y-2">
        <h2 className="text-xl font-bold">Diagnóstico da versão publicada</h2>
        <p className="text-sm" style={{ color: "var(--bad)" }}>
          {q.error instanceof Error
            ? q.error.message
            : "Não foi possível executar o diagnóstico agora."}
        </p>
        <button
          type="button"
          onClick={() => void q.refetch()}
          className="cf-btn-secondary px-3 py-2 text-sm inline-flex items-center gap-2"
        >
          <RefreshCw className="w-4 h-4" /> Tentar novamente
        </button>
      </section>
    );
  }

  const data = q.data;
  const areas = Array.from(new Set(data.checks.map((c) => c.area)));

  return (
    <div className="space-y-4">
      <section className="cf-card p-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="cf-eyebrow">Etapa 40</p>
            <h2 className="text-xl font-bold">Diagnóstico da versão publicada</h2>
            <p className="text-sm mt-1" style={{ color: "var(--ink-2)" }}>
              Inspeção somente leitura de ambiente, banco e pendências externas. Nenhum segredo é
              exibido e nenhuma alteração é feita nos dados.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void q.refetch()}
            className="cf-btn-secondary px-3 py-2 text-sm inline-flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" /> Executar novamente
          </button>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold"
            style={{
              color: STATUS_COLOR[data.status],
              backgroundColor: "var(--surface-2, var(--surface))",
            }}
          >
            <StatusIcon status={data.status} /> {STATUS_LABEL[data.status]}
          </span>
          <span
            className="rounded-full px-2.5 py-1"
            style={{ backgroundColor: "var(--surface-2, var(--surface))", color: "var(--ink-2)" }}
          >
            Aprovados: {data.summary.ok}
          </span>
          <span
            className="rounded-full px-2.5 py-1"
            style={{ backgroundColor: "var(--surface-2, var(--surface))", color: "var(--ink-2)" }}
          >
            Atenção: {data.summary.attention}
          </span>
          <span
            className="rounded-full px-2.5 py-1"
            style={{ backgroundColor: "var(--surface-2, var(--surface))", color: "var(--ink-2)" }}
          >
            Bloqueados: {data.summary.blocked}
          </span>
          <span
            className="rounded-full px-2.5 py-1"
            style={{ backgroundColor: "var(--surface-2, var(--surface))", color: "var(--ink-2)" }}
          >
            Externos: {data.summary.external}
          </span>
        </div>
        <p className="text-xs" style={{ color: "var(--ink-3)" }}>
          Executado em {new Date(data.executed_at).toLocaleString("pt-BR")}. Este diagnóstico não
          aprova a publicação: confirme também os itens externos no painel do agendador e no backup.
        </p>
      </section>

      {areas.map((area) => (
        <section key={area} className="cf-card p-5 space-y-3">
          <h3 className="font-display font-bold text-base">{area}</h3>
          <ul className="space-y-2">
            {data.checks
              .filter((c) => c.area === area)
              .map((check) => (
                <li
                  key={check.key}
                  className="rounded-xl p-3"
                  style={{ backgroundColor: "var(--surface-2, var(--surface))" }}
                >
                  <div className="flex items-start gap-2">
                    <span style={{ color: STATUS_COLOR[check.status] }} className="mt-0.5">
                      <StatusIcon status={check.status} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        {check.label}{" "}
                        <span className="text-xs font-normal" style={{ color: STATUS_COLOR[check.status] }}>
                          · {STATUS_LABEL[check.status]}
                        </span>
                      </p>
                      <p className="text-xs mt-1" style={{ color: "var(--ink-2)" }}>
                        {check.detail}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
          </ul>
        </section>
      ))}

      {history.data && history.data.length > 0 && (
        <section className="cf-card p-5 space-y-2">
          <h3 className="font-display font-bold text-base">Últimas execuções</h3>
          <ul className="space-y-1 text-xs" style={{ color: "var(--ink-2)" }}>
            {history.data.map((row) => (
              <li key={row.id}>
                {new Date(row.executed_at).toLocaleString("pt-BR")} — {STATUS_LABEL[row.status]} (
                {row.summary.ok ?? 0} aprovados, {row.summary.blocked ?? 0} bloqueados)
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
