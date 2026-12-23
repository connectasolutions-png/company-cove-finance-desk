import React, { useCallback, useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type IntelRiskPayload } from "@/services/advanced";
import { formatCurrencyBRL } from "@/utils/validators";

const LEVEL_COLOR: Record<string, string> = {
  low: "var(--good)",
  attention: "var(--warn)",
  high: "var(--bad)",
};

export const RiskPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<IntelRiskPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [attention, setAttention] = useState(25);
  const [high, setHigh] = useState(55);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await advancedApi.intelligence.risk();
      setData(res);
      setAttention(res.settings.attention_score);
      setHigh(res.settings.high_score);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar risco de inadimplência.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await advancedApi.intelligence.saveRiskSettings({ attention_score: attention, high_score: high });
      notify("Classificações de risco atualizadas.", "good");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar classificações.", "bad");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={saveSettings} className="cf-card p-4 flex flex-wrap items-end gap-3 text-xs">
        <div className="flex items-center gap-2 mr-2">
          <ShieldAlert className="w-4 h-4" style={{ color: "var(--accent)" }} />
          <span className="font-semibold">Classificações configuráveis (score 0–100)</span>
        </div>
        <label className="block space-y-1">
          <span style={{ color: "var(--ink-2)" }}>Atenção a partir de</span>
          <input type="number" min={1} max={98} value={attention} onChange={(e) => setAttention(Number(e.target.value))} className="cf-input px-2 py-1.5 w-24" />
        </label>
        <label className="block space-y-1">
          <span style={{ color: "var(--ink-2)" }}>Alto risco a partir de</span>
          <input type="number" min={2} max={100} value={high} onChange={(e) => setHigh(Number(e.target.value))} className="cf-input px-2 py-1.5 w-24" />
        </label>
        <button type="submit" disabled={saving} className="cf-btn-primary px-3 py-2 text-xs disabled:opacity-60">
          {saving ? "Salvando..." : "Salvar classificações"}
        </button>
        <p className="text-[11px] w-full" style={{ color: "var(--ink-3)" }}>
          O score usa apenas comportamento de pagamento (atrasos, tempo médio, valor vencido e acordos). Não usa dados pessoais sensíveis e não bloqueia clientes nem altera condições comerciais.
        </p>
      </form>

      {loading ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Calculando risco por cliente...</div>
      ) : !data || data.clients.length === 0 ? (
        <div className="cf-card p-6 text-sm" style={{ color: "var(--ink-3)" }}>Sem cobranças suficientes para calcular risco.</div>
      ) : (
        <div className="space-y-2">
          {data.clients.map((c) => (
            <details key={c.client_id} className="cf-card p-4">
              <summary className="cursor-pointer flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold">{c.client_name}</span>
                <span className="flex items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded-full font-semibold" style={{ backgroundColor: "var(--card-3)", color: LEVEL_COLOR[c.level] }}>
                    {c.level_label} · score {c.score}
                  </span>
                  <span style={{ color: "var(--ink-3)" }}>{c.payment_behavior}</span>
                </span>
              </summary>
              <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]" style={{ color: "var(--ink-2)" }}>
                <span>Cobranças: <strong>{c.charges_total}</strong></span>
                <span>Vencidas: <strong>{c.overdue_count}</strong></span>
                <span>Valor vencido: <strong>{formatCurrencyBRL(c.overdue_cents)}</strong></span>
                <span>Atraso médio: <strong>{c.avg_delay_days} dia(s)</strong></span>
                <span>Maior atraso: <strong>{c.max_delay_days} dia(s)</strong></span>
                <span>Acordos: <strong>{c.agreements_approved}/{c.agreements_total}</strong></span>
                <span>Tendência: <strong>{c.trend === "worsening" ? "Piorando" : c.trend === "improving" ? "Melhorando" : "Estável"}</strong></span>
              </div>
              <ul className="mt-2 text-[11px] list-disc pl-4 space-y-0.5" style={{ color: "var(--ink-3)" }}>
                {c.explanation.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
    </div>
  );
};
