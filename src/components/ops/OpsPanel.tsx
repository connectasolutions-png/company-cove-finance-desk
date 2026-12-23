import React, { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, RefreshCw, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type OpsOverview } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";

const CATEGORY_LABEL: Record<string, string> = {
  system: "Sistema",
  integration: "Integrações",
  webhook: "Webhooks",
  queue: "Filas",
  schedule: "Agendamentos",
  ai: "Consumo de IA",
  performance: "Desempenho",
  availability: "Disponibilidade",
  security: "Segurança",
};

function fmtDateTime(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export const OpsPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<OpsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [hours, setHours] = useState(24);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.ops.overview(hours));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar observabilidade.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify, hours]);

  useEffect(() => {
    void load();
  }, [load]);

  const status = data?.availability.status ?? "ok";
  const statusColor =
    status === "ok" ? "var(--good)" : status === "degraded" ? "var(--warn)" : "var(--bad)";
  const statusLabel =
    status === "ok" ? "Operação normal" : status === "degraded" ? "Operação degradada" : "Incidente crítico";

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4" style={{ color: statusColor }} />
          <div>
            <p className="text-sm font-semibold" style={{ color: statusColor }}>
              {statusLabel}
            </p>
            <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {data?.availability.reason ?? "Carregando indicadores operacionais..."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={hours}
            onChange={(e) => setHours(Number(e.target.value) || 24)}
            className="cf-input px-2 py-1.5 text-xs"
          >
            <option value={6}>Últimas 6h</option>
            <option value={24}>Últimas 24h</option>
            <option value={72}>Últimos 3 dias</option>
            <option value={168}>Últimos 7 dias</option>
          </select>
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Eventos na janela" value={String(data?.events.length ?? 0)} tone="info" />
        <StatCard label="Falhas de webhook" value={String(data?.webhook_failures ?? 0)} tone={(data?.webhook_failures ?? 0) > 0 ? "bad" : "good"} />
        <StatCard label="Mensagens vencidas" value={String(data?.pending_messages_overdue ?? 0)} tone={(data?.pending_messages_overdue ?? 0) > 0 ? "warn" : "good"} />
        <StatCard label="Erros de IA no mês" value={String(data?.ai_errors_month ?? 0)} tone={(data?.ai_errors_month ?? 0) > 0 ? "warn" : "good"} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="cf-card p-4 space-y-2">
          <p className="text-sm font-semibold">Eventos por categoria</p>
          {Object.keys(data?.counts_by_category ?? {}).length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Nenhum evento registrado nesta janela.
            </p>
          ) : (
            <div className="space-y-1.5">
              {Object.entries(data?.counts_by_category ?? {}).map(([cat, count]) => (
                <div key={cat} className="flex items-center justify-between text-xs border-t pt-1.5" style={{ borderColor: "var(--border)" }}>
                  <span>{CATEGORY_LABEL[cat] ?? cat}</span>
                  <span className="font-mono-num">{count}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="cf-card p-4 space-y-2">
          <p className="text-sm font-semibold">Consultas lentas (≥ 1,5s)</p>
          {(data?.slow_requests ?? []).length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Nenhuma operação lenta registrada na janela.
            </p>
          ) : (
            <div className="space-y-1.5">
              {(data?.slow_requests ?? []).map((s, idx) => (
                <div key={String(s["id"] ?? idx)} className="text-xs border-t pt-1.5" style={{ borderColor: "var(--border)" }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">{String(s["source"] ?? "—")}</span>
                    <span className="font-mono-num" style={{ color: "var(--warn)" }}>
                      {Number(s["duration_ms"] ?? 0)} ms
                    </span>
                  </div>
                  <p className="truncate" style={{ color: "var(--ink-3)" }}>
                    {String(s["message"] ?? "")}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="cf-card p-4 space-y-2">
        <p className="text-sm font-semibold flex items-center gap-1.5">
          <AlertTriangle className="h-4 w-4" style={{ color: "var(--warn)" }} /> Eventos recentes
        </p>
        {(data?.events ?? []).length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" />}
            title="Nenhum evento operacional registrado"
            hint="Falhas de integração, webhooks, filas e consumo de IA aparecem aqui automaticamente."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-1.5 pr-3">Quando</th>
                  <th className="py-1.5 pr-3">Categoria</th>
                  <th className="py-1.5 pr-3">Severidade</th>
                  <th className="py-1.5 pr-3">Origem</th>
                  <th className="py-1.5 pr-3">Mensagem</th>
                </tr>
              </thead>
              <tbody>
                {(data?.events ?? []).slice(0, 40).map((e, idx) => (
                  <tr key={String(e["id"] ?? idx)} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDateTime(e["created_at"])}</td>
                    <td className="py-1.5 pr-3">{CATEGORY_LABEL[String(e["category"] ?? "")] ?? String(e["category"] ?? "—")}</td>
                    <td className="py-1.5 pr-3">{String(e["severity"] ?? "info")}</td>
                    <td className="py-1.5 pr-3">{String(e["source"] ?? "—")}</td>
                    <td className="py-1.5 pr-3 max-w-[420px] truncate">{String(e["message"] ?? "")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
