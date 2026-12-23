import React, { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Users } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type AutomationSegmentsPayload } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const RISK_TONE: Record<string, string> = {
  low: "var(--good)",
  attention: "var(--warn)",
  high: "var(--bad)",
};

export const SegmentsPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<AutomationSegmentsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [segmentFilter, setSegmentFilter] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.automation.segments());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar segmentação.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    const list = data?.segments ?? [];
    const term = search.trim().toLowerCase();
    return list.filter(
      (r) =>
        (!segmentFilter || r.segment === segmentFilter) &&
        (!term || r.client_name.toLowerCase().includes(term)),
    );
  }, [data, segmentFilter, search]);

  const summary = data?.summary ?? [];
  const totalOverdue = summary.reduce((s, r) => s + r.overdue_cents, 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Clientes analisados" value={String(data?.segments.length ?? 0)} hint="Base real da empresa" />
        <StatCard label="Valor vencido em aberto" value={formatCurrencyBRL(totalOverdue)} tone="bad" />
        <StatCard
          label="Atrasos recorrentes"
          value={String(summary.find((s) => s.segment === "recorrentes")?.clients ?? 0)}
          tone="warn"
        />
        <StatCard
          label="Dívida elevada"
          value={String(summary.find((s) => s.segment === "divida_elevada")?.clients ?? 0)}
          tone="bad"
        />
      </div>

      <div className="cf-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">Segmentos por comportamento de pagamento</p>
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {summary.map((s) => (
            <button
              key={s.segment}
              type="button"
              onClick={() => setSegmentFilter(segmentFilter === s.segment ? "" : s.segment)}
              className={`text-left rounded-lg border p-3 transition-colors ${
                segmentFilter === s.segment ? "border-primary" : "border-border"
              }`}
            >
              <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
                {s.label}
              </p>
              <p className="font-display text-lg font-bold font-mono-num">{s.clients}</p>
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                {formatCurrencyBRL(s.overdue_cents)} vencido
              </p>
            </button>
          ))}
        </div>
      </div>

      <div className="cf-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente..."
            className="cf-input px-3 py-1.5 text-xs flex-1 min-w-[180px]"
          />
          <select
            value={segmentFilter}
            onChange={(e) => setSegmentFilter(e.target.value)}
            className="cf-input px-3 py-1.5 text-xs"
          >
            <option value="">Todos os segmentos</option>
            {summary.map((s) => (
              <option key={s.segment} value={s.segment}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>Carregando segmentação...</p>
        ) : rows.length === 0 ? (
          <EmptyState icon={<Users className="h-6 w-6" />} title="Nenhum cliente no filtro" hint="Ajuste o segmento ou a busca." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-2 pr-3">Cliente</th>
                  <th className="py-2 pr-3">Segmento</th>
                  <th className="py-2 pr-3">Atraso</th>
                  <th className="py-2 pr-3">Vencido</th>
                  <th className="py-2 pr-3">Relacionamento</th>
                  <th className="py-2 pr-3">Recorrência</th>
                  <th className="py-2 pr-3">Risco</th>
                  <th className="py-2 pr-3">Prioridade</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 120).map((r) => (
                  <tr key={r.client_id} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="py-2 pr-3 font-semibold">{r.client_name}</td>
                    <td className="py-2 pr-3">{r.segment_label}</td>
                    <td className="py-2 pr-3 font-mono-num">
                      {r.late_rate_pct}% · {r.avg_delay_days}d
                    </td>
                    <td className="py-2 pr-3 font-mono-num">{formatCurrencyBRL(r.overdue_cents)}</td>
                    <td className="py-2 pr-3 font-mono-num">{r.relationship_months} meses</td>
                    <td className="py-2 pr-3">{r.recurrence_label}</td>
                    <td className="py-2 pr-3" style={{ color: RISK_TONE[r.risk_level] }}>
                      {r.risk_score}
                    </td>
                    <td className="py-2 pr-3 font-mono-num">{r.priority_score}</td>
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
