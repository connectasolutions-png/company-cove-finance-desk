import React from "react";
import type { EvolutionConfig } from "@/types";

interface Props {
  evoConfig: EvolutionConfig;
  setEvoConfig: React.Dispatch<React.SetStateAction<EvolutionConfig | null>>;
  savingEvo: boolean;
  onSave: () => Promise<void>;
}

const AutomationAntiBanTab: React.FC<Props> = ({ evoConfig, setEvoConfig, savingEvo, onSave }) => {
  const patch = (partial: Partial<EvolutionConfig>) =>
    setEvoConfig((prev) => (prev ? { ...prev, ...partial } : prev));

  return (
    <section data-auto-anim className="cf-card p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
            Proteção Anti-Ban & Cadência (7 Camadas)
          </h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
            Todas as 13 regras são aplicadas no servidor (Edge Functions) e persistidas por
            workspace.
          </p>
        </div>
        <button
          type="button"
          disabled={savingEvo}
          onClick={() => void onSave()}
          className="cf-btn-primary px-5 py-2.5 text-sm"
        >
          {savingEvo ? "Salvando..." : "Salvar Anti-Ban"}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <label className="cf-card-subtle p-3.5 flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
            Ativar Proteção Anti-Ban
          </span>
          <input
            type="checkbox"
            checked={evoConfig.antiban_enabled}
            onChange={(e) => patch({ antiban_enabled: e.target.checked })}
            className="w-4 h-4 accent-[var(--accent)]"
          />
        </label>
        <label className="cf-card-subtle p-3.5 flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
            Simular Digitação (Typing Delay)
          </span>
          <input
            type="checkbox"
            checked={evoConfig.simulate_typing}
            onChange={(e) => patch({ simulate_typing: e.target.checked })}
            className="w-4 h-4 accent-[var(--accent)]"
          />
        </label>
        <label className="cf-card-subtle p-3.5 flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
            Variação Spintax Automática
          </span>
          <input
            type="checkbox"
            checked={evoConfig.spintax_enabled}
            onChange={(e) => patch({ spintax_enabled: e.target.checked })}
            className="w-4 h-4 accent-[var(--accent)]"
          />
        </label>

        <div>
          <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
            Delay mínimo entre envios (seg)
          </label>
          <input
            type="number"
            min={2}
            max={60}
            value={evoConfig.delay_min_sec}
            onChange={(e) => patch({ delay_min_sec: Number(e.target.value) })}
            className="cf-input w-full px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
            Delay máximo entre envios (seg)
          </label>
          <input
            type="number"
            min={2}
            max={120}
            value={evoConfig.delay_max_sec}
            onChange={(e) => patch({ delay_max_sec: Number(e.target.value) })}
            className="cf-input w-full px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
            Tamanho do lote (mensagens)
          </label>
          <input
            type="number"
            min={3}
            max={50}
            value={evoConfig.batch_size}
            onChange={(e) => patch({ batch_size: Number(e.target.value) })}
            className="cf-input w-full px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
            Pausa entre lotes (seg)
          </label>
          <input
            type="number"
            min={10}
            max={300}
            value={evoConfig.batch_pause_sec}
            onChange={(e) => patch({ batch_pause_sec: Number(e.target.value) })}
            className="cf-input w-full px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
            Limite por hora
          </label>
          <input
            type="number"
            min={5}
            max={200}
            value={evoConfig.hourly_limit}
            onChange={(e) => patch({ hourly_limit: Number(e.target.value) })}
            className="cf-input w-full px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
            Limite diário
          </label>
          <input
            type="number"
            min={10}
            max={1000}
            value={evoConfig.daily_limit}
            onChange={(e) => patch({ daily_limit: Number(e.target.value) })}
            className="cf-input w-full px-3 py-2 text-sm font-mono-num"
          />
        </div>

        <label className="cf-card-subtle p-3.5 flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-xs font-semibold" style={{ color: "var(--ink)" }}>
            Horário de descanso (BRT)
          </span>
          <input
            type="checkbox"
            checked={evoConfig.quiet_hours_enabled}
            onChange={(e) => patch({ quiet_hours_enabled: e.target.checked })}
            className="w-4 h-4 accent-[var(--accent)]"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
              Início (h)
            </label>
            <input
              type="number"
              min={0}
              max={23}
              value={evoConfig.quiet_start_hour}
              onChange={(e) => patch({ quiet_start_hour: Number(e.target.value) })}
              className="cf-input w-full px-3 py-2 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
              Fim (h)
            </label>
            <input
              type="number"
              min={0}
              max={23}
              value={evoConfig.quiet_end_hour}
              onChange={(e) => patch({ quiet_end_hour: Number(e.target.value) })}
              className="cf-input w-full px-3 py-2 text-sm font-mono-num"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1" style={{ color: "var(--ink-2)" }}>
            Janela deduplicação (horas)
          </label>
          <input
            type="number"
            min={0}
            max={168}
            value={evoConfig.dedup_window_hours}
            onChange={(e) => patch({ dedup_window_hours: Number(e.target.value) })}
            className="cf-input w-full px-3 py-2 text-sm font-mono-num"
          />
        </div>
      </div>
    </section>
  );
};

export default AutomationAntiBanTab;
