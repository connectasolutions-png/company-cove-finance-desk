import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Activity, AlertTriangle, Clock, RefreshCw, RotateCcw, ShieldCheck, Webhook } from "lucide-react";
import { centralApi, type PlatformHealthPayload } from "@/services/admin";
import {
  HealthStatusBadge,
  fmtHealthDateTime,
  fmtHealthRelative,
  healthStatusMeta,
} from "@/components/ops/HealthStatusBadge";

const INBOUND_LABEL: Record<string, string> = {
  received: "Recebido",
  processed: "Processado",
  rejected: "Rejeitado",
  duplicate: "Duplicado",
  failed: "Falha",
};

export function AdminHealthPanel() {
  const qc = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin", "central-health"],
    queryFn: () => centralApi.health(),
    retry: false,
  });

  const check = useMutation({
    mutationFn: () => centralApi.healthCheck(),
    onSuccess: async (data) => {
      qc.setQueryData(["admin", "central-health"], data);
      setMessage("Verificação registrada no histórico de saúde.");
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const reprocess = useMutation({
    mutationFn: (deliveryId: string) => centralApi.healthReprocessWebhook(deliveryId),
    onSuccess: async (r) => {
      setMessage(`Reprocessamento autorizado: ${r.delivered} entregue(s), ${r.failed} falha(s).`);
      await qc.invalidateQueries({ queryKey: ["admin", "central-health"] });
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const data: PlatformHealthPayload | undefined = q.data;
  const overall = data?.overall ?? "unverified";
  const meta = healthStatusMeta(overall);

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Activity className="h-5 w-5" style={{ color: meta.color }} />
          <div>
            <p className="text-sm font-semibold" style={{ color: meta.color }}>
              Saúde da plataforma: {meta.label}
            </p>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {data
                ? `Leitura em ${fmtHealthDateTime(data.generated_at)} · somente integrações e infraestrutura, sem dados financeiros das empresas.`
                : "Carregando verificações da plataforma..."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void q.refetch()}
            className="cf-btn-secondary px-3 py-1.5 text-xs"
            disabled={q.isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} /> Atualizar
          </button>
          <button
            type="button"
            onClick={() => void check.mutate()}
            className="cf-btn-primary px-3 py-1.5 text-xs"
            disabled={check.isPending}
          >
            <ShieldCheck className="h-3.5 w-3.5" /> {check.isPending ? "Verificando..." : "Verificar agora"}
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
          {(q.error as Error).message}
        </p>
      ) : null}

      {data && data.alerts.length > 0 ? (
        <div className="cf-card p-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>
            Alertas administrativos ({data.alerts.length})
          </p>
          <div className="grid gap-2 md:grid-cols-2">
            {data.alerts.map((a) => (
              <div
                key={a.key}
                className="rounded-lg border p-3 flex items-start gap-2"
                style={{
                  borderColor: "var(--line)",
                  backgroundColor:
                    a.severity === "critical" || a.severity === "error"
                      ? "color-mix(in srgb, var(--bad) 8%, transparent)"
                      : "color-mix(in srgb, var(--warn) 8%, transparent)",
                }}
              >
                <AlertTriangle
                  className="h-4 w-4 mt-0.5 shrink-0"
                  style={{ color: a.severity === "critical" || a.severity === "error" ? "var(--bad)" : "var(--warn)" }}
                />
                <div>
                  <p className="text-xs font-semibold">{a.title}</p>
                  <p className="text-[11px] mt-0.5" style={{ color: "var(--ink-2)" }}>
                    {a.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(data?.components ?? []).map((c) => (
          <section key={c.key} className="cf-card p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>
                  {c.group}
                </p>
                <p className="text-sm font-semibold truncate">{c.label}</p>
              </div>
              <HealthStatusBadge status={c.status} />
            </div>
            <p className="text-[11px] leading-relaxed" style={{ color: "var(--ink-2)" }}>
              {c.detail}
            </p>
            <p className="text-[10px]" style={{ color: "var(--ink-3)" }}>
              Verificado em {fmtHealthDateTime(c.checked_at)}
              {typeof c.latency_ms === "number" ? ` · ${c.latency_ms} ms` : ""}
            </p>
          </section>
        ))}
      </div>

      {data ? (
        <>
          {/* Etapa 72 — resumo de PWA/Web Push e do rate limit persistente. */}
          <div className="grid gap-3 sm:grid-cols-2">
            <section className="cf-card p-4 space-y-2">
              <p className="text-[10px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>
                PWA e notificações push
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p style={{ color: "var(--ink-3)" }}>Assinaturas ativas</p>
                  <p className="font-semibold">{data.pwa?.active_subscriptions ?? 0}</p>
                </div>
                <div>
                  <p style={{ color: "var(--ink-3)" }}>Empresas com push</p>
                  <p className="font-semibold">{data.pwa?.workspaces_with_push ?? 0}</p>
                </div>
                <div>
                  <p style={{ color: "var(--ink-3)" }}>Envios em 24h</p>
                  <p className="font-semibold">{data.pwa?.sent_24h ?? 0}</p>
                </div>
                <div>
                  <p style={{ color: "var(--ink-3)" }}>Chaves VAPID</p>
                  <p className="font-semibold" style={{ color: data.pwa?.vapid_configured ? "var(--good)" : "var(--warn)" }}>
                    {data.pwa?.vapid_configured ? "Configuradas" : "Pendentes"}
                  </p>
                </div>
              </div>
            </section>
            <section className="cf-card p-4 space-y-2">
              <p className="text-[10px] uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>
                Rate limit persistente (24h)
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p style={{ color: "var(--ink-3)" }}>Requisições contabilizadas</p>
                  <p className="font-semibold">{data.rate_limit?.hits_24h ?? 0}</p>
                </div>
                <div>
                  <p style={{ color: "var(--ink-3)" }}>Chaves distintas</p>
                  <p className="font-semibold">{data.rate_limit?.buckets_24h ?? 0}</p>
                </div>
              </div>
              {(data.rate_limit?.top_scopes ?? []).length > 0 ? (
                <p className="text-[11px]" style={{ color: "var(--ink-2)" }}>
                  Principais origens:{" "}
                  {(data.rate_limit?.top_scopes ?? []).map((s) => `${s.scope} (${s.hits})`).join(" · ")}
                </p>
              ) : (
                <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                  Nenhuma requisição contabilizada nas últimas 24h.
                </p>
              )}
            </section>
          </div>

          <section className="cf-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4" style={{ color: "var(--accent)" }} />
              <p className="text-sm font-semibold">Cron da plataforma</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <div>
                <p style={{ color: "var(--ink-3)" }}>Última execução</p>
                <p className="font-semibold">
                  {data.cron.last_run
                    ? `${fmtHealthDateTime(data.cron.last_run["created_at"])} (${fmtHealthRelative(data.cron.last_run["created_at"])})`
                    : "Sem registro"}
                </p>
              </div>
              <div>
                <p style={{ color: "var(--ink-3)" }}>Próxima execução estimada</p>
                <p className="font-semibold">
                  {data.cron.next_run_estimated
                    ? fmtHealthDateTime(data.cron.next_run_estimated)
                    : "Sem agendamento confirmado"}
                </p>
              </div>
              <div>
                <p style={{ color: "var(--ink-3)" }}>Duração da última execução</p>
                <p className="font-semibold">
                  {data.cron.last_run ? `${String(data.cron.last_run["duration_ms"] ?? 0)} ms` : "—"}
                </p>
              </div>
              <div>
                <p style={{ color: "var(--ink-3)" }}>Totais em 24h</p>
                <p className="font-semibold">
                  {data.cron.totals_24h.runs} exec. · {data.cron.totals_24h.processed} proc. ·{" "}
                  {data.cron.totals_24h.sent} env. · {data.cron.totals_24h.failed} falha(s)
                </p>
              </div>
            </div>
            {data.cron.history.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr style={{ color: "var(--ink-3)" }}>
                      <th className="text-left py-1 pr-3">Data</th>
                      <th className="text-right py-1 px-2">Processadas</th>
                      <th className="text-right py-1 px-2">Enviadas</th>
                      <th className="text-right py-1 px-2">Falhas</th>
                      <th className="text-right py-1 pl-2">Duração</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.cron.history.slice(0, 10).map((r, idx) => (
                      <tr key={String(r["id"] ?? idx)} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-1 pr-3">{fmtHealthDateTime(r["created_at"])}</td>
                        <td className="text-right py-1 px-2">{String(r["processed"] ?? 0)}</td>
                        <td className="text-right py-1 px-2">{String(r["sent"] ?? 0)}</td>
                        <td
                          className="text-right py-1 px-2"
                          style={{ color: Number(r["failed"] ?? 0) > 0 ? "var(--bad)" : undefined }}
                        >
                          {String(r["failed"] ?? 0)}
                        </td>
                        <td className="text-right py-1 pl-2">{String(r["duration_ms"] ?? 0)} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>

          <section className="cf-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Webhook className="h-4 w-4" style={{ color: "var(--accent)" }} />
              <p className="text-sm font-semibold">Webhooks da plataforma</p>
            </div>
            <div className="grid gap-2 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 text-xs">
              {[
                ["Webhooks ativos", `${data.webhooks.active}/${data.webhooks.total}`],
                ["Falhas de saída (24h)", data.webhooks.failed_24h],
                ["Eventos recebidos", data.webhooks.inbound_total],
                ["Entrada com falha", data.webhooks.inbound_failed],
                ["Assinatura inválida", data.webhooks.signature_failures],
                ["Empresas monitoradas", data.workspaces.length],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-lg border p-2" style={{ borderColor: "var(--line)" }}>
                  <p style={{ color: "var(--ink-3)" }}>{label}</p>
                  <p className="text-base font-bold font-mono-num">{String(value)}</p>
                </div>
              ))}
            </div>

            {data.webhooks.recent_failed.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold">Entregas com falha (reprocessamento autorizado)</p>
                {data.webhooks.recent_failed.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border p-2.5 flex flex-wrap items-center justify-between gap-2"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">
                        {d.event} · tentativa {d.attempts}/4
                      </p>
                      <p className="text-[11px] truncate" style={{ color: "var(--ink-2)" }}>
                        {d.last_error || "Sem detalhe do erro."}
                      </p>
                      <p className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                        {fmtHealthDateTime(d.created_at)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void reprocess.mutate(d.id)}
                      disabled={reprocess.isPending || d.attempts >= 4}
                      className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      <RotateCcw className={`h-3 w-3 ${reprocess.isPending ? "animate-spin" : ""}`} />
                      {d.attempts >= 4 ? "Limite atingido" : "Reprocessar"}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            {data.webhooks.recent_inbound.length > 0 ? (
              <div className="overflow-x-auto">
                <p className="text-xs font-semibold mb-1">Eventos recebidos recentes</p>
                <table className="w-full text-[11px]">
                  <thead>
                    <tr style={{ color: "var(--ink-3)" }}>
                      <th className="text-left py-1 pr-3">Recebido</th>
                      <th className="text-left py-1 px-2">Provedor</th>
                      <th className="text-left py-1 px-2">Evento</th>
                      <th className="text-left py-1 px-2">Status</th>
                      <th className="text-left py-1 px-2">Assinatura</th>
                      <th className="text-left py-1 pl-2">Erro</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.webhooks.recent_inbound.slice(0, 12).map((r) => (
                      <tr key={r.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-1 pr-3 whitespace-nowrap">{fmtHealthDateTime(r.received_at)}</td>
                        <td className="py-1 px-2">{r.provider}</td>
                        <td className="py-1 px-2">{r.event_type || "—"}</td>
                        <td className="py-1 px-2">{INBOUND_LABEL[r.status] ?? r.status}</td>
                        <td
                          className="py-1 px-2"
                          style={{
                            color:
                              r.signature_valid === false
                                ? "var(--bad)"
                                : r.signature_valid === true
                                  ? "var(--good)"
                                  : undefined,
                          }}
                        >
                          {r.signature_valid === false ? "Inválida" : r.signature_valid === true ? "Válida" : "—"}
                        </td>
                        <td className="py-1 pl-2 max-w-[220px] truncate">{r.last_error || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>

          <section className="cf-card p-4 space-y-3">
            <p className="text-sm font-semibold">Saúde das integrações por empresa</p>
            {data.workspaces.length === 0 ? (
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                Nenhuma empresa cadastrada.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr style={{ color: "var(--ink-3)" }}>
                      <th className="text-left py-1 pr-3">Empresa</th>
                      <th className="text-left py-1 px-2">Mercado Pago</th>
                      <th className="text-left py-1 px-2">WhatsApp</th>
                      <th className="text-left py-1 px-2">Domínios/SSL</th>
                      <th className="text-left py-1 px-2">Cron</th>
                      <th className="text-left py-1 pl-2">Geral</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.workspaces.map((w) => (
                      <tr key={w.workspace_id} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-1.5 pr-3 font-medium">{w.name}</td>
                        <td className="py-1.5 px-2">
                          <HealthStatusBadge status={w.mp} compact />
                        </td>
                        <td className="py-1.5 px-2">
                          <HealthStatusBadge status={w.whatsapp} compact />
                        </td>
                        <td className="py-1.5 px-2">
                          <HealthStatusBadge status={w.domains} compact />
                        </td>
                        <td className="py-1.5 px-2">
                          <HealthStatusBadge status={w.cron} compact />
                        </td>
                        <td className="py-1.5 pl-2">
                          <HealthStatusBadge status={w.overall} compact />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
