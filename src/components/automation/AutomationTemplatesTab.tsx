import React from "react";
import type { EvolutionConfig } from "@/types";

interface Props {
  evoConfig: EvolutionConfig;
  setEvoConfig: React.Dispatch<React.SetStateAction<EvolutionConfig | null>>;
  savingEvo: boolean;
  onSave: () => Promise<void>;
}

const TEMPLATE_ITEMS = [
  {
    toggleKey: "auto_on_charge_created",
    tplKey: "tpl_charge_pix",
    title: "1. Nova Cobrança PIX (envia QR Code + Chave)",
  },
  {
    toggleKey: "auto_on_due_reminder",
    tplKey: "tpl_due_reminder",
    title: "2. Lembrete de Vencimento",
  },
  {
    toggleKey: "auto_on_overdue",
    tplKey: "tpl_overdue_notice",
    title: "3. Aviso de Cobrança Vencida",
  },
  {
    toggleKey: "auto_on_payment_confirmed",
    tplKey: "tpl_payment_confirmed",
    title: "4. Confirmação de Pagamento PIX (Webhook)",
  },
  {
    toggleKey: "auto_on_appointment_reminder",
    tplKey: "tpl_appointment_reminder",
    title: "5. Lembrete de Agenda / Retorno",
  },
] as const;

const AutomationTemplatesTab: React.FC<Props> = ({
  evoConfig,
  setEvoConfig,
  savingEvo,
  onSave,
}) => {
  return (
    <section data-auto-anim className="cf-card p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold" style={{ color: "var(--ink)" }}>
            Templates de Cobrança Automática por Evento
          </h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--ink-3)" }}>
            Variáveis disponíveis: {"{{nome}}"}, {"{{titulo}}"}, {"{{codigo}}"}, {"{{valor}}"},{" "}
            {"{{vencimento}}"}, {"{{pix_copia_cola}}"}.
          </p>
        </div>
        <button
          type="button"
          disabled={savingEvo}
          onClick={() => void onSave()}
          className="cf-btn-primary px-5 py-2.5 text-sm"
        >
          {savingEvo ? "Salvando..." : "Salvar Templates"}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {TEMPLATE_ITEMS.map((item) => (
          <div key={item.tplKey} className="cf-card-subtle p-4 space-y-2.5">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-xs font-bold" style={{ color: "var(--ink)" }}>
                {item.title}
              </span>
              <input
                type="checkbox"
                checked={evoConfig[item.toggleKey]}
                onChange={(e) =>
                  setEvoConfig((prev) =>
                    prev ? { ...prev, [item.toggleKey]: e.target.checked } : prev,
                  )
                }
                className="w-4 h-4 accent-[var(--accent)]"
              />
            </label>
            <textarea
              rows={3}
              value={evoConfig[item.tplKey]}
              onChange={(e) =>
                setEvoConfig((prev) => (prev ? { ...prev, [item.tplKey]: e.target.value } : prev))
              }
              className="cf-input w-full px-3 py-2 text-xs resize-none"
            />
          </div>
        ))}
      </div>
    </section>
  );
};

export default AutomationTemplatesTab;
