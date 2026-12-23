import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { adminRequest } from "@/services/admin";

interface AdminOpsPayload {
  generated_at: string;
  window_hours: number;
  events: Array<Record<string, unknown>>;
  alerts: Array<Record<string, unknown>>;
  counts_by_category: Record<string, number>;
  counts_by_severity: Record<string, number>;
  webhook_failures: number;
  pending_messages_overdue: number;
  ai_usage_window: number;
  ai_errors_window: number;
  privacy_pending: number;
  availability: { status: string; reason: string };
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <section className="cf-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground mt-1">{hint}</p> : null}
    </section>
  );
}

export function AdminOpsPanel() {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin", "ops"],
    queryFn: () => adminRequest<AdminOpsPayload>("ops"),
    retry: false,
  });

  const setAlert = useMutation({
    mutationFn: (input: { alert_id: string; status: string }) =>
      adminRequest("ops-alert", { method: "POST", body: input }),
    onSuccess: async () => {
      setMessage("Alerta atualizado.");
      await qc.invalidateQueries({ queryKey: ["admin", "ops"] });
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const data = q.data;
  const status = data?.availability.status ?? "ok";
  const statusLabel =
    status === "ok" ? "Operação normal" : status === "degraded" ? "Operação degradada" : "Incidente crítico";

  return (
    <div className="space-y-4">
      <div className="cf-card p-4">
        <p className="text-sm font-semibold">Observabilidade da plataforma — {statusLabel}</p>
        <p className="text-xs text-muted-foreground mt-1">
          {data?.availability.reason ?? "Carregando indicadores operacionais..."}
        </p>
        {message ? <p className="text-xs mt-2">{message}</p> : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Eventos na janela" value={String(data?.events.length ?? 0)} hint={`Últimas ${data?.window_hours ?? 24}h`} />
        <Metric label="Falhas de webhook" value={String(data?.webhook_failures ?? 0)} />
        <Metric label="Mensagens vencidas" value={String(data?.pending_messages_overdue ?? 0)} />
        <Metric label="Solicitações LGPD em aberto" value={String(data?.privacy_pending ?? 0)} />
        <Metric label="Uso de IA na janela" value={String(data?.ai_usage_window ?? 0)} />
        <Metric label="Erros de IA na janela" value={String(data?.ai_errors_window ?? 0)} />
      </div>

      <section className="cf-card p-4 space-y-2">
        <p className="text-sm font-semibold">Alertas administrativos</p>
        {(data?.alerts ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum alerta operacional registrado.</p>
        ) : (
          <div className="space-y-2">
            {(data?.alerts ?? []).map((a, idx) => (
              <div key={String(a["id"] ?? idx)} className="border-t pt-2 text-xs" style={{ borderColor: "var(--border)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    [{String(a["severity"] ?? "warn")}] {String(a["title"] ?? "")}
                  </span>
                  <span className="text-muted-foreground">{String(a["status"] ?? "open")}</span>
                </div>
                <p className="text-muted-foreground mt-1">{String(a["detail"] ?? "")}</p>
                {String(a["status"] ?? "open") === "open" ? (
                  <button
                    type="button"
                    disabled={setAlert.isPending}
                    onClick={() => void setAlert.mutateAsync({ alert_id: String(a["id"]), status: "acknowledged" })}
                    className="cf-btn-secondary px-2 py-1 text-[11px] mt-1.5"
                  >
                    Reconhecer alerta
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="cf-card p-4 space-y-2">
        <p className="text-sm font-semibold">Eventos operacionais recentes</p>
        {(data?.events ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum evento registrado na janela analisada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1.5 pr-3">Categoria</th>
                  <th className="py-1.5 pr-3">Severidade</th>
                  <th className="py-1.5 pr-3">Origem</th>
                  <th className="py-1.5 pr-3">Mensagem</th>
                </tr>
              </thead>
              <tbody>
                {(data?.events ?? []).slice(0, 30).map((e, idx) => (
                  <tr key={String(e["id"] ?? idx)} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="py-1.5 pr-3">{String(e["category"] ?? "—")}</td>
                    <td className="py-1.5 pr-3">{String(e["severity"] ?? "info")}</td>
                    <td className="py-1.5 pr-3">{String(e["source"] ?? "—")}</td>
                    <td className="py-1.5 pr-3 max-w-[420px] truncate">{String(e["message"] ?? "")}</td>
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
