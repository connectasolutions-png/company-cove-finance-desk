import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Clock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type WorkspaceHealthPayload } from "@/services/advanced";
import {
  HealthStatusBadge,
  fmtHealthDateTime,
  fmtHealthRelative,
  healthStatusMeta,
} from "./HealthStatusBadge";

const INBOUND_STATUS_LABEL: Record<string, string> = {
  received: "Recebido",
  processed: "Processado",
  rejected: "Rejeitado",
  duplicate: "Duplicado",
  failed: "Falha",
};

export const HealthCenterPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<WorkspaceHealthPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [reprocessing, setReprocessing] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.health.overview());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar a central de saúde.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const runCheck = async () => {
    setChecking(true);
    try {
      const result = await advancedApi.health.check();
      setData(result);
      notify("Verificação de saúde concluída e registrada no histórico.", "good");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível executar a verificação.", "bad");
    } finally {
      setChecking(false);
    }
  };

  const reprocess = async (deliveryId: string) => {
    setReprocessing(deliveryId);
    try {
      const result = await advancedApi.health.reprocessWebhook(deliveryId);
      notify(
        `Reprocessamento autorizado: ${result.delivered} entregue(s), ${result.failed} falha(s).`,
        result.failed > 0 ? "warn" : "good",
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível reprocessar a entrega.", "bad");
    } finally {
      setReprocessing(null);
    }
  };

  const overall = data?.overall ?? "unverified";
  const overallMeta = healthStatusMeta(overall);

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Activity className="h-5 w-5" style={{ color: overallMeta.color }} />
          <div>
            <p className="text-sm font-semibold" style={{ color: overallMeta.color }}>
              Saúde geral: {overallMeta.label}
            </p>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {data
                ? `Última leitura em ${fmtHealthDateTime(data.generated_at)} · estados derivados de dados reais do banco e do Storage.`
                : "Carregando verificações..."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="cf-btn-secondary px-3 py-1.5 text-xs"
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
          <button
            type="button"
            onClick={() => void runCheck()}
            className="cf-btn-primary px-3 py-1.5 text-xs"
            disabled={checking}
          >
            <ShieldCheck className="h-3.5 w-3.5" /> {checking ? "Verificando..." : "Verificar agora"}
          </button>
        </div>
      </div>

      {data && data.alerts.length > 0 ? (
        <div className="cf-card p-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--ink-3)" }}>
            Alertas ativos ({data.alerts.length})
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
                <div className="min-w-0">
                  <p className="text-xs font-semibold">{a.title}</p>
                  <p className="text-[11px] mt-0.5" style={{ color: "var(--ink-2)" }}>
                    {a.detail}
                  </p>
                  <a href={a.link} className="text-[11px] font-semibold underline mt-1 inline-block">
                    Abrir registro relacionado
                  </a>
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
        {!data && loading ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Carregando componentes...
          </p>
        ) : null}
      </div>

      {data ? (
        <>
          <section className="cf-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4" style={{ color: "var(--accent)" }} />
              <p className="text-sm font-semibold">Monitoramento do cron</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <div>
                <p style={{ color: "var(--ink-3)" }}>Última execução</p>
                <p className="font-semibold">
                  {data.cron.last_run
                    ? `${fmtHealthDateTime(data.cron.last_run.created_at)} (${fmtHealthRelative(data.cron.last_run.created_at)})`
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
                  {data.cron.last_run ? `${data.cron.last_run.duration_ms} ms` : "—"}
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
                      <th className="text-right py-1 px-2">Concluídas</th>
                      <th className="text-right py-1 px-2">Falhas</th>
                      <th className="text-right py-1 px-2">Ignoradas</th>
                      <th className="text-right py-1 pl-2">Duração</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.cron.history.slice(0, 10).map((r) => (
                      <tr key={r.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-1 pr-3">{fmtHealthDateTime(r.created_at)}</td>
                        <td className="text-right py-1 px-2">{r.processed}</td>
                        <td className="text-right py-1 px-2">{r.sent}</td>
                        <td
                          className="text-right py-1 px-2"
                          style={{ color: r.failed > 0 ? "var(--bad)" : undefined }}
                        >
                          {r.failed}
                        </td>
                        <td className="text-right py-1 px-2">{r.skipped}</td>
                        <td className="text-right py-1 pl-2">{r.duration_ms} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                Nenhuma execução do cron registrada para esta empresa.
              </p>
            )}
          </section>

          <section className="cf-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Webhook className="h-4 w-4" style={{ color: "var(--accent)" }} />
              <p className="text-sm font-semibold">Monitoramento de webhooks</p>
            </div>
            <div className="grid gap-2 grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 text-xs">
              {[
                ["Recebidos", data.webhooks.inbound.received],
                ["Processados", data.webhooks.inbound.processed],
                ["Rejeitados", data.webhooks.inbound.rejected],
                ["Duplicados", data.webhooks.inbound.duplicate],
                ["Falhas", data.webhooks.inbound.failed],
                ["Assinatura inválida", data.webhooks.inbound.signature_failures],
                ["Reprocessamentos", data.webhooks.inbound.reprocess_attempts],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-lg border p-2" style={{ borderColor: "var(--line)" }}>
                  <p style={{ color: "var(--ink-3)" }}>{label}</p>
                  <p className="text-base font-bold font-mono-num">{String(value)}</p>
                </div>
              ))}
            </div>

            {data.webhooks.recent_failed.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold">Entregas de saída com falha</p>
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
                      onClick={() => void reprocess(d.id)}
                      disabled={reprocessing === d.id || d.attempts >= 4}
                      className="cf-btn-secondary px-2.5 py-1 text-[11px]"
                      title={
                        d.attempts >= 4
                          ? "Limite de tentativas atingido — revise o endpoint antes de tentar novamente."
                          : "Reprocessar respeitando a idempotência da entrega."
                      }
                    >
                      <RotateCcw className={`h-3 w-3 ${reprocessing === d.id ? "animate-spin" : ""}`} />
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
                        <td className="py-1 px-2">{INBOUND_STATUS_LABEL[r.status] ?? r.status}</td>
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
            ) : (
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                Nenhum evento de webhook recebido registrado até o momento.
              </p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
};
