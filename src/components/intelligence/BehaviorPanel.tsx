import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, Clock, Info, RefreshCw, UserMinus } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelBehavior } from "@/services/advanced";
import { StatCard } from "@/components/advanced/PageHeader";
import { formatCurrencyBRL } from "@/utils/validators";

const LEVEL_COLOR: Record<string, string> = {
  low: "var(--good)",
  attention: "var(--warn)",
  high: "var(--bad)",
};

const LEVEL_LABEL: Record<string, string> = {
  low: "Baixo",
  attention: "Atenção",
  high: "Alto",
};

function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}h`;
}

export const BehaviorPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<IntelBehavior | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.intelligence.behavior());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar análise de comportamento.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data) {
    return <div className="cf-card p-6 h-64 animate-pulse" />;
  }

  const maxWeekday = Math.max(1, ...data.payment_weekdays.map((w) => w.paid_count));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs" style={{ color: "var(--ink-2)" }}>
          Padrões identificados com dados históricos da empresa ({data.period.from} a {data.period.to}). Nenhuma
          cobrança, contrato ou mensagem é alterada automaticamente.
        </p>
        <button
          type="button"
          onClick={() => void load()}
          className="cf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Recalcular
        </button>
      </div>

      {data.notes.length > 0 ? (
        <div className="cf-card p-3 flex items-start gap-2 text-[11px]" style={{ color: "var(--ink-2)" }}>
          <Info className="w-4 h-4 shrink-0" style={{ color: "var(--warn)" }} />
          <ul className="space-y-0.5 list-disc pl-4">
            {data.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="Dia com mais pagamentos"
          value={data.best_payment_weekday ? data.best_payment_weekday.label : "Sem dados"}
          hint={data.best_payment_weekday ? `${data.best_payment_weekday.paid_count} pagamento(s)` : "Amostra insuficiente"}
          tone="good"
        />
        <StatCard
          label="Melhor horário de resposta"
          value={data.best_response_hour ? hourLabel(data.best_response_hour.hour) : "Sem dados"}
          hint={
            data.best_response_hour
              ? `${data.best_response_hour.conversion_pct}% de conversão em até 7 dias`
              : "Amostra insuficiente"
          }
          tone="info"
        />
        <StatCard label="Clientes com atrasos recorrentes" value={String(data.frequent_late_clients.length)} tone="warn" />
        <StatCard label="Clientes com risco de cancelamento" value={String(data.cancellation_risk.filter((c) => c.level !== "low").length)} tone="bad" />
      </div>

      <section className="cf-card p-5 space-y-3">
        <h2 className="font-display text-base font-bold flex items-center gap-2">
          <CalendarClock className="w-4 h-4" style={{ color: "var(--accent)" }} />
          Dias da semana com maior índice de pagamento
        </h2>
        <div className="flex items-end gap-2 h-36">
          {data.payment_weekdays.map((w) => (
            <div key={w.weekday} className="flex-1 flex flex-col items-center gap-1">
              <div className="flex items-end h-24 w-full justify-center">
                <div
                  title={`${w.label}: ${w.paid_count} pagamento(s) — ${formatCurrencyBRL(w.paid_cents)}`}
                  className="w-5 rounded-t"
                  style={{
                    height: `${Math.max(2, (w.paid_count / maxWeekday) * 100)}%`,
                    backgroundColor: data.best_payment_weekday?.weekday === w.weekday ? "var(--good)" : "var(--accent)",
                  }}
                />
              </div>
              <span className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                {w.label.slice(0, 3)}
              </span>
              <span className="text-[10px] font-mono-num" style={{ color: "var(--ink-3)" }}>
                {w.share_pct}%
              </span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <section className="cf-card p-5 space-y-2">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Clock className="w-4 h-4" style={{ color: "var(--accent)" }} />
            Horários com melhor resposta
          </h2>
          {data.response_hours.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Sem mensagens enviadas suficientes para calcular horários de resposta.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    <th className="py-2">Horário (Brasília)</th>
                    <th className="py-2 text-right">Enviadas</th>
                    <th className="py-2 text-right">Pagas em até 7 dias</th>
                    <th className="py-2 text-right">Conversão</th>
                  </tr>
                </thead>
                <tbody>
                  {data.response_hours.map((h) => (
                    <tr key={h.hour} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 font-semibold">{hourLabel(h.hour)}</td>
                      <td className="py-2 text-right font-mono-num">{h.sent}</td>
                      <td className="py-2 text-right font-mono-num">{h.paid_within_7d}</td>
                      <td className="py-2 text-right font-mono-num" style={{ color: "var(--good)" }}>
                        {h.conversion_pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="cf-card p-5 space-y-2">
          <h2 className="font-display text-base font-bold">Clientes que atrasam com frequência</h2>
          {data.frequent_late_clients.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Nenhum cliente com atrasos recorrentes no histórico analisado.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                    <th className="py-2">Cliente</th>
                    <th className="py-2 text-right">Atrasos</th>
                    <th className="py-2 text-right">Taxa</th>
                    <th className="py-2 text-right">Média dias</th>
                    <th className="py-2 text-right">Em aberto</th>
                  </tr>
                </thead>
                <tbody>
                  {data.frequent_late_clients.map((c) => (
                    <tr key={c.client_id} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2">
                        <p className="font-semibold">{c.client_name}</p>
                        <p className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                          {c.pattern}
                        </p>
                      </td>
                      <td className="py-2 text-right font-mono-num">
                        {c.late_count}/{c.charges_total}
                      </td>
                      <td className="py-2 text-right font-mono-num" style={{ color: c.late_rate_pct >= 50 ? "var(--bad)" : "var(--warn)" }}>
                        {c.late_rate_pct}%
                      </td>
                      <td className="py-2 text-right font-mono-num">{c.avg_delay_days}</td>
                      <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(c.overdue_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="cf-card p-5 space-y-2">
        <h2 className="font-display text-base font-bold">Cobranças com maior taxa de conversão</h2>
        {data.charge_performance.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Sem cobranças repetidas suficientes para comparar desempenho por tipo.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--ink-3)" }}>
                  <th className="py-2">Cobrança</th>
                  <th className="py-2 text-right">Total</th>
                  <th className="py-2 text-right">Pagas</th>
                  <th className="py-2 text-right">Vencidas</th>
                  <th className="py-2 text-right">Conversão</th>
                  <th className="py-2 text-right">Ticket médio</th>
                </tr>
              </thead>
              <tbody>
                {data.charge_performance.map((p) => (
                  <tr key={p.group} className="border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
                    <td className="py-2 font-semibold">{p.group}</td>
                    <td className="py-2 text-right font-mono-num">{p.total}</td>
                    <td className="py-2 text-right font-mono-num" style={{ color: "var(--good)" }}>
                      {p.paid}
                    </td>
                    <td className="py-2 text-right font-mono-num" style={{ color: "var(--warn)" }}>
                      {p.overdue}
                    </td>
                    <td className="py-2 text-right font-mono-num">{p.conversion_pct}%</td>
                    <td className="py-2 text-right font-mono-num">{formatCurrencyBRL(p.avg_ticket_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cf-card p-5 space-y-2">
        <h2 className="font-display text-base font-bold flex items-center gap-2">
          <UserMinus className="w-4 h-4" style={{ color: "var(--accent)" }} />
          Clientes com risco de cancelamento
        </h2>
        {data.cancellation_risk.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            Nenhum contrato ativo encontrado para avaliar risco de cancelamento.
          </p>
        ) : (
          <div className="space-y-2">
            {data.cancellation_risk.map((c) => (
              <article
                key={c.client_id}
                className="p-3 rounded-xl border text-xs space-y-1"
                style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">{c.client_name}</p>
                  <span
                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                    style={{ color: LEVEL_COLOR[c.level], backgroundColor: "var(--card-3)" }}
                  >
                    {LEVEL_LABEL[c.level]} · score {c.score}
                  </span>
                </div>
                <ul className="list-disc pl-4 text-[11px]" style={{ color: "var(--ink-2)" }}>
                  {c.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
                <p className="text-[10px]" style={{ color: "var(--ink-3)" }}>
                  Contratos ativos: {c.active_contracts} · Término em até 60 dias: {c.ending_contracts} · Em aberto:{" "}
                  {formatCurrencyBRL(c.overdue_cents)}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>

      <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
        Dados utilizados: {data.data_used.join("; ")}. {data.disclaimer}
      </p>
    </div>
  );
};
