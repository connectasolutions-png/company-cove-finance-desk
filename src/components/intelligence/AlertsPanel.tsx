import React, { useCallback, useEffect, useState } from "react";
import { Archive, BellRing, Check, RefreshCw, RotateCcw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelAlert } from "@/services/advanced";
import { formatCurrencyBRL } from "@/utils/validators";

const SEVERITY_COLOR: Record<string, string> = {
  info: "var(--info)",
  warn: "var(--warn)",
  critical: "var(--bad)",
  good: "var(--good)",
};

const SEVERITY_LABEL: Record<string, string> = {
  info: "Informativo",
  warn: "Atenção",
  critical: "Crítico",
  good: "Positivo",
};

export const AlertsPanel: React.FC = () => {
  const { notify } = useApp();
  const [status, setStatus] = useState<"active" | "read" | "archived" | "all">("active");
  const [alerts, setAlerts] = useState<IntelAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setAlerts(await advancedApi.intelligence.alerts(status));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar alertas.", "bad");
    } finally {
      setLoading(false);
    }
  }, [status, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function sync() {
    setSyncing(true);
    try {
      const res = await advancedApi.intelligence.syncAlerts();
      notify(`${res.generated} alerta(s) avaliado(s) com base nos dados atuais.`, "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar alertas.", "bad");
    } finally {
      setSyncing(false);
    }
  }

  async function act(id: string, action: "read" | "archive" | "restore") {
    try {
      await advancedApi.intelligence.alertAction(id, action);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao atualizar alerta.", "bad");
    }
  }

  return (
    <div className="space-y-4">
      <div className="cf-card p-4 flex flex-wrap items-center gap-2 text-xs">
        <BellRing className="w-4 h-4" style={{ color: "var(--accent)" }} />
        {(["active", "read", "archived", "all"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className="px-2.5 py-1 rounded-full border text-[11px]"
            style={{
              borderColor: status === s ? "var(--accent)" : "var(--line)",
              color: status === s ? "var(--accent)" : "var(--ink-2)",
            }}
          >
            {s === "active" ? "Ativos" : s === "read" ? "Lidos" : s === "archived" ? "Arquivados" : "Histórico"}
          </button>
        ))}
        <button
          type="button"
          onClick={() => void sync()}
          disabled={syncing}
          className="cf-btn-secondary ml-auto px-3 py-1.5 text-[11px] inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {syncing ? "Avaliando..." : "Reavaliar alertas"}
        </button>
      </div>

      {loading ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Carregando alertas...</div>
      ) : alerts.length === 0 ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>
          Nenhum alerta nesta visão. Use "Reavaliar alertas" para gerar a partir dos dados atuais.
        </div>
      ) : (
        <div className="space-y-2">
          {alerts.map((a) => (
            <article key={a.id} className="cf-card p-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold">{a.title}</h3>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: "var(--card-3)", color: SEVERITY_COLOR[a.severity] }}>
                  {SEVERITY_LABEL[a.severity] ?? a.severity}
                </span>
              </div>
              <p className="text-xs" style={{ color: "var(--ink-2)" }}>{a.reason}</p>
              <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                Impacto estimado: {formatCurrencyBRL(a.impact_cents)}
                {a.period_start && a.period_end ? ` · Período: ${a.period_start} a ${a.period_end}` : ""}
              </p>
              <p className="text-xs"><strong>Recomendação:</strong> {a.recommendation}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                {a.status === "active" ? (
                  <button type="button" onClick={() => void act(a.id, "read")} className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1">
                    <Check className="w-3 h-3" /> Marcar como lido
                  </button>
                ) : null}
                {a.status !== "archived" ? (
                  <button type="button" onClick={() => void act(a.id, "archive")} className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1">
                    <Archive className="w-3 h-3" /> Arquivar
                  </button>
                ) : (
                  <button type="button" onClick={() => void act(a.id, "restore")} className="cf-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1">
                    <RotateCcw className="w-3 h-3" /> Restaurar
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
