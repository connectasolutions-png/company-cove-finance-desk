import React, { useCallback, useEffect, useState } from "react";
import { Brain, RefreshCw } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { advancedApi, type AutomationAiPayload } from "@/services/advanced";
import { EmptyState, StatCard } from "@/components/advanced/PageHeader";

const POTENTIAL_TONE: Record<string, string> = {
  alta: "var(--good)",
  media: "var(--warn)",
  baixa: "var(--bad)",
  indefinida: "var(--ink-3)",
};

export const AiRecoveryPanel: React.FC = () => {
  const { notify } = useApp();
  const [data, setData] = useState<AutomationAiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [onlyAttention, setOnlyAttention] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await advancedApi.automation.ai());
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao carregar recomendações.", "bad");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const list = (data?.recommendations ?? []).filter((r) => !onlyAttention || r.needs_attention);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Clientes analisados" value={String(data?.summary.clients ?? 0)} />
        <StatCard label="Precisam de atenção" value={String(data?.summary.needs_attention ?? 0)} tone="warn" />
        <StatCard label="Alta possibilidade" value={String(data?.summary.high_potential ?? 0)} tone="good" />
        <StatCard label="Baixa possibilidade" value={String(data?.summary.low_potential ?? 0)} tone="bad" />
      </div>

      <div className="cf-card p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2 max-w-2xl">
          <Brain className="h-4 w-4 mt-0.5 shrink-0" style={{ color: "var(--info)" }} />
          <p className="text-xs" style={{ color: "var(--ink-3)" }}>
            {data?.disclaimer ??
              "Recomendações consultivas e explicáveis. Nenhuma mensagem é enviada e nenhum valor é negociado automaticamente."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px]">
            <input
              type="checkbox"
              checked={onlyAttention}
              onChange={(e) => setOnlyAttention(e.target.checked)}
            />
            Somente atenção
          </label>
          <button type="button" onClick={() => void load()} className="cf-btn-secondary px-3 py-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-xs" style={{ color: "var(--ink-3)" }}>Analisando histórico de pagamentos...</p>
      ) : list.length === 0 ? (
        <EmptyState icon={<Brain className="h-6 w-6" />} title="Nenhuma recomendação no filtro" />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {list.slice(0, 60).map((r) => (
            <div key={r.client_id} className="cf-card p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{r.client_name}</p>
                  <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                    {r.segment_label} · prioridade {r.priority_label} ({r.priority_score}/100)
                  </p>
                </div>
                <span
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                  style={{
                    color: POTENTIAL_TONE[r.recovery_potential],
                    border: `1px solid ${POTENTIAL_TONE[r.recovery_potential]}`,
                  }}
                >
                  {r.recovery_potential_label}
                  {r.recovery_probability_pct !== null ? ` · ${r.recovery_probability_pct}%` : ""}
                </span>
              </div>

              <div className="grid gap-1.5 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
                    Melhor momento para contato
                  </p>
                  <p>
                    {r.best_contact.weekday}, {r.best_contact.window}
                  </p>
                  <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                    {r.best_contact.basis}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--ink-3)" }}>
                    Estratégia sugerida
                  </p>
                  <p>{r.strategy.name}</p>
                  <p className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                    {r.strategy.template_sequence.join(" → ")}
                    {r.strategy.requires_human_review ? " · exige análise humana" : ""}
                  </p>
                </div>
              </div>

              {r.attention_reasons.length > 0 ? (
                <ul className="text-[11px] list-disc pl-4" style={{ color: "var(--warn)" }}>
                  {r.attention_reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              ) : null}

              <details className="text-[11px]" style={{ color: "var(--ink-3)" }}>
                <summary className="cursor-pointer font-semibold">Como foi calculado</summary>
                <ul className="list-disc pl-4 mt-1 space-y-0.5">
                  {r.explanation.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </details>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
