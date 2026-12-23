import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, AlertTriangle, XCircle, RefreshCw, Rocket } from "lucide-react";
import { centralApi, type LaunchAutoItem, type LaunchManualItem } from "@/services/admin";

const STATUS_LABEL: Record<string, string> = {
  ok: "OK",
  attention: "Atenção",
  blocked: "Bloqueado",
  pending: "Pendente",
  not_applicable: "Não se aplica",
};

function statusColor(status: string): string {
  if (status === "ok") return "var(--good)";
  if (status === "blocked") return "var(--bad)";
  if (status === "attention" || status === "pending") return "var(--warn)";
  return "var(--ink-3)";
}

function StatusIcon({ status }: { status: string }) {
  if (status === "ok") return <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: statusColor(status) }} />;
  if (status === "blocked") return <XCircle className="h-4 w-4 shrink-0" style={{ color: statusColor(status) }} />;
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

function AutoRow({ item }: { item: LaunchAutoItem }) {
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
      </div>
      <span className="text-[11px] font-semibold shrink-0" style={{ color: statusColor(item.status) }}>
        {STATUS_LABEL[item.status] ?? item.status}
      </span>
    </li>
  );
}

function ManualRow({
  item,
  saving,
  onSave,
}: {
  item: LaunchManualItem;
  saving: boolean;
  onSave: (key: string, status: string, notes: string, evidence: string) => void;
}) {
  const [notes, setNotes] = useState(item.notes);
  const [evidence, setEvidence] = useState(item.evidence);
  const dirty = notes !== item.notes || evidence !== item.evidence;

  return (
    <li className="py-3 border-t space-y-2" style={{ borderColor: "var(--border)" }}>
      <div className="flex items-start gap-2">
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
          <p className="text-xs text-muted-foreground mt-0.5">{item.hint}</p>
        </div>
        <span className="text-[11px] font-semibold shrink-0" style={{ color: statusColor(item.status) }}>
          {STATUS_LABEL[item.status] ?? item.status}
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className="cf-input text-xs"
          placeholder="Observação (opcional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={1000}
        />
        <input
          className="cf-input text-xs"
          placeholder="Evidência (link, protocolo, data)"
          value={evidence}
          onChange={(e) => setEvidence(e.target.value)}
          maxLength={500}
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {(["ok", "blocked", "not_applicable", "pending"] as const).map((st) => (
          <button
            key={st}
            type="button"
            disabled={saving}
            onClick={() => onSave(item.key, st, notes, evidence)}
            className={
              item.status === st
                ? "cf-btn-primary px-2.5 py-1 text-[11px]"
                : "cf-btn-secondary px-2.5 py-1 text-[11px]"
            }
          >
            {STATUS_LABEL[st]}
          </button>
        ))}
        {dirty ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => onSave(item.key, item.status, notes, evidence)}
            className="cf-btn-secondary px-2.5 py-1 text-[11px]"
          >
            Salvar anotação
          </button>
        ) : null}
      </div>
    </li>
  );
}

export function AdminLaunchPanel() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["admin", "central-launch"],
    queryFn: () => centralApi.launch(),
    retry: false,
  });

  const save = useMutation({
    mutationFn: (body: { check_key: string; status: string; notes?: string; evidence?: string }) =>
      centralApi.saveLaunchCheck(body),
    onSuccess: (data) => {
      setError(null);
      queryClient.setQueryData(["admin", "central-launch"], data);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o item do checklist.");
    },
  });

  const d = q.data;
  const s = d?.summary;
  const autoByArea = new Map<string, LaunchAutoItem[]>();
  for (const item of d?.auto ?? []) {
    const list = autoByArea.get(item.area) ?? [];
    list.push(item);
    autoByArea.set(item.area, list);
  }
  const manualByArea = new Map<string, LaunchManualItem[]>();
  for (const item of d?.manual ?? []) {
    const list = manualByArea.get(item.area) ?? [];
    list.push(item);
    manualByArea.set(item.area, list);
  }

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Rocket className="h-5 w-5 mt-0.5" style={{ color: "var(--accent)" }} />
          <div>
            <p className="text-sm font-semibold">Prontidão para publicação (go-live)</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-2xl">
              Verificações automáticas calculadas em tempo real (existência de variáveis de servidor,
              Mercado Pago, Evolution, cron, backup, privacidade, domínios e operação) e checklist manual
              do titular. Nenhuma variável secreta é exibida — apenas se está presente no servidor.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void q.refetch()}
          className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} />
          Atualizar
        </button>
      </div>

      {q.isError ? (
        <p role="alert" className="cf-card p-4 text-sm">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar a prontidão de publicação."}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="cf-card p-4 text-sm" style={{ color: "var(--bad)" }}>
          {error}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          label="Situação geral"
          value={s ? (s.ready ? "Pronto" : "Pendências") : "—"}
          hint={
            s
              ? s.ready
                ? "Nenhum item bloqueante pendente."
                : `${s.blocking_pending.length} item(ns) bloqueante(s) pendente(s).`
              : undefined
          }
        />
        <Metric
          label="Verificações automáticas"
          value={s ? `${s.auto_ok}/${s.auto_total}` : "—"}
          hint={s ? `${s.auto_attention} atenção · ${s.auto_blocked} bloqueada(s)` : undefined}
        />
        <Metric
          label="Checklist manual"
          value={s ? `${s.manual_ok}/${s.manual_total}` : "—"}
          hint={s ? `${s.manual_pending} pendente(s) · ${s.manual_blocked} bloqueado(s)` : undefined}
        />
        <Metric
          label="Itens bloqueantes pendentes"
          value={s ? String(s.blocking_pending.length) : "—"}
          hint={s && s.blocking_pending.length > 0 ? s.blocking_pending.slice(0, 4).join(", ") : "Nenhum"}
        />
      </div>

      {s && s.blocking_pending.length > 0 ? (
        <div
          className="cf-card p-4 text-xs"
          style={{ backgroundColor: "var(--warn-soft, var(--surface-2))", color: "var(--ink)" }}
        >
          <p className="font-semibold mb-1">Pendências bloqueantes antes de publicar</p>
          <p className="text-muted-foreground">
            Resolva os itens marcados como <strong>bloqueante</strong> nas listas abaixo. Itens de atenção
            não impedem a publicação, mas devem ser acompanhados.
          </p>
        </div>
      ) : null}

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-1">Verificações automáticas</p>
        <p className="text-xs text-muted-foreground mb-2">
          Calculadas pelo servidor a cada carregamento. Nenhum valor secreto é retornado.
        </p>
        {q.isLoading ? (
          <p className="text-xs text-muted-foreground">Carregando verificações...</p>
        ) : (
          <div className="space-y-4">
            {Array.from(autoByArea.entries()).map(([area, items]) => (
              <div key={area}>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{area}</p>
                <ul>
                  {items.map((item) => (
                    <AutoRow key={item.key} item={item} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="cf-card p-4">
        <p className="text-sm font-semibold mb-1">Checklist manual do titular</p>
        <p className="text-xs text-muted-foreground mb-2">
          Marque cada item conforme a conferência no painel do provedor. Cada alteração é registrada com
          responsável e data no histórico administrativo.
        </p>
        {q.isLoading ? (
          <p className="text-xs text-muted-foreground">Carregando checklist...</p>
        ) : (
          <div className="space-y-4">
            {Array.from(manualByArea.entries()).map(([area, items]) => (
              <div key={area}>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{area}</p>
                <ul>
                  {items.map((item) => (
                    <ManualRow
                      key={item.key}
                      item={item}
                      saving={save.isPending}
                      onSave={(key, status, notes, evidence) =>
                        save.mutate({ check_key: key, status, notes, evidence })
                      }
                    />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
