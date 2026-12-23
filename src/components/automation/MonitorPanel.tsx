import React, { useCallback, useEffect, useState } from "react";
import { Activity, Pause, Play, RefreshCw, RotateCcw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type AutomationMonitorPayload } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";

function fmtDateTime(value: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export const MonitorPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<AutomationMonitorPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.automation.monitor());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar monitoramento.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(paused: boolean) {
    setBusy(paused ? "pause" : "resume");
    try {
      if (paused) {
        await advancedApi.automation.pauseAutomation(reason.trim() || "Pausada pelo operador.");
        notify("Automação pausada. Nenhum envio será processado até retomar.", "good");
      } else {
        await advancedApi.automation.resumeAutomation();
        notify("Automação retomada.", "good");
      }
      setReason("");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao alterar automação.", "bad");
    } finally {
      setBusy(null);
    }
  }

  async function retryFailed() {
    setBusy("retry");
    try {
      const res = await advancedApi.automation.retryFailed();
      notify(`${res.requeued} falha(s) reenfileirada(s) para nova tentativa.`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao reenfileirar falhas.", "bad");
    } finally {
      setBusy(null);
    }
  }

  const summary = data?.summary;
  const control = data?.control;
  const paused = control?.paused === true;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Agendamentos pendentes" value={String(summary?.pending ?? 0)} tone="info" />
        <StatCard label="Pendentes vencidos" value={String(summary?.overdue_pending ?? 0)} tone="warn" />
        <StatCard label="Falhas" value={String(summary?.failed ?? 0)} tone="bad" />
        <StatCard label="Eventos duplicados" value={String(summary?.duplicate_events ?? 0)} tone="warn" />
        <StatCard label="Mensagens enviadas" value={String(summary?.messages_sent ?? 0)} tone="good" />
        <StatCard label="Mensagens com falha" value={String(summary?.messages_failed ?? 0)} tone="bad" />
        <StatCard label="Tentativas acumuladas" value={String(summary?.attempts_total ?? 0)} />
        <StatCard label="Ignorados por proteção" value={String(summary?.skipped ?? 0)} />
      </div>

      <div className="cf-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4" style={{ color: paused ? "var(--bad)" : "var(--good)" }} />
            <div>
              <p className="text-sm font-semibold">
                Automação {paused ? "pausada" : "ativa"}
                {paused && control?.reason ? ` — ${control.reason}` : ""}
              </p>
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                Última execução: {fmtDateTime(summary?.last_run_at)} · Próxima execução: {fmtDateTime(summary?.next_run_at)}
                {paused && control?.paused_at ? ` · Pausada em ${fmtDateTime(control.paused_at)}` : ""}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {paused ? (
            <button
              type="button"
              disabled={busy === "resume"}
              onClick={() => void toggle(false)}
              className="cf-btn-primary px-3 py-1.5 text-xs"
            >
              <Play className="h-3.5 w-3.5" /> Retomar automação
            </button>
          ) : (
            <>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Motivo da pausa (registrado com responsável)"
                className="cf-input px-3 py-1.5 text-xs flex-1 min-w-[220px]"
              />
              <button
                type="button"
                disabled={busy === "pause"}
                onClick={() => void toggle(true)}
                className="cf-btn-secondary px-3 py-1.5 text-xs"
              >
                <Pause className="h-3.5 w-3.5" /> Pausar automação
              </button>
            </>
          )}
          <button
            type="button"
            disabled={busy === "retry"}
            onClick={() => void retryFailed()}
            className="cf-btn-secondary px-3 py-1.5 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reenfileirar falhas
          </button>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="cf-card p-4 space-y-2">
          <p className="text-sm font-semibold">Últimas execuções</p>
          {(data?.runs ?? []).length === 0 ? (
            <EmptyState title="Nenhuma execução registrada" hint="As execuções da régua aparecem aqui automaticamente." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                    <th className="py-1.5 pr-3">Quando</th>
                    <th className="py-1.5 pr-3">Origem</th>
                    <th className="py-1.5 pr-3">Processados</th>
                    <th className="py-1.5 pr-3">Enviados</th>
                    <th className="py-1.5 pr-3">Falhas</th>
                    <th className="py-1.5 pr-3">Ignorados</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.runs ?? []).slice(0, 15).map((r, idx) => (
                    <tr key={String(r["id"] ?? idx)} className="border-t" style={{ borderColor: "var(--border)" }}>
                      <td className="py-1.5 pr-3">{fmtDateTime(r["created_at"])}</td>
                      <td className="py-1.5 pr-3">{String(r["trigger"] ?? "—")}</td>
                      <td className="py-1.5 pr-3 font-mono-num">{String(r["processed"] ?? 0)}</td>
                      <td className="py-1.5 pr-3 font-mono-num">{String(r["sent"] ?? 0)}</td>
                      <td className="py-1.5 pr-3 font-mono-num">{String(r["failed"] ?? 0)}</td>
                      <td className="py-1.5 pr-3 font-mono-num">{String(r["skipped"] ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="cf-card p-4 space-y-2">
          <p className="text-sm font-semibold">Campanhas em andamento</p>
          {(data?.campaigns ?? []).length === 0 ? (
            <EmptyState title="Nenhuma campanha" hint="Crie campanhas na aba Campanhas." />
          ) : (
            <div className="space-y-1.5">
              {(data?.campaigns ?? []).map((c) => (
                <div key={c.campaign_id} className="flex flex-wrap items-center justify-between gap-2 text-xs border-t pt-1.5" style={{ borderColor: "var(--border)" }}>
                  <span className="font-semibold">{c.name}</span>
                  <span className="font-mono-num" style={{ color: "var(--ink-3)" }}>
                    {c.status} · {c.queued} na fila · {c.sent} enviados · {c.skipped} ignorados · {c.failed} falhas
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="cf-card p-4 space-y-2">
        <p className="text-sm font-semibold">Falhas recentes</p>
        {(data?.failures ?? []).length === 0 ? (
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>Nenhuma falha registrada nos agendamentos.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left" style={{ color: "var(--ink-3)" }}>
                  <th className="py-1.5 pr-3">Agendado para</th>
                  <th className="py-1.5 pr-3">Modelo</th>
                  <th className="py-1.5 pr-3">Tentativas</th>
                  <th className="py-1.5 pr-3">Erro</th>
                </tr>
              </thead>
              <tbody>
                {(data?.failures ?? []).slice(0, 20).map((f, idx) => (
                  <tr key={String(f["id"] ?? idx)} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="py-1.5 pr-3">{fmtDateTime(f["scheduled_for"])}</td>
                    <td className="py-1.5 pr-3">{String(f["template_key"] ?? "—")}</td>
                    <td className="py-1.5 pr-3 font-mono-num">{String(f["attempts"] ?? 0)}</td>
                    <td className="py-1.5 pr-3 max-w-[360px] truncate">{String(f["last_error"] ?? "—")}</td>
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
